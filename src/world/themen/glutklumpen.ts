/** Planet-Thema Glutklumpen (Gespräch 11, Leitbild docs/entwuerfe/planet-3-glutklumpen.jpg): a painted picture-book lava land.
 *
 * - Ground: dark slate-grey lava stone – flat cushion plates with soft seams, fields of wavy ropy stripes following a slowly turning flow,
 *   pale ash dust, little pits and pebbles; here and there a hot zone whose thin cracks glow and breathe (`leben`), the pond's shore scorched
 *   warm with a glowing ember line.
 * - Things (on the level's own places, src/game/layout.ts): SPORE_PLANTS → a big glowing lotus (dark charred outer petals with glowing veins,
 *   hot yellow heart, a porous ember seed hovering above, embers rising) with curling tendrils, closed buds, red flowers and yellow tubes;
 *   STALKS → a glowing bud with a small half-open lotus; BOULDERS → porous lava boulders with glowing veins and a glowing hollow; a map's
 *   bushes → dark leaves with red flowers, its flowers → red flowers and yellow tubes. Strewn: red flowers, yellow tubes, yellow lichen, small
 *   porous stones, pebbles, basalt stubs, little buds. Beyond the edge: basalt column clusters, big lava boulders, lotus, buds, bushes, and
 *   four lava streams running down the ridge into glowing pools, stepping plates on their banks.
 * - Pond: a lake of molten lava (its own mesh over the pond) turning slowly with drifting crusts, basalt plates round the shore, a lava fall
 *   pouring out of a basin of basalt columns at the far shore, a lava bubble in the basin.
 * - Motion: lava flows, swirls and breathes, the veins in stone, petals and ground pulse, embers rise from lotus, pools and falls, ash motes
 *   drift, the hovering seeds and leaves sway.
 * Two own materials: the things' lit material with glowing veins and pores worked out per pixel (`gk_`, see STEIN_FS – a glow amount of 2…3
 * on a part means "veins", 4…5 "pores and veins"), and the molten lava (LAVA_FS). The level (places, lanes, collisions, seeds) is untouched. */
import * as THREE from 'three';
import { noise3, rng, TAU } from '../../core/math.ts';
import { at, ball, Builder, col, mixCol, rockGeo, torus, tube } from '../../gfx/builder.ts';
import { LIGHT_GLSL, NOISE_GLSL, SHARED } from '../../gfx/shared.ts';
import { GROUPS } from '../../game/data.ts';
import {
  BOULDERS, CATERPILLAR, DEKO, groundHeight, HALF_X, HALF_Z, HAS_CATERPILLAR, HAS_POND, LANDING, METEORS, POND, pondRadius, SPORE_PLANTS, STALKS,
} from '../../game/layout.ts';
import { streuen, type Glow } from '../props.ts';
import type { Thema } from './index.ts';
import { schwebeLichter, tropfen } from './stoffe.ts';

const V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new V3(x, y, z);
const UP = new V3(0, 1, 0);

/** glow amounts the stone material reads as "veins" (2 + strength) and "pores and veins" (4 + strength) */
const ADERN = (k: number) => 2 + Math.max(0, Math.min(0.99, k));
const POREN = (k: number) => 4 + Math.max(0, Math.min(0.99, k));

// ================================================================ the ground
const MALEN = /* glsl */ `
// lava stone from deep slate (0) to weathered grey (1), a breath of blue
vec3 gk_fels(float k) {
  vec3 a = vec3(0.13, 0.13, 0.16), b = vec3(0.21, 0.21, 0.25), c = vec3(0.30, 0.30, 0.35), d = vec3(0.42, 0.42, 0.47);
  k = clamp(k, 0.0, 1.0);
  return k < 0.34 ? mix(a, b, k / 0.34) : k < 0.68 ? mix(b, c, (k - 0.34) / 0.34) : mix(c, d, (k - 0.68) / 0.32);
}
void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h) {
  h = 0.5 + (mid - 0.5) * 0.05;
  // broad washes laid on in soft dabs, in soft steps like layers of paint
  float tone = fbm(w * 0.15 + warp * 1.2);
  float dab = fbm(w * 0.8 + warp * 2.0 + 5.0);
  float k = 0.46 + (tone - 0.5) * 0.6 + (dab - 0.5) * 0.25;
  float st = k * 4.0;
  k = (floor(st) + smoothstep(0.25, 0.75, fract(st))) / 4.0;
  col = gk_fels(k);
  // flat cushion plates with soft rounded seams and a lit lip
  vec3 pc = cells(w * 0.3 + warp * 1.1);
  float seam = 1.0 - smoothstep(0.0, 0.12, pc.y + (dab - 0.5) * 0.05);
  float lip = smoothstep(0.08, 0.16, pc.y) * (1.0 - smoothstep(0.16, 0.34, pc.y));
  col *= 0.95 + pc.z * 0.1;
  col = mix(col, col * 0.62, seam * 0.5);
  col += vec3(0.04, 0.04, 0.045) * lip;
  h += lip * 0.07 - seam * 0.12;
  // ropy swirls: fields of wavy stripes following a slowly turning flow, each plate its own way
  float ang = fbm(w * 0.05 + 12.0) * 7.0 + (pc.z - 0.5) * 1.4;
  vec2 dir = vec2(cos(ang), sin(ang));
  float u = dot(w + warp * 2.6, vec2(-dir.y, dir.x)) + fbm(w * 0.35 + 21.0) * 2.4;
  float bands = sin(u * 13.0);
  float sw = smoothstep(0.46, 0.6, fbm(w * 0.11 + warp * 0.6 + 33.0) + (pc.z - 0.5) * 0.2) * smoothstep(0.04, 0.22, pc.y);
  float groove = smoothstep(0.35, 0.95, bands) * sw;
  float crest = smoothstep(0.25, 0.95, -bands) * sw;
  col *= 1.0 - groove * 0.34;
  col += vec3(0.045, 0.045, 0.05) * crest;
  h += crest * 0.07 - groove * 0.08;
  // pale ash dust, speckled
  float an = fbm(w * 0.27 + warp * 1.5 + 77.0) + (dab - 0.5) * 0.2;
  float ash = clamp(smoothstep(0.66, 0.72, an) * (0.6 + grit * 0.55), 0.0, 1.0);
  col = mix(col, vec3(0.47, 0.47, 0.49) * (0.9 + grit * 0.2), ash * 0.65);
  h = mix(h, 0.5 + (grit - 0.5) * 0.04, ash * 0.6);
  // little pits with a pale rim
  vec3 pg = cells(w * 1.35 + 31.0);
  float pitOn = step(0.9, pg.z);
  float pit = pitOn * (1.0 - smoothstep(0.07, 0.13, pg.x));
  float pitRim = pitOn * smoothstep(0.1, 0.14, pg.x) * (1.0 - smoothstep(0.14, 0.2, pg.x));
  col = mix(col, vec3(0.06, 0.055, 0.07), pit * 0.85);
  col += vec3(0.05) * pitRim;
  h += pitRim * 0.06 - pit * 0.16;
  // pebbles
  vec3 eg = cells(w * 4.5);
  float pebble = step(0.88, eg.z) * (1.0 - smoothstep(0.1, 0.18, eg.x));
  col = mix(col, gk_fels(0.1 + eg.z * 0.2) * (1.0 + (0.12 - eg.x) * 1.5), pebble * 0.9);
  h += pebble * 0.1;
  // hot zones: the stone warms, thin cracks glow (they breathe at run time, see leben)
  float hz = smoothstep(0.66, 0.78, fbm(w * 0.07 + 140.0));
  vec3 hc = cells(w * 0.85 + warp * 0.5 + 60.0);
  float near = 1.0 - smoothstep(0.03, 0.26, hc.y);
  col = mix(col, col * vec3(1.2, 0.84, 0.78) + vec3(0.03, 0.0, 0.0), hz * near * 0.55);
  float vein = (1.0 - smoothstep(0.012, 0.045, hc.y + (grit - 0.5) * 0.02)) * hz;
  col = mix(col, mix(vec3(0.9, 0.3, 0.07), vec3(1.0, 0.66, 0.2), vein * vein), vein);
  h -= vein * 0.12;
}`;

const LEBEN = /* glsl */ `
vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild) {
  // what is painted orange glows: the hot cracks, the ember line on the pond's shore, the lava bed; it breathes slowly, flickers a little
  float hot = smoothstep(0.14, 0.45, albedo.r - albedo.b * 1.1);
  float br = 0.6 + 0.4 * sin(uTime * 1.4 + vnoise(w * 0.35) * 9.0);
  float fl = vnoise(w * 2.2 + vec2(uTime * 0.45, -uTime * 0.3));
  vec3 g = mix(vec3(1.0, 0.32, 0.06), vec3(1.0, 0.76, 0.3), fl * hot) * hot * (br * 0.75 + fl * 0.45);
  // a few embers twinkling on the stone
  vec2 cg = floor(w * 3.0);
  float hs = hash21(cg + 17.0);
  vec2 f = fract(w * 3.0) - 0.5 - (hash22(cg) - 0.5) * 0.6;
  float tw = max(0.0, sin(uTime * (1.1 + hs * 1.7) + hs * 50.0));
  float ember = step(0.985, hs) * (1.0 - smoothstep(0.0, 0.06, length(f))) * tw * tw * tw;
  return c + (g * 1.1 + vec3(1.0, 0.5, 0.15) * ember * 0.9) * wild;
}`;

// ================================================================ the things' material: lit like everything else, veins and pores per pixel
const STEIN_VS = /* glsl */ `
attribute vec3 color;
attribute vec3 aProp;
uniform float uTime;
uniform float uSway;
varying vec3 vColor, vN, vW, vProp;
void main() {
  vec4 p = vec4(position, 1.0);
  vec4 w = modelMatrix * p;
  float s = aProp.z * uSway;
  w.x += s * (sin(uTime * 1.5 + w.x * 0.9 + w.z * 0.7) * 0.11 + sin(uTime * 3.1 + w.z * 1.9) * 0.025);
  w.z += s * cos(uTime * 1.2 + w.x * 0.6 - w.z * 0.8) * 0.08;
  w.y += s * sin(uTime * 1.9 + w.x + w.z) * 0.03;
  vColor = color; vProp = aProp; vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const STEIN_FS = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
${NOISE_GLSL}
uniform vec4 uFlash;
uniform float uGlow, uAlpha;
uniform vec3 uTint;
varying vec3 vColor, vN, vW, vProp;
float gk_hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float gk_noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(gk_hash3(i), gk_hash3(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(gk_hash3(i + vec3(0.0, 1.0, 0.0)), gk_hash3(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(gk_hash3(i + vec3(0.0, 0.0, 1.0)), gk_hash3(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(gk_hash3(i + vec3(0.0, 1.0, 1.0)), gk_hash3(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
// Voronoi in a plane: x = distance to the cell's point, y = distance to its border, z = the cell's number
vec3 gk_cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 r = o + 0.1 + hash22(i + o) * 0.8 - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = hash21(i + o + 5.7); } else if (d < d2) { d2 = d; }
    }
  }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float ao = mix(0.62, 1.0, smoothstep(-0.15, 0.85, vW.y));
  vec3 albedo = vColor * uTint;
  float g = vProp.y;
  vec3 hot = vec3(0.0);
  if (g > 1.5) {
    // 2…3: glowing veins of that strength; 4…5: pores as well
    float porous = step(3.5, g);
    float crack = clamp(g - 2.0 - porous * 2.0, 0.0, 1.0);
    // the pattern lies in the plane the surface faces most (sides of a column: upright, its top: flat)
    vec3 an = abs(N);
    vec2 pp = an.y > max(an.x, an.z) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
    if (porous > 0.5) {
      // round pores of many sizes, a pale lip round each
      vec3 pc = gk_cells(pp * 7.0 + 4.0);
      float rr = 0.12 + pc.z * 0.22;
      float on = step(0.35, pc.z);
      float pore = on * (1.0 - smoothstep(rr * 0.8, rr, pc.x));
      float lip = on * smoothstep(rr * 0.9, rr * 1.05, pc.x) * (1.0 - smoothstep(rr * 1.05, rr * 1.5, pc.x));
      albedo = mix(albedo * (1.0 + lip * 0.45), albedo * 0.2, pore);
      // deep in a few pores the ember still glows
      hot += vec3(1.0, 0.4, 0.08) * pore * (1.0 - smoothstep(0.0, rr * 0.7, pc.x)) * step(0.8, pc.z) * crack * 1.4;
    }
    // glowing cracks: the borders of big cells, wobbly, only where a slow noise lets them through
    vec2 wob = vec2(gk_noise3(vW * 3.1), gk_noise3(vW * 3.1 + 11.0)) - 0.5;
    vec3 cc = gk_cells(pp * 1.9 + wob * 0.5 + 9.0);
    float gate = smoothstep(0.72 - crack * 0.55, 0.85 - crack * 0.55, gk_noise3(vW * 0.9 + 7.0));
    float ridge = cc.y + (1.0 - gate) * 0.5;
    float lw = 0.018 + crack * 0.03;
    float line = (1.0 - smoothstep(lw * 0.35, lw, ridge)) * smoothstep(0.02, 0.2, crack);
    float halo = (1.0 - smoothstep(lw, lw * 4.0, ridge)) * crack;
    float breathe = 0.55 + 0.45 * sin(uTime * 1.35 + gk_noise3(vW * 0.5 + 2.0) * 12.0);
    albedo = mix(albedo, albedo * vec3(1.3, 0.8, 0.7) + vec3(0.07, 0.015, 0.0), halo * 0.35);
    hot += mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.84, 0.38), line * line) * line * (0.6 + breathe * 0.8);
    hot += vec3(0.9, 0.25, 0.05) * halo * 0.14 * breathe;
    g = 0.0;
  }
  vec3 c = shade(albedo, N, V, vProp.x, ao);
  float pulse = 0.82 + 0.18 * sin(uTime * 2.4 + vW.x * 1.7 + vW.z * 1.3);
  c = mix(c, albedo * (0.92 + 0.4 * pulse * uGlow) + pow(max(dot(N, V), 0.0), 4.0) * 0.1, clamp(g, 0.0, 1.0));
  c += hot;
  c = mix(c, uFlash.rgb, uFlash.a);
  gl_FragColor = vec4(c, uAlpha);
}`;

/** the lit material of the things (the same uniforms as src/gfx/materials.ts litMaterial), with veins and pores */
function steinMaterial() {
  const uniforms = {
    ...SHARED,
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uSway: { value: 1 },
    uGlow: { value: 1 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uAlpha: { value: 1 },
  };
  return new THREE.ShaderMaterial({ uniforms, vertexShader: STEIN_VS, fragmentShader: STEIN_FS, side: THREE.DoubleSide });
}

// ================================================================ molten lava: ribbons (streams, falls) and pools (the lake, a basin)
const LAVA_VS = /* glsl */ `
attribute vec2 aFlow;
attribute float aArt;
uniform float uTime;
varying vec2 vUv, vFlow;
varying float vArt;
varying vec3 vW;
void main() {
  vUv = uv; vFlow = aFlow; vArt = aArt;
  vec4 w = modelMatrix * vec4(position, 1.0);
  // a pool heaves a little
  w.y += sin(uTime * 1.3 + w.x * 1.7 + w.z * 1.1) * 0.012 * aArt;
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const LAVA_FS = /* glsl */ `
precision highp float;
uniform float uTime;
varying vec2 vUv, vFlow;
varying float vArt;
varying vec3 vW;
${NOISE_GLSL}
// drifting plates of crust: x = distance to the plate's edge, y = the plate's number
vec2 gk_plates(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 r = o + 0.15 + hash22(i + o) * 0.7 - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = hash21(i + o + 3.1); } else if (d < d2) { d2 = d; }
    }
  }
  return vec2(sqrt(d2) - sqrt(d1), id);
}
// deep red → orange → yellow → white-hot
vec3 gk_glut(float k) {
  vec3 a = vec3(0.74, 0.14, 0.04), b = vec3(1.0, 0.4, 0.06), c = vec3(1.0, 0.7, 0.16), d = vec3(1.0, 0.93, 0.62);
  k = clamp(k, 0.0, 1.0);
  return k < 0.4 ? mix(a, b, k / 0.4) : k < 0.75 ? mix(b, c, (k - 0.4) / 0.35) : mix(c, d, (k - 0.75) / 0.25);
}
void main() {
  float heat = 0.0, crust = 0.0, edge = 1.0;
  if (vArt < 0.5) {
    // a ribbon: x across (0–1), vFlow.x metres along, vFlow.y how steep it runs here (0 flat, 1 straight down)
    float steep = vFlow.y;
    float x = vUv.x;
    float f = vFlow.x - uTime * (0.3 + steep * 1.5);
    float s1 = vnoise(vec2(x * 5.0, f * 1.4));
    float s2 = vnoise(vec2(x * 13.0 + 3.0, f * 3.2));
    float mid = 1.0 - abs(x - 0.5) * 2.0;
    heat = 0.3 + mid * 0.45 + (s1 - 0.5) * 0.55 + (s2 - 0.5) * 0.3 + steep * 0.22;
    vec2 pl = gk_plates(vec2(x * 2.6, f * 1.1));
    crust = smoothstep(0.1, 0.22, pl.x) * step(0.7, pl.y) * (1.0 - steep) * (1.0 - mid * 0.8);
    edge = smoothstep(0.0, 0.3, mid + (s2 - 0.5) * 0.15);
  } else {
    // a pool turning slowly round its middle: vFlow = metres from the middle, vUv.x = 0 middle … 1 rim
    vec2 p = vFlow;
    float r = length(p);
    float a = atan(p.y, p.x) + uTime * 0.05 / (0.4 + r * 0.3);
    vec2 q = vec2(cos(a), sin(a)) * r;
    float rim = vUv.x;
    float s1 = fbm(q * 0.9 + vec2(uTime * 0.08, -uTime * 0.05));
    float s2 = vnoise(q * 3.0 - uTime * 0.2);
    // darker flow lines swirling through the bright melt
    float lines = sin(dot(q, vec2(0.6, 0.4)) * 5.0 + s1 * 9.0 + uTime * 0.3);
    heat = 0.95 - rim * 0.42 + (s1 - 0.5) * 0.6 + (s2 - 0.5) * 0.2 - smoothstep(0.55, 1.0, lines) * 0.28;
    vec2 pl = gk_plates(q * 1.1 + 7.0);
    crust = smoothstep(0.06, 0.18, pl.x) * step(0.8 - rim * 0.25, pl.y) * smoothstep(0.5, 0.92, rim);
    edge = smoothstep(1.0, 0.86, rim + (s2 - 0.5) * 0.1);
  }
  float breathe = 0.86 + 0.14 * sin(uTime * 1.7 + vW.x * 0.9 + vW.z * 0.7);
  vec3 c = gk_glut(heat) * breathe;
  // cooled skins: dark red-brown with a hot seam round them
  c = mix(c, vec3(0.3, 0.09, 0.07) + c * 0.15, crust * 0.85);
  // the banks: cooler, darker
  c = mix(vec3(0.34, 0.09, 0.06), c, edge);
  gl_FragColor = vec4(c, 1.0);
}`;

/** collects lava ribbons and pools into one mesh */
class LavaGeo {
  pos: number[] = []; uv: number[] = []; flow: number[] = []; art: number[] = []; idx: number[] = [];
  get empty() { return !this.pos.length; }
  /** a flowing ribbon along `pts` (top to bottom), `breite(t)` metres wide; `drape`: every corner lies on the ground (a stream) */
  ribbon(pts: THREE.Vector3[], breite: (t: number) => number, drape: boolean) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const len = curve.getLength(), segs = Math.max(8, Math.round(len * 5)), across = 6;
    const base = this.pos.length / 3, P = new V3(), T = new V3(), side = new V3(), nrm = new V3();
    const dirAll = pts[pts.length - 1].clone().sub(pts[0]).setY(0).normalize();
    let prevY = 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPointAt(t, P); curve.getTangentAt(t, T);
      side.crossVectors(T, UP);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      nrm.crossVectors(side, T).normalize();
      if (nrm.y + nrm.dot(dirAll) < 0) nrm.negate();
      const w = breite(t);
      const cy = drape ? groundHeight(P.x, P.z) : P.y;
      const steep = drape ? (i === 0 ? 0 : Math.max(0, Math.min(1, ((prevY - cy) * segs) / len * 0.9))) : Math.max(0, Math.min(1, -T.y));
      prevY = cy;
      for (let j = 0; j <= across; j++) {
        const k = j / across - 0.5;
        const x = P.x + side.x * w * k, z = P.z + side.z * w * k;
        if (drape) this.pos.push(x, groundHeight(x, z) + 0.07, z);
        else {
          const bulge = Math.cos(k * Math.PI) * w * 0.1;
          this.pos.push(x + nrm.x * bulge, P.y + side.y * w * k + nrm.y * bulge, z + nrm.z * bulge);
        }
        this.uv.push(j / across, t);
        this.flow.push(t * len, steep);
        this.art.push(0);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < across; j++) {
      const a = base + i * (across + 1) + j, c = a + across + 1;
      this.idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  /** a pool round x, z: radius at an angle `rad(a)`; at height `y`, or lying on the ground when `y` is null */
  pool(x: number, z: number, rad: (a: number) => number, y: number | null, rings = 6, sides = 40) {
    const base = this.pos.length / 3;
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * TAU, k = i / rings, rr = rad(a) * k;
      const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
      this.pos.push(px, y ?? groundHeight(px, pz) + 0.07, pz);
      this.uv.push(k, j / sides);
      this.flow.push(px - x, pz - z);
      this.art.push(1);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = base + i * (sides + 1) + j, b = a + sides + 1;
      this.idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  mesh(name: string, mat: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(this.flow, 2));
    g.setAttribute('aArt', new THREE.Float32BufferAttribute(this.art, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.matrixAutoUpdate = false;
    return m;
  }
}
const lavaMaterial = () => new THREE.ShaderMaterial({ uniforms: { uTime: SHARED.uTime }, vertexShader: LAVA_VS, fragmentShader: LAVA_FS, side: THREE.DoubleSide });

// ================================================================ rising embers (the glowing seeds the lotus, pools and falls give off)
const FUNKEN_VS = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iSeed;
uniform float uTime;
varying vec2 vUv;
varying float vA, vT;
void main() {
  // iSeed: phase, size, how high it rises, how fast
  float t = fract(uTime * iSeed.w + iSeed.x);
  float ph = iSeed.x * 37.0;
  vec3 p = iPos + vec3(sin(t * 5.0 + ph) * 0.18 * (1.0 + t), t * iSeed.z, cos(t * 4.3 + ph * 1.3) * 0.18 * (1.0 + t));
  vA = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.55, 1.0, t));
  vT = t;
  vUv = position.xy;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * iSeed.y * (1.0 - t * 0.5);
  gl_Position = projectionMatrix * mv;
}`;
const FUNKEN_FS = /* glsl */ `
precision highp float;
uniform float uTime, uPower;
varying vec2 vUv;
varying float vA, vT;
void main() {
  float r2 = dot(vUv, vUv);
  float a = (exp(-r2 * 7.0) + exp(-r2 * 2.2) * 0.2) * (1.0 - smoothstep(0.7, 1.0, r2));
  vec3 c = mix(vec3(1.0, 0.92, 0.55), vec3(1.0, 0.36, 0.08), vT);
  float tw = 0.75 + 0.25 * sin(uTime * 13.0 + vT * 40.0);
  gl_FragColor = vec4(c * a * vA * tw * uPower, 1.0);
}`;
interface Funke { x: number; y: number; z: number; n: number; weit: number; hoch: number; groesse: number }
function funken(list: Funke[]): THREE.Mesh {
  const q = rng(707);
  const pos: number[] = [], seed: number[] = [];
  for (const f of list) for (let i = 0; i < f.n; i++) {
    const a = q() * TAU, d = Math.sqrt(q()) * f.weit;
    pos.push(f.x + Math.cos(a) * d, f.y, f.z + Math.sin(a) * d);
    seed.push(q(), f.groesse * (0.6 + q() * 0.8), f.hoch * (0.6 + q() * 0.7), 0.12 + q() * 0.16);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
  geo.instanceCount = pos.length / 3;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uPower: { value: 1.1 } },
    vertexShader: FUNKEN_VS, fragmentShader: FUNKEN_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = 'glutsamen';
  return mesh;
}

// ================================================================ shapes (templates, only copied into the builders, never drawn themselves)
/** a hexagonal basalt column: corners radius 1, from y 0 to 1, flat sides, the top edge bevelled (`bevel` high) */
function hexGeo(bevel: number) {
  const pos: number[] = [], nor: number[] = [];
  const C = (i: number, rr: number, y: number) => new V3(Math.cos((i / 6) * TAU) * rr, y, Math.sin((i / 6) * TAU) * rr);
  const mid = new V3(0, 0.5, 0), e1 = new V3(), e2 = new V3(), n = new V3(), ctr = new V3();
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
    ctr.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(mid);
    const list = n.dot(ctr) < 0 ? [a, c, b] : [a, b, c];
    if (n.dot(ctr) < 0) n.negate();
    for (const p of list) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); }
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { tri(a, b, c); tri(a, c, d); };
  const top = new V3(0, 1, 0);
  for (let i = 0; i < 6; i++) {
    quad(C(i, 1, 0), C(i + 1, 1, 0), C(i + 1, 1, 1 - bevel), C(i, 1, 1 - bevel));
    quad(C(i, 1, 1 - bevel), C(i + 1, 1, 1 - bevel), C(i + 1, 0.84, 1), C(i, 0.84, 1));
    tri(top, C(i, 0.84, 1), C(i + 1, 0.84, 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
/** a petal along +x (0 … 1), across z (−0.5 … 0.5 at its widest), its sides cupped up (+y), the tip curling up a little */
function petalGeo(along: number, across: number) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    const x = i / along, w = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + x * 0.94)), 0.75) * 0.5;
    for (let j = 0; j <= across; j++) {
      const k = (j / across) * 2 - 1;
      pos.push(x, k * k * w * 0.9 + x * x * 0.18, k * w);
    }
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
    const a = i * (across + 1) + j, b = a + across + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a leaf blade along +x (0 … 1), across z, the middle rib a little raised */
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

// ================================================================ the things
function gegenstaende() {
  const s = streuen();
  const { r, between, into, glows } = s;
  const embers: Funke[] = [];
  const bubbles: { x: number; y: number; z: number; r: number }[] = [];
  const HEX = [hexGeo(0.14), hexGeo(0.07), hexGeo(0.035)];
  const PETAL = petalGeo(6, 4), PETAL_S = petalGeo(4, 2), BLADE = bladeGeo(5, 0.85), BLADE_S = bladeGeo(3, 0.8);
  const TUBE = new THREE.CylinderGeometry(1, 1.12, 1, 10, 2, true).translate(0, 0.5, 0);
  const DISC = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
  const HOLLOW = new THREE.RingGeometry(0.001, 1, 18, 6);
  const rocks = [rockGeo(1), rockGeo(2), rockGeo(3, 2, 0.4), rockGeo(4), rockGeo(5, 2)];
  const rocksLo = [rockGeo(1, 1), rockGeo(2, 1), rockGeo(3, 1, 0.4), rockGeo(6, 1)];
  const pebbleG = rockGeo(8, 0, 0.25);
  const templates = [...HEX, PETAL, PETAL_S, BLADE, BLADE_S, TUBE, DISC, HOLLOW, ...rocks, ...rocksLo, pebbleG];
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
  const fleck = (p: THREE.Vector3, k: number) => (noise3(p.x * k, p.y * k, p.z * k) - 0.5);

  // ---------------------------------------------------------------- basalt columns
  /** one column at x, z with corner radius `rad`, its top at world height `top`; corners turned by `turn`; `crack` how much its veins glow */
  function column(b: Builder, x: number, z: number, rad: number, top: number, turn: number, crack: number, q: () => number = r) {
    const y0 = groundHeight(x, z) - 0.3, H = Math.max(0.12, top - y0);
    const g = H < 0.8 ? HEX[0] : H < 1.8 ? HEX[1] : HEX[2];
    const tone = q(), tx = (q() - 0.5) * 0.07, tz = (q() - 0.5) * 0.07;
    b.add(g, at(x, y0, z, tx, -turn, tz, rad, H, rad), (p, n) => {
      if (n.y > 0.9) return mixCol('#2a2731', '#46424f', 0.35 + tone * 0.4 + fleck(p, 3) * 0.5);
      if (n.y > 0.2) return mixCol('#4a4654', '#6c6778', 0.4 + tone * 0.4);
      return mixCol('#17151c', '#45414f', 0.15 + p.y * 0.62 + tone * 0.2 + n.x * 0.06 - n.z * 0.05);
    }, 0.22, ADERN(crack));
  }
  /** a cluster of columns packed like a honeycomb round x, z: the middle one `tall` high, the others lower */
  function columns(x: number, z: number, rad: number, tall: number, n: number, crack: number, q: () => number = r) {
    const b = into(x, z), turn = q() * TAU, g = groundHeight(x, z);
    column(b, x, z, rad, g + tall, turn, crack, q);
    const first = Math.floor(q() * 6), stride = q() < 0.5 ? 1 : 5;
    for (let i = 0; i < Math.min(6, n - 1); i++) {
      const a = turn + (((first + i * stride) % 6) / 6) * TAU + Math.PI / 6, d = rad * 1.75;
      const cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
      column(b, cx, cz, rad * between(0.9, 1.0), groundHeight(cx, cz) + tall * between(0.35, 0.92), turn, crack, q);
    }
    // a second ring, low, for the big ones
    if (n > 7) for (let i = 0; i < n - 7; i++) {
      const a = turn + q() * TAU, d = rad * 3.4;
      const cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
      column(b, cx, cz, rad * between(0.8, 0.95), groundHeight(cx, cz) + tall * between(0.15, 0.45), turn + 0.3, crack, q);
    }
  }

  // ---------------------------------------------------------------- lava stones
  const stoneTone = (p: THREE.Vector3, n: THREE.Vector3, tone: number) =>
    mixCol('#18161c', '#4a4553', 0.3 + n.y * 0.35 + p.y * 0.12 + tone * 0.2 + fleck(p, 3) * 0.6);
  /** a porous lava boulder with glowing veins; `hollow`: a glowing hole on its side toward the eye */
  function boulder(x: number, z: number, sc: number, crack: number, hollow: boolean, q: () => number = r, fine = true) {
    const b = into(x, z), y = groundHeight(x, z);
    const set = fine ? rocks : rocksLo;
    const g = set[Math.floor(q() * set.length)];
    const sy = 0.66 + q() * 0.22, sz = 0.82 + q() * 0.22, turn = q() * TAU, tone = q();
    const M = at(x, y + sc * 0.22, z, (q() - 0.5) * 0.25, turn, (q() - 0.5) * 0.25, sc, sc * sy, sc * sz);
    b.add(g, M, (p, n) => stoneTone(p, n, tone), 0.16, POREN(crack));
    if (!hollow) return;
    // the hollow: on the stone's skin where it faces the eye (and a little to the side), a hole that glows from inside
    // the skin point seen from the stone's middle in the wanted direction
    const want = v(Math.cos(1.2 + q() * 0.8) * 0.7, 0.3, 1).normalize();
    const pa = g.getAttribute('position'), na = g.getAttribute('normal');
    const NM = new THREE.Matrix3().getNormalMatrix(M);
    const C = new V3(x, y + sc * 0.22, z), P = new V3(), N = new V3(), bestP = new V3(), bestN = new V3(), D = new V3();
    let best = -Infinity;
    for (let i = 0; i < pa.count; i++) {
      P.fromBufferAttribute(pa, i).applyMatrix4(M);
      const k = D.subVectors(P, C).normalize().dot(want);
      if (k > best) { best = k; bestP.copy(P); bestN.copy(N.fromBufferAttribute(na, i).applyMatrix3(NM).normalize()); }
    }
    const hr = sc * 0.3, side = new V3().crossVectors(bestN, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    // the circle and the lip lie in their x/y plane: x along `side`, y so that their face (z) looks along the normal
    const upv = new V3().crossVectors(bestN, side);
    const Mh = place(bestP.clone().addScaledVector(bestN, sc * 0.06), side, upv, hr, hr * 0.8, 1);
    b.add(HOLLOW, Mh, (p) => {
      const d = Math.hypot(p.x, p.y);
      return d > 0.82 ? mixCol('#3a1a14', '#1a1214', (d - 0.82) / 0.18) : mixCol('#fff0a0', '#e0400e', Math.pow(d / 0.82, 1.4));
    }, 0.1, (p) => (Math.hypot(p.x, p.y) > 0.82 ? 0 : 1 - Math.hypot(p.x, p.y) * 0.3));
    // a thick lip of the same porous stone round the hole, so it sits in the stone
    b.add(torus, place(bestP.clone().addScaledVector(bestN, sc * 0.05), side, upv, hr * 1.02, hr * 0.84, hr * 1.1), (p, n) => stoneTone(p, n, tone), 0.16, POREN(crack));
    const out = bestP.clone().addScaledVector(bestN, hr * 0.7);
    glow(out.x, out.y, out.z, sc * 0.75, '#ff8a2a', sc * 1.3);
    embers.push({ x: out.x, y: out.y, z: out.z, n: 2, weit: hr * 0.5, hoch: 1.4, groesse: 0.04 });
  }
  function pebble(x: number, z: number, sc: number) {
    const b = into(x, z), y = groundHeight(x, z), tone = r();
    b.add(pebbleG, at(x, y + sc * 0.2, z, 0, r() * TAU, 0, sc, sc * between(0.5, 0.75), sc * between(0.8, 1.05)), (p, n) => stoneTone(p, n, tone), 0.15, POREN(0));
  }

  // ---------------------------------------------------------------- the glowing lotus, its buds, its tendrils
  /** a charred petal: dark, lighter toward the tip, its rim warm where the heat shows through */
  const darkPetal = (p: THREE.Vector3) => {
    const w = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + p.x * 0.94)), 0.75) * 0.5;
    const rim = w > 0.01 ? Math.max(0, Math.abs(p.z) / w - 0.72) / 0.28 : 1;
    const c = mixCol('#19161b', '#433840', 0.1 + p.x * 0.6 + fleck(p, 6) * 0.4);
    return rim > 0 ? c.lerp(col('#9a4020'), Math.min(1, rim) * 0.75) : c;
  };
  /** a lotus of size S at x, z; `open` 0 (a bud) … 1 (wide open); `seed`: a porous ember seed hovers above it */
  function lotus(b: Builder, x: number, z: number, S: number, open: number, seed: boolean, q: () => number = r) {
    const y = groundHeight(x, z), turn = q() * TAU;
    const rings = [
      { n: 7, len: 0.9, tilt: 0.38, wide: 0.88, kind: 0 },
      { n: 7, len: 0.82, tilt: 0.78, wide: 0.86, kind: 1 },
      { n: 6, len: 0.68, tilt: 1.06, wide: 0.82, kind: 2 },
      { n: 5, len: 0.52, tilt: 1.26, wide: 0.78, kind: 3 },
    ];
    rings.forEach((rg, ri) => {
      for (let i = 0; i < rg.n; i++) {
        const a = turn + ((i + ri * 0.5) / rg.n) * TAU + (q() - 0.5) * 0.16;
        const tilt = 1.38 + (rg.tilt * (0.9 + q() * 0.2) - 1.38) * open;
        const ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
        const L = S * rg.len * (0.92 + q() * 0.16) * (0.75 + open * 0.25);
        const dd = S * 0.07 * (3 - ri);
        const m = place(v(x + ca * dd, y + 0.02 + ri * S * 0.05, z + sa * dd), v(ca * ct, st, sa * ct), v(-ca * st, ct, -sa * st), L, L * 0.85, L * rg.wide);
        if (rg.kind < 2) b.add(PETAL, m, darkPetal, 0.3, ADERN(rg.kind === 0 ? 0.55 : 0.75), 0.04);
        else if (rg.kind === 2) b.add(PETAL, m, (p) => mixCol('#7a2a14', '#ffb030', 0.1 + p.x * 0.9 - Math.abs(p.z) * 0.3), 0.45, (p) => 0.25 + p.x * 0.6, 0.06);
        else b.add(PETAL, m, (p) => mixCol('#ffb82e', '#fff2a6', p.x * 0.9 + 0.1), 0.5, 0.95, 0.06);
      }
    });
    // the hot heart
    b.add(ball(12, 8), at(x, y + S * 0.24, z, 0, 0, 0, S * 0.17, S * 0.15, S * 0.17), (p) => mixCol('#ffc040', '#fff8d0', p.y * 0.5 + 0.5), 0.6, 1);
    glow(x, y + S * 0.4, z, S * 0.95, '#ffc860', S * 1.5);
    embers.push({ x, y: y + S * 0.35, z, n: Math.round(4 + S * 4), weit: S * 0.22, hoch: S * 2.2, groesse: 0.05 * Math.max(0.8, S) });
    if (seed) {
      // a porous ember seed hovering above the heart, little glowing orbs round it
      const sy = y + S * (1.15 + q() * 0.25), sr = S * 0.16;
      b.add(rocksLo[Math.floor(q() * rocksLo.length)], at(x, sy, z, q(), q() * TAU, q(), sr, sr * 0.92, sr), (p, n) => stoneTone(p, n, 0.3), 0.2, POREN(0.9), 0.5);
      glow(x, sy, z, S * 0.45, '#ff9a3a', 0);
      for (let i = 0; i < 4; i++) {
        const a = q() * TAU, d = S * (0.3 + q() * 0.35), oy = sy + (q() - 0.4) * S * 0.6, orr = S * (0.025 + q() * 0.025);
        b.add(ball(6, 5), at(x + Math.cos(a) * d, oy, z + Math.sin(a) * d, 0, 0, 0, orr), '#ffd060', 0.5, 1, 0.9);
      }
    }
  }
  /** a closed bud: a dark core wrapped in charred petals, a hot slit at the top */
  function bud(b: Builder, x: number, z: number, H: number, q: () => number = r) {
    const y = groundHeight(x, z), turn = q() * TAU, lean = v((q() - 0.5) * 0.2, 1, (q() - 0.5) * 0.2);
    b.add(ball(12, 9), at(x, y + H * 0.42, z, lean.z, turn, -lean.x, H * 0.3, H * 0.44, H * 0.3), (p) => mixCol('#19161b', '#3a3038', p.y * 0.5 + 0.5 + fleck(p, 4) * 0.4), 0.25, ADERN(0.5));
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * TAU + (q() - 0.5) * 0.2, tilt = 1.2 + q() * 0.12;
      const ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
      const L = H * (0.82 + q() * 0.12);
      b.add(PETAL, place(v(x + ca * H * 0.04, y + 0.02, z + sa * H * 0.04), v(ca * ct + lean.x * 0.3, st, sa * ct + lean.z * 0.3), v(-ca * st, ct, -sa * st), L, L * 0.5, L * 0.7),
        darkPetal, 0.3, ADERN(0.8), 0.03);
    }
    b.add(ball(8, 6), at(x + lean.x * H * 0.8, y + H * 0.86, z + lean.z * H * 0.8, 0, 0, 0, H * 0.07), '#ffe070', 0.5, 1);
    glow(x + lean.x * H * 0.8, y + H * 0.9, z + lean.z * H * 0.8, H * 0.4, '#ffb048', 0);
  }
  /** a dark tendril rising from x, z and curling over at the top */
  function tendril(b: Builder, x: number, z: number, H: number, ang: number) {
    const y = groundHeight(x, z) - 0.03, d = v(Math.cos(ang), 0, Math.sin(ang));
    const R0 = H * 0.2, cv = H - R0;
    const P = (u: number, w: number) => v(x + d.x * u, y + w, z + d.z * u);
    const pts = [P(0, 0), P(H * 0.08, H * 0.3), P(H * 0.02, H * 0.6), P(0, cv - R0 * 0.2)];
    for (let i = 0; i <= 16; i++) {
      const th = Math.PI - (i / 16) * 1.4 * TAU, rr = R0 * Math.exp(-0.22 * (Math.PI - th));
      pts.push(P(R0 + Math.cos(th) * rr, cv + Math.sin(th) * rr));
    }
    const g = tube(pts, (t) => H * 0.032 * (1 - 0.65 * t), 28, 5);
    b.add(g, at(0, 0, 0), (p) => mixCol('#1e1a20', '#5a4038', (p.y - y) / H * 0.8 + fleck(p, 9) * 0.4), 0.3, 0, (p) => Math.max(0, (p.y - y) / H) * 0.25);
    g.dispose();
  }

  // ---------------------------------------------------------------- flowers, tubes, lichen, bushes
  /** a red flower head at `top` facing up (a little tilted) */
  function blossom(b: Builder, top: THREE.Vector3, sz: number, q: () => number) {
    const turn = q() * TAU, tilt = v((q() - 0.5) * 0.5, 1, (q() - 0.5) * 0.5).normalize();
    for (let k = 0; k < 5; k++) {
      const a = turn + (k / 5) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const dir = v(ca, 0.45, sa).addScaledVector(tilt, 0.3);
      b.add(PETAL_S, place(top, dir, v(-ca * 0.4, 1, -sa * 0.4).add(tilt), sz, sz * 0.55, sz * 0.95),
        (p) => mixCol('#b8242a', '#ff8a6c', 0.25 + p.x * 0.7), 0.45, 0.12, 0.35);
    }
    b.add(ball(6, 5), at(top.x, top.y + sz * 0.12, top.z, 0, 0, 0, sz * 0.22), '#ffd040', 0.5, 0.45, 0.35);
  }
  /** a clump of red flowers on dark stems with a few leaves */
  function redFlowers(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 2 + Math.floor(q() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.45 * sc, pz = z + (q() - 0.5) * 0.45 * sc, py = groundHeight(px, pz);
      const h = sc * (0.24 + q() * 0.3), lean = v((q() - 0.5) * 0.3, 1, (q() - 0.5) * 0.3);
      const top = v(px + lean.x * h, py + h, pz + lean.z * h);
      const st = tube([v(px, py - 0.02, pz), v(px + lean.x * h * 0.3, py + h * 0.55, pz + lean.z * h * 0.3), top], () => sc * 0.012, 5, 4);
      b.add(st, at(0, 0, 0), (p) => mixCol('#243a26', '#5a7a3e', (p.y - py) / h), 0.25, 0, (p) => Math.max(0, p.y - py) / h * 0.35);
      st.dispose();
      for (let k = 0; k < 2; k++) {
        const a = q() * TAU;
        b.add(BLADE_S, place(v(px, py + 0.01, pz), v(Math.cos(a), 0.35, Math.sin(a)), UP, sc * 0.2, sc * 0.16, sc * 0.09), (p) => mixCol('#203a2a', '#557a4a', p.x), 0.3, 0, 0.2);
      }
      blossom(b, top, sc * (0.1 + q() * 0.04), q);
    }
  }
  /** a crowd of yellow tubes (open at the top, dark inside) with yellow lichen at their feet */
  function tubes(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 3 + Math.floor(q() * 4);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.4 * sc, pz = z + (q() - 0.5) * 0.4 * sc, py = groundHeight(px, pz);
      const h = sc * (0.15 + q() * 0.32), rr = sc * (0.04 + q() * 0.034);
      const M = at(px, py - 0.03, pz, (q() - 0.5) * 0.35, 0, (q() - 0.5) * 0.35, rr, h + 0.03, rr);
      b.add(TUBE, M, (p) => mixCol('#b08414', '#f8e46c', 0.15 + p.y * 0.85), 0.45, 0.1, 0.1);
      b.add(DISC, M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.9, 0)).multiply(new THREE.Matrix4().makeScale(0.9, 1, 0.9)), '#5a3c10', 0.1);
    }
    lichen(b, x, z, sc * 0.8, q);
  }
  function lichen(b: Builder, x: number, z: number, sc: number, q: () => number = r) {
    const n = 3 + Math.floor(q() * 4);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.5 * sc, pz = z + (q() - 0.5) * 0.5 * sc, rr = sc * (0.04 + q() * 0.05);
      b.add(ball(7, 5), at(px, groundHeight(px, pz) + rr * 0.1, pz, 0, q() * TAU, 0, rr, rr * 0.55, rr), (p) => mixCol('#9a8a1c', '#ecdc58', 0.3 + p.y * 0.6 + fleck(p, 20) * 0.5), 0.2);
    }
  }
  /** a bush of dark leaves with red flowers on top */
  function bush(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z), n = 9 + Math.floor(q() * 5), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.4, tilt = 0.35 + q() * 0.6, L = sc * (0.45 + q() * 0.3);
      b.add(BLADE, place(v(x, y + 0.03, z), v(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)), UP, L, L * 0.6, L * 0.4),
        (p) => mixCol('#16261e', '#4a6a44', 0.15 + p.x * 0.6 + (Math.abs(p.z) < 0.01 ? 0.15 : 0)), 0.35, 0, (p) => p.x * 0.5);
    }
    const f = 3 + Math.floor(q() * 3);
    for (let i = 0; i < f; i++) {
      const a = q() * TAU, d = sc * (0.1 + q() * 0.25);
      blossom(b, v(x + Math.cos(a) * d, y + sc * (0.3 + q() * 0.2), z + Math.sin(a) * d), sc * (0.1 + q() * 0.04), q);
    }
  }

  // ================================================================ the lava streams beyond the edge (they run down the ridge into a pool)
  const lava = new LavaGeo(), fallGeo = new LavaGeo();
  const streams = [
    { pts: [[-HALF_X - 6, -7.6], [-HALF_X - 4.4, -5.4], [-HALF_X - 3.3, -3.8], [-HALF_X - 2.5, -2.6]], w: 1.25, pool: 1.25 },
    { pts: [[-9, -HALF_Z - 8], [-9.8, -HALF_Z - 5.6], [-8.4, -HALF_Z - 3.8], [-8.9, -HALF_Z - 2.5]], w: 1.15, pool: 1.15 },
    { pts: [[7.6, -HALF_Z - 8], [5.6, -HALF_Z - 5.8], [6.5, -HALF_Z - 3.9], [5.7, -HALF_Z - 2.5]], w: 1.45, pool: 1.4 },
    { pts: [[HALF_X + 6, 12.6], [HALF_X + 4.4, 10.4], [HALF_X + 3.1, 9.4], [HALF_X + 2.5, 8.0]], w: 1.2, pool: 1.2 },
  ].map((st) => {
    const pts = st.pts.map(([x, z]) => v(x, 0, z));
    const line = new THREE.CatmullRomCurve3(pts).getSpacedPoints(40);
    return { ...st, line, end: pts[pts.length - 1] };
  });
  /** how far x, z is from the nearest stream's bank (negative: in it) */
  const fromStream = (x: number, z: number) => Math.min(...streams.map((st) => Math.min(
    Math.hypot(x - st.end.x, z - st.end.z) - st.pool * 1.1,
    ...st.line.map((p) => Math.hypot(x - p.x, z - p.z) - st.w / 2),
  )));
  for (const st of streams) {
    const q = rng(Math.round(st.end.x * 13 + st.end.z * 7) + 300);
    lava.ribbon(st.line.filter((_, i) => i % 4 === 0 || i === st.line.length - 1), (t) => st.w * (0.8 + t * 0.25), true);
    lava.pool(st.end.x, st.end.z, (a) => st.pool * (1 + 0.12 * Math.sin(a * 3 + st.w * 5) + 0.06 * Math.sin(a * 5)), null);
    // stepping plates along both banks, a wreath round the pool
    for (let i = 2; i < st.line.length - 2; i += 2) {
      const p = st.line[i], n = st.line[i + 1], dx = n.x - p.x, dz = n.z - p.z, l = Math.hypot(dx, dz) || 1;
      const side = (i / 2) % 2 === 0 ? 1 : -1, off = st.w / 2 + between(0.25, 0.45);
      const x = p.x - (dz / l) * side * off, z = p.z + (dx / l) * side * off;
      column(into(x, z), x, z, between(0.22, 0.36), groundHeight(x, z) + between(0.08, 0.24), q() * TAU, 0.6, q);
      if (i % 6 === 0) glow(p.x, groundHeight(p.x, p.z) + 0.35, p.z, 0.9, '#ff7a24', 1.8);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + q() * 0.3, d = st.pool * (1.15 + q() * 0.25);
      const x = st.end.x + Math.cos(a) * d, z = st.end.z + Math.sin(a) * d;
      column(into(x, z), x, z, between(0.24, 0.4), groundHeight(x, z) + between(0.1, 0.35), q() * TAU, 0.6, q);
    }
    glow(st.end.x, groundHeight(st.end.x, st.end.z) + 0.4, st.end.z, st.pool * 1.2, '#ff8a2a', st.pool * 2.4);
    embers.push({ x: st.end.x, y: groundHeight(st.end.x, st.end.z) + 0.1, z: st.end.z, n: 6, weit: st.pool * 0.8, hoch: 2.2, groesse: 0.05 });
  }

  // ================================================================ the level's own places
  SPORE_PLANTS.forEach((p) => {
    // a big glowing lotus with its seed, buds and tendrils round it, red flowers and tubes at its feet
    const q = rng(p.seed * 13 + 7), b = into(p.x, p.z);
    const S = p.r * 1.05;
    lotus(b, p.x, p.z, S, 1, true, q);
    const face = Math.atan2(LANDING.z - p.z, LANDING.x - p.x);
    for (let i = 0; i < 2; i++) {
      const a = face + Math.PI + (i === 0 ? 0.9 : -1.0) + (q() - 0.5) * 0.3, d = S * 0.8;
      bud(b, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, S * (0.45 + q() * 0.2), q);
    }
    for (let i = 0; i < 3; i++) {
      const a = face + Math.PI + (i - 1) * 1.1 + (q() - 0.5) * 0.4, d = S * 0.62;
      tendril(b, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, S * (0.8 + q() * 0.5), a + (q() - 0.5) * 0.8);
    }
    redFlowers(p.x + Math.cos(face + 0.5) * S * 1.0, p.z + Math.sin(face + 0.5) * S * 1.0, 1, q);
    tubes(p.x + Math.cos(face - 0.6) * S * 0.95, p.z + Math.sin(face - 0.6) * S * 0.95, 1, q);
  });
  STALKS.forEach(([x, z, sc]) => {
    const q = rng(Math.round(x * 31 + z * 17) + 101), b = into(x, z), ang = q() * TAU;
    bud(b, x, z, sc * (0.62 + q() * 0.15), q);
    lotus(b, x + Math.cos(ang) * 0.22 * sc, z + Math.sin(ang) * 0.22 * sc, sc * 0.42, 0.55, false, q);
    tendril(b, x + Math.cos(ang + 2.2) * 0.2 * sc, z + Math.sin(ang + 2.2) * 0.2 * sc, sc * 0.7, ang + 2.4);
  });
  BOULDERS.forEach(([x, z, sc], i) => {
    boulder(x, z, sc, 0.75, i % 2 === 0 || sc > 0.8);
    const a = r() * TAU;
    if (i % 3 === 0) tubes(x + Math.cos(a) * sc * 1.05, z + Math.sin(a) * sc * 1.05, 0.8);
    else for (let k = 0; k < 3; k++) { const b2 = a + k * 0.7; pebble(x + Math.cos(b2) * sc * 1.1, z + Math.sin(b2) * sc * 1.1, between(0.06, 0.13)); }
  });
  DEKO.forEach((d) => {
    const q = rng(d.seed * 7 + 5);
    if (d.art === 'blume') { redFlowers(d.x, d.z, 1.1, q); tubes(d.x + 0.35, d.z + 0.25, 0.85, q); }
    else bush(d.x, d.z, 1.0, q);
  });

  // ================================================================ strewn in the field
  s.scatter(26, 0.3, (x, z) => redFlowers(x, z, between(1.05, 1.5)));
  s.scatter(22, 0.3, (x, z) => tubes(x, z, between(1.0, 1.45)));
  s.scatter(16, 0.2, (x, z) => lichen(into(x, z), x, z, between(0.8, 1.3)));
  s.scatter(16, 0.5, (x, z) => boulder(x, z, between(0.16, 0.36), 0.45, false, r, false), false);
  s.scatter(10, 0.5, (x, z) => columns(x, z, between(0.18, 0.26), between(0.25, 0.6), 1 + Math.floor(r() * 3), 0.35), false);
  s.scatter(6, 0.5, (x, z) => bud(into(x, z), x, z, between(0.35, 0.55)));
  s.scatter(90, 0, (x, z) => pebble(x, z, between(0.05, 0.12)), false);

  // ================================================================ the pond: a lake of lava, basalt plates round it, a lava fall out of a column basin
  // where the lava fall pours in (the far shore, away from what stands on the level) the shore stays free
  const fallA = HAS_POND ? fallAngle() : 0;
  s.pondRing(26, (x, z, a, i) => {
    if (HAS_POND && Math.abs(Math.atan2(Math.sin(a - fallA), Math.cos(a - fallA))) < 0.42) return;
    column(into(x, z), x, z, between(0.28, 0.46), groundHeight(x, z) + between(0.06, 0.3), a + between(-0.2, 0.2), 0.5);
    const ox = Math.cos(a), oz = Math.sin(a);
    if (i % 4 === 1) redFlowers(x + ox * 0.6, z + oz * 0.6, between(0.8, 1.0));
    else if (i % 5 === 3) tubes(x + ox * 0.55, z + oz * 0.55, 0.8);
  });
  const extra: THREE.Object3D[] = [];
  if (HAS_POND) {
    lava.pool(POND.x, POND.z, (a) => pondRadius(a) * 1.03, -0.15, 8, 56);
    const fallAt = basin(fallA);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.6, rr = pondRadius(a) * 0.5;
      glow(POND.x + Math.cos(a) * rr, 0.3, POND.z + Math.sin(a) * rr, 1.5, '#ff8a2a', 2.6);
    }
    embers.push({ x: POND.x, y: -0.1, z: POND.z, n: 18, weit: POND.r * 0.85, hoch: 2.6, groesse: 0.055 });
    // a few lava bubbles, away from where the lava falls in
    for (let i = 0, tries = 0; i < 5 && tries < 40; tries++) {
      const a = r() * TAU, rr = pondRadius(a) * between(0.15, 0.75);
      const x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
      if (Math.hypot(x - fallAt.x, z - fallAt.z) < 1.2) continue;
      const br = between(0.05, 0.13);
      bubbles.push({ x, y: -0.15 + br * 0.35, z, r: br });
      i++;
    }
  }

  /** the far side of the pond (away from the eye) with the most room, turned a little toward the nearer side of the field */
  function fallAngle() {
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
    return best;
  }
  /** a basin of basalt columns at the pond's far shore (angle `best`); lava pours over its lip into the pond */
  function basin(best: number) {
    const centre = v(POND.x, 0, POND.z);
    const q = rng(4243);
    const d = v(Math.cos(best), 0, Math.sin(best)), t = v(-d.z, 0, d.x), rim = pondRadius(best);
    const M = centre.clone().addScaledVector(d, rim * 0.88);
    const at2 = (k: number, side: number) => M.clone().addScaledVector(d, k).addScaledVector(t, side);
    const B = at2(1.35, 0), Y = 1.05, turn = best;
    const b = into(B.x, B.z);
    // a solid core under the pool, a ring of columns round it (taller behind), a gap toward the pond with a lower lip
    column(b, B.x, B.z, 0.82, Y - 0.06, turn, 0.3, q);
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * TAU;
      const off = Math.abs(((ang - Math.PI + TAU * 1.5) % TAU) - Math.PI);
      if (off > Math.PI - 0.5) continue;
      const dir = d.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t, Math.sin(ang));
      const p = B.clone().addScaledVector(dir, 1.1);
      column(b, p.x, p.z, between(0.4, 0.47), Y + 0.1 + (Math.cos(ang) * 0.5 + 0.5) * 0.6 + q() * 0.22, turn + q() * 0.3, 0.45, q);
    }
    const lip = at2(1.35 - 0.92, 0);
    column(b, lip.x, lip.z, 0.36, Y - 0.12, turn, 0.85, q);
    // tall columns behind as a backdrop, short ones flanking the fall at the shore
    for (const [k, side, top] of [[2.45, 0.7, 2.3], [2.35, -0.75, 2.0], [2.2, 0, 2.7], [2.0, 1.45, 1.5], [1.95, -1.5, 1.3]] as const) {
      const p = at2(k, side);
      column(b, p.x, p.z, between(0.42, 0.5), top, turn + q() * 0.2, 0.35, q);
    }
    for (const [k, side, top] of [[0.2, 1.1, 0.42], [0.15, -1.1, 0.36], [0.6, 1.45, 0.75], [0.55, -1.5, 0.66], [-0.15, 1.45, 0.2], [-0.2, -1.5, 0.18]] as const) {
      const p = at2(k, side);
      column(b, p.x, p.z, between(0.26, 0.34), Math.max(groundHeight(p.x, p.z), -0.15) + top, turn + q() * 0.2, 0.6, q);
    }
    // the pool in the basin, the fall over the lip into the pond
    fallGeo.pool(B.x, B.z, () => 0.9, Y - 0.04, 5, 28);
    const F = (k: number, h: number) => at2(1.35 - k, 0).setY(h);
    fallGeo.ribbon([F(0.3, Y - 0.03), F(0.88, Y - 0.04), F(1.08, Y - 0.25), F(1.22, Y - 0.7), F(1.38, 0.05), F(1.62, -0.11), F(1.95, -0.135)], (k) => 0.62 + k * 0.4, false);
    bubbles.push({ x: B.x + t.x * 0.3 + d.x * 0.15, y: Y + 0.06, z: B.z + t.z * 0.3 + d.z * 0.15, r: 0.2 });
    bubbles.push({ x: B.x - t.x * 0.35 + d.x * 0.3, y: Y - 0.01, z: B.z - t.z * 0.35 + d.z * 0.3, r: 0.08 });
    glow(B.x, Y + 0.35, B.z, 1.2, '#ffb040', 0);
    const fl = F(1.2, 0.5);
    glow(fl.x, 0.5, fl.z, 1.0, '#ffa030', 1.8);
    embers.push({ x: B.x, y: Y, z: B.z, n: 8, weit: 0.6, hoch: 2.0, groesse: 0.05 });
    const land = F(1.7, -0.12);
    embers.push({ x: land.x, y: -0.1, z: land.z, n: 6, weit: 0.4, hoch: 1.6, groesse: 0.05 });
    return land;
  }

  // ================================================================ the frame beyond the edge
  s.frame((x, z, near, pick) => {
    if (fromStream(x, z) < 0.5) return;
    if (near) {
      if (pick < 0.35) boulder(x, z, between(0.18, 0.4), 0.35, false, r, false);
      else if (pick < 0.6) redFlowers(x, z, between(0.9, 1.3));
      else if (pick < 0.8) tubes(x, z, between(0.9, 1.3));
      else columns(x, z, between(0.18, 0.26), between(0.2, 0.45), 2, 0.35);
      return;
    }
    if (pick < 0.36) columns(x, z, between(0.24, 0.4), between(0.9, 3.0), 4 + Math.floor(r() * 6), 0.35);
    else if (pick < 0.52) boulder(x, z, between(0.5, 1.4), 0.55, r() < 0.35, r, false);
    else if (pick < 0.6) lotus(into(x, z), x, z, between(0.7, 1.1), between(0.6, 1), r() < 0.4);
    else if (pick < 0.7) bush(x, z, between(0.9, 1.5));
    else if (pick < 0.8) tubes(x, z, between(1.0, 1.6));
    else if (pick < 0.87) bud(into(x, z), x, z, between(0.5, 0.9));
    else redFlowers(x, z, between(1.0, 1.5));
  });
  // giant lotus beyond the edge, each with its seed, columns behind
  s.giants((x, z, sc, seed) => {
    const q = rng(seed + 900), b = into(x, z), face = Math.atan2(-z, -x);
    lotus(b, x, z, sc * 1.25, 1, true, q);
    bud(b, x + Math.cos(face + 1.3) * sc * 1.2, z + Math.sin(face + 1.3) * sc * 1.2, sc * 0.6, q);
    columns(x - Math.cos(face) * sc * 1.7, z - Math.sin(face) * sc * 1.7, 0.36, sc * 1.8, 8, 0.4, q);
    for (let i = 0; i < 2; i++) tendril(b, x + Math.cos(face + 2 + i * 2.2) * sc * 0.8, z + Math.sin(face + 2 + i * 2.2) * sc * 0.8, sc * 1.1, face + i * 2);
  });

  // ================================================================ lava, embers, bubbles, ash
  const lavaMat = lavaMaterial();
  if (!lava.empty) extra.push(lava.mesh('lava', lavaMat));
  if (!fallGeo.empty) extra.push(fallGeo.mesh('fall', lavaMat));
  if (lava.empty && fallGeo.empty) lavaMat.dispose();
  extra.push(funken(embers));
  if (bubbles.length) extra.push(tropfen(bubbles, '#ffd27a'));
  extra.push(schwebeLichter(55, { x0: -HALF_X - 2, x1: HALF_X + 2, z0: -HALF_Z - 2, z1: HALF_Z + 2, y0: 0.3, y1: 2.8 }, '#ffa060', 0.06, 0.7, 13));
  const out = s.done(extra, steinMaterial());
  for (const g of templates) g.dispose();
  return out;
}

export const GLUTKLUMPEN: Thema = {
  id: 'glutklumpen',
  name: 'Glutklumpen',
  boden: {
    malen: MALEN,
    leben: LEBEN,
    farben: {
      grund: '#45434f',
      himmel: '#8a8a9c', erde: '#8a5444', sonne: '#ffe4c8',
      schatten: '#4a4a30',
      // the shore is scorched warm by the lava
      nass: '#b07a6c',
      algen: ['#c03a14', '#ff9a30'],
      bett: ['#ffb030', '#e0400e'],
      krater: '#1c1418', kraterStaub: '#8a8292',
      nacht: '#3c2c36',
    },
  },
  wasser: { flach: '#ffb43a', tief: '#e8501a', himmel: ['#ff7a2a', '#ffe08a'], licht: '#fff0a0', schaum: '#3a2622', klar: 0.2 },
  gegenstaende,
};
