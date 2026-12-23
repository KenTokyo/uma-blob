/** All the splashes, sparks and glows of the world: pooled and instanced, a handful of draw calls. */
import * as THREE from 'three';
import { clamp, TAU } from '../core/math.ts';
import { groundHeight } from '../game/layout.ts';
import { NOISE_GLSL, SHARED } from './shared.ts';
import type { Glow } from '../world/props.ts';

export const K = { glow: 0, spark: 1, drop: 2, ring: 3, dust: 4, star: 5, pool: 6, heart: 7, shock: 8, spiral: 9 } as const;
export type Kind = (typeof K)[keyof typeof K];

/** where the blobs are on screen (x, y, radius in drawn pixels): effects thin out there, so the hero stays readable */
export const HERO = { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] };
const HERO_GLSL = /* glsl */ `
uniform vec3 uHero[3];
float heroClear(float keep) {
  float k = 1.0;
  for (int i = 0; i < 3; i++) if (uHero[i].z > 0.0) k = min(k, mix(keep, 1.0, smoothstep(uHero[i].z * 0.7, uHero[i].z * 1.35, distance(gl_FragCoord.xy, uHero[i].xy))));
  return k;
}`;

const VS = /* glsl */ `
attribute vec3 iPos, iVel, iColor;
attribute vec4 iData;
varying vec2 vUv;
varying vec3 vColor;
varying float vKind, vAlpha, vSeed;
void main() {
  vUv = position.xy; vColor = iColor;
  vKind = floor(iData.z + 0.001); vSeed = fract(iData.z) ; vAlpha = iData.w;
  float size = iData.x;
  bool flat_ = vKind == 3.0 || vKind == 6.0 || vKind == 8.0;
  if (flat_) {
    vec3 w = iPos + vec3(position.x * size, 0.0, position.y * size);
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    return;
  }
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  vec2 q = position.xy;
  if (vKind == 1.0) {
    vec3 vv = (viewMatrix * vec4(iVel, 0.0)).xyz;
    float sp = length(vv.xy);
    vec2 dir = sp > 0.001 ? vv.xy / sp : vec2(0.0, 1.0);
    float len = 1.0 + min(sp * 0.36, 4.5);
    q = dir * position.x * len + vec2(-dir.y, dir.x) * position.y * 0.5;
  } else {
    float c = cos(iData.y), s = sin(iData.y);
    q = mat2(c, s, -s, c) * position.xy;
  }
  mv.xy += q * size;
  // pull toward the eye so effects do not sink into what they hit
  mv.xyz += normalize(-mv.xyz) * min(size, 0.6);
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */ `
precision highp float;
uniform float uAdd, uTime;
varying vec2 vUv;
varying vec3 vColor;
varying float vKind, vAlpha, vSeed;
${NOISE_GLSL}
${HERO_GLSL}
void main() {
  float r = length(vUv), a = 0.0;
  vec3 c = vColor;
  if (vKind == 0.0) { a = exp(-r * r * 4.5) * (1.0 - smoothstep(0.8, 1.0, r)); }
  else if (vKind == 1.0) {
    float d = length(vec2(max(abs(vUv.x) - 0.6, 0.0) * 2.5, vUv.y));
    a = exp(-d * d * 5.0); c = mix(c, vec3(1.0), exp(-d * d * 28.0) * 0.8);
  } else if (vKind == 2.0) {
    a = smoothstep(1.0, 0.86, r);
    float shade = 0.72 + 0.45 * (vUv.y * 0.6 - vUv.x * 0.3);
    c *= shade;
    c = mix(c, vec3(1.0), smoothstep(0.3, 0.16, length(vUv - vec2(-0.3, 0.34))) * 0.9);
    c = mix(c, c * 0.55, smoothstep(0.7, 0.95, r) * 0.6);
  } else if (vKind == 3.0) {
    a = exp(-pow((r - 0.84) / 0.075, 2.0)) + exp(-pow((r - 0.7) / 0.17, 2.0)) * 0.28;
  } else if (vKind == 4.0) {
    float n = fbm(vUv * 2.6 + vSeed * 31.0);
    a = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.9);
    c *= 0.86 + 0.3 * (vUv.y * 0.5 + 0.5);
  } else if (vKind == 5.0) {
    float cross_ = exp(-abs(vUv.x) * 15.0) * exp(-abs(vUv.y) * 2.6) + exp(-abs(vUv.y) * 15.0) * exp(-abs(vUv.x) * 2.6);
    a = clamp(cross_ + exp(-r * r * 22.0), 0.0, 1.0) * (1.0 - smoothstep(0.85, 1.0, r));
    c = mix(c, vec3(1.0), exp(-r * r * 30.0));
  } else if (vKind == 6.0) {
    a = exp(-r * r * 3.2) * (1.0 - smoothstep(0.75, 1.0, r));
  } else if (vKind == 7.0) {
    vec2 p = vec2(abs(vUv.x), vUv.y * 1.05 + 0.18 - abs(vUv.x) * 0.62);
    a = smoothstep(0.66, 0.58, length(p * vec2(1.0, 1.15)));
    c = mix(c, vec3(1.0), smoothstep(0.2, 0.05, length(vUv - vec2(-0.28, 0.26))) * 0.8);
  } else if (vKind == 9.0) {
    // a turning hypnotic spiral (the Nippelzwicker's stare: the dazed blob carries one)
    float ang = atan(vUv.y, vUv.x) + uTime * 5.0;
    float arm = sin(ang - r * 13.0);
    a = (smoothstep(0.1, 0.6, arm) * smoothstep(0.0, 0.14, r) + exp(-r * r * 30.0)) * (1.0 - smoothstep(0.78, 1.0, r));
    float back = (1.0 - smoothstep(0.86, 1.0, r)) * 0.55;
    c = mix(vColor * 0.55, mix(vColor, vec3(1.0), 0.25), clamp(a, 0.0, 1.0));
    a = max(a, back);
  } else {
    float ang = atan(vUv.y, vUv.x);
    float wob = fbm(vec2(ang * 3.0, uTime * 2.0 + vSeed * 9.0));
    float edge = exp(-pow((r - 0.86 - (wob - 0.5) * 0.12) / 0.055, 2.0));
    float rays = pow(vnoise(vec2(ang * 17.0 + vSeed * 20.0, r * 2.0)), 3.0) * smoothstep(0.3, 0.8, r) * smoothstep(0.95, 0.8, r);
    a = clamp(edge + rays * 1.4 + exp(-pow((r - 0.62) / 0.2, 2.0)) * 0.18, 0.0, 1.0);
    c = mix(c, vec3(1.0), edge * 0.45);
  }
  a *= vAlpha;
  // light and dust give way where the blob stands; its own goo and hearts stay
  if (uAdd > 0.5) a *= heroClear(0.2); else if (vKind == 4.0) a *= heroClear(0.3);
  if (a < 0.004) discard;
  gl_FragColor = uAdd > 0.5 ? vec4(c * a * (vKind == 0.0 || vKind == 6.0 ? 0.5 : vKind == 8.0 || vKind == 3.0 ? 0.55 : 0.72), 1.0) : vec4(c, a);
}`;

interface P {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number;
  size: number; grow: number; kind: number; seed: number; rot: number; spin: number; grav: number; drag: number;
  r: number; g: number; b: number; alpha: number; floor: boolean; splat: boolean; home: THREE.Vector3 | null;
}

const quadGeo = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

class Pool {
  readonly mesh: THREE.Mesh;
  private list: P[] = [];
  private geo = quadGeo();
  private pos: THREE.InstancedBufferAttribute;
  private vel: THREE.InstancedBufferAttribute;
  private color: THREE.InstancedBufferAttribute;
  private data: THREE.InstancedBufferAttribute;
  private cap: number;
  onSplat: ((x: number, z: number, p: P) => void) | null = null;

  constructor(cap: number, additive: boolean, order: number) {
    this.cap = cap;
    const attr = (n: number, name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.pos = attr(3, 'iPos'); this.vel = attr(3, 'iVel'); this.color = attr(3, 'iColor'); this.data = attr(4, 'iData');
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAdd: { value: additive ? 1 : 0 }, uTime: SHARED.uTime, uHero: HERO }, vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.geo.instanceCount = 0;
  }

  add(p: P) {
    if (this.list.length >= this.cap) this.list.shift();
    this.list.push(p);
  }

  update(dt: number) {
    let n = 0;
    const live: P[] = [];
    for (const p of this.list) {
      p.t += dt;
      if (p.t >= p.life) continue;
      live.push(p);
      if (p.t < 0) continue;
      if (p.home) {
        const k = clamp(p.t / p.life);
        const pull = 6 + k * k * 90;
        p.vx += (p.home.x - p.x) * pull * dt; p.vy += (p.home.y - p.y) * pull * dt; p.vz += (p.home.z - p.z) * pull * dt;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vy = p.vy * drag - p.grav * dt; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.spin * dt;
      if (p.floor) {
        const g = groundHeight(p.x, p.z) + 0.04;
        if (p.y < g) {
          if (p.splat) { this.onSplat?.(p.x, p.z, p); p.life = 0; continue; }
          p.y = g; p.vy = Math.abs(p.vy) * 0.38; p.vx *= 0.65; p.vz *= 0.65;
        }
      }
      const k = p.t / p.life;
      const flat = p.kind === K.ring || p.kind === K.shock;
      const grown = flat ? 1 - (1 - k) ** 3 : k;
      const size = p.size + (p.grow - p.size) * grown;
      const fade = p.kind === K.drop || p.kind === K.heart ? (k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1) : Math.min(1, k * 9) * (1 - k) ** (flat ? 1.1 : 1.4) * (p.kind === K.pool ? 1 : 1.6);
      this.pos.setXYZ(n, p.x, p.y, p.z);
      this.vel.setXYZ(n, p.vx, p.vy, p.vz);
      this.color.setXYZ(n, p.r, p.g, p.b);
      this.data.setXYZW(n, size, p.rot, p.kind + p.seed * 0.99, clamp(fade) * p.alpha);
      n++;
    }
    this.list = live;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) for (const a of [this.pos, this.vel, this.color, this.data]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}

export interface Burst {
  n?: number; kind?: Kind; colour: string; colour2?: string; speed?: number; up?: number; size?: number; grow?: number;
  life?: number; grav?: number; drag?: number; add?: boolean; spread?: number; floor?: boolean; splat?: boolean; alpha?: number;
  dx?: number; dz?: number; delay?: number; spin?: number;
}

const SPLAT_VS = /* glsl */ `
attribute vec3 iPos, iColor;
attribute vec4 iData;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed, vAlpha;
void main() {
  float c = cos(iData.y), s = sin(iData.y);
  vec2 q = mat2(c, s, -s, c) * position.xy * iData.x;
  vec3 w = iPos + vec3(q.x, 0.0, q.y);
  vUv = position.xy; vColor = iColor; vSeed = iData.z; vAlpha = iData.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const SPLAT_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed, vAlpha;
${NOISE_GLSL}
float shape(vec2 p) {
  float a = atan(p.y, p.x), r = length(p);
  float edge = 0.52 + (vnoise(p * 2.7 + vSeed * 40.0) - 0.5) * 0.42 + (vnoise(p * 5.5 + vSeed * 91.0) - 0.5) * 0.16 + a * 0.0;
  float s = edge - r;
  for (int i = 0; i < 5; i++) {
    float f = float(i) + vSeed * 7.0;
    vec2 c = vec2(cos(f * 2.4), sin(f * 2.4)) * (0.72 + fract(f * 0.37) * 0.2);
    s = max(s, 0.06 + fract(f * 0.71) * 0.06 - length(p - c));
  }
  return s;
}
void main() {
  float s = shape(vUv);
  float a = smoothstep(0.0, 0.035, s);
  if (a < 0.01) discard;
  float rim = 1.0 - smoothstep(0.02, 0.14, s);
  float hi = smoothstep(0.02, 0.1, s - shape(vUv + vec2(0.07, 0.09))) ;
  vec3 c = vColor * (0.78 + rim * 0.34) + vec3(1.0) * hi * 0.35;
  gl_FragColor = vec4(c, a * vAlpha * 0.66);
}`;

interface Splat { x: number; z: number; size: number; rot: number; seed: number; t: number; life: number; c: THREE.Color }

const SLASH_FS = /* glsl */ `
precision highp float;
uniform float uK;
uniform vec3 uColor;
varying vec2 vUv;
${HERO_GLSL}
void main() {
  float head = smoothstep(0.0, 0.5, uK) * 1.25;
  float along = vUv.x;
  float trail = smoothstep(head - 0.75, head, along) * step(along, head);
  // smoothed edges sample just outside the shape, and pow() of a negative number is not a number
  float across = clamp(vUv.y, 0.0, 1.0);
  float body = pow(across, 2.2) * smoothstep(1.0, 0.9, across);
  float a = trail * body * (1.0 - smoothstep(0.45, 1.0, uK)) * sin(clamp(along, 0.0, 1.0) * 3.14159);
  vec3 c = mix(uColor, vec3(1.0), smoothstep(0.82, 0.96, across) * 0.7);
  gl_FragColor = vec4(c * a * 1.55 * heroClear(0.35), 1.0);
}`;

export class Fx {
  readonly group = new THREE.Group();
  private add = new Pool(1100, true, 6);
  private solid = new Pool(700, false, 5);
  private splats: Splat[] = [];
  private splatGeo = quadGeo();
  private sPos: THREE.InstancedBufferAttribute;
  private sCol: THREE.InstancedBufferAttribute;
  private sData: THREE.InstancedBufferAttribute;
  private slashes: { m: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; life: number }[] = [];
  private slashNext = 0;
  private bolts: { pts: THREE.Vector3[]; t: number; life: number; colour: THREE.Color; width: number }[] = [];
  private boltGeo = new THREE.BufferGeometry();
  private boltPos = new Float32Array(3600 * 3);
  private boltCol = new Float32Array(3600 * 3);
  private boltClock = 0;
  /** 1 full, lower thins the particles out */
  density = 1;

  constructor() {
    const attr = (n: number, name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(90 * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      this.splatGeo.setAttribute(name, a);
      return a;
    };
    this.sPos = attr(3, 'iPos'); this.sCol = attr(3, 'iColor'); this.sData = attr(4, 'iData');
    const splatMesh = new THREE.Mesh(this.splatGeo, new THREE.ShaderMaterial({ vertexShader: SPLAT_VS, fragmentShader: SPLAT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
    splatMesh.frustumCulled = false;
    splatMesh.renderOrder = 1;
    this.group.add(splatMesh, this.solid.mesh, this.add.mesh);
    this.solid.onSplat = (x, z, p) => { if (Math.random() < 0.34) this.splat(x, z, p.size * (1.6 + Math.random()), new THREE.Color(p.r, p.g, p.b), 5); };

    const arc = (() => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const N = 28;
      for (let i = 0; i <= N; i++) {
        const u = i / N, a = (u - 0.5) * 2.7;
        const outer = 1, inner = 1 - 0.46 * Math.sin(u * Math.PI);
        for (const [r, w] of [[inner, 0], [outer, 1]] as const) { pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push(u, w); }
      }
      for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    })();
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 }, uColor: { value: new THREE.Color() }, uHero: HERO },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SLASH_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(arc, mat);
      m.visible = false; m.renderOrder = 7;
      this.group.add(m);
      this.slashes.push({ m, mat, t: 1, life: 0 });
    }

    this.boltGeo.setAttribute('position', new THREE.BufferAttribute(this.boltPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.boltGeo.setAttribute('color', new THREE.BufferAttribute(this.boltCol, 3).setUsage(THREE.DynamicDrawUsage));
    const bolts = new THREE.Mesh(this.boltGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    bolts.frustumCulled = false;
    bolts.renderOrder = 8;
    this.boltGeo.setDrawRange(0, 0);
    this.group.add(bolts);
  }

  burst(x: number, y: number, z: number, o: Burst) {
    const n = Math.max(1, Math.round((o.n ?? 10) * (o.n && o.n > 3 ? this.density : 1)));
    const c1 = new THREE.Color(o.colour), c2 = new THREE.Color(o.colour2 ?? o.colour), c = new THREE.Color();
    const pool = o.add === false ? this.solid : this.add;
    const speed = o.speed ?? 4, spread = o.spread ?? 0.15;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = Math.random();
      const v = speed * (0.35 + Math.random() * 0.75);
      c.copy(c1).lerp(c2, Math.random());
      const size = (o.size ?? 0.14) * (0.6 + Math.random() * 0.8);
      pool.add({
        x: x + (Math.random() - 0.5) * spread * 2, y: y + (Math.random() - 0.5) * spread, z: z + (Math.random() - 0.5) * spread * 2,
        vx: Math.cos(a) * v * (1 - e * 0.45) + (o.dx ?? 0) * speed * 0.8, vy: (o.up ?? 1) * speed * (0.2 + e * 0.9), vz: Math.sin(a) * v * (1 - e * 0.45) + (o.dz ?? 0) * speed * 0.8,
        t: -(o.delay ?? 0) * Math.random(), life: (o.life ?? 0.6) * (0.7 + Math.random() * 0.6), size, grow: o.grow !== undefined ? o.grow * (0.7 + Math.random() * 0.6) : size * 0.5,
        kind: o.kind ?? K.glow, seed: Math.random(), rot: Math.random() * TAU, spin: (Math.random() - 0.5) * (o.spin ?? 3), grav: o.grav ?? 0, drag: o.drag ?? 1.6,
        r: c.r, g: c.g, b: c.b, alpha: o.alpha ?? 1, floor: o.floor ?? false, splat: o.splat ?? false, home: null,
      });
    }
  }

  /** motes that rush to a place (XP, healing, merging) */
  gather(x: number, y: number, z: number, home: THREE.Vector3, n: number, colour: string, size = 0.16, life = 0.75) {
    const c = new THREE.Color(colour);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      this.add.add({ x, y, z, vx: Math.cos(a) * 4, vy: 2 + Math.random() * 4, vz: Math.sin(a) * 4, t: -Math.random() * 0.18, life: life * (0.8 + Math.random() * 0.4), size: size * (0.7 + Math.random() * 0.7), grow: size * 0.5, kind: i % 3 ? K.glow : K.star, seed: Math.random(), rot: 0, spin: 4, grav: 0, drag: 4.5, r: c.r, g: c.g, b: c.b, alpha: 1, floor: false, splat: false, home });
    }
  }

  /** one flat thing on the ground that grows and fades */
  ground(x: number, z: number, from: number, to: number, life: number, colour: string, kind: Kind = K.ring, alpha = 1, lift = 0.12, delay = 0) {
    const c = new THREE.Color(colour);
    this.add.add({ x, y: Math.max(groundHeight(x, z), -0.15) + lift, z, vx: 0, vy: 0, vz: 0, t: -delay, life, size: from, grow: to, kind, seed: Math.random(), rot: 0, spin: 0, grav: 0, drag: 0, r: c.r, g: c.g, b: c.b, alpha, floor: false, splat: false, home: null });
  }

  /** a steady glow for this picture only (projectiles, stars) */
  halo(x: number, y: number, z: number, size: number, colour: THREE.Color, alpha = 1, kind: Kind = K.glow) {
    this.add.add({ x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.09, size, grow: size, kind, seed: 0, rot: 0, spin: 0, grav: 0, drag: 0, r: colour.r, g: colour.g, b: colour.b, alpha: alpha * 0.75, floor: false, splat: false, home: null });
  }

  /** like `halo`, but drawn over the blob (not thinned out where it stands): a sign it carries for this picture (the dazed spiral) */
  mark(x: number, y: number, z: number, size: number, colour: THREE.Color, kind: Kind = K.spiral, alpha = 1) {
    this.solid.add({ x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.09, size, grow: size, kind, seed: 0, rot: 0, spin: 0, grav: 0, drag: 0, r: colour.r, g: colour.g, b: colour.b, alpha, floor: false, splat: false, home: null });
  }

  /** the Nippelzwicker's stare: rings that leave the eyes and fly to the one it fixes, growing on the way */
  gazeRings(from: THREE.Vector3, to: THREE.Vector3, colour: string, n = 5) {
    const c = new THREE.Color(colour), d = to.clone().sub(from), len = d.length() || 1, life = 0.42;
    for (let i = 0; i < n; i++) {
      this.add.add({ x: from.x, y: from.y, z: from.z, vx: (d.x / life), vy: (d.y / life), vz: (d.z / life), t: -i * 0.07, life, size: 0.18, grow: 0.5 + len * 0.12, kind: K.ring, seed: Math.random(), rot: 0, spin: 0, grav: 0, drag: 0, r: c.r, g: c.g, b: c.b, alpha: 1, floor: false, splat: false, home: null });
    }
  }

  splat(x: number, z: number, size: number, colour: THREE.Color | string, life = 7) {
    if (this.splats.length >= 90) this.splats.shift();
    this.splats.push({ x, z, size, rot: Math.random() * TAU, seed: Math.random(), t: 0, life, c: new THREE.Color(colour) });
  }

  slash(x: number, y: number, z: number, yaw: number, size: number, colour: string, tilt = 0, roll = 0, life = 0.28) {
    const s = this.slashes[this.slashNext++ % this.slashes.length];
    s.t = 0; s.life = life;
    s.m.visible = true;
    s.m.position.set(x, y, z);
    s.m.rotation.set(tilt, yaw, roll, 'YXZ');
    s.m.scale.set(size * (roll > 1.5 ? -1 : 1), size, size);
    (s.mat.uniforms.uColor.value as THREE.Color).set(colour);
  }

  bolt(pts: THREE.Vector3[], colour: string, life = 0.28, width = 0.1) {
    this.bolts.push({ pts: pts.map((p) => p.clone()), t: 0, life, colour: new THREE.Color(colour), width });
    this.boltClock = 1;
  }

  private writeBolts() {
    let v = 0;
    const P = this.boltPos, C = this.boltCol;
    const quad = (a: THREE.Vector3, b: THREE.Vector3, w: number, c: THREE.Color, k: number) => {
      if (v + 6 > P.length / 3) return;
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const sx = (-dz / l) * w, sz = (dx / l) * w;
      for (const [x, y, z] of [[a.x + sx, a.y, a.z + sz], [a.x - sx, a.y, a.z - sz], [b.x + sx, b.y, b.z + sz], [b.x + sx, b.y, b.z + sz], [a.x - sx, a.y, a.z - sz], [b.x - sx, b.y, b.z - sz]]) {
        P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
        C[v * 3] = c.r * k; C[v * 3 + 1] = c.g * k; C[v * 3 + 2] = c.b * k;
        v++;
      }
    };
    const white = new THREE.Color(1, 1, 1);
    for (const bolt of this.bolts) {
      const fade = 1 - bolt.t / bolt.life;
      for (let i = 0; i < bolt.pts.length - 1; i++) {
        const a = bolt.pts[i], b = bolt.pts[i + 1];
        for (let strand = 0; strand < 2; strand++) {
          let last = a.clone();
          for (let s = 1; s <= 9; s++) {
            const k = s / 9, j = s === 9 ? 0 : (strand ? 0.42 : 0.2) * Math.sin(k * Math.PI);
            const p = a.clone().lerp(b, k).add(new THREE.Vector3((Math.random() - 0.5) * j * 2, (Math.random() - 0.5) * j * 2, (Math.random() - 0.5) * j * 2));
            quad(last, p, bolt.width * (strand ? 0.4 : 1) * 1.9, bolt.colour, fade * (strand ? 0.5 : 0.75));
            if (!strand) quad(last, p, bolt.width * 0.5, white, fade);
            last = p;
          }
        }
      }
    }
    this.boltGeo.setDrawRange(0, v);
    this.boltGeo.attributes.position.needsUpdate = true;
    this.boltGeo.attributes.color.needsUpdate = true;
  }

  update(dt: number) {
    this.add.update(dt);
    this.solid.update(dt);
    let n = 0;
    for (const s of this.splats) s.t += dt;
    this.splats = this.splats.filter((s) => s.t < s.life);
    for (const s of this.splats) {
      const grow = Math.min(1, s.t / 0.12);
      this.sPos.setXYZ(n, s.x, groundHeight(s.x, s.z) + 0.05 + (n % 8) * 0.002, s.z);
      this.sCol.setXYZ(n, s.c.r, s.c.g, s.c.b);
      this.sData.setXYZW(n, s.size * (0.4 + 0.6 * grow), s.rot, s.seed, clamp((s.life - s.t) / 2));
      n++;
    }
    this.splatGeo.instanceCount = n;
    for (const a of [this.sPos, this.sCol, this.sData]) a.needsUpdate = true;
    for (const s of this.slashes) {
      if (!s.m.visible) continue;
      s.t += dt;
      s.mat.uniforms.uK.value = s.t / s.life;
      if (s.t >= s.life) s.m.visible = false;
    }
    if (this.bolts.length) {
      for (const b of this.bolts) b.t += dt;
      this.bolts = this.bolts.filter((b) => b.t < b.life);
      this.boltClock += dt;
      if (this.boltClock > 0.035 || !this.bolts.length) { this.boltClock = 0; this.writeBolts(); }
    }
  }
}

/** the standing light around bulbs, crystals and blooms */
export function makeGlows(glows: Glow[]) {
  const group = new THREE.Group();
  const make = (list: { x: number; y: number; z: number; r: number; c: THREE.Color }[], flat: boolean, power: number) => {
    const geo = quadGeo();
    const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3), data = new Float32Array(list.length);
    list.forEach((g, i) => { pos.set([g.x, g.y, g.z], i * 3); col.set([g.c.r, g.c.g, g.c.b], i * 3); data[i] = g.r; });
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(col, 3));
    geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(data, 1));
    geo.instanceCount = list.length;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime, uPower: { value: power } },
      vertexShader: /* glsl */ `
        attribute vec3 iPos, iColor; attribute float iSize; uniform float uTime; varying vec2 vUv; varying vec3 vColor; varying float vPulse;
        void main() {
          vUv = position.xy; vColor = iColor;
          vPulse = 0.78 + 0.22 * sin(uTime * 2.1 + iPos.x * 2.3 + iPos.z * 1.7);
          ${flat
            ? 'gl_Position = projectionMatrix * viewMatrix * vec4(iPos + vec3(position.x, 0.0, position.y) * iSize, 1.0);'
            : 'vec4 mv = viewMatrix * vec4(iPos, 1.0); mv.xy += position.xy * iSize * (0.92 + vPulse * 0.08); mv.xyz += normalize(-mv.xyz) * iSize * 0.35; gl_Position = projectionMatrix * mv;'}
        }`,
      fragmentShader: /* glsl */ `
        uniform float uPower; varying vec2 vUv; varying vec3 vColor; varying float vPulse;
        void main() { float r2 = dot(vUv, vUv); float a = exp(-r2 * 4.2) * (1.0 - smoothstep(0.6, 1.0, r2)); gl_FragColor = vec4(vColor * a * uPower * vPulse, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = flat ? 0 : 4;
    group.add(m);
  };
  make(glows.map((g) => ({ x: g.x, y: g.y, z: g.z, r: g.r * 0.85, c: g.colour })), false, 0.17);
  make(glows.filter((g) => g.pool > 0).map((g) => ({ x: g.x, y: Math.max(groundHeight(g.x, g.z), -0.1) + 0.14, z: g.z, r: g.pool, c: g.colour })), true, 0.11);
  return group;
}
