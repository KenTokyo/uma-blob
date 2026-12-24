/** The stolen body parts: claws that open and snap, butterfly wings, armour plates, a spore gland, glowing feelers.
 * Gespräch 11: im gemalten Look (gemalt.ts) – warmbraune Kontur, weiche Verläufe, gemalte Glanzlichter, die Flügel wie mit Aquarell. */
import * as THREE from 'three';
import { clamp, TAU } from '../core/math.ts';
import { at, along, ball, Builder, cap, cone, mixCol, torus, tube } from '../gfx/builder.ts';
import { litMaterial, outlineMaterial, type Lit } from '../gfx/materials.ts';
import { SHARED } from '../gfx/shared.ts';
import { glanz, KONTUR, TINTE } from './gemalt.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const line = outlineMaterial(KONTUR * 0.9, TINTE);
export function outlined(geo: THREE.BufferGeometry, material: Lit, outline: THREE.Material = line) {
  const m = new THREE.Mesh(geo, material);
  m.add(new THREE.Mesh(geo, outline));
  return m;
}

export interface Claw { root: THREE.Group; wrist: THREE.Group; upper: THREE.Object3D; lower: THREE.Object3D }

/** a pincer on a short arm; local +z points where it bites. Gespräch 11: dicke, runde Scherenbacken wie im Leitbild (hell, mit
 * cremefarbener Spitze und einem gemalten Glanzlicht), ein runder Ballen */
export function makeClaw(mat: Lit, side: number, dark = '#a8541a', mid = '#f6a83a', light = '#fff0c0'): Claw {
  const root = new THREE.Group(), wrist = new THREE.Group();
  const arm = new Builder();
  arm.add(tube([v(0, 0, -0.1), v(side * 0.2, 0.04, 0.05), v(side * 0.28, 0, 0.3)], (t) => 0.12 - t * 0.02, 10, 9), at(0, 0, 0), (p) => mixCol(dark, mid, p.z * 2.6 + 0.2), 0.6);
  arm.add(ball(14, 10), at(side * 0.28, 0, 0.3, 0, 0, 0, 0.13), (p) => mixCol(dark, mid, p.y * 0.6 + 0.5), 0.7);
  root.add(outlined(arm.build(), mat));
  const palm = new Builder();
  palm.add(ball(22, 16), at(0, 0, 0.14, 0, 0, 0, 0.25, 0.21, 0.28), (p) => mixCol(dark, mid, p.y * 0.7 + 0.62), 0.85);
  glanz(palm, v(-side * 0.06, 0.17, 0.2), v(-side * 0.3, 0.9, 0.3).normalize(), 0.09);
  wrist.add(outlined(palm.build(), mat));
  const jaw = (up: number, len: number) => {
    const b = new Builder();
    const pts = [v(0, up * 0.07, 0), v(side * -0.02, up * 0.2, len * 0.45), v(side * -0.05, up * 0.14, len * 0.8), v(side * -0.08, up * 0.0, len)];
    // die Backe: dick und rund, zur Spitze hin hell und spitz
    b.add(tube(pts, (t) => (0.14 * (1 - t) ** 0.6 + 0.014) * (up > 0 ? 1 : 0.84), 16, 9), at(0, 0, 0), (p) => mixCol(mid, light, (p.z / len - 0.45) * 2.2), 0.9);
    if (up > 0) glanz(b, v(side * -0.03, up * 0.27, len * 0.42), v(0, 1, -0.15).normalize(), 0.07);
    for (let i = 0; i < 2; i++) {
      const k = 0.42 + i * 0.2;
      b.add(cone, along(v(side * -0.03 * k, up * (0.11 - i * 0.012), len * k), v(0, -up, 0.35), 0.026, 0.07, 0.026), '#fff6dc', 0.9, 0.15);
    }
    const m = outlined(b.build(), mat);
    m.position.set(0, up * 0.03, 0.3);
    wrist.add(m);
    return m;
  };
  const upper = jaw(1, 0.5), lower = jaw(-1, 0.4);
  wrist.position.set(side * 0.28, 0, 0.3);
  root.add(wrist);
  return { root, wrist, upper, lower };
}

const WING_VS = /* glsl */ `
varying vec2 vUv;
varying vec3 vW, vN;
uniform float uTime, uBend;
void main() {
  vUv = uv;
  vec3 p = position;
  float k = length(p.xy);
  p.z += sin(uTime * 22.0 - k * 3.0) * uBend * k * 0.1;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz; vN = mat3(modelMatrix) * vec3(0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WING_FS = /* glsl */ `
precision highp float;
uniform float uTime, uHind;
uniform vec3 uA, uB, uSpot, uLight, uFlash;
uniform float uFlashK;
varying vec2 vUv;
varying vec3 vW, vN;
// Gespräch 11: ein Flügel wie mit Aquarell gemalt – weicher Verlauf mit Pinselstrichen, feine warme Adern, ein Augenfleck mit
// warmbraunem Rand und Lichtpunkt, ein gemalter dunkler Saum mit hellen Perlen, warmer Schimmer statt kaltem Blau
void main() {
  vec2 p = vUv;
  float r = length(p), a = atan(p.y, p.x);
  float wash = 0.06 * sin(a * 23.0 + r * 7.0) + 0.04 * sin(a * 9.0 - r * 13.0);
  vec3 c = mix(uA, uB, smoothstep(0.1, 1.0, r + wash));
  c *= 1.0 + 0.07 * sin(a * 41.0 + r * 3.0);
  float vein = 1.0 - smoothstep(0.0, 0.05, abs(sin(a * 9.0 + sin(r * 5.0) * 0.5)));
  vec3 ink = vec3(0.30, 0.13, 0.09);
  c = mix(c, mix(uB, ink, 0.55), vein * smoothstep(0.08, 0.45, r) * 0.5);
  vec2 s = uHind > 0.5 ? vec2(0.55, -0.35) : vec2(0.68, 0.42);
  float d = length((p - s) * vec2(1.0, 1.15));
  c = mix(c, ink, 1.0 - smoothstep(0.185, 0.205, d));
  c = mix(c, uSpot, 1.0 - smoothstep(0.14, 0.16, d));
  c = mix(c, mix(uSpot, vec3(1.0), 0.45), 1.0 - smoothstep(0.05, 0.11, d));
  c = mix(c, vec3(1.0, 0.98, 0.92), 1.0 - smoothstep(0.035, 0.05, length(p - s - vec2(-0.045, 0.05))));
  float lip = smoothstep(0.84, 1.0, r + 0.025 * sin(a * 26.0));
  c = mix(c, mix(uB, ink, 0.6), lip * 0.75);
  float pearl = smoothstep(0.055, 0.02, length(vec2(fract(a * 7.0) - 0.5, (r - 0.93) * 7.0) * 0.14));
  c = mix(c, vec3(1.0, 0.94, 0.8), pearl * lip);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float lit = 0.8 + 0.32 * abs(dot(N, uLight));
  c *= lit;
  c += pow(max(0.0, 1.0 - abs(dot(N, V))), 2.0) * vec3(1.0, 0.86, 0.7) * 0.32;
  c += vec3(1.0, 0.92, 0.85) * pow(max(0.0, sin(r * 9.0 - uTime * 3.0 + a * 2.0)), 24.0) * 0.3;
  c = mix(c, uFlash, uFlashK);
  gl_FragColor = vec4(c, 0.93);
}`;

function wingShape(hind: boolean) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  if (hind) {
    s.bezierCurveTo(0.25, 0.1, 0.8, 0.02, 0.86, -0.28);
    s.bezierCurveTo(0.9, -0.55, 0.55, -0.62, 0.52, -0.78);
    s.bezierCurveTo(0.3, -0.92, 0.05, -0.5, 0, 0);
  } else {
    s.bezierCurveTo(0.12, 0.55, 0.5, 1.0, 0.95, 0.92);
    s.bezierCurveTo(1.22, 0.85, 1.1, 0.46, 0.92, 0.3);
    s.bezierCurveTo(1.02, 0.1, 0.7, -0.06, 0, 0);
  }
  return new THREE.ShapeGeometry(s, 24);
}
const fore = wingShape(false), hind = wingShape(true);

export interface Wing { pivot: THREE.Group; mat: THREE.ShaderMaterial }

export function makeWing(side: number, back: boolean, a = '#ffe2ee', b = '#ee6aae', spot = '#ffb04a'): Wing {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uSpot: { value: new THREE.Color(spot) }, uHind: { value: back ? 1 : 0 }, uBend: { value: 1 }, uFlash: { value: new THREE.Color('#ffffff') }, uFlashK: { value: 0 } },
    vertexShader: WING_VS, fragmentShader: WING_FS, side: THREE.DoubleSide, transparent: true,
  });
  const m = new THREE.Mesh(back ? hind : fore, mat);
  m.rotation.x = -Math.PI * 0.36;
  const mirror = new THREE.Group();
  mirror.scale.x = side;
  mirror.add(m);
  const pivot = new THREE.Group();
  pivot.add(mirror);
  return { pivot, mat };
}

/** plates lying on a ball of radius 1 around the origin */
export function makeShell(mat: Lit, level: number) {
  const b = new Builder();
  const plates: [number, number, number][] = [[-0.12, 0.74, 1.12], [-0.72, 0.8, 1.15], [-1.34, 0.7, 1.1]];
  plates.forEach(([tilt, ang, r], i) => {
    b.add(cap(ang, 28, 9), at(0, 0, 0, tilt, 0, 0, r - i * 0.012), (p) => mixCol(p.y < Math.cos(ang) + 0.09 ? '#e6fff0' : '#1a7a6a', '#5adcb4', (p.y - Math.cos(ang)) * 2.2), 0.85);
    const n = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(tilt, 0, 0));
    for (const sx of [-0.42, 0.42]) {
      const d = n.clone().add(v(sx, 0, 0)).normalize();
      b.add(ball(10, 8), at(d.x * r, d.y * r, d.z * r, 0, 0, 0, 0.065), '#ffd27a', 0.9, 0.35);
    }
    if (level >= 2 || i === 1) b.add(cone, along(n.clone().multiplyScalar(r * 0.97), n, 0.13, 0.2 + level * 0.1, 0.13), (p) => mixCol('#1f9c88', '#f4ffe0', p.y), 0.9, (p) => p.y * 0.4);
    if (level >= 3) for (const sx of [-0.75, 0.75]) {
      const d = n.clone().add(v(sx, 0, 0)).normalize();
      b.add(cone, along(d.clone().multiplyScalar(r * 0.97), d, 0.1, 0.36, 0.1), (p) => mixCol('#1f9c88', '#f4ffe0', p.y), 0.9, (p) => p.y * 0.4);
    }
  });
  glanz(b, v(-0.36, 0.98, 0.3).normalize().multiplyScalar(1.13), v(-0.36, 0.98, 0.3).normalize(), 0.16);
  const geo = b.build();
  const g = new THREE.Group();
  g.add(outlined(geo, mat, outlineMaterial(0.032, '#12281e')));
  return g;
}

export function makeGland(mat: Lit) {
  const b = new Builder();
  b.add(tube([v(0, -0.12, 0), v(0, 0.14, -0.04), v(0, 0.28, 0)], (t) => 0.16 - t * 0.05, 8, 10), at(0, 0, 0), '#6c9a1e', 0.5);
  b.add(ball(24, 18), at(0, 0.46, -0.03, -0.2, 0, 0, 0.3, 0.28, 0.34), (p) => mixCol('#6aa41c', '#e2f88a', p.y * 0.6 + 0.42), 0.85, (p) => 0.08 + Math.max(0, p.y) * 0.12);
  glanz(b, v(-0.11, 0.7, 0.06), v(-0.4, 0.85, 0.3).normalize(), 0.09);
  for (const s of [-1, 1]) b.add(ball(10, 6), at(s * 0.07, 0.8, -0.06, 0.15, s * 0.25, s * 0.42, 0.08, 0.02, 0.048), (p) => mixCol('#3c9a2c', '#a8e86a', p.y * 4 + 0.5), 0.6);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    b.add(ball(8, 6), at(Math.cos(a) * 0.24, 0.52 + Math.sin(i * 2.3) * 0.12, Math.sin(a) * 0.27 - 0.03, 0, 0, 0, 0.055), '#fbfde6', 0.8, 0.3);
  }
  b.add(tube([v(0, 0.5, 0.18), v(0, 0.58, 0.36), v(0, 0.62, 0.48)], (t) => 0.11 - t * 0.02, 8, 10), at(0, 0, 0), '#7db51e', 0.7);
  b.add(torus, at(0, 0.625, 0.5, 0.35, 0, 0, 0.11), '#ffc23a', 0.9, 0.3);
  b.add(ball(10, 8), at(0, 0.625, 0.49, 0, 0, 0, 0.07), '#4a1e0c', 0.4);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

export function makeFeeler(mat: Lit, side: number) {
  const b = new Builder();
  const tip = v(side * 0.34, 0.66, 0.26);
  b.add(tube([v(0, -0.08, 0), v(side * 0.03, 0.34, -0.03), v(side * 0.18, 0.62, 0.05), tip], (t) => 0.07 - t * 0.038, 18, 8), at(0, 0, 0), (p) => mixCol('#e0688a', '#6ae8ff', p.y * 1.6), 0.7);
  b.add(ball(18, 14), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.125), '#9af6ff', 0.95, 1);
  glanz(b, v(tip.x - 0.04, tip.y + 0.09, tip.z + 0.05), v(-0.3, 0.85, 0.4).normalize(), 0.045);
  b.add(torus, at(tip.x, tip.y, tip.z, 1.2, side * 0.4, 0, 0.17, 0.17, 0.07), '#2aa8e8', 0.8, 0.8);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return { root: g, tip };
}

export const partMaterial = () => {
  const m = litMaterial();
  m.uniforms.uSway.value = 0;
  return m;
};

// ================================================================ Auftrag 004: the new mutations' models
/** a third eye on the forehead: golden socket, bright pearl, dark iris, tiny lid rays */
export function makeStirnauge(mat: Lit) {
  const b = new Builder();
  b.add(ball(24, 18), at(0, 0, 0, 0, 0, 0, 0.34, 0.28, 0.16), (p) => mixCol('#b88a20', '#ffec8a', p.y * 0.9 + 0.55), 0.85);
  b.add(ball(22, 16), at(0, 0, 0.06, 0, 0, 0, 0.27, 0.22, 0.15), (_p, n) => mixCol('#fff2c8', '#ffffff', n.y * 0.4 + 0.6), 0.95, 0.2);
  b.add(ball(20, 14), at(0, 0, 0.15, 0, 0, 0, 0.145, 0.16, 0.09), '#4a2a9e', 0.9, 0.25);
  b.add(ball(16, 12), at(0, 0, 0.2, 0, 0, 0, 0.085, 0.095, 0.045), '#160724', 1, 0.2);
  b.add(ball(10, 8), at(-0.05, 0.055, 0.235, 0, 0, 0, 0.035), '#ffffff', 1, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.42, d = v(Math.sin(a), Math.cos(a) * 0.85, 0.15).normalize();
    b.add(cone, along(d.clone().multiplyScalar(0.27), d, 0.035, 0.13, 0.015), '#ffe27a', 0.9, 0.35);
  }
  glanz(b, v(-0.14, 0.16, 0.12), v(-0.35, 0.8, 0.45).normalize(), 0.07);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** a spiky rose armour dome: the Dornenpanzer's shell */
export function makeDornenpanzer(mat: Lit, level = 1) {
  const b = new Builder();
  b.add(ball(28, 18), at(0, 0, 0, 0, 0, 0, 0.98, 0.64, 0.98), (p) => mixCol('#5c102a', '#e04878', p.y * 0.9 + 0.45), 0.82);
  const n = 8 + level * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, ring = i % 2 ? 0.82 : 0.64;
    const d = v(Math.sin(a) * ring, i % 2 ? 0.42 : 0.72, Math.cos(a) * ring).normalize();
    const len = (i % 2 ? 0.32 : 0.42) + level * 0.07;
    b.add(cone, along(d.clone().multiplyScalar(0.7), d, 0.15, len, 0.02), (p) => mixCol('#a8244c', '#ffe0ea', p.y * 1.4 + 0.5), 0.9, 0.12);
  }
  b.add(cone, along(v(0, 0.6, 0), v(0, 1, 0), 0.16, 0.42 + level * 0.08, 0.02), '#ffd0de', 0.9, 0.2);
  glanz(b, v(-0.3, 0.62, 0.3), v(-0.35, 0.85, 0.35).normalize(), 0.12);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** mirror plates on the back with gold studs: Spiegelhaut */
export function makeSpiegelhaut(mat: Lit, level = 1) {
  const b = new Builder();
  const panels: [number, number, number, number, number, number][] = [[0, 0.05, -0.02, 0, 0.58, 0.78], [-0.54, -0.08, 0.02, -0.26, 0.37, 0.6], [0.54, -0.08, 0.02, 0.26, 0.37, 0.6]];
  for (const [x, y, z, rz, sx, sy] of panels) {
    b.add(ball(24, 16), at(x, y, z, 0, 0, rz, sx, sy, 0.13), (p, n) => mixCol('#2a6c98', '#e6fbff', p.y * 0.5 + 0.55 + n.y * 0.2), 0.98, 0.12);
  }
  b.add(torus, at(0, 0.05, -0.07, 0, 0, 0, 0.52, 0.72, 0.12), '#b8ecff', 0.95, 0.3);
  for (const [x, y] of [[-0.54, 0.46], [0.54, 0.46], [-0.54, -0.62], [0.54, -0.62]] as const) b.add(ball(10, 8), at(x, y, 0.08, 0, 0, 0, 0.075), '#ffe27a', 0.95, 0.35);
  if (level >= 2) b.add(cone, along(v(0, -0.7, 0.02), v(0, -1, 0.1), 0.11, 0.25, 0.02), '#dff6ff', 0.95, 0.3);
  if (level >= 3) for (const s of [-1, 1]) b.add(cone, along(v(s * 0.55, 0.56, 0), v(s * 0.6, 1, 0.05), 0.1, 0.22, 0.02), '#dff6ff', 0.95, 0.3);
  glanz(b, v(-0.16, 0.34, 0.13), v(-0.2, 0.5, 0.85).normalize(), 0.12);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** a heavy orange gauntlet: one Rammfaust (the blob wears two, one on each side) */
export function makeRammfaust(mat: Lit, level = 1) {
  const b = new Builder();
  b.add(tube([v(0, 0, -0.35), v(0, 0.04, -0.05), v(0, 0.02, 0.22)], (t) => 0.26 + t * 0.05, 12, 10), at(0, 0, 0), (p) => mixCol('#8a3a16', '#ff9a4a', clamp(p.z * 1.2 + 0.5)), 0.7);
  b.add(torus, at(0, 0.02, 0.02, 0, 0, 0, 0.3, 0.3, 0.14), '#ffd45a', 0.95, 0.25);
  b.add(ball(24, 18), at(0, 0, 0.42, 0, 0, 0, 0.42, 0.38, 0.38), (p) => mixCol('#c4541c', '#ffb05a', p.y * 0.8 + 0.55), 0.85);
  for (const kx of [-0.22, 0, 0.22]) b.add(ball(14, 10), at(kx, 0.18, 0.7, 0, 0, 0, 0.13, 0.11, 0.12), '#ffe0a8', 0.9, 0.2);
  b.add(cone, along(v(0, 0.32, 0.5), v(0, 0.8, 0.5), 0.12, 0.26 + level * 0.04, 0.04), '#ffe6b0', 0.9, 0.25);
  glanz(b, v(-0.18, 0.28, 0.5), v(-0.4, 0.8, 0.45).normalize(), 0.1);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** a row of violet spines on the back: Stachelrücken */
export function makeStachelruecken(mat: Lit, level = 1) {
  const b = new Builder();
  b.add(ball(22, 14), at(0, 0, -0.06, 0, 0, 0, 0.78, 0.36, 0.28), (p) => mixCol('#3a165e', '#a85ae0', p.y * 0.9 + 0.5), 0.8);
  const n = 3 + level;
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) - 0.5 : 0;
    const d = v(k * 0.7, 0.32, -0.88).normalize();
    const len = 0.52 + (i % 2 ? 0 : 0.12) + level * 0.06;
    b.add(cone, along(v(k * 0.55, 0.08, -0.08), d, 0.15, len, 0.02), '#c07aff', 0.9, 0.2);
    b.add(ball(10, 8), at(k * 0.55, 0.08, -0.08, 0, 0, 0, 0.11), '#e8c8ff', 0.85, 0.25);
  }
  glanz(b, v(-0.25, 0.22, -0.16), v(-0.3, 0.6, -0.7).normalize(), 0.09);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** sticky green pads with drips: Klettfüße */
export function makeKlettfuesse(mat: Lit, level = 1) {
  const b = new Builder();
  for (const s of [-1, 1]) {
    b.add(ball(22, 14), at(s * 0.42, 0, 0.08, 0, 0, 0, 0.32, 0.2, 0.38), (p) => mixCol('#2a7a34', '#8ef07a', p.y * 0.8 + 0.55), 0.8);
    for (let i = 0; i < 3; i++) {
      const dx = (i - 1) * 0.15;
      b.add(tube([v(s * 0.42 + dx, -0.1, 0.18), v(s * 0.42 + dx * 1.2, -0.34 - (i % 2) * 0.1, 0.22), v(s * 0.42 + dx, -0.48, 0.2)], (t) => 0.075 * (1 - t * 0.65), 8, 6), at(0, 0, 0), '#9aff7a', 0.85, 0.3);
    }
    b.add(torus, at(s * 0.42, 0.12, 0.08, Math.PI / 2, 0, 0, 0.27, 0.27, 0.12), '#e8ffb0', 0.85, 0.2);
  }
  if (level >= 2) b.add(tube([v(-0.42, -0.16, 0.1), v(0, -0.26, 0.25), v(0.42, -0.16, 0.1)], () => 0.05, 10, 6), at(0, 0, 0), '#b8f08a', 0.8, 0.25);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** two golden spring coils under the blob: Sprungfüße */
export function makeSprungfuesse(mat: Lit, level = 1) {
  const b = new Builder();
  const coils = 4 + level;
  for (const s of [-1, 1]) {
    for (let i = 0; i < coils; i++) {
      const k = i / coils, y = -k * 0.44, r = 0.17 - k * 0.02;
      b.add(torus, at(s * 0.42, y, 0.1, Math.PI / 2, 0, 0, r, r, 0.35), '#ffd45a', 0.92, 0.25);
    }
    b.add(ball(18, 12), at(s * 0.42, -0.5, 0.12, 0, 0, 0, 0.2, 0.11, 0.26), (p) => mixCol('#7a3a10', '#ffb24a', p.y * 0.8 + 0.5), 0.85);
  }
  b.add(ball(18, 12), at(0, 0.02, 0.1, 0, 0, 0, 0.72, 0.26, 0.42), (p) => mixCol('#7a3a10', '#ff9a3c', p.y * 0.8 + 0.55), 0.8);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

/** a glowing orange pustule with studs and a little nozzle: Platzkapsel */
export function makePlatzkapsel(mat: Lit, level = 1) {
  const b = new Builder();
  b.add(tube([v(0, -0.28, 0), v(0, -0.05, -0.02), v(0, 0.12, 0)], (t) => 0.2 - t * 0.07, 10, 8), at(0, 0, 0), (p) => mixCol('#6a1a12', '#ff6a4a', clamp(p.y * 1.2 + 0.5)), 0.55);
  b.add(ball(26, 18), at(0, 0.36, 0.02, 0, 0, 0, 0.4, 0.36, 0.4), (p) => mixCol('#8a2014', '#ffb07a', p.y * 0.8 + 0.55), 0.86, (p) => 0.1 + Math.max(0, p.y) * 0.18);
  b.add(torus, at(0, 0.36, 0.02, Math.PI / 2, 0, 0, 0.38, 0.38, 0.14), '#ffe27a', 0.9, 0.35);
  for (let i = 0; i < 3 + level; i++) { const a = (i / (3 + level)) * TAU; b.add(ball(10, 8), at(Math.cos(a) * 0.34, 0.4 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.34, 0, 0, 0, 0.055), '#fff2c0', 0.85, 0.5); }
  b.add(tube([v(0, 0.68, 0), v(0, 0.82, 0.02), v(0, 0.92, 0.06)], (t) => 0.07 - t * 0.025, 8, 6), at(0, 0, 0), '#ff8a3a', 0.8, 0.4);
  glanz(b, v(-0.14, 0.56, 0.14), v(-0.35, 0.8, 0.35).normalize(), 0.09);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}
