/** The glassy teal pond with something swimming in it. */
import * as THREE from 'three';
import { TAU } from '../core/math.ts';
import { at, ball, Builder, mixCol, tube } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { POND, pondRadius } from '../game/layout.ts';

const VS = /* glsl */ `
attribute float aQ;
varying vec3 vW;
varying float vQ;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vQ = aQ;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uLight;
uniform vec4 uRipple[8];
varying vec3 vW;
varying float vQ;
${NOISE_GLSL}
float waves(vec2 p) {
  float h = sin(p.x * 3.1 + uTime * 1.7) * 0.5 + sin(p.y * 3.9 - uTime * 1.3 + p.x * 1.2) * 0.4;
  h += vnoise(p * 2.6 + uTime * 0.5) * 1.1;
  for (int i = 0; i < 8; i++) {
    float age = uTime - uRipple[i].z;
    if (age < 0.0 || age > 2.2) continue;
    float d = distance(p, uRipple[i].xy);
    h += sin((d - age * 1.7) * 17.0) * exp(-pow((d - age * 1.7) * 3.4, 2.0)) * (1.0 - age / 2.2) * uRipple[i].w;
  }
  return h;
}
float caustic(vec2 p) {
  float a = abs(sin(p.x * 2.4 + sin(p.y * 3.1 + uTime * 0.9) + uTime * 0.6));
  float b = abs(sin(p.y * 2.7 + sin(p.x * 2.2 - uTime * 0.7) - uTime * 0.5));
  return pow(1.0 - min(a, b), 6.0);
}
void main() {
  vec2 p = vW.xz;
  float e = 0.05, h = waves(p);
  vec3 N = normalize(vec3(-(waves(p + vec2(e, 0.0)) - h) * 0.9, 1.0, -(waves(p + vec2(0.0, e)) - h) * 0.9));
  vec3 V = normalize(cameraPosition - vW);
  float fr = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  float deep = 1.0 - smoothstep(0.35, 1.0, vQ);
  vec3 tint = mix(vec3(0.16, 0.82, 0.74), vec3(0.015, 0.20, 0.38), deep);
  vec3 R = reflect(-V, N);
  vec3 sky = mix(vec3(0.60, 0.36, 0.78), vec3(0.70, 0.95, 1.0), clamp(R.z * -0.9 + 0.35, 0.0, 1.0));
  vec3 c = mix(tint, sky, fr * 1.3);
  float alpha = mix(0.34, 0.78, deep) + fr * 0.5;
  // light playing on the shallows
  float ca = caustic(p * 1.6 + N.xz * 1.4) * (1.0 - deep * 0.8);
  c += vec3(0.45, 1.0, 0.86) * ca * 0.42;
  // sun glints and a soft window of light across the glass
  vec3 H = normalize(uLight + V);
  float spec = pow(max(dot(N, H), 0.0), 220.0);
  c += vec3(1.0, 0.98, 0.92) * spec * 2.6;
  float streak = exp(-pow((p.x - p.y * 0.45 - ${(POND.x - POND.z * 0.45 - 1.1).toFixed(2)} + N.x * 1.5) / 0.28, 2.0)) * (1.0 - smoothstep(0.55, 0.9, vQ));
  c += vec3(0.75, 0.98, 1.0) * streak * 0.2;
  // foam kissing the shore
  float foam = smoothstep(0.9, 0.985, vQ + (vnoise(p * 6.0 + uTime * 0.8) - 0.5) * 0.12 + sin(uTime * 1.6) * 0.008);
  c = mix(c, vec3(0.78, 1.0, 0.94), foam * 0.85);
  alpha = max(alpha, foam * 0.92);
  c += vec3(0.7, 1.0, 0.95) * max(0.0, h - 1.25) * 0.22;
  alpha += spec;
  gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0));
}`;

const LEAP = 1.15;

export class Pond {
  readonly group = new THREE.Group();
  private ripples = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0));
  private next = 0;
  private swimmer = new THREE.Group();
  private tail: THREE.Mesh[] = [];
  private clock = 0;
  private lastRipple = 0;

  constructor() {
    const RING = 14, SIDE = 72;
    const pos: number[] = [], q: number[] = [], idx: number[] = [];
    for (let i = 0; i <= RING; i++) for (let j = 0; j <= SIDE; j++) {
      const a = (j / SIDE) * TAU, k = i / RING, r = pondRadius(a) * 1.02 * k;
      pos.push(POND.x + Math.cos(a) * r, -0.17, POND.z + Math.sin(a) * r);
      q.push(k);
    }
    for (let i = 0; i < RING; i++) for (let j = 0; j < SIDE; j++) {
      const a = i * (SIDE + 1) + j, b = a + SIDE + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ uniforms: { ...SHARED, uRipple: { value: this.ripples } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const water = new THREE.Mesh(geo, mat);
    water.renderOrder = 2;
    this.group.add(water);

    // the swimmer: a little glowing axolotl-like thing
    const lit = litMaterial();
    const head = new Builder();
    head.add(ball(24, 16), at(0, 0, 0, 0, 0, 0, 0.42, 0.26, 0.52), (p) => mixCol('#ff6fa8', '#ffc4d8', p.y * 0.6 + 0.3), 0.8, 0.18);
    for (const s of [-1, 1]) {
      head.add(ball(12, 10), at(s * 0.22, 0.17, 0.26, 0, 0, 0, 0.11), '#fdf6ff', 0.9, 0.5);
      head.add(ball(10, 8), at(s * 0.235, 0.23, 0.31, 0, 0, 0, 0.06), '#1c0b2e', 0.9);
      for (let g = 0; g < 3; g++) {
        const a = 0.5 + g * 0.55;
        head.add(ball(10, 6), at(s * (0.36 + Math.sin(a) * 0.14), 0.06, 0.05 - g * 0.17, 0, s * (a - 1.1), 0, 0.24, 0.04, 0.08), (p) => mixCol('#ff4f8e', '#ffe06a', p.x * s * 0.5 + 0.5), 0.5, 0.75);
      }
    }
    this.swimmer.add(new THREE.Mesh(head.build(), lit));
    for (let i = 0; i < 5; i++) {
      const b = new Builder();
      const s = 1 - i * 0.15;
      b.add(ball(16, 10), at(0, 0, 0, 0, 0, 0, 0.3 * s, 0.17 * s, 0.24 * s), (p) => mixCol('#e5558f', '#ffb0cc', p.y * 0.6 + 0.35), 0.7, 0.15);
      b.add(ball(8, 6), at(0, 0.13 * s, 0, 0, 0, 0, 0.05 * s), '#8ffff0', 0.8, 1);
      if (i === 4) b.add(tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.22), new THREE.Vector3(0, 0.02, -0.46)], (t) => 0.1 * (1 - t) + 0.008, 8, 7), at(0, 0, 0, 0, 0, 0, 0.5, 1.5, 1), '#ffd36e', 0.5, 0.5);
      const m = new THREE.Mesh(b.build(), lit);
      this.tail.push(m);
      this.group.add(m);
    }
    this.swimmer.scale.setScalar(1.45);
    for (const m of this.tail) m.scale.setScalar(1.45);
    this.group.add(this.swimmer);
  }

  /** seconds into a leap, below zero while swimming */
  private leapT = -1;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  /** told when the body breaks the water, on the way out and on the way in */
  onSplash: ((x: number, z: number, out: boolean) => void) | null = null;

  get leaping() { return this.leapT >= 0; }

  /** the swimmer shoots out of the water in a high arc */
  leap() {
    if (this.leapT >= 0) return false;
    this.leapT = 0;
    this.from.copy(this.swimmer.position);
    this.to.set(POND.x * 2 - this.from.x, -0.45, POND.z * 2 - this.from.z);
    this.ripple(this.from.x, this.from.z, 1.6);
    this.onSplash?.(this.from.x, this.from.z, true);
    return true;
  }

  private arc(t: number, out: THREE.Vector3) {
    const k = Math.min(1, Math.max(0, t / LEAP));
    return out.lerpVectors(this.from, this.to, k).setY(-0.35 + Math.sin(k * Math.PI) * 3.1);
  }

  ripple(x: number, z: number, strength = 0.8) {
    this.ripples[this.next].set(x, z, SHARED.uTime.value, strength);
    this.next = (this.next + 1) % this.ripples.length;
  }

  private path(t: number, out: THREE.Vector3) {
    const a = t * 0.55;
    const r = POND.r * (0.46 + 0.14 * Math.sin(a * 2.3));
    return out.set(POND.x + Math.cos(a) * r, -0.45 + Math.sin(a * 3.7) * 0.17, POND.z + Math.sin(a) * r * 0.82 + Math.sin(a * 2) * 0.35);
  }

  update(dt: number) {
    if (this.leapT >= 0) { this.jump(dt); return; }
    this.clock += dt;
    this.swimmer.rotation.x = 0;
    const p = this.path(this.clock, new THREE.Vector3()), n = this.path(this.clock + 0.12, new THREE.Vector3());
    this.swimmer.position.copy(p);
    this.swimmer.rotation.y = Math.atan2(n.x - p.x, n.z - p.z) + Math.sin(this.clock * 7) * 0.12;
    this.tail.forEach((m, i) => {
      const t = this.clock - (i + 1) * 0.34;
      const a = this.path(t, m.position), b = this.path(t + 0.12, n);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const wag = Math.sin(this.clock * 7 - i * 1.1) * 0.05 * (i + 1);
      m.position.x += Math.cos(yaw) * wag; m.position.z -= Math.sin(yaw) * wag;
      m.rotation.y = yaw + wag;
    });
    if (this.clock - this.lastRipple > 0.75) {
      this.lastRipple = this.clock;
      this.ripple(p.x, p.z, p.y > -0.4 ? 0.75 : 0.35);
    }
  }

  private jump(dt: number) {
    this.leapT += dt;
    const p = this.arc(this.leapT, this.swimmer.position), n = this.arc(this.leapT + 0.04, new THREE.Vector3());
    const yaw = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z);
    this.swimmer.rotation.set(-Math.atan2(n.y - p.y, Math.hypot(n.x - p.x, n.z - p.z)), yaw, 0, 'YXZ');
    this.tail.forEach((m, i) => { this.arc(this.leapT - (i + 1) * 0.05, m.position); m.rotation.y = yaw + Math.sin(this.leapT * 22 - i) * 0.25; });
    if (this.leapT >= LEAP + 0.25) {
      this.leapT = -1;
      this.ripple(this.to.x, this.to.z, 1.8);
      this.onSplash?.(this.to.x, this.to.z, false);
    }
  }
}
