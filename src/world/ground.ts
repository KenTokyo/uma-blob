/** The ground: painted once into a big texture, then lit cheaply with relief, soft shadows and light pools.
 *
 * Gespräch 8, Schritt 2: built for the level that plays now (src/game/layout.ts is live). `GROUND` (the painted rectangle, also the frame of the
 * static shadow) is set in place on every build; pond, field edge and meteors (up to `MAX_METEORS` scorched, more still dent the ground) are
 * uniforms; a map's ground cells (`GRID`) come in as two small mask textures (`gridTexture`) and are painted into the picture (sand, rock, ice,
 * moor, poison / lava, the wet bed under water), lava glows at run time.
 *
 * Gespräch 11: WHAT the ground looks like comes from the planet's theme (src/world/themen/): its GLSL `malen` paints the base (colour + relief),
 * its colours light it and paint the pond's shore, the craters and the night beyond the edge, its optional `leben` animates it at run time and its
 * optional `karte` repaints a map's ground kinds. Everything else here (mesh, masks, pond basin, meteors, lava glow) is the same for every theme. */
import * as THREE from 'three';
import { quadCamera, quadScene } from '../gfx/shadow.ts';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { GRID, groundHeight, HALF_X, HALF_Z, HAS_POND, METEORS, POND } from '../game/layout.ts';
import type { BodenFarben, Thema } from './themen/index.ts';

/** the painted ground rectangle: the field and a margin round it (set in place by `makeGround` from the live HALF_X / HALF_Z) */
export const GROUND = { x: -HALF_X - 9, z: -HALF_Z - 11, w: (HALF_X + 9) * 2, d: (HALF_Z + 11) * 2 };
/** the rectangle for the current HALF_X / HALF_Z, written into `GROUND` */
export function groundRect() {
  GROUND.x = -HALF_X - 9; GROUND.z = -HALF_Z - 11; GROUND.w = (HALF_X + 9) * 2; GROUND.d = (HALF_Z + 11) * 2;
  return GROUND;
}

/** Gespräch 7 (Lowkey: 66 % more sight, every map 30 % wider): the ground mesh reaches at least this far from the middle, and always this far
 * beyond the field (`groundReach`) – the widest view (src/game/camera.ts, pulled back for a split or an encore, on a 21:9 screen or a narrow
 * phone) sees about 57 m to the side at its far edge and 50 m beyond the middle; nowhere does it look past the ground. Only the painted
 * rectangle `GROUND` is fine; the rest is a coarse skirt (`SKIRT_STEP`) in the dark beyond the edge. */
export const REACH = { x: 62, z: 64, beyondX: 30, beyondZ: 28 } as const;
const SKIRT_STEP = 1.6;
/** how far the ground reaches round 0,0 for the live level (half width, half depth) */
export const groundReach = () => ({ x: Math.max(REACH.x, HALF_X + REACH.beyondX), z: Math.max(REACH.z, HALF_Z + REACH.beyondZ) });

/** the corners along one axis: `lo` → `a` coarse, `a` → `b` every `step` (the painted rectangle), `b` → `hi` coarse */
function axis(lo: number, a: number, b: number, hi: number, step: number): number[] {
  const out: number[] = [];
  const span = (from: number, to: number, st: number, last: boolean) => {
    const n = Math.max(1, Math.round((to - from) / st));
    for (let i = 0; i < n + (last ? 1 : 0); i++) out.push(from + ((to - from) * i) / n);
  };
  const coarse = Math.max(SKIRT_STEP, step * 4);
  if (a - lo > 0.01) span(lo, a, coarse, false);
  span(a, b, step, hi - b <= 0.01);
  if (hi - b > 0.01) span(b, hi, coarse, true);
  return out;
}
/** a ground grid over the corners `xs` × `zs` (facing up), heights from `h` */
function gridGeometry(xs: number[], zs: number[], h: (x: number, z: number) => number) {
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const x0 = xs[0], z0 = zs[0], w = xs[nx - 1] - x0 || 1, d = zs[nz - 1] - z0 || 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = xs[i], z = zs[j];
    pos[k * 3] = x; pos[k * 3 + 1] = h(x, z); pos[k * 3 + 2] = z;
    uv[k * 2] = (x - x0) / w; uv[k * 2 + 1] = 1 - (z - z0) / d;
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let n = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + nx, c = a + 1, e = b + 1;
    idx[n++] = a; idx[n++] = b; idx[n++] = c;
    idx[n++] = c; idx[n++] = b; idx[n++] = e;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}
/** the ground far beyond the painted rectangle: the edge's rising ridge without its fine bumps (the coarse skirt could not show them) */
function farHeight(x: number, z: number) {
  const out = Math.max(Math.abs(x) - HALF_X + 0.6, Math.abs(z) - HALF_Z + 0.6, 0);
  return Math.min(out, 6) ** 1.35 * (z > HALF_Z - 0.6 ? 0.14 : 0.42) * 1.1;
}

/** meteors that scorch the painted ground (more still sit in their dent) */
export const MAX_METEORS = 8;
/** the ground mesh never has more corners than this (phones!) */
export const MAX_GROUND_VERTS = 60000;

/** anything the build made and has to free again */
export interface Owned { dispose(): void }

/** a small texture over the map's cells with one empty cell round the field (linear filtering then fades to 0 outside, exactly like
 * layout.ts `waterAmount`): `fill(char)` gives the four 0–1 values of a cell. `rect` = x0, z0, width, depth of the texture in world units. */
export function gridTexture(fill: (c: string) => readonly [number, number, number, number]) {
  const g = GRID;
  const bw = g ? g.breite + 2 : 1, bh = g ? g.hoehe + 2 : 1;
  const data = new Uint8Array(bw * bh * 4);
  if (g) {
    for (let cz = 0; cz < g.hoehe; cz++) for (let cx = 0; cx < g.breite; cx++) {
      const v = fill(g.rows[cz][cx] ?? 'g'), i = ((cz + 1) * bw + cx + 1) * 4;
      for (let k = 0; k < 4; k++) data[i + k] = Math.round(Math.min(1, Math.max(0, v[k])) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, bw, bh, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = g ? THREE.LinearFilter : THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  const rect = g
    ? new THREE.Vector4(-(g.breite * g.cell) / 2 - g.cell, -(g.hoehe * g.cell) / 2 - g.cell, (g.breite + 2) * g.cell, (g.hoehe + 2) * g.cell)
    : new THREE.Vector4(0, 0, 1, 1);
  return { tex, rect };
}

/** the masks of the ground kinds under a point: A = sand, rock, ice, moor; B = poison / lava, water, fast, sticky (raw 0–1, edges a little wobbly) */
const CELLS_GLSL = /* glsl */ `
uniform sampler2D uCellA, uCellB;
uniform vec4 uCellRect;
uniform float uGrid;
void cellRaw(vec2 w, out vec4 a, out vec4 b) {
  vec2 j = (vec2(vnoise(w * 0.85), vnoise(w * 0.85 + 31.7)) - 0.5) * 0.9;
  vec2 uv = (w + j - uCellRect.xy) / uCellRect.zw;
  a = texture2D(uCellA, uv);
  b = texture2D(uCellB, uv);
}`;

/** Voronoi cells for the painting: distance to the nearest cell point, distance to the border, the cell's own number (0–1) */
export const VORONOI_GLSL = /* glsl */ `
vec3 cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = 8.0, b = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 r = g + hash22(i + g) * 0.86 + 0.07 - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; id = hash21(i + g + 17.3); } else if (d < b) b = d;
  }
  return vec3(sqrt(a), sqrt(b) - sqrt(a), id);
}`;

/** a map's ground kinds as every theme gets them unless it brings its own `karte` (the look of Gespräch 8) */
export const KARTE_GLSL = /* glsl */ `
void kartenBoden(vec2 w, vec2 warp, float big, float mid, float grit, vec4 ma, vec4 mb, vec4 rb, inout vec3 col, inout float h) {
  // sand: warm, with fine wind ripples
  if (ma.x > 0.001) {
    float rip = sin(dot(w, vec2(0.8, 1.9)) * 3.2 + fbm(w * 0.9) * 5.0);
    vec3 c = mix(vec3(0.74, 0.60, 0.38), vec3(0.90, 0.77, 0.50), smoothstep(0.3, 0.75, big)) * (0.93 + rip * 0.05 + (grit - 0.5) * 0.14);
    col = mix(col, c, ma.x); h = mix(h, 0.5 + rip * 0.05 + (grit - 0.5) * 0.03, ma.x);
  }
  // rock: grey plates with dark seams
  if (ma.y > 0.001) {
    vec3 fc = cells(w * 0.9 + warp * 0.6);
    float seam = 1.0 - smoothstep(0.02, 0.09, fc.y);
    vec3 c = mix(vec3(0.40, 0.38, 0.46), vec3(0.62, 0.60, 0.69), fc.z) * (0.88 + mid * 0.22) * (0.94 + grit * 0.12);
    c = mix(c, vec3(0.20, 0.18, 0.25), seam * 0.8);
    col = mix(col, c, ma.y); h = mix(h, 0.5 + (0.3 - fc.x) * 0.3 - seam * 0.25 + (grit - 0.5) * 0.06, ma.y);
  }
  // ice: pale blue, smooth, with white cracks
  if (ma.z > 0.001) {
    vec3 ic = cells(w * 0.45 + warp * 0.4);
    vec3 c = mix(vec3(0.60, 0.80, 0.95), vec3(0.86, 0.96, 1.0), smoothstep(0.3, 0.8, fbm(w * 0.5 + 13.0)));
    c = mix(c, vec3(0.97, 1.0, 1.0), (1.0 - smoothstep(0.01, 0.05, ic.y)) * 0.75);
    c *= 0.95 + ic.z * 0.08;
    col = mix(col, c, ma.z); h = mix(h, 0.5 + (big - 0.5) * 0.06, ma.z);
  }
  // moor: dark brown, puddles and a few bubbles
  if (ma.w > 0.001) {
    float puddle = smoothstep(0.56, 0.7, fbm(w * 0.6 + 55.0));
    vec3 c = mix(vec3(0.19, 0.14, 0.10), vec3(0.33, 0.25, 0.17), smoothstep(0.3, 0.7, mid)) * (0.92 + grit * 0.16);
    c = mix(c, vec3(0.09, 0.08, 0.07), puddle * 0.75);
    vec3 bu = cells(w * 3.4 + 9.0);
    float bb = step(0.8, bu.z) * (1.0 - smoothstep(0.06, 0.12, bu.x));
    c = mix(c, vec3(0.46, 0.38, 0.26), bb * 0.6);
    col = mix(col, c, ma.w); h = mix(h, 0.45 - puddle * 0.1 + bb * 0.05, ma.w);
  }
  // poison / lava: dark crust, bright veins (they glow at run time)
  if (mb.x > 0.001) {
    vec3 lc = cells(w * 0.75 + warp * 0.8);
    float vein = 1.0 - smoothstep(0.03, 0.16, lc.y);
    vec3 crust = mix(vec3(0.20, 0.07, 0.06), vec3(0.36, 0.12, 0.08), lc.z) * (0.9 + grit * 0.2);
    vec3 c = mix(crust, mix(vec3(1.0, 0.33, 0.08), vec3(1.0, 0.70, 0.22), vein * vein), vein);
    col = mix(col, c, mb.x); h = mix(h, 0.55 - vein * 0.25 + lc.x * 0.1, mb.x);
  }
}`;

/** what a theme without `leben` does at run time: nothing */
const LEBEN_GLSL = /* glsl */ `
vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild) { return c; }`;

const BAKE_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const bakeFS = (t: Thema) => /* glsl */ `
precision highp float;
${NOISE_GLSL}
${CELLS_GLSL}
${VORONOI_GLSL}
uniform vec4 uRect;
uniform vec3 uMeteor[${MAX_METEORS}];
uniform int uMeteorN;
// x, z, radius, 1 = there is a pond
uniform vec4 uPond;
// where the level ends (HALF_X - 0.4, HALF_Z - 0.4)
uniform vec2 uEdge;
// the theme's colours (src/world/themen/index.ts BodenFarben)
uniform vec3 uNass, uAlgeA, uAlgeB, uBettFlach, uBettTief, uKrater, uKraterStaub, uNacht;
varying vec2 vUv;
float pondRadius(float a) { return uPond.z * (1.0 + 0.14 * sin(a * 2.0 + 0.6) + 0.08 * sin(a * 5.0 + 2.0) - 0.04 * sin(a * 3.0)); }
// ---- the theme's painting
${t.boden.malen}
// ---- a map's ground kinds
${t.boden.karte ?? KARTE_GLSL}
void main() {
  vec2 w = uRect.xy + vUv * uRect.zw;
  vec2 warp = vec2(fbm(w * 0.55), fbm(w * 0.55 + 9.1)) - 0.5;
  float big = fbm(w * 0.16 + warp * 0.7);
  float mid = fbm(w * 0.7 + 3.0);
  float grit = vnoise(w * 11.0);
  vec3 col = vec3(0.5);
  float h = 0.5 + (big - 0.5) * 0.25 + (mid - 0.5) * 0.12;
  themaBoden(w, warp, big, mid, grit, col, h);
  // a map's ground cells
  if (uGrid > 0.5) {
    vec4 ra, rb;
    cellRaw(w, ra, rb);
    vec4 ma = smoothstep(0.32, 0.68, ra), mb = smoothstep(0.32, 0.68, rb);
    kartenBoden(w, warp, big, mid, grit, ma, mb, rb, col, h);
    // Schnellboden: pairs of mint chevrons. Zähboden: ripples in violet resin.
    // Baked once, also on planets with their own ground palette.
    if (mb.z > 0.001) {
      float row = abs(fract(w.y * 0.62) - 0.5);
      float band = abs(fract(w.x * 0.64 + row * 0.7) - 0.5);
      float arrow = (1.0 - smoothstep(0.035, 0.08, abs(band - 0.13))) * (1.0 - smoothstep(0.24, 0.39, row));
      vec3 mint = mix(vec3(0.02, 0.56, 0.52) * (0.7 + mid * 0.5), vec3(0.55, 1.0, 0.93), arrow);
      col = mix(col, mint, mb.z); h = mix(h, 0.46 + arrow * 0.07, mb.z);
    }
    if (mb.w > 0.001) {
      float wave = sin(w.y * 8.0 + sin(w.x * 4.0) + warp.x * 5.0);
      float rim = smoothstep(0.6, 0.98, wave);
      vec3 resin = mix(vec3(0.37, 0.08, 0.53) * (0.74 + mid * 0.55), vec3(0.82, 0.41, 0.96), rim);
      col = mix(col, resin, mb.w); h = mix(h, 0.46 + wave * 0.09, mb.w);
    }
    // water: a wet dark shore, algae on the line, the bed
    if (rb.y > 0.001) {
      float wet = smoothstep(0.08, 0.45, rb.y + (mid - 0.5) * 0.12);
      col = mix(col, col * uNass, wet);
      float algae = exp(-pow((rb.y - 0.4 + (fbm(w * 2.4) - 0.5) * 0.2) / 0.07, 2.0));
      col = mix(col, mix(uAlgeA, uAlgeB, fbm(w * 5.0)), algae * smoothstep(0.35, 0.6, fbm(w * 1.3 + 2.0)));
      vec3 bc = mix(uBettFlach, uBettTief, smoothstep(0.55, 1.0, rb.y));
      vec3 rock = cells(w * 1.7);
      bc = mix(bc, bc * 1.6 + vec3(0.04, 0.03, 0.03), (1.0 - smoothstep(0.2, 0.34, rock.x)) * step(0.6, rock.z));
      col = mix(col, bc, smoothstep(0.42, 0.62, rb.y));
    }
  }
  // the pond: wet shore, algae, the bed
  if (uPond.w > 0.5) {
    vec2 d = w - uPond.xy;
    float q = length(d) / pondRadius(atan(d.y, d.x));
    if (q < 1.6) {
      float wet = 1.0 - smoothstep(1.02, 1.42, q + (mid - 0.5) * 0.2);
      col = mix(col, col * uNass, wet);
      float algae = exp(-pow((q - 1.12 + (fbm(w * 2.4) - 0.5) * 0.34) / 0.085, 2.0));
      col = mix(col, mix(uAlgeA, uAlgeB, fbm(w * 5.0)), algae * smoothstep(0.35, 0.6, fbm(w * 1.3 + 2.0)));
      float bed = 1.0 - smoothstep(0.92, 1.05, q);
      vec3 bc = mix(uBettTief, uBettFlach, smoothstep(0.35, 1.0, q));
      vec3 rock = cells(w * 1.7);
      bc = mix(bc, bc * 1.5 + vec3(0.05, 0.05, 0.03), (1.0 - smoothstep(0.2, 0.34, rock.x)) * step(0.6, rock.z));
      col = mix(col, bc, bed);
    }
  }
  // meteor craters: scorched, with thrown dust
  for (int i = 0; i < ${MAX_METEORS}; i++) {
    if (i >= uMeteorN) break;
    vec2 m = w - uMeteor[i].xz;
    float r = length(m), a = atan(m.y, m.x);
    float rays = smoothstep(0.45, 0.75, vnoise(vec2(a * 7.0, float(i) * 9.0))) * (1.0 - smoothstep(1.1, 3.0, r)) * smoothstep(0.8, 1.4, r);
    col = mix(col, uKraterStaub, rays * 0.35);
    float burn = 1.0 - smoothstep(0.6, 1.5, r + (mid - 0.5) * 0.7);
    col = mix(col, uKrater, burn * 0.82);
  }
  // beyond the level the ground sinks into shade
  float outside = max(abs(w.x) - uEdge.x, abs(w.y) - uEdge.y);
  col = mix(col, col * uNacht, smoothstep(-0.6, 3.5, outside));
  // a little dither: the relief lives in 8 bits, without it soft slopes show contour rings
  h += (hash21(w * 53.7 + 0.31) - 0.5) / 255.0;
  gl_FragColor = vec4(col, clamp(h, 0.0, 1.0));
}`;

const VS = /* glsl */ `
varying vec3 vW, vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const groundFS = (t: Thema) => /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uLight;
uniform sampler2D uMap, uShadowS, uShadowD;
uniform vec4 uRect, uRectS, uRectD;
// the step for the relief (the same in metres on every size) and the scale of the fine grain
uniform vec2 uStep, uFine;
// the planet recolours the ground (src/game/planetprofile.ts, klima.boden / bodenK; 0 = the painting as it is; a theme with its own ground keeps 0)
uniform vec3 uTint; uniform float uTintK;
// the theme's light on the ground: from the sky, from below, the sun, the colour in shade
uniform vec3 uAmbHi, uAmbLo, uSun, uShade;
// Gespräch 11: sunflecks through leaves (ThemaBoden.lichtflecken): strength (0 = off), size in metres, drift speed, how much the leaves stir; their colour
uniform vec4 uFleck;
uniform vec3 uFleckFarbe;
${NOISE_GLSL}
${CELLS_GLSL}
varying vec3 vW, vN;
// ---- the theme's life on the ground
${t.boden.leben ?? LEBEN_GLSL}
float sh(sampler2D t, vec4 r) {
  vec2 uv = (vW.xz - r.xy) / r.zw;
  uv.y = 1.0 - uv.y;
  vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture2D(t, uv).r * e.x * e.y;
}
void main() {
  vec2 uv = (vW.xz - uRect.xy) / uRect.zw;
  vec4 a = texture2D(uMap, uv);
  float hx = texture2D(uMap, uv + vec2(uStep.x, 0.0)).a - a.a;
  float hz = texture2D(uMap, uv + vec2(0.0, uStep.y)).a - a.a;
  // a finer grain from the same picture, so the ground stays crisp up close
  float fine = texture2D(uMap, uv * uFine).a;
  vec3 N = normalize(vN + vec3(-hx * 5.5, 0.0, -hz * 5.5));
  vec3 V = normalize(cameraPosition - vW);
  float s = max(sh(uShadowS, uRectS) * 0.9, sh(uShadowD, uRectD));
  float d = clamp(dot(N, uLight) * 0.86 + 0.14, 0.0, 1.0);
  vec3 albedo = a.rgb * (0.9 + fine * 0.2);
  vec3 amb = mix(uAmbLo, uAmbHi, 0.76 + N.y * 0.16);
  vec3 c = albedo * (amb + uSun * d * 0.8 * (1.0 - s * 0.92));
  c *= 1.0 - s * uShade;
  vec3 glow = vec3(0.0);
  float wild = 1.0;
  if (uGrid > 0.5) {
    vec4 ra, rb;
    cellRaw(vW.xz, ra, rb);
    vec4 ma = smoothstep(0.32, 0.68, ra), mb = smoothstep(0.32, 0.68, rb);
    // the theme's life is not on a map's other grounds
    wild = 1.0 - clamp(ma.x + ma.y + ma.z + ma.w + mb.x + mb.y + mb.z + mb.w, 0.0, 1.0);
    // ice shines
    float gl = pow(max(dot(N, normalize(uLight + V)), 0.0), 48.0) * 0.9 + pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.2;
    c += vec3(0.85, 0.95, 1.0) * gl * ma.z * (1.0 - s * 0.8);
    // wet moor has a dull sheen
    c += vec3(0.5, 0.45, 0.4) * pow(max(dot(N, normalize(uLight + V)), 0.0), 24.0) * ma.w * 0.25;
    // lava glows and breathes
    float vein = smoothstep(0.4, 0.85, a.r - a.b * 0.8);
    float pulse = 0.6 + 0.4 * sin(uTime * 2.3 + vW.x * 1.3 + vW.z * 0.9) + (vnoise(vW.xz * 1.7 + uTime * 0.6) - 0.5) * 0.4;
    glow = vec3(1.0, 0.38, 0.1) * mb.x * (0.1 + vein * pulse * 0.75);
  }
  // soft sunflecks through a canopy far above: they drift slowly and stir with the leaves, never in shadow
  if (uFleck.x > 0.0) {
    vec2 fp = vW.xz / uFleck.y + vec2(uTime * uFleck.z, uTime * uFleck.z * 0.6);
    fp += vec2(sin(uTime * 0.7 + fp.y * 0.8), cos(uTime * 0.53 + fp.x * 0.9)) * 0.06 * uFleck.w;
    float canopy = vnoise(fp * 0.37 + 11.0);
    float leaf = vnoise(fp) * 0.62 + vnoise(fp * 2.3 + 4.1) * 0.38;
    float fleck = smoothstep(0.64, 0.7, leaf + (canopy - 0.5) * 0.6) * (1.0 - s);
    c += albedo * uFleckFarbe * fleck * uFleck.x;
  }
  c = themaLeben(c, albedo, N, V, vW.xz, s, wild);
  // light and shade stay, the colour becomes the planet's
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, uTint * lum * 1.7, uTintK);
  // a glowing ground keeps its own colour
  c += glow;
  gl_FragColor = vec4(c, 1.0);
}`;

/** the shader texts of a theme's ground (for the offline checks, tools/welt-check.mts) */
export function groundShaders(t: Thema) {
  return { BAKE_VS, BAKE_FS: bakeFS(t), VS, FS: groundFS(t) } as const;
}

/** the ground kinds as masks: A = sand, rock, ice, moor; B = poison / lava, water, fast, sticky */
const KIND_A = (c: string) => [c === 's' ? 1 : 0, c === 'f' ? 1 : 0, c === 'e' ? 1 : 0, c === 'm' ? 1 : 0] as const;
const KIND_B = (c: string) => [c === 'l' ? 1 : 0, c === 'w' ? 1 : 0, c === 't' ? 1 : 0, c === 'z' ? 1 : 0] as const;

const rgb = (hex: string) => new THREE.Color(hex);
const vec = (hex: string) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
/** the bake's colour uniforms of a theme */
const bakeColours = (f: BodenFarben) => ({
  uNass: { value: rgb(f.nass) }, uAlgeA: { value: rgb(f.algen[0]) }, uAlgeB: { value: rgb(f.algen[1]) },
  uBettFlach: { value: rgb(f.bett[0]) }, uBettTief: { value: rgb(f.bett[1]) },
  uKrater: { value: rgb(f.krater) }, uKraterStaub: { value: rgb(f.kraterStaub) }, uNacht: { value: rgb(f.nacht) },
});

/** the ground for the level that plays now, painted by `thema`. `renderer` null (Node, no WebGL): nothing is painted, the picture is a small
 * plain texture in the theme's `grund` colour. Everything the build made (geometry, materials, textures, the painted render target) is pushed
 * onto `own`, the caller frees it. */
export function makeGround(renderer: THREE.WebGLRenderer | null, shadowS: THREE.Texture, rectS: THREE.Vector4, shadowD: THREE.Texture, rectD: THREE.Vector4, thema: Thema, own: Owned[] = []) {
  const G = groundRect();
  const f = thema.boden.farben;
  const shaders = groundShaders(thema);
  const cellA = gridTexture(KIND_A), cellB = gridTexture(KIND_B);
  own.push(cellA.tex, cellB.tex);
  const cellUniforms = () => ({ uCellA: { value: cellA.tex }, uCellB: { value: cellB.tex }, uCellRect: { value: cellA.rect.clone() }, uGrid: { value: GRID ? 1 : 0 } });

  let map: THREE.Texture;
  if (renderer) {
    // the picture: 2048 wide like before, the long side at most 2560 (the factory level is 2048 × 2530)
    const maxTex = renderer.capabilities.maxTextureSize;
    let width = Math.min(2048, maxTex), height = Math.round(width * G.d / G.w);
    const tall = Math.min(2560, maxTex);
    if (height > tall) { width = Math.max(64, Math.round(width * tall / height)); height = tall; }
    const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping });
    target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    own.push(target);
    const bake = new THREE.ShaderMaterial({
      uniforms: { ...bakeUniforms(), ...cellUniforms() },
      vertexShader: shaders.BAKE_VS, fragmentShader: shaders.BAKE_FS, depthTest: false, depthWrite: false,
    });
    const q = quadScene(bake);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(q.scene, quadCamera);
    renderer.setRenderTarget(before);
    bake.dispose();
    q.mesh.geometry.dispose();
    map = target.texture;
  } else {
    const c = new THREE.Color(f.grund);
    const t = new THREE.DataTexture(new Uint8Array([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 128]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.needsUpdate = true;
    own.push(t);
    map = t;
  }

  // the mesh: 0.27 m apart over the painted rectangle like before, coarser on big maps so it stays under MAX_GROUND_VERTS corners.
  // Gespräch 7: beyond it a coarse skirt reaches out to `groundReach()` (the picture repeats mirrored there – the dark night beyond the edge)
  const R = groundReach();
  let step = 0.27;
  const xsOf = (st: number) => axis(-R.x, G.x, G.x + G.w, R.x, st), zsOf = (st: number) => axis(-R.z, G.z, G.z + G.d, R.z, st);
  while (xsOf(step).length * zsOf(step).length > MAX_GROUND_VERTS) step *= 1.03;
  const geo = gridGeometry(xsOf(step), zsOf(step), (x, z) => (x < G.x || x > G.x + G.w || z < G.z || z > G.z + G.d ? farHeight(x, z) : groundHeight(x, z)));
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...SHARED,
      uMap: { value: map }, uShadowS: { value: shadowS }, uShadowD: { value: shadowD },
      uRect: { value: new THREE.Vector4(G.x, G.z, G.w, G.d) }, uRectS: { value: rectS }, uRectD: { value: rectD },
      // the factory level: exactly 1.6 / 2048, 1.6 / 2400 and 7.3 as before
      uStep: { value: new THREE.Vector2((1.6 / 2048) * (51 / G.w), (1.6 / 2400) * (63 / G.d)) },
      uFine: { value: new THREE.Vector2(7.3 * (G.w / 51), 7.3 * (G.d / 63)) },
      uTint: { value: new THREE.Color(1, 1, 1) }, uTintK: { value: 0 },
      uAmbHi: { value: rgb(f.himmel) }, uAmbLo: { value: rgb(f.erde) }, uSun: { value: rgb(f.sonne) }, uShade: { value: vec(f.schatten) },
      uFleck: { value: fleckOf(thema) }, uFleckFarbe: { value: rgb(thema.boden.lichtflecken?.farbe ?? '#ffffff') },
      ...cellUniforms(),
    },
    vertexShader: shaders.VS, fragmentShader: shaders.FS,
  });
  own.push(geo, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;

  /** the bake's uniforms for the live level and the theme */
  function bakeUniforms() {
    const meteors = Array.from({ length: MAX_METEORS }, (_, i) => new THREE.Vector3(METEORS[i]?.x ?? 0, 0, METEORS[i]?.z ?? 0));
    return {
      uRect: { value: new THREE.Vector4(G.x, G.z, G.w, G.d) },
      uMeteor: { value: meteors }, uMeteorN: { value: Math.min(MAX_METEORS, METEORS.length) },
      uPond: { value: new THREE.Vector4(POND.x, POND.z, POND.r, HAS_POND ? 1 : 0) },
      uEdge: { value: new THREE.Vector2(HALF_X - 0.4, HALF_Z - 0.4) },
      ...bakeColours(f),
    };
  }
}

/** the sunflecks of a theme as one vec4 (strength 0 = off, size, speed, stir) */
const fleckOf = (t: Thema) => {
  const l = t.boden.lichtflecken;
  return new THREE.Vector4(l ? l.staerke : 0, l?.groesse ?? 2.2, l?.tempo ?? 0.05, l?.wind ?? 1);
};

/** the bake material of the live level for a theme (only for the offline preview, tools/vorschau-welt.mts: it runs it pixel by pixel) */
export function bakeMaterial(thema: Thema) {
  const G = groundRect();
  const cellA = gridTexture(KIND_A), cellB = gridTexture(KIND_B);
  const meteors = Array.from({ length: MAX_METEORS }, (_, i) => new THREE.Vector3(METEORS[i]?.x ?? 0, 0, METEORS[i]?.z ?? 0));
  const s = groundShaders(thema);
  return new THREE.ShaderMaterial({
    uniforms: {
      uRect: { value: new THREE.Vector4(G.x, G.z, G.w, G.d) },
      uMeteor: { value: meteors }, uMeteorN: { value: Math.min(MAX_METEORS, METEORS.length) },
      uPond: { value: new THREE.Vector4(POND.x, POND.z, POND.r, HAS_POND ? 1 : 0) },
      uEdge: { value: new THREE.Vector2(HALF_X - 0.4, HALF_Z - 0.4) },
      ...bakeColours(thema.boden.farben),
      uCellA: { value: cellA.tex }, uCellB: { value: cellB.tex }, uCellRect: { value: cellA.rect.clone() }, uGrid: { value: GRID ? 1 : 0 },
    },
    vertexShader: s.BAKE_VS, fragmentShader: s.BAKE_FS,
  });
}
