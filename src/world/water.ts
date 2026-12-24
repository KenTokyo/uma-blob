/** A map's water (Gespräch 8, Schritt 2): one glassy sheet over the water cells of `GRID`, in the look of the pond (src/world/pond.ts).
 * The sheet lies a little below the ground's rim; a mask texture over the cells (linear, the same falloff as layout.ts `waterAmount`) keeps it
 * to the water, the ground covers it where it is higher. The factory level has no such water (its pond is the Pond). */
import * as THREE from 'three';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { GRID } from '../game/layout.ts';
import { gridTexture, type Owned } from './ground.ts';

/** how a theme's water looks (src/world/themen/index.ts): pond and a map's water share it. Colours as hex. */
export interface WasserLook {
  /** shallow and deep tint */
  flach: string; tief: string;
  /** the sky in the glass: low and high */
  himmel: [string, string];
  /** light playing on the bed */
  licht: string;
  /** foam on the shore */
  schaum: string;
  /** 0 = milky (the old look), 1 = clear: the bed shows through */
  klar: number;
}
/** the old look (before Gespräch 11) – what a water has until a theme sets its own */
export const WASSER_ALT: WasserLook = { flach: '#29d1bd', tief: '#043361', himmel: ['#995cc7', '#b3f2ff'], licht: '#73ffdb', schaum: '#c7fff0', klar: 0 };
/** the uniforms of a look (fresh objects) */
export function wasserUniforms(w: WasserLook) {
  const c = (hex: string) => ({ value: new THREE.Color(hex) });
  return { uFlach: c(w.flach), uTief: c(w.tief), uHimmelA: c(w.himmel[0]), uHimmelB: c(w.himmel[1]), uLichtW: c(w.licht), uSchaum: c(w.schaum), uKlar: { value: w.klar } };
}
/** put a look onto a water material made with `wasserUniforms` */
export function setWasser(m: THREE.ShaderMaterial, w: WasserLook) {
  const u = m.uniforms;
  (u.uFlach.value as THREE.Color).set(w.flach); (u.uTief.value as THREE.Color).set(w.tief);
  (u.uHimmelA.value as THREE.Color).set(w.himmel[0]); (u.uHimmelB.value as THREE.Color).set(w.himmel[1]);
  (u.uLichtW.value as THREE.Color).set(w.licht); (u.uSchaum.value as THREE.Color).set(w.schaum);
  u.uKlar.value = w.klar;
}

/** the height of the water sheet (the basin of a water cell reaches about −1.1, its shore about −0.4) */
export const WATER_Y = -0.28;

const VS = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uLight;
// the theme's water (src/world/themen/index.ts WasserLook): shallow, deep, sky low / high, light on the bed, foam, how clear (0–1)
uniform vec3 uFlach, uTief, uHimmelA, uHimmelB, uLichtW, uSchaum;
uniform float uKlar;
uniform sampler2D uMask;
uniform vec4 uMaskRect;
varying vec3 vW;
${NOISE_GLSL}
float waves(vec2 p) {
  return sin(p.x * 3.1 + uTime * 1.7) * 0.5 + sin(p.y * 3.9 - uTime * 1.3 + p.x * 1.2) * 0.4 + vnoise(p * 2.6 + uTime * 0.5) * 1.1;
}
float caustic(vec2 p) {
  float a = abs(sin(p.x * 2.4 + sin(p.y * 3.1 + uTime * 0.9) + uTime * 0.6));
  float b = abs(sin(p.y * 2.7 + sin(p.x * 2.2 - uTime * 0.7) - uTime * 0.5));
  return pow(1.0 - min(a, b), 6.0);
}
void main() {
  vec2 p = vW.xz;
  // how far into the water (0 dry, 0.5 the shore line, 1 the middle of a pool), the shore line a little wobbly
  float q = texture2D(uMask, (p - uMaskRect.xy) / uMaskRect.zw).r + (vnoise(p * 1.9) - 0.5) * 0.08;
  if (q < 0.36) discard;
  float e = 0.05, h = waves(p);
  vec3 N = normalize(vec3(-(waves(p + vec2(e, 0.0)) - h) * 0.9, 1.0, -(waves(p + vec2(0.0, e)) - h) * 0.9));
  vec3 V = normalize(cameraPosition - vW);
  float fr = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  float deep = smoothstep(0.55, 0.95, q);
  vec3 tint = mix(uFlach, uTief, deep);
  vec3 R = reflect(-V, N);
  vec3 sky = mix(uHimmelA, uHimmelB, clamp(R.z * -0.9 + 0.35, 0.0, 1.0));
  vec3 c = mix(tint, sky, fr * 1.3);
  float alpha = mix(mix(0.34, 0.18, uKlar), mix(0.78, 0.62, uKlar), deep) + fr * 0.5;
  // light playing on the shallows
  float ca = caustic(p * 1.6 + N.xz * 1.4) * (1.0 - deep * 0.8);
  c += uLichtW * ca * 0.42;
  // sun glints
  vec3 H = normalize(uLight + V);
  float spec = pow(max(dot(N, H), 0.0), 220.0);
  c += vec3(1.0, 0.98, 0.92) * spec * 2.6;
  // foam kissing the shore, the very edge fades
  float foam = 1.0 - smoothstep(0.4, 0.5, q + (vnoise(p * 6.0 + uTime * 0.8) - 0.5) * 0.08 + sin(uTime * 1.6) * 0.008);
  c = mix(c, uSchaum, foam * 0.85);
  alpha = max(alpha, foam * 0.92) * smoothstep(0.36, 0.42, q);
  c += uSchaum * max(0.0, h - 1.25) * 0.22;
  alpha += spec;
  gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0));
}`;

/** the water sheet of the map that plays now in the theme's look, or null when it has no water cell (and always on the factory level) */
export function makeWater(own: Owned[] = [], look: WasserLook = WASSER_ALT): THREE.Mesh | null {
  const g = GRID;
  if (!g) return null;
  // the cells with water, and their box (one cell more round it, the shore)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let cz = 0; cz < g.hoehe; cz++) for (let cx = 0; cx < g.breite; cx++) {
    if (g.rows[cz][cx] !== 'w') continue;
    x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); z0 = Math.min(z0, cz); z1 = Math.max(z1, cz);
  }
  if (x0 === Infinity) return null;
  const mask = gridTexture((c) => [c === 'w' ? 1 : 0, 0, 0, 1]);
  const hx = (g.breite * g.cell) / 2, hz = (g.hoehe * g.cell) / 2;
  const left = (x0 - 1) * g.cell - hx, right = (x1 + 2) * g.cell - hx, far = (z0 - 1) * g.cell - hz, near = (z1 + 2) * g.cell - hz;
  const geo = new THREE.PlaneGeometry(right - left, near - far, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate((left + right) / 2, WATER_Y, (far + near) / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uMask: { value: mask.tex }, uMaskRect: { value: mask.rect }, ...wasserUniforms(look) },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  own.push(mask.tex, geo, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.name = 'water';
  return mesh;
}
