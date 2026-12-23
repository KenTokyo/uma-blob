/** Meteorites: dark facets with a glowing heart that shows through ever wider cracks, then they burst into tumbling pieces. */
import * as THREE from 'three';
import { clamp, damp, rng, TAU } from '../core/math.ts';
import { at, ball, Builder, mixCol, rockGeo } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { groundHeight } from '../game/layout.ts';

const VS = /* glsl */ `
varying vec3 vW, vN, vL;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vL = position; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
precision highp float;
uniform float uTime, uCrack, uFlash;
uniform vec3 uLight, uHeat;
varying vec3 vW, vN, vL;
${NOISE_GLSL}
float edge(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float a = 8.0, b = 8.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z), c = i + g;
    vec3 o = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(b) - sqrt(a);
}
void main() {
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  N = normalize(mix(N, normalize(vN), 0.25));
  vec3 V = normalize(cameraPosition - vW);
  float d = clamp(dot(N, uLight) * 0.8 + 0.2, 0.0, 1.0);
  float grain = vnoise(vL.xy * 14.0 + vL.z * 9.0);
  vec3 rock = mix(vec3(0.13, 0.07, 0.17), vec3(0.30, 0.18, 0.34), grain);
  vec3 c = rock * (vec3(0.55, 0.45, 0.8) + vec3(1.2, 1.0, 0.85) * d);
  c += pow(max(dot(N, normalize(uLight + V)), 0.0), 30.0) * 0.45;
  c += pow(1.0 - max(dot(N, V), 0.0), 3.0) * vec3(0.55, 0.3, 0.85) * 0.7;
  float e = edge(vL * 2.1);
  float w = 0.035 + uCrack * 0.16;
  float line = 1.0 - smoothstep(0.0, w, e);
  float reach = smoothstep(1.0 - uCrack * 1.7 - 0.35, 1.0 - uCrack * 1.7, vnoise(vL.xz * 1.3 + vL.y) + 0.18);
  float pulse = 0.75 + 0.25 * sin(uTime * 3.4 + vL.y * 4.0);
  c += uHeat * line * reach * pulse * (1.4 + uCrack * 2.2);
  c += uHeat * (1.0 - smoothstep(0.0, w * 4.0, e)) * reach * 0.22;
  c = mix(c, vec3(1.0, 0.9, 0.75), uFlash);
  gl_FragColor = vec4(c, 1.0);
}`;

interface Piece { m: THREE.Mesh; v: THREE.Vector3; s: THREE.Vector3; life: number }

const geos = [rockGeo(21, 1, 0.45), rockGeo(33, 1, 0.5), rockGeo(41, 1, 0.4)];

export class MeteorView {
  readonly group = new THREE.Group();
  readonly rock: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private pieces: Piece[] = [];
  private shards: THREE.Mesh;
  private crack = 0.12;
  private target = 0.12;
  private shake = 0;
  private flash = 0;
  burstAt = -1;
  readonly x: number;
  readonly z: number;
  readonly y: number;
  private t = 0;

  constructor(x: number, z: number, heat: string) {
    this.x = x; this.z = z; this.y = groundHeight(x, z);
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...SHARED, uCrack: { value: 0.12 }, uFlash: { value: 0 }, uHeat: { value: new THREE.Color(heat) } }, vertexShader: VS, fragmentShader: FS });
    const geo = rockGeo(Math.round(x * 3 + z) + 50, 3, 0.3);
    this.rock = new THREE.Mesh(geo, this.mat);
    this.rock.position.set(x, this.y + 0.52, z);
    this.rock.scale.set(0.98, 0.86, 0.94);
    this.rock.layers.enable(2);
    this.group.add(this.rock);
    const b = new Builder();
    const q = rng(Math.abs(Math.round(x * 17 + z * 5)) + 1);
    for (let i = 0; i < 16; i++) {
      const a = q() * TAU, d = 1.05 + q() * 0.7, s = 0.07 + q() * 0.14;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      b.add(geos[i % 3], at(px, groundHeight(px, pz) + s * 0.4, pz, q(), q() * 6, q(), s), (p) => mixCol('#241030', '#5a3566', p.y + 0.4), 0.5);
      if (i % 3 === 0) b.add(ball(8, 6), at(px, groundHeight(px, pz) + s, pz, 0, 0, 0, s * 0.35), heat, 0.8, 1);
    }
    this.shards = new THREE.Mesh(b.build(), litMaterial());
    this.group.add(this.shards);
  }

  hit(hpLeft: number) {
    this.target = clamp(0.12 + (4 - hpLeft) * 0.24);
    this.shake = 1; this.flash = 0.6;
  }

  burst() {
    this.burstAt = this.t;
    this.rock.visible = false;
    // the pieces cool down: dark facets with a few glowing seams
    const cool = new THREE.ShaderMaterial({ uniforms: { ...SHARED, uCrack: { value: 0.1 }, uFlash: { value: 0 }, uHeat: this.mat.uniforms.uHeat }, vertexShader: VS, fragmentShader: FS });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + Math.random() * 0.5, up = Math.random();
      const m = new THREE.Mesh(geos[i % 3], cool);
      const s = 0.14 + Math.random() * 0.3;
      m.position.set(this.x + Math.cos(a) * 0.4, this.y + 0.4 + up * 0.6, this.z + Math.sin(a) * 0.4);
      m.scale.setScalar(s);
      this.group.add(m);
      this.pieces.push({ m, v: new THREE.Vector3(Math.cos(a) * (2 + Math.random() * 4), 3 + up * 6, Math.sin(a) * (2 + Math.random() * 4)), s: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9), life: 2.6 + Math.random() });
    }
    this.crack = this.target = 0.5;
  }

  update(dt: number) {
    this.t += dt;
    this.crack = damp(this.crack, this.target, 8, dt);
    this.flash = damp(this.flash, 0, 9, dt);
    this.shake = damp(this.shake, 0, 6, dt);
    this.mat.uniforms.uCrack.value = this.crack;
    this.mat.uniforms.uFlash.value = this.flash;
    this.rock.position.x = this.x + Math.sin(this.t * 61) * 0.09 * this.shake;
    this.rock.position.z = this.z + Math.cos(this.t * 53) * 0.07 * this.shake;
    for (const p of this.pieces) {
      p.life -= dt;
      p.v.y -= 16 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.s.x * dt; p.m.rotation.z += p.s.z * dt;
      const floor = groundHeight(p.m.position.x, p.m.position.z) + p.m.scale.y * 0.4;
      if (p.m.position.y < floor) {
        p.m.position.y = floor; p.v.y = Math.abs(p.v.y) * 0.32; p.v.x *= 0.55; p.v.z *= 0.55; p.s.multiplyScalar(0.5);
      }
      if (p.life < 0.6) p.m.scale.multiplyScalar(Math.exp(-5 * dt));
      if (p.life <= 0) this.group.remove(p.m);
    }
    this.pieces = this.pieces.filter((p) => p.life > 0);
  }
}
