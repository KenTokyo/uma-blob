/** The stolen body parts: claws that open and snap, butterfly wings, armour plates, a spore gland, glowing feelers. */
import * as THREE from 'three';
import { TAU } from '../core/math.ts';
import { at, along, ball, Builder, cap, cone, mixCol, torus, tube } from '../gfx/builder.ts';
import { litMaterial, outlineMaterial, type Lit } from '../gfx/materials.ts';
import { SHARED } from '../gfx/shared.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const line = outlineMaterial(0.028);
export function outlined(geo: THREE.BufferGeometry, material: Lit, outline: THREE.Material = line) {
  const m = new THREE.Mesh(geo, material);
  m.add(new THREE.Mesh(geo, outline));
  return m;
}

export interface Claw { root: THREE.Group; wrist: THREE.Group; upper: THREE.Object3D; lower: THREE.Object3D }

/** a pincer on a short arm; local +z points where it bites */
export function makeClaw(mat: Lit, side: number, dark = '#8a5206', mid = '#ffb015', light = '#fff2a8'): Claw {
  const root = new THREE.Group(), wrist = new THREE.Group();
  const arm = new Builder();
  arm.add(tube([v(0, 0, -0.1), v(side * 0.2, 0.03, 0.05), v(side * 0.28, 0, 0.3)], (t) => 0.13 - t * 0.02, 10, 9), at(0, 0, 0), (p) => mixCol(dark, mid, p.z * 3), 0.6);
  arm.add(ball(14, 10), at(side * 0.28, 0, 0.3, 0, 0, 0, 0.14), dark, 0.7);
  root.add(outlined(arm.build(), mat));
  const palm = new Builder();
  palm.add(ball(22, 16), at(0, 0, 0.14, 0, 0, 0, 0.24, 0.2, 0.27), (p) => mixCol(dark, mid, p.y * 0.6 + 0.65), 0.8);
  for (let i = 0; i < 5; i++) palm.add(ball(7, 5), at(Math.sin(i * 1.9) * 0.14, 0.17, 0.08 + i * 0.045, 0, 0, 0, 0.028), light, 0.7, 0.25);
  wrist.add(outlined(palm.build(), mat));
  const jaw = (up: number, len: number) => {
    const b = new Builder();
    const pts = [v(0, up * 0.07, 0), v(side * -0.02, up * 0.2, len * 0.45), v(side * -0.05, up * 0.13, len * 0.82), v(side * -0.08, up * -0.01, len)];
    b.add(tube(pts, (t) => (0.125 * (1 - t) ** 0.75 + 0.012) * (up > 0 ? 1 : 0.85), 16, 9), at(0, 0, 0), (p) => mixCol(mid, light, (p.z / len - 0.5) * 2), 0.85);
    for (let i = 0; i < 3; i++) {
      const k = 0.35 + i * 0.18;
      b.add(cone, along(v(side * -0.03 * k, up * (0.13 - i * 0.012), len * k), v(0, -up, 0.35), 0.028, 0.09, 0.028), '#fff0cc', 0.9, 0.15);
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
void main() {
  vec2 p = vUv;
  float r = length(p), a = atan(p.y, p.x);
  vec3 c = mix(uA, uB, smoothstep(0.15, 1.0, r));
  float vein = 1.0 - smoothstep(0.0, 0.09, abs(sin(a * 9.0 + sin(r * 5.0) * 0.5)));
  c = mix(c, vec3(0.28, 0.04, 0.35), vein * smoothstep(0.05, 0.4, r) * 0.55);
  vec2 s = uHind > 0.5 ? vec2(0.55, -0.35) : vec2(0.68, 0.42);
  float d = length((p - s) * vec2(1.0, 1.15));
  c = mix(c, vec3(0.20, 0.03, 0.3), 1.0 - smoothstep(0.19, 0.215, d));
  c = mix(c, uSpot, 1.0 - smoothstep(0.135, 0.16, d));
  c = mix(c, vec3(1.0, 0.98, 0.92), 1.0 - smoothstep(0.04, 0.06, length(p - s - vec2(-0.045, 0.05))));
  float lip = smoothstep(0.82, 1.0, r + 0.03 * sin(a * 26.0));
  c = mix(c, vec3(0.30, 0.05, 0.38), lip * 0.8);
  float pearl = smoothstep(0.055, 0.02, length(vec2(fract(a * 7.0) - 0.5, (r - 0.92) * 7.0) * 0.14));
  c = mix(c, vec3(1.0, 0.9, 0.7), pearl * lip);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float lit = 0.72 + 0.4 * abs(dot(N, uLight));
  c *= lit;
  c += pow(max(0.0, 1.0 - abs(dot(N, V))), 2.0) * vec3(0.5, 0.75, 1.0) * 0.6;
  c += vec3(1.0, 0.8, 0.95) * pow(max(0.0, sin(r * 9.0 - uTime * 3.0 + a * 2.0)), 24.0) * 0.45;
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

export function makeWing(side: number, back: boolean, a = '#ffd0e6', b = '#e83fa8', spot = '#ff8a2a'): Wing {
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
    b.add(cap(ang, 28, 9), at(0, 0, 0, tilt, 0, 0, r - i * 0.012), (p) => mixCol(p.y < Math.cos(ang) + 0.09 ? '#d9fff0' : '#0e6b6a', '#35d0a8', (p.y - Math.cos(ang)) * 2.2), 0.85);
    const n = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(tilt, 0, 0));
    for (const sx of [-0.42, 0.42]) {
      const d = n.clone().add(v(sx, 0, 0)).normalize();
      b.add(ball(10, 8), at(d.x * r, d.y * r, d.z * r, 0, 0, 0, 0.065), '#ffe28a', 0.9, 0.35);
    }
    if (level >= 2 || i === 1) b.add(cone, along(n.clone().multiplyScalar(r * 0.97), n, 0.13, 0.2 + level * 0.1, 0.13), (p) => mixCol('#1f9c88', '#f4ffe0', p.y), 0.9, (p) => p.y * 0.4);
    if (level >= 3) for (const sx of [-0.75, 0.75]) {
      const d = n.clone().add(v(sx, 0, 0)).normalize();
      b.add(cone, along(d.clone().multiplyScalar(r * 0.97), d, 0.1, 0.36, 0.1), (p) => mixCol('#1f9c88', '#f4ffe0', p.y), 0.9, (p) => p.y * 0.4);
    }
  });
  const geo = b.build();
  const g = new THREE.Group();
  g.add(outlined(geo, mat, outlineMaterial(0.024, '#06312f')));
  return g;
}

export function makeGland(mat: Lit) {
  const b = new Builder();
  b.add(tube([v(0, -0.12, 0), v(0, 0.14, -0.04), v(0, 0.28, 0)], (t) => 0.16 - t * 0.05, 8, 10), at(0, 0, 0), '#6c9a1e', 0.5);
  b.add(ball(24, 18), at(0, 0.46, -0.03, -0.2, 0, 0, 0.3, 0.28, 0.34), (p) => mixCol('#5f9a12', '#d8ff4a', p.y * 0.6 + 0.4), 0.95, (p) => 0.2 + Math.max(0, p.y) * 0.3);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    b.add(ball(8, 6), at(Math.cos(a) * 0.24, 0.52 + Math.sin(i * 2.3) * 0.12, Math.sin(a) * 0.27 - 0.03, 0, 0, 0, 0.055), '#f6ffb0', 0.9, 0.85);
  }
  b.add(tube([v(0, 0.5, 0.18), v(0, 0.58, 0.36), v(0, 0.62, 0.48)], (t) => 0.11 - t * 0.02, 8, 10), at(0, 0, 0), '#7db51e', 0.7);
  b.add(torus, at(0, 0.625, 0.5, 0.35, 0, 0, 0.1), '#ffb12e', 0.8, 0.5);
  b.add(ball(10, 8), at(0, 0.625, 0.49, 0, 0, 0, 0.065), '#fff27a', 0.8, 1);
  const g = new THREE.Group();
  g.add(outlined(b.build(), mat));
  return g;
}

export function makeFeeler(mat: Lit, side: number) {
  const b = new Builder();
  const tip = v(side * 0.34, 0.66, 0.26);
  b.add(tube([v(0, -0.08, 0), v(side * 0.03, 0.34, -0.03), v(side * 0.18, 0.62, 0.05), tip], (t) => 0.07 - t * 0.038, 18, 8), at(0, 0, 0), (p) => mixCol('#d8486e', '#52e5ff', p.y * 1.6), 0.7);
  b.add(ball(18, 14), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.125), '#8ff4ff', 0.95, 1);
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
