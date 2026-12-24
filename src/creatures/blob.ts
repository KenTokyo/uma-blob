/** The blob: a painted jelly dome (Gespräch 11) with a warm heart, a little face, and whatever it has stolen so far.
 *
 * ## The painted look (Gespräch 11, design sheet docs/entwuerfe/gesamtlook-figuren.jpg)
 * The skin is drawn like the picture book: the colour laid on in three soft washes (no hard 3D shading), darker painted dabs on the dome
 * (`SPOTS`), one big soft highlight with a little second dot (they follow the light and the eye, so they read from every camera), a lighter,
 * thinner hem round the bottom whose edge sways like jelly, warm light through the edges and a fine warm-dark ink line round the body
 * (`ink`, the edge mesh). The classic blob with the factory colours is the design's red blob exactly: tiny black dot eyes, a tiny
 * "ω" mouth, a wide low dome. `paintAt` is the same colour in TypeScript for the offline preview (tools/vorschau-helden.mts).
 *
 * ## Heroes (Gespräch 10)
 * `new BlobView(profile, hero)` draws one of the three playable blobs (`HEROES[hero].look` in src/game/helden.ts: colours, width/height,
 * eye size); without `hero` (or `null`) it is the classic blob of the GM's character editor.
 *   - **UMA**: violet, elastic; a glowing cell nucleus floats visibly in the jelly and pulses with the heart beat; ONE big curious eye
 *     that looks around on its own when nothing is in sight.
 *   - **PIP**: turquoise, slim and tall, stands on four thin legs that patter when it runs; two eyes on stalks that sway and look on their
 *     own (each its own glances); a tube mouth pointing forward – the shots come out of its tip (`muzzle`).
 *   - **BORK**: broad, amber; a thick outer skin (rolls round the belly, domed plates over the back, dark grooves – drawn in the skin's own
 *     shader, no extra mesh); tiny eyes under heavy half-closed lids and a wide easy smile.
 * All three wear the painted skin; the eyes have a painted ink ring, cream whites and big catch lights.
 * Which blob the game shows: `playerHero(profile)` – the chosen hero (`currentHero()`), unless the GM's character editor gave the blob a look
 * of its own (look ≠ factory): then that look counts as before (classic blob, no hero shape). Values / balance stay in helden.ts.
 *
 * ## Motion (Gespräch 11): every move has anticipation, overshoot and settle; nothing depends on the frame rate
 * Springs (`Spring`, sub-stepped) carry the slow poses, the fast cyclic ones (hop, breath) are smooth curves of their own that fade in and
 * out (`hopW`), so starting, stopping and switching never jumps. The hop: crouch on the ground → stretch up → round at the top → reach down
 * → squash on landing (dust via `onStep` exactly at touch-down). The body may reach forward / pull back (`reach`, visual only – the sim's
 * position, ranges and hits are untouched). The face turns smoothly after the body (visual yaw).
 *
 * ## Hooks for the animation (all optional, all safe to call every frame or never)
 *   - `windup(k)`: 0–1 wind-up ("Ausholen"): squashes down, pulls back and leans back while held; let go with `windup(0)` (or it fades by
 *     itself ~0.25 s after the last call). `lunge(k)`: the snap forward of a hit (stretch + lean + reach).
 *     The sim's own body actions (`Fighter.body`, part 'tackle' / 'fluegel' / 'panzer') still play as before.
 *   - `shoot(k)`: recoil of a shot (PIP's tube pumps, the body jerks back); `muzzle(out)`: the point shots come from, in world space
 *     (PIP: the tube's tip; the others: in front of the mouth).
 *   - `shield(k)`: 0–1 a glowing cell shell round the body (BORK's Cellular Fortress); 0 hides it (then it costs nothing).
 *     `shieldHit(wx, wz, k)`: a blow on it flashes the cells round that side (the body flinches a little); `shieldFading(k)`: it flickers.
 *   - The melee 'tackle' move follows the hero's real timing (gather until `COMBAT.lungeAt`, snap, `impact()` exactly when the sim
 *     lands it); PIP's `Fighter.aim` winds it up by itself; `air(k)`: Body Slam 0–1 in the air; `impact(k)`: flatten + jiggle (landing, blow).
 *   - `bounce(v)`, `poke(x, y, z, amount)` (a dent where it was hit, the body flinches away, the eyes squint), `flash(colour, k)`,
 *     `surge()` (heart beats hard), `pop(from)`.
 *   - `die()` then `fade(dt)` every picture until it returns false (≈ 1.3 s): a shudder, it melts into a flat puddle with closed eyes and
 *     sinks into the ground. src/game/game.ts keeps such blobs in `fallen`.
 *   - `hero` (read only): the hero shown, or null.
 * Cost (measured by tools/heldenwahl-check.mts, colour pass): classic 7, UMA 5, BORK 7, PIP 13 draws (its stalks and four legs);
 * plus one shadow proxy on its own layer; the shield +1 only while it shows. */
import * as THREE from 'three';
import { clamp, damp, dampAngle, easeElastic, easeOut, smooth, Spring, TAU } from '../core/math.ts';
import { at, ball, Builder, mixCol, tube } from '../gfx/builder.ts';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { groundHeight } from '../game/layout.ts';
import { PARTS, type PartId } from '../game/data.ts';
import type { Fighter } from '../game/sim.ts';
import { deform, DEFORM_GLSL, jelly, type Jelly } from './deform.ts';
import { currentBlob, eyeLayout, FACTORY_BLOB, lookSize, type BlobProfile } from '../game/blobprofile.ts';
import { COMBAT, currentHero, HEROES, type HeroId } from '../game/helden.ts';
import { makeClaw, makeDornenpanzer, makeFeeler, makeGland, makeKlettfuesse, makePlatzkapsel, makeRammfaust, makeShell, makeSpiegelhaut, makeSprungfuesse, makeStachelruecken, makeStirnauge, makeWing, partMaterial, type Claw, type Wing } from './parts.ts';

/** the painted dabs on the dome (unit direction on the body, radius as a chord); none on the face */
const SPOTS: [number, number, number, number][] = ([
  [-0.45, 0.8, 0.3, 0.17], [-0.18, 0.95, 0.06, 0.12], [0.16, 0.86, 0.42, 0.1], [-0.72, 0.56, -0.08, 0.12], [0.42, 0.88, -0.18, 0.15],
  [0.05, 0.76, -0.62, 0.16], [0.72, 0.6, 0.18, 0.09], [-0.36, 0.62, -0.66, 0.11], [-0.6, 0.66, 0.44, 0.075], [0.62, 0.56, -0.52, 0.12],
  [-0.22, 0.78, 0.6, 0.085], [0.46, 0.74, 0.46, 0.075], [-0.04, 0.9, 0.36, 0.06],
] as [number, number, number, number][]).map(([x, y, z, r]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, r]; });
const N_SPOTS = SPOTS.length;
/** how long the death takes (s) */
const DIE_TIME = 1.3;

/** the jelly shape plus BORK's thick skin and the hero's proportions (keep in step with `shaped` below) */
const SHAPE_GLSL = /* glsl */ `
${DEFORM_GLSL}
uniform vec3 uShape;
uniform float uArmor;
// BORK's thick outer skin: height (0 = groove, 1 = top of a plate / roll) and where it is (never on the face)
vec2 armor(vec3 n) {
  float face = smoothstep(0.5, 0.8, n.z) * (1.0 - smoothstep(0.35, 0.65, abs(n.y - 0.1)));
  float m = (1.0 - face) * smoothstep(-0.8, -0.5, n.y);
  float rolls = 0.5 + 0.5 * cos(n.y * 12.0 + 0.9);
  float lat = n.y * 3.4 + 0.25;
  float row = floor(lat);
  float lon = atan(n.z, n.x) * (7.0 / 6.2831853) + row * 0.5;
  vec2 f = vec2(fract(lon), fract(lat)) * 2.0 - 1.0;
  float plate = (1.0 - smoothstep(0.62, 1.0, max(abs(f.x), abs(f.y)))) * (1.0 - 0.3 * dot(f, f));
  float h = mix(rolls * 0.75, plate, smoothstep(0.0, 0.25, n.y));
  h = mix(h, 0.8, smoothstep(0.84, 0.94, n.y));
  return vec2(h, m);
}
vec3 shaped(vec3 n) {
  vec3 p = deform(n);
  if (uArmor > 0.0) { vec2 a = armor(n); p += n * (a.x * a.y * uArmor * 0.075); }
  return p * uShape;
}`;

const VS = /* glsl */ `
${SHAPE_GLSL}
uniform float uR;
varying vec3 vW, vN, vS, vL;
varying vec2 vA;
void main() {
  vec3 n = normalize(position);
  vec3 t1 = normalize(cross(n, abs(n.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(n, t1);
  vec3 p = shaped(n);
  vec3 a = shaped(normalize(n + t1 * 0.03)) - p;
  vec3 b = shaped(normalize(n + t2 * 0.03)) - p;
  vec3 N = normalize(cross(a, b));
  if (dot(N, n) < 0.0) N = -N;
  vec4 w = modelMatrix * vec4(p * uR, 1.0);
  vW = w.xyz; vS = n; vL = p;
  vA = uArmor > 0.0 ? armor(n) : vec2(1.0, 0.0);
  vN = normalize(mat3(modelMatrix) * N);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** the painted skin; `paintAt` below is the same in TypeScript – keep both in step */
const FS = /* glsl */ `
precision highp float;
uniform float uTime, uBeat, uFlashK, uR, uGloss, uArmor, uSpotK, uHemK;
uniform vec3 uLight, uFlash, uDeep, uSkin, uHeart;
uniform vec4 uCore;
uniform vec4 uSpots[${N_SPOTS}];
uniform mat3 uInv;
varying vec3 vW, vN, vS, vL;
varying vec2 vA;
${NOISE_GLSL}
vec3 paint(vec3 s, vec3 p, vec3 N, vec3 V, vec2 A, vec3 rd) {
  float y = s.y;
  // the colour: a little deeper low down, the full skin over the dome
  vec3 base = mix(mix(uSkin, uDeep, 0.38), uSkin, smoothstep(-0.55, 0.55, y));
  // darker painted dabs on the dome
  float spot = 0.0;
  for (int i = 0; i < ${N_SPOTS}; i++) {
    vec4 d = uSpots[i];
    float r = d.w * (1.0 + 0.2 * sin(s.x * 9.0 + s.z * 7.0 + float(i) * 1.7));
    spot = max(spot, smoothstep(r, r * 0.72, length(s - d.xyz)));
  }
  base = mix(base, mix(uSkin, uDeep, 0.7), spot * uSpotK * 0.9);
  // BORK's thick skin: dark grooves, lighter plate tops
  float groove = A.y * uArmor * (1.0 - smoothstep(0.05, 0.4, A.x));
  float top = A.y * uArmor * smoothstep(0.55, 1.0, A.x);
  base = mix(base, uDeep * 0.62, groove * 0.7);
  base = mix(base, uSkin * 1.1 + 0.04, top * 0.3);
  // the hem: the jelly is thinner and lighter low round the body, its edge sways a little
  float hy = -0.02 + 0.035 * sin(atan(s.z, s.x) * 3.0 + uTime * 0.9);
  float hem = smoothstep(hy + 0.03, hy - 0.08, y) * uHemK;
  float hl = (y - hy - 0.035) / 0.022;
  base = mix(base, uDeep, exp(-hl * hl) * 0.2 * uHemK);
  // the light in three soft washes, warm in the light, a cool red-violet in the shade
  float d = clamp((dot(N, uLight) + 0.42) / 1.42, 0.0, 1.0);
  float b = d * 3.0, bf = fract(b);
  float band = (b - bf + smoothstep(0.3, 0.7, bf)) / 3.0;
  d = mix(d * d * (3.0 - 2.0 * d), band, 0.6);
  vec3 c = base * mix(vec3(0.56, 0.42, 0.5), vec3(1.1, 1.02, 0.92), d);
  c += base * mix(uHeart, uSkin, 0.5) * (1.0 - d) * 0.12;
  // the hem lets the light through: lighter and hardly shaded
  c = mix(c, (mix(uSkin, uHeart, 0.3) * 1.08 + 0.07) * (0.82 + 0.25 * d), hem * 0.68);
  // looking into the jelly: UMA's nucleus is a soft warm cell glow (no pupil, no ring – the real eye is outside on the skin)
  vec3 hc = uCore.xyz;
  float dh = length(cross(hc - p, rd));
  if (uCore.w > 0.0) {
    float rad = 0.27 * (1.0 + uBeat * 0.2);
    float inside = 1.0 - smoothstep(rad * 0.22, rad, dh);
    vec3 fill = mix(uHeart, vec3(1.0, 0.97, 0.86), 0.25 + 0.45 * exp(-dh * dh * 22.0));
    c = mix(c, fill * (0.95 + uBeat * 0.2), inside * 0.7 * uCore.w);
    c += uHeart * exp(-dh * dh * 8.0) * (0.12 + uBeat * 0.25) * uCore.w * (1.0 - 0.4 * inside);
  } else {
    c = mix(c, uHeart, exp(-dh * dh * 12.0) * (0.12 + uBeat * 0.25));
  }
  // the edges: darker on the shaded side, warm light through them on the lit side
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float edge = pow(1.0 - nv, 2.2);
  float lit = clamp(dot(N, uLight) * 0.5 + 0.5, 0.0, 1.0);
  c = mix(c, c * vec3(0.72, 0.62, 0.7), edge * 0.45 * (1.0 - lit));
  c += mix(uSkin, uHeart, 0.5) * edge * 0.22 * (0.3 + lit);
  // one big soft painted highlight and a little dot beside it
  vec3 H = normalize(uLight + V * 0.7 + vec3(0.0, 0.7, 0.0));
  float h1 = dot(N, H) + 0.012 * sin(s.x * 13.0 + s.z * 11.0 + s.y * 5.0);
  float big = smoothstep(0.955, 0.972, h1);
  vec3 H2 = normalize(H + vec3(0.2, -0.08, 0.0));
  float dot2 = smoothstep(0.9955, 0.9975, dot(N, H2));
  float gl = min(uGloss, 1.0) * (1.0 - A.y * uArmor * 0.45);
  c += vec3(1.0, 0.94, 0.88) * pow(max(dot(N, H), 0.0), 18.0) * 0.22 * gl;
  c = mix(c, vec3(1.0, 0.97, 0.93), min(1.0, (big * 0.72 + dot2 * 0.8) * gl));
  return mix(c, uFlash, uFlashK);
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  // a wet skin is never quite smooth: the light wobbles a little (not in the offline preview)
  vec3 q = vS * 4.0;
  vec3 wn = vec3(vnoise(q.yz + uTime * 0.5), vnoise(q.zx - uTime * 0.4), vnoise(q.xy + uTime * 0.3)) - 0.5;
  vec3 Nw = normalize(N + wn * 0.07);
  vec3 rd = normalize(uInv * refract(-V, N, 0.74));
  vec3 c = paint(vS, vL, Nw, V, vA, rd);
  // a slow watercolour bloom in the paint
  c *= 0.965 + 0.07 * vnoise(vS.xy * 7.0 + vS.z * 3.0);
  gl_FragColor = vec4(c, 1.0);
}`;

/** BORK's Cellular Fortress (and any shield): a glowing shell of cells, additive, drawn only while it shows */
const SHIELD_VS = /* glsl */ `
varying vec3 vN, vW, vS;
void main() {
  vS = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHIELD_FS = /* glsl */ `
precision highp float;
uniform float uTime, uK, uHit, uLow;
uniform vec3 uCol, uDir;
varying vec3 vN, vW, vS;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float nv = abs(dot(normalize(vN), V));
  float lat = vS.y * 5.0;
  float row = floor(lat);
  float lon = atan(vS.z, vS.x) * (9.0 / 6.2831853) + row * 0.5;
  vec2 f = vec2(fract(lon), fract(lat)) * 2.0 - 1.0;
  float cell = smoothstep(0.72, 0.95, max(abs(f.x), abs(f.y)));
  float wave = 0.5 + 0.5 * sin(uTime * 3.0 - vS.y * 6.0);
  // a blow on the shell: the cells light up round where it struck, a ring runs out from there
  float near = dot(vS, uDir);
  float ring = exp(-pow((near - (1.0 - (1.0 - uHit) * 1.4)) / 0.12, 2.0));
  float hit = uHit * (smoothstep(0.2, 1.0, near) * (0.5 + cell) + ring * 0.9);
  // running out: the shell flickers
  float flick = 1.0 - uLow * (0.45 + 0.45 * sin(uTime * 26.0 + vS.y * 4.0));
  float a = ((pow(1.0 - nv, 2.2) * 0.85 + cell * (0.28 + 0.3 * wave) + 0.06) * flick + hit) * uK;
  gl_FragColor = vec4(mix(uCol, vec3(1.0), clamp(hit, 0.0, 0.6)) * a, a);
}`;

const sphere = new THREE.IcosahedronGeometry(1, 30);
const tmp = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const eul = new THREE.Euler(0, 0, 0, 'YXZ');
/** PIP's legs: hip height under the body and how far they splay out (radians) */
const LEG_HIP = 0.1, LEG_SPLAY = 0.5;
/** the hop: the share of a hop spent on the ground is [TOUCH, 1) + [0, LIFT) */
const LIFT = 0.12, TOUCH = 0.84;

/** what makes a hero's body its own (beside the colours and proportions of `HEROES[id].look`) */
interface Form {
  /** where the eyes sit (unit directions on the body); stalk: length of the stalks in eye radii (0 = on the skin); lid: 0 open … 1 shut */
  eyes: [number, number, number][]; stalk: number; lid: number;
  iris: string; pupil: string;
  /** the cell nucleus (x, y, z in body units, strength; 0 = the classic heart there) */
  core: [number, number, number, number];
  armor: number;
  mouth: 'smile' | 'tube'; mouthAt: [number, number, number]; mouthW: number; mouthH: number;
  /** thin legs (PIP): how many, their length (radius units) */
  legs: number; legLen: number;
  /** how far the eyes glance round on their own (0 = never) and whether each eye glances alone */
  glance: number; apart: boolean;
  /** the painted dabs and the light hem, 0–1 */
  spots: number; hem: number;
}

const FORMS: Record<HeroId, Form> = {
  uma: {
    // Gespräch 11 (Fassung 59): das echte Auge sitzt außen und ist gemalt (flache warme Scheibe, dunkler Kern); innen glüht nur der Zellkern
    eyes: [[0, 0.34, 0.94]], stalk: 0, lid: 0, iris: '#4a1f4f', pupil: '#160814',
    core: [0, 0.82, 0.1, 1], armor: 0,
    mouth: 'smile', mouthAt: [0, -0.24, 1], mouthW: 0.8, mouthH: 0.85,
    legs: 0, legLen: 0, glance: 0.42, apart: false, spots: 0.7, hem: 0.9,
  },
  pip: {
    eyes: [[-0.34, 0.86, 0.38], [0.34, 0.86, 0.38]], stalk: 1.7, lid: 0, iris: '#0b5a62', pupil: '#031d22',
    core: [0, 0.62, 0, 0], armor: 0,
    mouth: 'tube', mouthAt: [0, 0.02, 1], mouthW: 1, mouthH: 1,
    legs: 4, legLen: 0.55, glance: 0.55, apart: true, spots: 0.6, hem: 0.8,
  },
  bork: {
    eyes: [[-0.3, 0.44, 0.85], [0.3, 0.44, 0.85]], stalk: 0, lid: 0.55, iris: '#2a1404', pupil: '#120801',
    core: [0, 0.5, 0, 0], armor: 1,
    mouth: 'smile', mouthAt: [0, -0.08, 1], mouthW: 1.9, mouthH: 0.7,
    legs: 0, legLen: 0, glance: 0.2, apart: false, spots: 0, hem: 0.5,
  },
};
/** the classic blob: a tiny "ω" mouth like the design */
const CLASSIC_MOUTH = 0.62;
/** the design's red blob: used when the classic blob wears the factory colours */
export const DESIGN = { skin: '#ee5745', deep: '#b42a34', heart: '#ffb48a' } as const;

/** the warm dark ink of the outline and the eye rings, from the body's deep colour */
export function inkOf(deep: THREE.ColorRepresentation, out = new THREE.Color()) {
  return out.set(deep).multiplyScalar(0.62).lerp(new THREE.Color('#3a1a10'), 0.25);
}

/** the hero the player's blob shows: the chosen one, unless the GM's character editor gave the blob a look of its own (then that look, classic) */
export function playerHero(p: Pick<BlobProfile, 'look'> = currentBlob()): HeroId | null {
  const a = p.look as unknown as Record<string, unknown>, f = FACTORY_BLOB.look as unknown as Record<string, unknown>;
  for (const k of Object.keys(f)) if (a[k] !== f[k]) return null;
  return currentHero();
}

/** BORK's skin as in the GLSL `armor`: height, where */
function armor2(nx: number, ny: number, nz: number): [number, number] {
  const face = smooth(0.5, 0.8, nz) * (1 - smooth(0.35, 0.65, Math.abs(ny - 0.1)));
  const m = (1 - face) * smooth(-0.8, -0.5, ny);
  const rolls = 0.5 + 0.5 * Math.cos(ny * 12 + 0.9);
  const lat = ny * 3.4 + 0.25, row = Math.floor(lat);
  const lon = Math.atan2(nz, nx) * (7 / TAU) + row * 0.5;
  const fx = (lon - Math.floor(lon)) * 2 - 1, fy = (lat - row) * 2 - 1;
  const plate = (1 - smooth(0.62, 1, Math.max(Math.abs(fx), Math.abs(fy)))) * (1 - 0.3 * (fx * fx + fy * fy));
  let h = rolls * 0.75 + (plate - rolls * 0.75) * smooth(0, 0.25, ny);
  h += (0.8 - h) * smooth(0.84, 0.94, ny);
  return [h, m];
}
/** BORK's skin height, as in the GLSL `armor` (height × where) */
function armorAt(nx: number, ny: number, nz: number) { const [h, m] = armor2(nx, ny, nz); return h * m; }

const cA = new THREE.Color(), cB = new THREE.Color(), cC = new THREE.Color();

export class BlobView {
  readonly group = new THREE.Group();
  /** turns with the blob */
  readonly body = new THREE.Group();
  readonly shadowProxy: THREE.Mesh;
  readonly jelly = jelly();
  /** the hero shown (src/game/helden.ts), null = the classic blob of the character editor */
  readonly hero: HeroId | null;
  /** the outline's ink and width (world units) */
  readonly ink = new THREE.Color();
  readonly inkW = 0.034;
  private form: Form | null;
  /** width, height, depth of the body (1 = classic) */
  private shape = new THREE.Vector3(1, 1, 1);
  private mat: THREE.ShaderMaterial;
  private partMat = partMaterial();
  /** per eye: `g` sits on the skin (or the stalk's tip) and turns, `ball` blinks, `pupil` looks */
  private eyes: { g: THREE.Group; ball: THREE.Group; pupil: THREE.Group; n: THREE.Vector3; lx: number; ly: number; gx: number; gy: number; next: number }[] = [];
  private stalkGeo: THREE.BufferGeometry | null = null;
  private eyeGeo: [THREE.BufferGeometry, THREE.BufferGeometry];
  private eyeMat = partMaterial();
  private edgeMat: THREE.ShaderMaterial;
  /** the classic blob's eyes are the design's tiny black dots */
  private dots: boolean;
  /** the look of the profile (src/game/blobprofile.ts): eyes, their size, body size, wobble */
  private eyeCount = 0;
  private eyeK = 1;
  private sizeK = 1;
  private wobK = 1;
  private mouth: THREE.Mesh;
  private legs: { root: THREE.Group; x: number; z: number; ph: number }[] = [];
  private legGeo: THREE.BufferGeometry | null = null;
  private stand = 0;
  private shieldMesh: THREE.Mesh | null = null;
  private shieldMat: THREE.ShaderMaterial | null = null;
  private shieldK = 0;
  private shieldTo = 0;
  private windK = 0;
  private windTo = 0;
  private windAt = 0;
  /** Body Slam in the air: 0–1 of the leap (held like the wind-up), and the last value (the landing is when it stops) */
  private airK = 0;
  private airAt = -9;
  /** the shield: flash of the last blow on it (fades), where it struck (body space), how close it is to running out */
  private shieldHitK = 0;
  private shieldDir = new THREE.Vector3(0, 0, 1);
  private shieldLow = 0;
  /** the melee move seen last, whether it snapped forward yet and whether its impact already showed (once, exactly when the sim lands it) */
  private lastMove: object | null = null;
  private struck = false;
  private snapped = false;
  private pump = 0;
  private squash = new Spring(1, 210, 11);
  private leanX = new Spring(0, 120, 10);
  private leanZ = new Spring(0, 120, 10);
  private stretch = new Spring(0, 260, 15);
  /** the body reaches forward (+) or pulls back (−), radius units; visual only */
  private reach = new Spring(0, 170, 13);
  /** the face follows the sim's heading smoothly */
  private yaw = NaN;
  /** how much the hop shows (fades in and out, so starting and stopping never jump) */
  private hopW = 0;
  private hopLift = 0;
  private dentT = 0;
  private beat = 0;
  private flashK = 0;
  private hurtT = 0;
  private squint = 0;
  /** the death: time since `die()` (−1 = alive), and the fighter it was last seen as */
  private dieT = -1;
  private ghost: Fighter | null = null;
  private lastB: Fighter | null = null;
  private claws: Claw[] = [];
  private wings: Wing[] = [];
  private shell: THREE.Group | null = null;
  private gland: THREE.Group | null = null;
  private feelers: { root: THREE.Group; tip: THREE.Vector3; s: number }[] = [];
  // Auftrag 004: the new mutations' visible parts
  private stirnauge: THREE.Group | null = null;
  private dornenpanzer: THREE.Group | null = null;
  private spiegelhaut: THREE.Group | null = null;
  private rammfauste: THREE.Group[] = [];
  private stachelruecken: THREE.Group | null = null;
  private klettfuesse: THREE.Group | null = null;
  private sprungfuesse: THREE.Group | null = null;
  private platzkapsel: THREE.Group | null = null;
  private level = new Map<PartId, number>();
  private grown = new Map<PartId, number>();
  private blink = 2;
  private phase = 0;
  private t = 0;
  private last = new THREE.Vector2();
  private placed = false;
  height = 0;
  radius = 1.04;
  private appear = 1;
  private mouthOpen = 0;
  /** the face slides round and up so it stays toward the eye even when the body hunts away from it */
  private faceTurn = 0;
  private faceUp = 0;
  onStep: ((x: number, z: number) => void) | null = null;

  /** `profile`: the look of the GM's character editor; missing = what counts now (the factory without storage).
   * `hero`: draw this hero (src/game/helden.ts) instead of the profile's colours and eyes; the profile still gives size (Riesenwuchs) and wobble. */
  constructor(profile: Pick<BlobProfile, 'look' | 'mods'> = currentBlob(), hero: HeroId | null = null) {
    this.hero = hero && HEROES[hero] ? hero : null;
    this.form = this.hero ? FORMS[this.hero] : null;
    this.dots = !this.form;
    const look = this.hero ? HEROES[this.hero].look : null;
    if (look) this.shape.set(look.width, look.height, (1 + look.width) / 2);
    else this.shape.set(1.06, 0.9, 1.04); // the design's dome: a little wider and lower
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...SHARED,
        uR: { value: 0.84 }, uSquash: { value: 1 }, uWob: { value: 0.03 }, uLean: { value: this.jelly.lean }, uStretch: { value: this.jelly.stretch }, uDent: { value: this.jelly.dents },
        uBeat: { value: 0 }, uGloss: { value: 1 }, uRim: { value: this.ink }, uFlash: { value: new THREE.Color('#ffffff') }, uFlashK: { value: 0 }, uInv: { value: new THREE.Matrix3() },
        uDeep: { value: new THREE.Color('#a8125e') }, uSkin: { value: new THREE.Color('#ff6a5c') }, uHeart: { value: new THREE.Color('#ffb62e') },
        uShape: { value: this.shape }, uArmor: { value: this.form?.armor ?? 0 },
        uCore: { value: new THREE.Vector4(...(this.form?.core ?? [0, 0.52, 0, 0])) },
        uSpotK: { value: this.form?.spots ?? 1 }, uHemK: { value: this.form?.hem ?? 1 },
        uSpots: { value: SPOTS.map(([x, y, z, r]) => new THREE.Vector4(x, y, z, r)) },
      },
      vertexShader: VS, fragmentShader: FS,
    });
    const skin = new THREE.Mesh(sphere, this.mat);
    skin.frustumCulled = false;
    this.body.add(skin);
    const edge = this.edgeMat = new THREE.ShaderMaterial({
      uniforms: { ...this.mat.uniforms, uInkW: { value: this.inkW } },
      vertexShader: `${SHAPE_GLSL}\nuniform float uR, uInkW;\nvoid main() { vec3 n = normalize(position); vec3 p = shaped(n) * uR; vec4 w = modelMatrix * vec4(p, 1.0); w.xyz += normalize(mat3(modelMatrix) * n) * uInkW; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uRim;\nvoid main() { gl_FragColor = vec4(uRim, 1.0); }`,
      side: THREE.BackSide,
    });
    const rim = new THREE.Mesh(sphere, edge);
    rim.frustumCulled = false;
    this.body.add(rim);

    const f = this.form;
    const deepC = look?.deep ?? (profile.look.deep === FACTORY_BLOB.look.deep && profile.look.skin === FACTORY_BLOB.look.skin ? DESIGN.deep : profile.look.deep);
    const ink = inkOf(deepC);
    const white = new Builder();
    if (this.dots) {
      // the design's eyes: a tiny black oval (its own little ink), the catch lights ride on the pupil
      white.add(ball(16, 12), at(0, 0, 0, 0, 0, 0, 0.36, 0.46, 0.3), '#1c0c10', 0.75);
    } else if (this.hero === 'uma') {
      // UMA's real eye (Gespräch 11, Fassung 59): a flat painted warm disc with a warm ink rim, instead of the old bulging white ball
      white.add(ball(20, 14), at(0, 0, -0.045, 0, 0, 0, 1.08, 1.14, 0.40), () => ink.clone(), 0.2);
      white.add(ball(26, 20), at(0, 0, 0, 0, 0, 0, 1, 1.05, 0.36), (_p, n) => new THREE.Color('#fff3c8').lerp(new THREE.Color('#ecc487'), clamp(-n.y * 0.8)), 0.88, 0.12);
    } else {
      // a painted eye: an ink ring behind a cream white
      white.add(ball(20, 14), at(0, 0, -0.05, 0, 0, 0, 1.08, 1.2, 0.76), () => ink.clone(), 0.2);
      white.add(ball(26, 20), at(0, 0, 0, 0, 0, 0, 1, 1.12, 0.78), (_p, n) => new THREE.Color('#fffaf0').lerp(new THREE.Color('#e6d6d8'), clamp(-n.y * 0.8)), 0.9, 0.12);
    }
    if (f && look && f.stalk > 0) {
      // the stalk reaches from inside the body up to the eye ball (the group's origin), in eye radii; its own shape so a blink closes only the ball
      const st = new Builder();
      st.add(tube([new THREE.Vector3(0, 0, -f.stalk - 0.9), new THREE.Vector3(0, -0.12, -f.stalk * 0.5), new THREE.Vector3(0, 0, -0.55)], (t) => 0.3 - t * 0.08, 10, 8),
        at(0, 0, 0), (p) => mixCol(look.deep, look.skin, clamp((p.z + f.stalk + 0.9) / (f.stalk + 0.4))).clone(), 0.75);
      this.stalkGeo = st.build();
    }
    if (f && look && f.lid > 0) {
      // heavy sleepy lids: a cap of skin over the top of the eye (BORK); its rim is painted darker
      const cap = new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI * (0.32 + f.lid * 0.24));
      white.add(cap, at(0, 0.02, 0, 0.2, 0, 0, 1.14, 1.24, 1.16), (p) => mixCol(look.skin, look.deep, smooth(0.5, 0.12, p.y) * 0.85).clone(), 0.55);
      cap.dispose();
    }
    const whiteGeo = white.build();
    const iris = new Builder();
    if (this.dots) {
      iris.add(ball(8, 6), at(-0.1, 0.17, 0.26, 0, 0, 0, 0.12), '#ffffff', 1, 1);
      iris.add(ball(6, 4), at(0.1, -0.15, 0.27, 0, 0, 0, 0.055), '#ffe6e0', 1, 1);
    } else if (this.hero === 'uma') {
      // the painted iris: a smaller warm plum ring and dark kernel, sitting on the flat disc with the big catch lights
      iris.add(ball(22, 16), at(0, 0, 0.28, 0, 0, 0, 0.54, 0.60, 0.16), f?.iris ?? '#4a1f4f', 0.9);
      iris.add(ball(18, 14), at(0, -0.02, 0.36, 0, 0, 0, 0.36, 0.42, 0.12), f?.pupil ?? '#160814', 1);
      iris.add(ball(12, 10), at(-0.18, 0.22, 0.44, 0, 0, 0, 0.2, 0.2, 0.09), '#ffffff', 1, 1);
      iris.add(ball(8, 6), at(0.2, -0.18, 0.44, 0, 0, 0, 0.085, 0.085, 0.05), '#fff0e8', 1, 1);
    } else {
      iris.add(ball(22, 16), at(0, 0, 0.58, 0, 0, 0, 0.62, 0.68, 0.26), f?.iris ?? '#3a0d55', 0.9);
      iris.add(ball(18, 14), at(0, -0.02, 0.72, 0, 0, 0, 0.42, 0.48, 0.17), f?.pupil ?? '#12051f', 1);
      iris.add(ball(12, 10), at(-0.2, 0.25, 0.9, 0, 0, 0, 0.22), '#ffffff', 1, 1);
      iris.add(ball(8, 6), at(0.22, -0.2, 0.9, 0, 0, 0, 0.09), '#fff0e8', 1, 1);
    }
    const irisGeo = iris.build();
    this.eyeGeo = [whiteGeo, irisGeo];
    const eyeMat = this.eyeMat;
    const mouth = new Builder();
    if (f?.mouth === 'tube' && look) {
      // PIP: a tube pointing forward (local +z), a lip round its tip and a dark hole; built in radius units
      mouth.add(tube([new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0, -0.01, 0.2), new THREE.Vector3(0, 0.01, 0.46)], (t) => 0.1 - t * 0.03, 12, 12), at(0, 0, 0),
        (p) => mixCol(look.skin, look.deep, clamp(p.z * 2.4)).clone(), 0.85);
      mouth.add(new THREE.TorusGeometry(0.07, 0.026, 8, 18), at(0, 0.01, 0.47), look.heart, 0.9, 0.35);
      mouth.add(new THREE.CircleGeometry(0.066, 16), at(0, 0.01, 0.472), '#06262a', 0.2);
    } else {
      // Gespräch 11 (Fassung 59): heroes get the same minimal painted cat mouth ":3" as the classic blob – just two little ink arcs
      const lip = f ? ink.clone().multiplyScalar(0.88) : new THREE.Color('#2a0c10');
      for (const s of [-1, 1]) mouth.add(new THREE.TorusGeometry(0.5, 0.2, 6, 12, Math.PI), at(s * 0.5, 0, 0, 0, 0, Math.PI), () => lip, 0.4);
    }
    this.mouth = new THREE.Mesh(mouth.build(), eyeMat);
    this.body.add(this.mouth);
    this.group.add(this.body);

    if (f && look && f.legs) {
      // PIP's thin legs: hip at the origin, foot at -legLen (radius units), a little knee outward; four share one shape
      const L = f.legLen, b = new Builder();
      b.add(tube([new THREE.Vector3(0, 0.06, 0), new THREE.Vector3(0.05, -L * 0.5, 0.01), new THREE.Vector3(0, -L + 0.03, 0.02)], (t) => 0.05 - t * 0.022, 10, 6), at(0, 0, 0),
        (p) => mixCol(look.deep, look.skin, clamp(-p.y / L)).clone(), 0.6);
      b.add(ball(10, 8), at(0, -L + 0.02, 0.05, 0, 0, 0, 0.065, 0.045, 0.09), look.deep, 0.7);
      this.legGeo = b.build();
      const n = f.legs;
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), root = new THREE.Group();
        root.add(new THREE.Mesh(this.legGeo, eyeMat));
        this.body.add(root);
        // diagonal pairs step together: front left with back right
        this.legs.push({ root, x: side * 0.5, z: row ? -0.26 : 0.3, ph: (row + (side > 0 ? 1 : 0)) % 2 ? 0.5 : 0 });
      }
    }

    this.shadowProxy = new THREE.Mesh(ball(18, 12), new THREE.MeshBasicMaterial());
    this.shadowProxy.layers.set(1);
    this.group.add(this.shadowProxy);
    this.setLook(profile);
  }

  /** take the look of a profile: colours and gloss at once; the eyes are built again when their number changes.
   * A hero keeps its own colours and eyes; only size (and Riesenwuchs) and wobble come from the profile.
   * The classic blob in the factory colours wears the design's red. */
  setLook(p: Pick<BlobProfile, 'look' | 'mods'>) {
    const u = this.mat.uniforms, h = this.hero ? HEROES[this.hero].look : null;
    const design = !h && p.look.skin === FACTORY_BLOB.look.skin && p.look.deep === FACTORY_BLOB.look.deep;
    const l = h ?? (design ? { ...p.look, ...DESIGN } : p.look);
    (u.uSkin.value as THREE.Color).set(l.skin);
    (u.uDeep.value as THREE.Color).set(l.deep);
    (u.uHeart.value as THREE.Color).set(design && p.look.heart !== FACTORY_BLOB.look.heart ? p.look.heart : l.heart);
    inkOf(l.deep, this.ink);
    u.uGloss.value = h ? (this.hero === 'bork' ? 0.85 : 1) : p.look.gloss;
    this.sizeK = lookSize(p);
    this.wobK = p.look.wobble * (this.hero === 'uma' ? 1.25 : this.hero === 'bork' ? 0.75 : 1);
    const lay = this.form ? { at: this.form.eyes, scale: 1 } : eyeLayout(p.look.eyes);
    this.eyeK = lay.scale * (h ? h.eyeSize : p.look.eyeSize);
    if (lay.at.length === this.eyeCount) return;
    this.eyeCount = lay.at.length;
    for (const e of this.eyes) this.body.remove(e.g);
    this.eyes = lay.at.map(([x, y, z], i) => {
      const g = new THREE.Group(), ball = new THREE.Group(), pupil = new THREE.Group();
      if (this.stalkGeo) g.add(new THREE.Mesh(this.stalkGeo, this.eyeMat));
      ball.add(new THREE.Mesh(this.eyeGeo[0], this.eyeMat));
      pupil.add(new THREE.Mesh(this.eyeGeo[1], this.eyeMat));
      ball.add(pupil);
      g.add(ball);
      this.body.add(g);
      return { g, ball, pupil, n: new THREE.Vector3(x, y, z).normalize(), lx: 0, ly: 0, gx: 0, gy: 0, next: 0.6 + i * 0.7 };
    });
  }

  /** free what only this blob uses (the shared sphere stays; parts' shared shapes stay too). For a short-lived blob like the GM preview. */
  dispose() {
    this.mat.dispose(); this.edgeMat.dispose(); this.partMat.dispose(); this.eyeMat.dispose();
    for (const g of this.eyeGeo) g.dispose();
    this.mouth.geometry.dispose();
    this.legGeo?.dispose();
    this.stalkGeo?.dispose();
    this.shieldMat?.dispose();
    this.shadowProxy.geometry.dispose(); (this.shadowProxy.material as THREE.Material).dispose();
  }

  /** make the visible parts match what the simulation owns; new ones grow out */
  setParts(parts: Map<PartId, number>) {
    for (const [id, lv] of parts) {
      if (id === 'tackle' || this.level.get(id) === lv) continue;
      this.level.set(id, lv);
      this.grown.set(id, 0);
      // Gespräch 2: neue Mutationen zeigen das Körperteil ihrer geliehenen Grundmutation (passive: Stirnauge)
      const art = PARTS[id].art;
      const sid: PartId = art && art !== 'passiv' ? art as PartId : art === 'passiv' ? 'stirnauge' : id;
      if (sid === 'schere') {
        for (const c of this.claws) this.body.remove(c.root);
        this.claws = [-1, 1].map((s) => makeClaw(this.partMat, s));
        for (const c of this.claws) this.body.add(c.root);
      } else if (sid === 'fluegel' && !this.wings.length) {
        this.wings = [makeWing(-1, false), makeWing(1, false), makeWing(-1, true), makeWing(1, true)];
        for (const w of this.wings) this.body.add(w.pivot);
      } else if (sid === 'panzer') {
        if (this.shell) this.body.remove(this.shell);
        this.shell = makeShell(this.partMat, lv);
        this.body.add(this.shell);
      } else if (sid === 'sporen' && !this.gland) {
        this.gland = makeGland(this.partMat);
        this.body.add(this.gland);
      } else if (sid === 'fuehler' && !this.feelers.length) {
        this.feelers = [-1, 1].map((s) => ({ ...makeFeeler(this.partMat, s), s }));
        for (const f of this.feelers) this.body.add(f.root);
      } else if (sid === 'stirnauge') {
        if (this.stirnauge) this.body.remove(this.stirnauge);
        this.stirnauge = makeStirnauge(this.partMat); this.body.add(this.stirnauge);
      } else if (sid === 'dornenpanzer') {
        if (this.dornenpanzer) this.body.remove(this.dornenpanzer);
        this.dornenpanzer = makeDornenpanzer(this.partMat, lv); this.body.add(this.dornenpanzer);
      } else if (sid === 'spiegelhaut') {
        if (this.spiegelhaut) this.body.remove(this.spiegelhaut);
        this.spiegelhaut = makeSpiegelhaut(this.partMat, lv); this.body.add(this.spiegelhaut);
      } else if (sid === 'rammfaust') {
        for (const g of this.rammfauste) this.body.remove(g);
        this.rammfauste = [-1, 1].map(() => { const g = makeRammfaust(this.partMat, lv); this.body.add(g); return g; });
      } else if (sid === 'stachelruecken') {
        if (this.stachelruecken) this.body.remove(this.stachelruecken);
        this.stachelruecken = makeStachelruecken(this.partMat, lv); this.body.add(this.stachelruecken);
      } else if (sid === 'klettfuesse') {
        if (this.klettfuesse) this.body.remove(this.klettfuesse);
        this.klettfuesse = makeKlettfuesse(this.partMat, lv); this.body.add(this.klettfuesse);
      } else if (sid === 'sprungfuesse') {
        if (this.sprungfuesse) this.body.remove(this.sprungfuesse);
        this.sprungfuesse = makeSprungfuesse(this.partMat, lv); this.body.add(this.sprungfuesse);
      } else if (sid === 'platzkapsel') {
        if (this.platzkapsel) this.body.remove(this.platzkapsel);
        this.platzkapsel = makePlatzkapsel(this.partMat, lv); this.body.add(this.platzkapsel);
      }
    }
  }

  pop(scaleFrom = 0.3) { this.appear = scaleFrom; this.squash.kick(4); }
  bounce(v: number) { this.squash.kick(v); }
  /** a blow: a dent where it struck, the body flinches away from it and jiggles, the eyes squint for a moment */
  poke(wx: number, wy: number, wz: number, amount: number) {
    tmp.set(wx, wy, wz).applyAxisAngle(up, -this.body.rotation.y).normalize();
    const d = this.jelly.dents[this.dentT++ % 3];
    d.set(tmp.x, tmp.y, tmp.z, amount);
    this.squash.kick(-amount * 5);
    this.leanX.kick(-tmp.x * amount * 6);
    this.leanZ.kick(-tmp.z * amount * 6);
    this.reach.kick(-tmp.z * amount * 3);
    this.jelly.wob = Math.max(this.jelly.wob, 0.04 + amount * 0.12);
    this.hurtT = Math.max(this.hurtT, 0.12 + amount * 0.6);
  }
  flash(colour: string, k = 0.8) { (this.mat.uniforms.uFlash.value as THREE.Color).set(colour); this.flashK = k; }
  surge() { this.beat = 1; }

  /** wind-up ("Ausholen") 0–1: squashes down, pulls back and leans back while held; 0 lets go (it also fades by itself shortly after the last call) */
  windup(k: number) { this.windTo = clamp(k); this.windAt = this.t; }
  /** the snap forward of a hit: stretch, lean and reach into it */
  lunge(k = 1) {
    this.windTo = 0; this.windK *= 0.3;
    this.stretch.kick(7 * k); this.leanZ.kick(3.2 * k); this.squash.kick(1.5 * k); this.reach.kick(3 * k);
    this.mouthOpen = Math.max(this.mouthOpen, 0.8 * k);
  }
  /** recoil of a shot: PIP's tube pumps, the body jerks back a little and settles */
  shoot(k = 1) {
    this.pump = Math.min(1.4, this.pump + k);
    this.leanZ.kick(-2.4 * k); this.squash.kick(-1.2 * k); this.reach.kick(-1.6 * k);
  }
  /** the impact of a blow or a landing: the body flattens hard, bulges sideways and jiggles (1 = a tackle; 2+ = Body Slam) */
  impact(k = 1) {
    this.squash.x = Math.min(this.squash.x, 1 - 0.22 * Math.min(k, 2));
    this.squash.kick(-3.4 * k);
    this.stretch.kick(-5 * k);
    this.reach.kick(-1.2 * Math.min(k, 2));
    const d = this.jelly.dents[this.dentT++ % 3];
    d.set(0, -0.15, 1, 0.16 * Math.min(k, 1.6));
    this.jelly.wob = Math.max(this.jelly.wob, 0.07 * Math.min(k, 2));
    this.mouthOpen = Math.max(this.mouthOpen, 0.6);
  }
  /** Body Slam: 0–1 of the leap (call every picture while it flies; it lets go by itself ~0.15 s after the last call) */
  air(k: number) { this.airK = clamp(k); this.airAt = this.t; }
  /** a blow taken by the shield: the cells flash round where it struck (world direction from the blob toward the attacker), the body flinches */
  shieldHit(wx: number, wz: number, k = 1) {
    this.shieldDir.set(wx, 0.25, wz).applyAxisAngle(up, -this.body.rotation.y).normalize();
    this.shieldHitK = Math.max(this.shieldHitK, clamp(k));
    this.leanX.kick(-this.shieldDir.x * 0.9 * k); this.leanZ.kick(-this.shieldDir.z * 0.9 * k);
  }
  /** 0 = the shield is fine, 1 = about to run out (it flickers) */
  shieldFading(k: number) { this.shieldLow = clamp(k); }

  /** the blob dies: a shudder, then it melts flat and sinks; call `fade(dt)` every picture until it returns false */
  die() {
    if (this.dieT >= 0) return;
    this.dieT = 0;
    const b = this.lastB;
    this.ghost = { ...(b ?? {}), x: b?.x ?? this.group.position.x, z: b?.z ?? this.group.position.z, r: b?.r ?? 0.72, yaw: b?.yaw ?? 0, hp: 0, max: 1, body: null, overlays: [], aim: null } as unknown as Fighter;
    this.squash.kick(4.5);
    this.jelly.wob = Math.max(this.jelly.wob, 0.1);
    this.windTo = 0; this.airK = 0; this.shieldTo = 0;
  }
  /** one picture of the death; false when it is over (the caller removes the group) */
  fade(dt: number) {
    if (!this.ghost) return false;
    this.update(dt, this.ghost, false, null);
    return this.dieT < DIE_TIME;
  }
  /** dead and melting */
  get dying() { return this.dieT >= 0; }

  /** a glowing cell shell round the body, 0–1 (0 = hidden) */
  shield(k: number) {
    this.shieldTo = clamp(k);
    if (this.shieldTo > 0 && !this.shieldMesh) {
      const look = this.hero ? HEROES[this.hero].look : null;
      this.shieldMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: SHARED.uTime, uK: { value: 0 }, uHit: { value: 0 }, uLow: { value: 0 }, uDir: { value: this.shieldDir },
          uCol: { value: new THREE.Color(look?.heart ?? '#ffe8a0').lerp(new THREE.Color('#fff6d0'), 0.3) },
        },
        vertexShader: SHIELD_VS, fragmentShader: SHIELD_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      this.shieldMesh = new THREE.Mesh(ball(28, 18), this.shieldMat);
      this.shieldMesh.visible = false;
      this.shieldMesh.frustumCulled = false;
      this.group.add(this.shieldMesh);
    }
  }

  /** where shots come from, in world space: PIP's tube tip, the others just in front of the mouth */
  muzzle(out = new THREE.Vector3()) {
    this.mouth.updateWorldMatrix(true, false);
    if (this.form?.mouth === 'tube') return out.set(0, 0.01, 0.52).applyMatrix4(this.mouth.matrixWorld);
    return out.set(0, -0.2, 2.2).applyMatrix4(this.mouth.matrixWorld);
  }

  /** a point of the shaped body (radius units, body space) */
  private shaped(j: Jelly, time: number, nx: number, ny: number, nz: number, out: THREE.Vector3) {
    deform(j, time, nx, ny, nz, out);
    if (this.form?.armor) {
      const a = armorAt(nx, ny, nz) * this.form.armor * 0.075, l = Math.hypot(nx, ny, nz) || 1;
      out.x += (nx / l) * a; out.y += (ny / l) * a; out.z += (nz / l) * a;
    }
    out.x *= this.shape.x; out.y *= this.shape.y; out.z *= this.shape.z;
    return out;
  }

  /** a point on the skin in world space */
  socket(n: THREE.Vector3, out: THREE.Vector3, sink = 0) {
    this.shaped(this.jelly, SHARED.uTime.value, n.x, n.y, n.z, out).multiplyScalar(this.radius - sink);
    out.y += this.stand;
    out.applyAxisAngle(up, this.body.rotation.y).add(this.group.position);
    out.x += this.body.position.x; out.z += this.body.position.z;
    return out;
  }

  /** the painted skin colour of one point, exactly as `paint()` in the skin's GLSL but without the wet wobble of the light and the paper
   * bloom – for the offline preview (tools/vorschau-helden.mts). `s`: unit direction on the body; `p`: the shaped point (body space, radius
   * units); `N`, `V`: normal and the way to the eye (world); `rd`: the view ray bent into the jelly (body space) */
  paintAt(s: THREE.Vector3, p: THREE.Vector3, N: THREE.Vector3, V: THREE.Vector3, rd: THREE.Vector3, out = new THREE.Color()) {
    const u = this.mat.uniforms, L = SHARED.uLight.value as THREE.Vector3, t = SHARED.uTime.value;
    const skin = u.uSkin.value as THREE.Color, deep = u.uDeep.value as THREE.Color, heart = u.uHeart.value as THREE.Color;
    const arm = u.uArmor.value as number, spotK = u.uSpotK.value as number, hemK = u.uHemK.value as number, beat = u.uBeat.value as number;
    const core = u.uCore.value as THREE.Vector4;
    const [ax, ay] = arm > 0 ? armor2(s.x, s.y, s.z) : [1, 0];
    const y = s.y;
    const c = out.copy(skin).lerp(deep, 0.38).lerp(skin, smooth(-0.55, 0.55, y));
    let spot = 0;
    SPOTS.forEach((d, i) => {
      const r = d[3] * (1 + 0.2 * Math.sin(s.x * 9 + s.z * 7 + i * 1.7));
      spot = Math.max(spot, smooth(r, r * 0.72, Math.hypot(s.x - d[0], s.y - d[1], s.z - d[2])));
    });
    c.lerp(cA.copy(skin).lerp(deep, 0.7), spot * spotK * 0.9);
    const groove = ay * arm * (1 - smooth(0.05, 0.4, ax)), top = ay * arm * smooth(0.55, 1, ax);
    c.lerp(cA.copy(deep).multiplyScalar(0.62), groove * 0.7);
    c.lerp(cA.copy(skin).multiplyScalar(1.1).addScalar(0.04), top * 0.3);
    const hy = -0.02 + 0.035 * Math.sin(Math.atan2(s.z, s.x) * 3 + t * 0.9);
    const hem = smooth(hy + 0.03, hy - 0.08, y) * hemK;
    c.lerp(deep, Math.exp(-(((y - hy - 0.035) / 0.022) ** 2)) * 0.2 * hemK);
    const base = cB.copy(c);
    const nl = N.dot(L);
    let d = clamp((nl + 0.42) / 1.42);
    const b3 = d * 3, bf = b3 - Math.floor(b3);
    const band = (b3 - bf + smooth(0.3, 0.7, bf)) / 3;
    d = d * d * (3 - 2 * d) + (band - d * d * (3 - 2 * d)) * 0.6;
    c.setRGB(base.r * (0.56 + (1.1 - 0.56) * d), base.g * (0.42 + (1.02 - 0.42) * d), base.b * (0.5 + (0.92 - 0.5) * d));
    cA.copy(heart).lerp(skin, 0.5);
    c.r += base.r * cA.r * (1 - d) * 0.12; c.g += base.g * cA.g * (1 - d) * 0.12; c.b += base.b * cA.b * (1 - d) * 0.12;
    c.lerp(cA.copy(skin).lerp(heart, 0.3).multiplyScalar(1.08).addScalar(0.07).multiplyScalar(0.82 + 0.25 * d), hem * 0.68);
    const hc = tmpA.set(core.x, core.y, core.z);
    const dh = tmpB.copy(hc).sub(p).cross(rd).length();
    if (core.w > 0) {
      const rad = 0.27 * (1 + beat * 0.2);
      const inside = 1 - smooth(rad * 0.22, rad, dh);
      const fill = cA.copy(heart).lerp(cC.setRGB(1, 0.97, 0.86), 0.25 + 0.45 * Math.exp(-dh * dh * 22));
      c.lerp(fill.multiplyScalar(0.95 + beat * 0.2), inside * 0.7 * core.w);
      const g = Math.exp(-dh * dh * 8) * (0.12 + beat * 0.25) * core.w * (1 - 0.4 * inside);
      c.r += heart.r * g; c.g += heart.g * g; c.b += heart.b * g;
    } else c.lerp(heart, Math.exp(-dh * dh * 12) * (0.12 + beat * 0.25));
    const nv = clamp(N.dot(V)), edge = (1 - nv) ** 2.2, lit = clamp(nl * 0.5 + 0.5);
    const e1 = edge * 0.45 * (1 - lit);
    c.setRGB(c.r * (1 - e1 * 0.28), c.g * (1 - e1 * 0.38), c.b * (1 - e1 * 0.3));
    cA.copy(skin).lerp(heart, 0.5).multiplyScalar(edge * 0.22 * (0.3 + lit));
    c.add(cA);
    const H = tmpA.copy(V).multiplyScalar(0.7).add(L).add(tmp.set(0, 0.7, 0)).normalize();
    const nh = N.dot(H);
    const big = smooth(0.955, 0.972, nh + 0.012 * Math.sin(s.x * 13 + s.z * 11 + s.y * 5));
    const H2 = tmpB.copy(H).add(tmp.set(0.2, -0.08, 0)).normalize();
    const dot2 = smooth(0.9955, 0.9975, N.dot(H2));
    const gl = Math.min(u.uGloss.value as number, 1) * (1 - ay * arm * 0.45);
    const sh = Math.max(nh, 0) ** 18 * 0.22 * gl;
    c.r += sh; c.g += sh * 0.94; c.b += sh * 0.88;
    c.lerp(cA.setRGB(1, 0.97, 0.93), Math.min(1, (big * 0.72 + dot2 * 0.8) * gl));
    return c.lerp(u.uFlash.value as THREE.Color, u.uFlashK.value as number);
  }

  tip(i: number, out: THREE.Vector3) {
    const f = this.feelers[i];
    if (!f) return this.socket(tmpB.set(0, 1, 0), out);
    f.root.updateWorldMatrix(true, false);
    return out.copy(f.tip).applyMatrix4(f.root.matrixWorld);
  }

  nozzle(out: THREE.Vector3) {
    if (!this.gland) return this.socket(tmpB.set(0, 0.2, 1).normalize(), out);
    this.gland.updateWorldMatrix(true, false);
    return out.set(0, 0.63, 0.52).applyMatrix4(this.gland.matrixWorld);
  }

  private attach(o: THREE.Object3D, nx: number, ny: number, nz: number, time: number, sink: number, size: number) {
    tmpA.set(nx, ny, nz).normalize();
    this.shaped(this.jelly, time, tmpA.x, tmpA.y, tmpA.z, tmp);
    o.position.copy(tmp).multiplyScalar(this.radius);
    // pull the root a little under the skin so nothing floats
    o.position.addScaledVector(tmpA, -sink * this.radius);
    o.position.y += this.stand;
    o.scale.setScalar(size);
  }

  /** World-space box of what is actually drawn: the shader lifts/shapes the skin (deform), and the parts sit on the shaped skin.
   *  For camera framing and portraits (the plain geometry box would be too low and too wide). */
  visualBox(out = new THREE.Box3()): THREE.Box3 {
    this.body.updateWorldMatrix(true, true);
    out.makeEmpty();
    const v = new THREE.Vector3();
    const LAT = 10, LON = 16;
    for (let i = 0; i <= LAT; i++) {
      const th = Math.PI * i / LAT, sy = Math.cos(th), sr = Math.sin(th);
      for (let j = 0; j < LON; j++) {
        const ph = Math.PI * 2 * j / LON;
        this.shaped(this.jelly, this.t, sr * Math.cos(ph), sy, sr * Math.sin(ph), v).multiplyScalar(this.radius);
        this.body.localToWorld(v);
        out.expandByPoint(v);
      }
    }
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || m.material === this.mat || m.material === this.edgeMat) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (!m.geometry.boundingBox) return;
      out.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
    });
    return out;
  }

  update(dt: number, b: Fighter, flying: boolean, look: { x: number; z: number } | null, baseY: number | null = null) {
    this.t += dt;
    const time = SHARED.uTime.value, j = this.jelly, form = this.form;
    const dying = this.dieT >= 0;
    if (dying) { this.dieT += dt; flying = false; look = null; } else this.lastB = b;
    const die = dying ? this.dieT : 0;
    this.radius = damp(this.radius, 1.04 * (b.r / 0.72) * this.sizeK, 6, dt);
    this.appear = damp(this.appear, dying ? 1 - 0.35 * smooth(0.7, DIE_TIME, die) : 1, 5, dt);
    const R = this.radius * this.appear;
    const gx = b.x, gz = b.z;
    if (!this.placed) { this.placed = true; this.last.set(gx, gz); }
    const inv = 1 / Math.max(dt, 1e-3);
    const vx = (gx - this.last.x) * inv, vz = (gz - this.last.y) * inv;
    const speed = Math.hypot(vx, vz);
    this.last.set(gx, gz);
    // the face follows the heading smoothly (fast enough that aiming still reads at once)
    this.yaw = Number.isFinite(this.yaw) ? dampAngle(this.yaw, b.yaw, 18, dt) : b.yaw;
    const yaw = this.yaw;

    let lift = 0, squashTo = 1, stretchTo = 0, wobTo = 0.028, mul = 1, leanAdd = 0;
    const a = dying ? null : b.body;
    const moving = !dying && speed > 0.5 && !a && this.t - this.airAt > 0.15;
    const legged = !!form?.legs && !flying;
    if (flying) {
      lift = 0.62 + Math.sin(this.t * 5.2) * 0.1;
      squashTo = 1 + Math.sin(this.t * 5.2 + 1.4) * 0.035;
      if (moving) stretchTo = 0.07;
    }
    // the hop (or PIP's run): a smooth curve over one step, faded in and out with `hopW`
    this.hopW = damp(this.hopW, moving && !flying ? 1 : 0, moving ? 12 : 7, dt);
    let hopLift = 0;
    if (this.hopW > 0.002) {
      const before = this.phase;
      if (moving) this.phase += dt * (1.7 + Math.min(speed, 4) * 0.28) * (legged ? 1.6 : this.hero === 'bork' ? 0.85 : 1);
      const k = this.phase % 1, k0 = before % 1;
      let hl: number, hm: number, ln: number;
      if (legged) {
        // PIP runs on its legs: a quick bob, no hop
        hl = Math.abs(Math.sin(k * TAU)) * 0.07;
        hm = 0.96 + Math.abs(Math.sin(k * TAU)) * 0.06;
        ln = 0.05;
        if (Math.floor(this.phase) !== Math.floor(before)) { this.squash.kick(-0.5); this.onStep?.(gx, gz); }
      } else {
        const H = this.hero === 'bork' ? 0.24 : 0.34;
        if (k >= LIFT && k < TOUCH) {
          // in the air: stretched on the way up, round at the top, reaching down before it lands; nose up, then down
          const w = (k - LIFT) / (TOUCH - LIFT);
          hl = 4 * w * (1 - w) * H;
          hm = 1 + 0.14 * Math.sin(w * TAU) ** 2;
          ln = -0.07 * Math.cos(w * Math.PI);
        } else {
          // on the ground: it lands, squashes and gathers itself for the next hop
          const g = k >= TOUCH ? (k - TOUCH) / (1 - TOUCH + LIFT) : (k + 1 - TOUCH) / (1 - TOUCH + LIFT);
          hl = 0;
          hm = 1 - 0.2 * Math.sin(g * Math.PI);
          ln = 0.07 * Math.cos(g * Math.PI);
        }
        // touch-down: a springy squash and the dust, exactly when it lands
        const crossed = moving && (Math.floor(this.phase) !== Math.floor(before) ? k0 < TOUCH || k >= TOUCH : k0 < TOUCH && k >= TOUCH);
        if (crossed) { this.squash.kick(-1.4); this.jelly.wob = Math.max(this.jelly.wob, 0.045); this.onStep?.(gx, gz); }
      }
      hopLift = hl * this.hopW;
      mul *= 1 + (hm - 1) * this.hopW;
      leanAdd += ln * this.hopW;
    }
    // breathing while it stands
    if (!flying) mul *= 1 + Math.sin(this.t * 2.4) * 0.028 * this.wobK * (1 - this.hopW) * (dying ? 0 : 1);

    let jaw = 0.12, mouthTo = 0;
    if (a?.part !== 'tackle') this.lastMove = null;
    this.reach.target = 0;
    if (a) {
      if (a.part === 'tackle') {
        // the hero's melee (src/game/heldenkampf.ts): gather itself until `lungeAt` of the wind-up (ease in and out, a quiver when full),
        // snap forward (a kick, then stretched and reaching), the impact exactly when the sim lands it (`done`), then spring back.
        // The wind-up is the move's length without the recovery
        const W = Math.max(0.08, a.dur - COMBAT.recover), L = W * COMBAT.lungeAt;
        if (a !== this.lastMove) { this.lastMove = a; this.struck = false; this.snapped = false; }
        const heavy = this.hero === 'bork' ? 1.25 : 1;
        if (!a.done && a.t < L) {
          const k = smooth(0, 1, clamp(a.t / L));
          squashTo = 1 - 0.38 * heavy * k + Math.sin(this.t * 52) * 0.014 * smooth(0.6, 1, k);
          stretchTo = -0.15 * k; wobTo = 0.05; this.leanZ.target = -0.42 * k; this.reach.target = -0.14 * k; mouthTo = 0.25 * k;
        } else if (!a.done) {
          if (!this.snapped) { this.snapped = true; this.stretch.kick(5 / heavy); this.reach.kick(3.2); this.squash.kick(2.4); }
          const k = clamp((a.t - L) / Math.max(1e-3, W - L));
          squashTo = 1.08; stretchTo = 0.6 / heavy; lift += 0.24 * Math.sin(k * Math.PI) / heavy; this.leanZ.target = 0.28;
          this.reach.target = 0.06 + 0.16 * easeOut(k); mouthTo = 1;
        } else {
          if (!this.struck) { this.struck = true; this.impact(heavy); }
          const k = clamp((a.t - W) / COMBAT.recover);
          squashTo = 0.9 + 0.1 * k; wobTo = 0.09; this.leanZ.target = 0.1 * (1 - k); this.reach.target = 0.12 * (1 - smooth(0, 1, k));
        }
      } else if (a.part === 'sprungfuesse') {
        if (a.t < 0.28) { lift += easeOut(a.t / 0.28) * 1.15; squashTo = 1.16; }
        else if (a.t < 0.62) { lift += (1 - easeOut((a.t - 0.28) / 0.34)) * 1.15 - 0.3; stretchTo = 0.46; mouthTo = 1; }
        else squashTo = 0.9;
      } else if (a.part === 'panzer') {
        if (a.t < 0.46) { const k = a.t / 0.46; lift += Math.sin(k * Math.PI * 0.92) * 1.5; squashTo = k < 0.18 ? 0.72 : 1.2; mouthTo = k; }
        else if (a.t < 0.55) { this.squash.x = 0.55; squashTo = 0.6; wobTo = 0.12; }
        else wobTo = 0.08;
      }
    } else this.leanZ.target = 0;

    // PIP aims (src/game/heldenkampf.ts `Fighter.aim`): it gathers itself and the tube swells until the shot leaves
    if (!dying && b.aim) { this.windup(clamp(b.aim.t / Math.max(0.01, b.aim.dur)) * 0.7); this.pump = Math.max(this.pump, clamp(b.aim.t / Math.max(0.01, b.aim.dur)) * 0.6); }
    // Body Slam: crouch, up in a high arc stretched on the way up, balled at the top, reaching down before it lands (the landing calls `impact`)
    if (this.t - this.airAt > 0.15) this.airK = 0;
    if (this.airK > 0) {
      const k = this.airK;
      lift += Math.sin(k * Math.PI) * 2.1;
      squashTo = k < 0.14 ? 0.7 : k < 0.32 ? 1.2 : k < 0.72 ? 1.05 : 1.22;
      stretchTo = 0; wobTo = 0.06;
      this.leanZ.target = k < 0.5 ? -0.15 : 0.35;
      mouthTo = k > 0.6 ? 1 : 0.3;
    }
    // the animation hooks: wind-up (held, fades shortly after the last call), shield
    if (this.t - this.windAt > 0.25) this.windTo = 0;
    this.windK = damp(this.windK, this.windTo, this.windTo > this.windK ? 14 : 9, dt);
    if (this.windK > 0.01) {
      const w = smooth(0, 1, this.windK);
      squashTo = Math.min(squashTo, 1 - 0.32 * w);
      stretchTo = Math.min(stretchTo, -0.12 * w);
      this.leanZ.target = Math.min(this.leanZ.target, -0.32 * w);
      this.reach.target = Math.min(this.reach.target, -0.1 * w);
      wobTo = Math.max(wobTo, 0.05);
    }
    this.pump = damp(this.pump, 0, 9, dt);

    // the death: a shudder (stretched up), then it melts into a flat puddle and sinks
    if (dying) {
      squashTo = die < 0.14 ? 1.18 : 0.3;
      stretchTo = 0; lift = 0; mouthTo = 0.4;
      wobTo = die < 0.14 ? 0.1 : 0.14 * (1 - smooth(0.5, 1.2, die));
      this.leanZ.target = 0; this.leanX.target = 0;
    }

    // overlays: the claws bite, the gland coughs, the feelers whip, the punch thrusts, the spines flare
    let bite = -1, spit = 0, whip = 0, punch = 0, flare = 0, swell = 0;
    for (const o of dying ? [] : b.overlays) {
      if (o.part === 'schere') bite = o.t;
      if (o.part === 'sporen') { spit = Math.sin(clamp(o.t / o.dur) * Math.PI); mouthTo = Math.max(mouthTo, 0.6); }
      if (o.part === 'fuehler') whip = Math.sin(clamp(o.t / o.dur) * Math.PI);
      if (o.part === 'rammfaust') { punch = Math.max(punch, Math.sin(clamp(o.t / o.dur) * Math.PI)); mouthTo = Math.max(mouthTo, 0.7); }
      if (o.part === 'stachelruecken') flare = Math.max(flare, Math.sin(clamp(o.t / o.dur) * Math.PI));
      if (o.part === 'platzkapsel') { swell = Math.max(swell, Math.sin(clamp(o.t / o.dur) * Math.PI)); mouthTo = Math.max(mouthTo, 0.5); }
    }

    const localVX = vx * Math.cos(yaw) - vz * Math.sin(yaw), localVZ = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    if (!dying) this.leanX.target = clamp(-localVX * 0.045, -0.2, 0.2);
    const drag = a || dying ? 0 : clamp(-localVZ * 0.045, -0.2, 0.2);
    this.squash.target = squashTo;
    this.stretch.target = stretchTo;
    this.squash.step(dt); this.leanX.step(dt); this.leanZ.step(dt); this.stretch.step(dt); this.reach.step(dt);
    j.squash = clamp(this.squash.x * mul, dying ? 0.26 : 0.45, 1.55);
    j.lean.set(this.leanX.x, this.leanZ.x + drag + leanAdd);
    j.stretch.set(0, 0, 1, clamp(this.stretch.x, -0.3, 0.6));
    j.wob = damp(j.wob, wobTo * this.wobK, 5, dt);
    for (const d of j.dents) d.w = damp(d.w, 0, 7, dt) * (1 + Math.sin(time * 30) * 0.02);

    this.height = damp(this.height, lift, 18, dt);
    this.hopLift = hopLift;
    const gy = baseY ?? Math.max(groundHeight(gx, gz), flying ? -0.1 : -0.2);
    const sinkY = dying ? R * 0.9 * smooth(0.45, DIE_TIME, die) : 0;
    this.group.position.set(gx, gy + this.height + this.hopLift - sinkY, gz);
    this.body.rotation.y = yaw;
    // PIP stands on its legs: the body sits higher (folds down a little in a wind-up, sinks while flying, collapses when it dies)
    const S = this.shape;
    this.stand = legged ? R * (form!.legLen * Math.cos(LEG_SPLAY) * 0.97 - LEG_HIP * S.y) * (1 - this.windK * 0.25) * (1 - smooth(0.05, 0.5, die)) : 0;
    // the body reaches forward or pulls back (visual only)
    const off = clamp(this.reach.x, -0.3, 0.4) * R;
    this.body.position.set(Math.sin(yaw) * off, this.stand, Math.cos(yaw) * off);

    const u = this.mat.uniforms;
    u.uR.value = R; u.uSquash.value = j.squash; u.uWob.value = j.wob;
    this.flashK = damp(this.flashK, 0, 8, dt);
    this.beat = damp(this.beat, 0, 3, dt);
    u.uFlashK.value = this.flashK;
    u.uBeat.value = dying ? 0 : this.beat + Math.max(0, Math.sin(this.t * (b.hp / b.max < 0.35 ? 9 : 4.2))) ** 8 * (this.hero === 'uma' ? 0.75 : 0.5);
    this.body.updateMatrixWorld();
    (u.uInv.value as THREE.Matrix3).setFromMatrix4(this.body.matrixWorld).transpose();
    this.partMat.uniforms.uFlash.value.set((u.uFlash.value as THREE.Color).r, (u.uFlash.value as THREE.Color).g, (u.uFlash.value as THREE.Color).b, this.flashK * 0.8);
    this.eyeMat.uniforms.uFlash.value.set((u.uFlash.value as THREE.Color).r, (u.uFlash.value as THREE.Color).g, (u.uFlash.value as THREE.Color).b, this.hero ? this.flashK * 0.25 : 0);

    this.shadowProxy.scale.set(R * 1.05 * S.x, R * 0.8 * j.squash * S.y, R * 1.05 * S.z);
    this.shadowProxy.position.set(this.body.position.x, R * 0.6 * S.y + this.stand, this.body.position.z);

    this.shieldK = damp(this.shieldK, this.shieldTo, this.shieldTo > this.shieldK ? 10 : 5, dt);
    if (this.shieldMesh && this.shieldMat) {
      this.shieldMesh.visible = this.shieldK > 0.01;
      this.shieldHitK = damp(this.shieldHitK, 0, 6, dt);
      this.shieldMat.uniforms.uHit.value = this.shieldHitK;
      this.shieldMat.uniforms.uLow.value = this.shieldLow;
      this.shieldMat.uniforms.uK.value = this.shieldK * (0.85 + 0.15 * Math.sin(this.t * 7));
      const k = R * (1.2 + 0.06 * (1 - this.shieldK) + this.shieldHitK * 0.07) * (1 + Math.sin(this.t * 3.4) * 0.015);
      this.shieldMesh.scale.set(k * S.x * 1.05, k * S.y * 0.95 * j.squash, k * S.z * 1.05);
      this.shieldMesh.position.set(this.body.position.x, 0.72 * R * S.y * j.squash + this.stand, this.body.position.z);
    }

    // eyes: look at the prey, blink now and then (closed when it dies); heroes also glance round on their own (PIP: each eye alone)
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 1.6 + Math.random() * 3;
    const shut = Math.max(this.blink < 0 ? Math.sin((-this.blink / 0.14) * Math.PI) : 0, smooth(0.08, 0.35, die));
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.squint = damp(this.squint, this.flashK > 0.3 || this.hurtT > 0 ? 1 : 0, 22, dt);
    let ly = 0, lx = 0;
    if (look) {
      let d = Math.atan2(look.x - gx, look.z - gz) - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      lx = clamp(d * 0.5, -0.45, 0.45);
    }
    ly = -0.16 + this.squint * 0.41;
    const away = clamp((1 - Math.cos(yaw)) / 2 * 1.5 - 0.35, 0, 1);
    let toEye = Math.atan2(Math.sin(-yaw), Math.cos(-yaw));
    if (Math.abs(toEye) > 2.7 && this.faceTurn) toEye = Math.abs(toEye) * Math.sign(this.faceTurn);
    this.faceTurn = damp(this.faceTurn, toEye * 0.6 * away, 7, dt);
    this.faceUp = damp(this.faceUp, away * 0.62, 7, dt);
    const face = (n: THREE.Vector3, out: THREE.Vector3) => out.set(n.x, n.y + this.faceUp, n.z).normalize().applyAxisAngle(up, this.faceTurn);
    const glance = form?.glance ?? 0;
    let shared: { gx: number; gy: number } | null = null;
    this.eyes.forEach((e, i) => {
      if (glance) {
        e.next -= dt;
        if (e.next <= 0 && (form!.apart || !shared)) {
          // a new glance: far round when nothing is in sight, a little while hunting
          const wide = look ? 0.35 : 1;
          e.gx = (Math.random() * 2 - 1) * glance * wide;
          e.gy = (Math.random() * 1.4 - 0.5) * glance * 0.6 * wide;
          e.next = 0.5 + Math.random() * (look ? 1.6 : 1.1);
        }
        if (!form!.apart) { shared ??= e; e.gx = shared.gx; e.gy = shared.gy; }
        e.lx = damp(e.lx, e.gx, 16, dt); e.ly = damp(e.ly, e.gy, 16, dt);
      }
      face(e.n, tmpB);
      this.shaped(j, time, tmpB.x, tmpB.y, tmpB.z, tmp);
      const s = R * 0.235 * this.eyeK;
      e.g.position.copy(tmp).multiplyScalar(R * 0.985);
      e.g.position.y += this.stand;
      const stalk = (form?.stalk ?? 0) * (1 - smooth(0.05, 0.6, die) * 0.6);
      let rx = -Math.asin(clamp(tmpB.y, -1, 1)) * 0.95, ry = Math.atan2(tmpB.x, tmpB.z) * 0.85;
      if (stalk) {
        // the stalks sway on their own, lag behind a run and lean toward where each eye looks (they droop when it dies)
        const sw = Math.sin(this.t * 2.3 + i * 2.1) * 0.12 - j.lean.y * 1.4 - (moving ? 0.18 : 0) + e.ly * 0.5 + smooth(0.05, 0.6, die) * 0.9;
        const sy = Math.sin(this.t * 1.7 + i * 1.3) * 0.1 + e.lx * 0.6 + j.lean.x * 1.2;
        rx += sw * 0.6; ry += sy;
        tmpA.set(0, 0, 1).applyEuler(eul.set(rx, ry, 0, 'YXZ'));
        e.g.position.addScaledVector(tmpA, stalk * s * 0.82);
      }
      e.g.rotation.set(rx, ry, 0, 'YXZ');
      const wide = this.hero === 'uma' && look ? 1.06 : 1;
      e.g.scale.setScalar(s * wide);
      e.ball.scale.y = Math.max(0.06, (1 - shut * 0.92) * (1 - 0.45 * this.squint));
      const reachEye = this.dots ? 0.35 : 1;
      e.pupil.rotation.set((ly + e.ly) * 0.7 * reachEye, clamp(lx + e.lx, -0.6, 0.6) * reachEye, 0);
    });
    this.mouthOpen = damp(this.mouthOpen, mouthTo, 18, dt);
    const ma = form?.mouthAt ?? [0, 0.1, 1];
    face(tmpB.set(ma[0], ma[1], ma[2]).normalize(), tmpA);
    this.shaped(j, time, tmpA.x, tmpA.y, tmpA.z, tmp);
    this.mouth.position.copy(tmp).multiplyScalar(R * 1.012);
    this.mouth.position.y += this.stand;
    this.mouth.rotation.set(-Math.asin(clamp(tmpA.y, -1, 1)), Math.atan2(tmpA.x, tmpA.z), 0, 'YXZ');
    if (form?.mouth === 'tube') {
      // the tube: a little longer and wider when it shoots (pump) or the mouth opens
      const p = this.pump + this.mouthOpen * 0.5;
      this.mouth.scale.set(R * (1 + p * 0.3), R * (1 + p * 0.3), R * (1 + p * 0.22 + Math.sin(this.t * 2.1) * 0.02));
      this.mouth.rotation.x += -j.lean.y * 0.6 + Math.sin(this.t * 1.6) * 0.04;
    } else {
      const w = form?.mouthW ?? CLASSIC_MOUTH, h = form?.mouthH ?? CLASSIC_MOUTH;
      this.mouth.scale.set(R * (0.13 * w + this.mouthOpen * 0.04), R * (0.085 * h + this.mouthOpen * 0.13 * h), R * 0.09);
    }

    if (this.legs.length) {
      // the legs patter: quick little steps when running (diagonal pairs), a shuffle now and then when standing; folded when it dies
      for (const l of this.legs) {
        l.root.position.set(l.x * R * S.x, this.stand + LEG_HIP * R * S.y, l.z * R * S.z);
        const side = Math.sign(l.x);
        const ph = (this.phase + l.ph) * TAU;
        const run = this.hopW;
        const swing = Math.sin(ph) * 0.55 * run + Math.sin(this.t * 1.3 + l.ph * 7) * 0.04 * (1 - run);
        const raise = Math.max(0, Math.cos(ph)) * 0.32 * run;
        const tuck = flying ? 0.9 : Math.max(this.windK * 0.25, smooth(0.05, 0.5, die) * 1.1);
        l.root.rotation.set(swing - tuck * 0.4, 0, side * (LEG_SPLAY + raise + tuck), 'XYZ');
        l.root.scale.setScalar(R * (flying ? 0.75 : 1) * (1 - raise * 0.25));
      }
    }

    for (const [id, g] of this.grown) this.grown.set(id, Math.min(1.4, g + dt / 1.1));
    const grow = (id: PartId) => easeElastic(clamp((this.grown.get(id) ?? 1)));
    const size = (id: PartId) => (1 + ((this.level.get(id) ?? 1) - 1) * 0.2) * grow(id);

    if (this.claws.length) {
      // wind up wide, snap shut on the hit, sink back
      let reach = 0;
      if (bite >= 0) {
        const second = (this.level.get('schere') ?? 1) >= 3 && bite > 0.24;
        const k = second ? bite - 0.16 : bite;
        if (k < 0.17) { jaw = 0.12 + (k / 0.17) * 0.75; reach = -0.12 * (k / 0.17); }
        else if (k < 0.22) { jaw = -0.06; reach = 0.46; }
        else { jaw = -0.06 + clamp((k - 0.22) / 0.2) * 0.2; reach = 0.46 * (1 - clamp((k - 0.22) / 0.22)); }
      } else jaw = 0.16 + Math.sin(this.t * 3.1) * 0.08;
      this.claws.forEach((c, i) => {
        const s = i ? 1 : -1, k = size('schere') * R * 1.1;
        this.attach(c.root, s * 0.88, -0.2, 0.44, time, 0.08, k);
        c.root.rotation.set(Math.sin(this.t * 2.7 + i * 2) * 0.07 - (bite >= 0 ? 0.1 : 0), -s * Math.max(0, reach) * 0.7, 0);
        c.root.position.z += reach * R;
        c.upper.rotation.x = -jaw * 0.8;
        c.lower.rotation.x = jaw * 0.55;
        c.wrist.rotation.set(-0.12, -s * 0.12, s * 0.25);
      });
    }
    if (this.wings.length) {
      const fast = a?.part === 'sprungfuesse' ? 24 : flying && speed > 0.5 ? 15 : 8.5;
      const k = size('fluegel') * R * 1.5;
      this.wings.forEach((w, i) => {
        const s = i % 2 ? 1 : -1, rear = i > 1;
        this.attach(w.pivot, s * 0.55, rear ? 0.12 : 0.42, -0.72, time, 0.07, k * (rear ? 0.92 : 1));
        const flap = Math.sin(this.t * fast - (rear ? 0.5 : 0));
        w.pivot.rotation.set(a?.part === 'sprungfuesse' && a.t > 0.28 ? -0.35 : 0, s * (0.2 - flap * 0.52), s * flap * 0.26);
        w.mat.uniforms.uFlashK.value = this.flashK * 0.7;
      });
    }
    if (this.shell) {
      const sq = 1 / Math.sqrt(j.squash), k = R * grow('panzer');
      this.shell.position.set(j.lean.x * 0.3 * R, 0.675 * j.squash * R * S.y + this.stand, (j.lean.y * 0.3 - 0.02) * R);
      this.shell.scale.set(k * sq * 0.985 * S.x, k * j.squash * 0.985 * S.y, k * sq * 0.985 * S.z);
    }
    if (this.gland) {
      const k = size('sporen') * R * (1 + spit * 0.22);
      this.attach(this.gland, -0.1, 0.96, -0.22, time, 0.06, k);
      this.gland.rotation.set(-spit * 0.45 + Math.sin(this.t * 3) * 0.05 - j.lean.y, 0, Math.sin(this.t * 2.2) * 0.05 + j.lean.x);
    }
    this.feelers.forEach((f, i) => {
      this.attach(f.root, f.s * 0.3, 0.86, 0.42, time, 0.05, size('fuehler') * R * 1.05);
      f.root.rotation.set(whip * 0.65 + Math.sin(this.t * 3.3 + i * TAU / 2) * 0.1 - j.lean.y * 1.6 - (moving ? 0.2 : 0), 0, f.s * (-0.08 + Math.sin(this.t * 2.6 + i) * 0.08) + j.lean.x * 1.6);
    });
    // Auftrag 004: the new mutations' visible parts follow the body and react to their attacks
    if (this.stirnauge) {
      this.attach(this.stirnauge, 0, 0.7, 0.64, time, 0.07, size('stirnauge') * R * 0.74);
      this.stirnauge.rotation.set(Math.sin(this.t * 1.4) * 0.04 - j.lean.y * 0.5, Math.sin(this.t * 0.9) * 0.05, 0);
    }
    if (this.dornenpanzer) {
      this.attach(this.dornenpanzer, 0, 0.94, -0.04, time, 0.42, size('dornenpanzer') * R * 0.98);
      this.dornenpanzer.rotation.set(0.02 * Math.sin(this.t * 1.1), Math.sin(this.t * 0.6) * 0.04, -j.lean.x * 0.25);
    }
    if (this.spiegelhaut) {
      this.attach(this.spiegelhaut, 0, 0.28, -0.95, time, 0.2, size('spiegelhaut') * R * 0.98);
      this.spiegelhaut.rotation.set(Math.sin(this.t * 0.8) * 0.03, Math.PI + Math.sin(this.t * 0.7) * 0.04, 0);
    }
    this.rammfauste.forEach((g, i) => {
      const s = i ? 1 : -1;
      this.attach(g, s * 0.86, -0.12, 0.34, time, 0.1, size('rammfaust') * R * 0.92);
      g.position.z += punch * R * 0.62;
      g.position.x += s * punch * R * 0.28;
      g.rotation.set(-punch * 0.35 + Math.sin(this.t * 2.1 + i) * 0.04, s * (0.1 + punch * 0.16), 0);
      g.scale.multiplyScalar(1 + punch * 0.12);
    });
    if (this.stachelruecken) {
      this.attach(this.stachelruecken, 0, 0.42, -0.9, time, 0.12, size('stachelruecken') * R * 1.04);
      this.stachelruecken.rotation.set(0.1 - flare * 0.3 + Math.sin(this.t * 1.3) * 0.02, 0, 0);
      this.stachelruecken.scale.multiplyScalar(1 + flare * 0.12);
      this.stachelruecken.scale.z *= 1 + flare * 0.22;
    }
    if (this.klettfuesse) {
      this.attach(this.klettfuesse, 0, -0.95, 0.06, time, 0.03, size('klettfuesse') * R * 0.9);
      this.klettfuesse.rotation.set(0, Math.sin(this.t * 1.7) * 0.04, 0);
    }
    if (this.sprungfuesse) {
      const dive = a?.part === 'sprungfuesse' ? Math.sin(clamp(a.t / a.dur) * Math.PI) : 0;
      this.attach(this.sprungfuesse, 0, -0.94, 0.08, time, 0.02, size('sprungfuesse') * R * 0.94);
      this.sprungfuesse.rotation.set(dive * 0.22, 0, 0);
      this.sprungfuesse.scale.y *= 1 - dive * 0.18;
    }
    if (this.platzkapsel) {
      this.attach(this.platzkapsel, 0.36, 0.82, -0.44, time, 0.1, size('platzkapsel') * R * 0.86);
      this.platzkapsel.rotation.set(-swell * 0.22, Math.sin(this.t * 1.2) * 0.05, Math.sin(this.t * 1.6) * 0.05);
      this.platzkapsel.scale.multiplyScalar(1 + swell * 0.16);
    }
  }
}
