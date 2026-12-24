/** All the splashes, sparks and glows of the world: pooled and instanced, a handful of draw calls. */
import * as THREE from 'three';
import { clamp, TAU } from '../core/math.ts';
import { groundHeight } from '../game/layout.ts';
import { NOISE_GLSL, SHARED } from './shared.ts';
import type { Glow } from '../world/props.ts';

/** Gespräch 11, Schritt 9 – painted: every kind is drawn like a picture book (soft brush edges, a warm ink line, quick in, soft out).
 * New kinds live in the same two pools (no draw call of their own): `bubble` a shimmering soap bubble that pops at the end of its life,
 * `leaf` a little leaf (healing), `wind` a stretched brush stroke along its flight, `chunk` a faceted lump of earth, `bang` the three
 * startled strokes over a head (use `Fx.bang`, it stays upright). */
export const K = { glow: 0, spark: 1, drop: 2, ring: 3, dust: 4, star: 5, pool: 6, heart: 7, shock: 8, spiral: 9, bubble: 10, leaf: 11, wind: 12, chunk: 13, bang: 14 } as const;
export type Kind = (typeof K)[keyof typeof K];
/** kinds that are painted with an outline and must go in the normal (not the glowing) pool */
const SOLID_ONLY = new Set<number>([K.bubble, K.leaf, K.wind, K.chunk, K.bang]);
/** stretched along their flight (the velocity goes to the shader); their life's progress rides in the rotation slot */
const STRETCH = (k: number) => k === K.spark || k === K.wind;
/** stay whole, then go in the last quarter (the shader animates them itself) */
const HOLD = new Set<number>([K.drop, K.heart, K.bubble, K.leaf, K.chunk, K.bang]);

/** the warm drawn line and the hand-drawn edge every painted kind shares */
const PAINT_GLSL = /* glsl */ `
vec3 inkOf(vec3 c) { return c * vec3(0.4, 0.31, 0.32) + vec3(0.1, 0.05, 0.045); }
float waver(vec2 p, float f, float seed) { vec2 d = p / max(length(p), 0.0001); return vnoise(d * f + seed * 37.0) - 0.5; }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }`;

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
varying float vKind, vAlpha, vSeed, vK;
void main() {
  vUv = position.xy; vColor = iColor;
  vKind = floor(iData.z + 0.001); vSeed = fract(iData.z) ; vAlpha = iData.w;
  bool stretch = vKind == 1.0 || vKind == 12.0;
  // how far through its life (0 → 1): the painted kinds animate their own shape with it
  vK = stretch ? iData.y : iVel.x;
  float size = iData.x;
  bool flat_ = vKind == 3.0 || vKind == 6.0 || vKind == 8.0;
  if (flat_) {
    vec3 w = iPos + vec3(position.x * size, 0.0, position.y * size);
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    return;
  }
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  vec2 q = position.xy;
  if (stretch) {
    vec3 vv = (viewMatrix * vec4(iVel, 0.0)).xyz;
    float sp = length(vv.xy);
    vec2 dir = sp > 0.001 ? vv.xy / sp : vec2(0.0, 1.0);
    float len = vKind == 12.0 ? 2.4 + min(sp * 0.2, 2.0) : 1.0 + min(sp * 0.36, 4.5);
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
varying float vKind, vAlpha, vSeed, vK;
${NOISE_GLSL}
${HERO_GLSL}
${PAINT_GLSL}
// a little drawn cloud: a round body and four seeded bumps, softly joined
float cloud(vec2 p, float seed) {
  float s = length(p - vec2(0.0, -0.08)) - 0.47;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    float an = f * 1.5708 + seed * 6.2832 + 0.4;
    float rr = 0.26 + fract(seed * 13.7 + f * 0.37) * 0.12;
    vec2 cc = vec2(cos(an), sin(an) * 0.82 + 0.05) * (0.62 - rr * 0.62);
    s = smin(s, length(p - cc) - rr, 0.09);
  }
  return s;
}
void main() {
  vec2 p = vUv;
  float r = length(p), a = 0.0;
  // the painted palette: neon gives way to warm paint (a touch, the colours stay recognisable)
  vec3 c = mix(vColor, vec3(dot(vColor, vec3(0.3, 0.5, 0.2))) * vec3(1.1, 1.0, 0.84), 0.14);
  if (vKind == 0.0) {
    // soft light, the edge brushed a little
    a = exp(-r * r * 4.5) * (1.0 - smoothstep(0.8, 1.0, r)) * (0.86 + 0.28 * vnoise(p * 2.2 + vSeed * 19.0));
    c = mix(c, vec3(1.0, 0.96, 0.86), exp(-r * r * 16.0) * 0.45);
  } else if (vKind == 1.0) {
    // a brush dab: round wet head in front, thin dry tail behind
    float w = mix(0.24, 0.9, smoothstep(-1.0, 0.55, p.x));
    float d = length(vec2(max(abs(p.x) - 0.55, 0.0) * 2.4, p.y / w));
    a = smoothstep(1.0, 0.42, d);
    c = mix(c, vec3(1.0, 0.97, 0.88), smoothstep(0.6, 0.1, d) * 0.7);
  } else if (vKind == 2.0) {
    // a goo drop: shaded, a warm ink rim, a wet glint
    float rr = r + waver(p, 2.5, vSeed) * 0.07;
    a = smoothstep(1.0, 0.9, rr);
    c *= 0.78 + 0.4 * (p.y * 0.6 - p.x * 0.3);
    c = mix(c, inkOf(vColor), smoothstep(0.74, 0.9, rr) * 0.8);
    c = mix(c, vec3(1.0, 0.98, 0.94), smoothstep(0.3, 0.14, length(p - vec2(-0.3, 0.32))) * 0.9);
  } else if (vKind == 3.0) {
    // a brushed ring on the ground: the brush presses and lifts, dry gaps open as it fades
    vec2 d = p / max(r, 0.0001);
    float n1 = vnoise(d * 2.6 + vSeed * 17.0), n2 = vnoise(d * 7.0 + vSeed * 5.0);
    float rad = 0.84 + (n1 - 0.5) * 0.05, w = 0.045 + 0.055 * n1;
    float band = exp(-pow((r - rad) / w, 2.0));
    float dry = smoothstep(0.12, 0.42, n2 + n1 * 0.4 - vK * 0.35);
    a = band * mix(0.5, 1.0, dry) + exp(-pow((r - 0.66) / 0.18, 2.0)) * 0.2 * (0.7 + 0.6 * n2);
    a *= 1.0 - smoothstep(0.95, 1.0, r);
    c = mix(c, vec3(1.0, 0.97, 0.9), band * 0.25);
  } else if (vKind == 4.0) {
    // a drawn dust cloud: creamy body, lit from the top left, a warm line round it; it thins and tears as it goes
    float s = cloud(p, vSeed) + waver(p, 3.0, vSeed) * 0.05;
    s += smoothstep(0.45, 1.0, vK) * (0.12 + (vnoise(p * 3.5 + vSeed * 19.0) - 0.35) * 0.5);
    a = smoothstep(0.03, -0.03, s) * 1.15;
    vec3 fill = mix(c, vec3(1.0, 0.96, 0.88), 0.55);
    fill *= 0.9 + 0.16 * clamp(p.y - p.x * 0.4 + 0.3, 0.0, 1.0);
    vec3 line = mix(inkOf(vColor), vec3(0.45, 0.32, 0.27), 0.4);
    c = mix(fill, mix(line, fill, 0.25), smoothstep(-0.12, -0.06, s) * 0.85);
  } else if (vKind == 5.0) {
    // a picture-book twinkle: four curved points and a soft heart
    vec2 q = abs(p);
    float st = sqrt(q.x) + sqrt(q.y);
    a = clamp(smoothstep(1.0, 0.72, st) * (1.0 - smoothstep(0.85, 1.0, r)) + exp(-r * r * 9.0) * 0.45, 0.0, 1.0);
    c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.8, 0.25, st) * 0.8);
  } else if (vKind == 6.0) {
    // a watercolour wash: mottled inside, the paint pools at its wavy edge
    float n = fbm(p * 1.8 + vSeed * 23.0);
    float rr = r + (n - 0.5) * 0.22;
    float edge = exp(-pow((rr - 0.82) / 0.07, 2.0));
    a = (smoothstep(0.95, 0.55, rr) * (0.45 + 0.4 * vnoise(p * 4.0 + vSeed * 9.0)) + edge * 0.5) * (1.0 - smoothstep(0.88, 1.0, r));
  } else if (vKind == 7.0) {
    vec2 hp = vec2(abs(p.x), p.y * 1.05 + 0.18 - abs(p.x) * 0.62);
    float hd = length(hp * vec2(1.0, 1.15));
    a = smoothstep(0.66, 0.6, hd);
    c = mix(c, inkOf(vColor), smoothstep(0.5, 0.61, hd) * 0.8);
    c = mix(c, vec3(1.0), smoothstep(0.2, 0.05, length(p - vec2(-0.28, 0.26))) * 0.8);
  } else if (vKind == 9.0) {
    // a turning hypnotic spiral (the Nippelzwicker's stare: the dazed blob carries one)
    float ang = atan(p.y, p.x) + uTime * 5.0;
    float arm = sin(ang - r * 13.0);
    a = (smoothstep(0.1, 0.6, arm) * smoothstep(0.0, 0.14, r) + exp(-r * r * 30.0)) * (1.0 - smoothstep(0.78, 1.0, r));
    float back = (1.0 - smoothstep(0.86, 1.0, r)) * 0.55;
    c = mix(vColor * 0.55, mix(vColor, vec3(1.0), 0.25), clamp(a, 0.0, 1.0));
    a = max(a, back);
  } else if (vKind == 10.0) {
    // a soap bubble: clear body, a shimmering rim, a window glint, a fine drawn line; at the end the film tears and is gone
    float pop = smoothstep(0.8, 1.0, vK);
    float rr = r * (1.0 + pop * 0.22) + waver(p, 2.0, vSeed) * 0.025;
    vec2 d = p / max(r, 0.0001);
    float body = smoothstep(1.0, 0.965, rr);
    float rim = smoothstep(0.68, 0.96, rr) * body;
    vec3 film = 0.5 + 0.5 * cos(6.2832 * (rr * 1.4 + dot(d, vec2(0.35, 0.6)) * 0.5 + uTime * 0.15 + vSeed + vec3(0.0, 0.33, 0.67)));
    float win = smoothstep(0.22, 0.06, length((p - vec2(-0.36, 0.38)) * vec2(1.0, 1.7))) * (1.0 - pop);
    float spot = smoothstep(0.1, 0.03, length(p - vec2(0.38, -0.34))) * (1.0 - pop);
    float line = smoothstep(0.92, 0.96, rr) * body;
    a = body * (0.12 * (1.0 - pop) + rim * 0.6) + line * 0.25;
    c = mix(mix(c, vec3(1.0), 0.35), film, 0.5 * rim);
    c = mix(c, inkOf(vColor) * 0.8 + 0.12, line * 0.55);
    float tear = smoothstep(pop * 1.15 - 0.08, pop * 1.15 + 0.08, vnoise(p * 3.5 + vSeed * 11.0));
    a = a * mix(1.0, tear, step(0.001, pop)) * (1.0 - pop * 0.5);
    float gl = clamp(win + spot, 0.0, 1.0);
    c = mix(c, vec3(1.0), gl);
    a = max(a, gl * 0.9);
  } else if (vKind == 11.0) {
    // a leaf, a little bent, one half lighter, a pale midrib and a warm line round it
    float x = p.x * 1.05;
    float w = 0.44 * sqrt(max(0.0, 1.0 - x * x)) * (1.0 - 0.25 * x);
    float yy = p.y - 0.14 * (1.0 - x * x) + 0.07;
    float d = abs(yy) - w;
    a = smoothstep(0.04, -0.02, d) * step(abs(x), 1.0);
    vec3 lc = c * (0.82 + 0.3 * step(0.0, yy));
    lc = mix(lc, min(c * 1.35 + 0.08, vec3(1.0)), smoothstep(0.04, 0.0, abs(yy)) * smoothstep(1.0, 0.3, abs(x)) * 0.65);
    c = mix(lc, inkOf(vColor), smoothstep(-0.07, -0.01, d) * 0.8);
  } else if (vKind == 12.0) {
    // a wind stroke: drawn on from the tail, wiped off behind, a soft arc, one side traced
    float t = p.x * 0.5 + 0.5;
    float head = smoothstep(0.0, 0.4, vK) * 1.15, tail = smoothstep(0.3, 1.0, vK) * 1.1;
    float show = smoothstep(tail - 0.05, tail + 0.12, t) * smoothstep(head + 0.02, head - 0.1, t);
    float yy = p.y - 0.3 * (1.0 - 4.0 * (t - 0.5) * (t - 0.5));
    float w = 0.3 * pow(max(sin(t * 3.14159), 0.0), 0.7);
    float d = abs(yy) - w;
    a = smoothstep(0.07, -0.04, d) * show * 0.9;
    c = mix(c, vec3(1.0, 0.98, 0.94), 0.6);
    c = mix(c, mix(inkOf(vColor), c, 0.45), smoothstep(-0.09, 0.0, d) * step(0.0, yy) * 0.7);
  } else if (vKind == 13.0) {
    // a lump of earth: an uneven six-sided stone, each side its own light, a lighter top, an ink line
    float best = -9.0, sh = 1.0;
    for (int i = 0; i < 6; i++) {
      float f = float(i);
      float an = f * 1.0472 + (fract(vSeed * 7.3 + f * 0.61) - 0.5) * 0.7 + vSeed * 6.2832;
      vec2 n = vec2(cos(an), sin(an));
      float dd = dot(p, n) - (0.6 + fract(vSeed * 3.1 + f * 0.83) * 0.22);
      if (dd > best) { best = dd; sh = 0.66 + 0.5 * max(0.0, dot(n, vec2(-0.55, 0.83))); }
    }
    a = smoothstep(0.03, -0.02, best);
    c *= mix(sh, 1.18, smoothstep(0.34, 0.26, length(p - vec2(-0.05, 0.06))));
    c = mix(c, inkOf(vColor), smoothstep(-0.1, -0.03, best) * 0.85);
  } else if (vKind == 14.0) {
    // three startled strokes fanning up: they shoot out, hold, then slide off their tips
    vec2 base = vec2(0.0, -0.78);
    float grow = 1.0 - pow(1.0 - clamp(vK * 4.0, 0.0, 1.0), 3.0);
    float lift = smoothstep(0.55, 1.0, vK);
    float d = 9.0;
    for (int i = 0; i < 3; i++) {
      float an = (float(i) - 1.0) * 0.6;
      vec2 dir = vec2(sin(an), cos(an));
      float r1 = mix(0.62, i == 1 ? 1.6 : 1.4, grow), r0 = min(mix(0.6, 1.5, lift), r1 - 0.001);
      d = min(d, seg(p, base + dir * r0, base + dir * r1));
    }
    // a bright stroke with a warm ink line round it: it reads on light and on dark ground
    a = smoothstep(0.125, 0.085, d) * (1.0 - lift);
    c = mix(vColor, inkOf(vColor), smoothstep(0.045, 0.085, d));
  } else {
    // a soft shock wave: a bright leading edge that wavers, a brushed wash behind it
    vec2 d = p / max(r, 0.0001);
    float n = vnoise(d * 3.0 + vec2(uTime * 0.6, vSeed * 20.0));
    float rad = 0.86 + (n - 0.5) * 0.06;
    float lead = exp(-pow((r - rad) / 0.045, 2.0));
    float wash = exp(-pow((r - rad + 0.2) / 0.2, 2.0)) * (1.0 - smoothstep(rad, rad + 0.03, r));
    a = clamp(lead * 0.9 + wash * 0.36 * (0.55 + 0.7 * fbm(p * 2.4 + vSeed * 13.0)), 0.0, 1.0) * (1.0 - smoothstep(0.96, 1.0, r));
    c = mix(c, vec3(1.0, 0.97, 0.9), lead * 0.5);
  }
  a = clamp(a, 0.0, 1.0) * vAlpha;
  // light and dust give way where the blob stands; its own goo and hearts stay
  if (uAdd > 0.5) a *= heroClear(0.2); else if (vKind == 4.0 || vKind == 12.0) a *= heroClear(0.35);
  if (a < 0.004) discard;
  gl_FragColor = uAdd > 0.5 ? vec4(c * a * (vKind == 0.0 || vKind == 6.0 ? 0.5 : vKind == 8.0 || vKind == 3.0 ? 0.55 : 0.72), 1.0) : vec4(c, a);
}`;

interface P {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number;
  size: number; grow: number; kind: number; seed: number; rot: number; spin: number; grav: number; drag: number;
  r: number; g: number; b: number; alpha: number; floor: boolean; splat: boolean; home: THREE.Vector3 | null;
  /** drawn for exactly one picture (projectiles: no extra draw call, no trail of copies) */
  once?: boolean;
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
      if (p.once) {
        // one picture, where it was put, at full strength (the velocity only stretches a spark)
        if (n >= this.cap) continue;
        const st = STRETCH(p.kind);
        this.pos.setXYZ(n, p.x, p.y, p.z);
        if (st) this.vel.setXYZ(n, p.vx, p.vy, p.vz); else this.vel.setXYZ(n, 0.35, 0, 0);
        this.color.setXYZ(n, p.r, p.g, p.b);
        this.data.setXYZW(n, p.size, st ? 0.35 : p.rot, p.kind + p.seed * 0.99, p.alpha);
        n++;
        continue;
      }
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
      // painted timing: a quick start that settles softly (rings and clouds puff out fast, then drift); sparks and strokes keep a steady pace
      const soft = flat || p.kind === K.dust || p.kind === K.glow || p.kind === K.star || p.kind === K.pool || p.kind === K.bubble;
      const grown = flat ? 1 - (1 - k) ** 3 : soft ? 1 - (1 - k) ** 2.2 : k;
      const size = p.size + (p.grow - p.size) * grown;
      const fade = HOLD.has(p.kind) ? Math.min(1, k * 14) * (k > 0.75 && p.kind !== K.bubble && p.kind !== K.bang ? 1 - (k - 0.75) / 0.25 : 1)
        : Math.min(1, k * 9) * (1 - k) ** (flat ? 1.1 : p.kind === K.dust ? 0.9 : 1.4) * (p.kind === K.pool ? 1 : 1.6);
      const st = STRETCH(p.kind);
      this.pos.setXYZ(n, p.x, p.y, p.z);
      if (st) this.vel.setXYZ(n, p.vx, p.vy, p.vz); else this.vel.setXYZ(n, k, 0, 0);
      this.color.setXYZ(n, p.r, p.g, p.b);
      this.data.setXYZW(n, size, st ? k : p.rot, p.kind + p.seed * 0.99, clamp(fade) * p.alpha);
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
${PAINT_GLSL}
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
  // painted: a thin warm line where the splash ends
  c = mix(c, inkOf(vColor), (1.0 - smoothstep(0.03, 0.065, s)) * 0.5);
  gl_FragColor = vec4(c, a * vAlpha * 0.66);
}`;

interface Splat { x: number; z: number; size: number; rot: number; seed: number; t: number; life: number; c: THREE.Color }

const SLASH_FS = /* glsl */ `
precision highp float;
uniform float uK;
uniform vec3 uColor;
varying vec2 vUv;
${HERO_GLSL}
${NOISE_GLSL}
${PAINT_GLSL}
void main() {
  // Gespräch 11: a painted brush sweep. The brush runs along the arc fast and eases out, the stroke dries from its tail
  float k = clamp(uK, 0.0, 1.0);
  float head = (1.0 - pow(1.0 - clamp(k / 0.42, 0.0, 1.0), 3.0)) * 1.1;
  float tail = smoothstep(0.3, 1.0, k) * 1.1;
  float along = vUv.x;
  // smoothed edges sample just outside the shape
  float across = clamp(vUv.y, 0.0, 1.0);
  float show = smoothstep(tail - 0.02, tail + 0.2, along) * smoothstep(head + 0.02, head - 0.08, along);
  // bristles: streaks along the stroke, more of them (dry brush) towards the tail and as it fades
  float bristle = vnoise(vec2(across * 24.0, along * 2.5 + 1.7));
  float dry = smoothstep(0.15, 0.5, bristle + along * 0.3 - k * 0.3);
  float body = smoothstep(0.0, 0.3, across) * smoothstep(1.0, 0.93, across);
  float a = show * body * mix(1.0, dry, 0.65) * (1.0 - smoothstep(0.72, 1.0, k));
  // the colour of the stroke, a wet bright core near the cutting edge, a warm drawn line along the outside
  vec3 c = uColor * (0.9 + 0.2 * across);
  c = mix(c, vec3(1.0, 0.98, 0.92), smoothstep(0.55, 0.82, across) * (1.0 - smoothstep(0.84, 0.94, across)) * 0.75);
  c = mix(c, inkOf(uColor), smoothstep(0.9, 0.98, across) * 0.75);
  a *= heroClear(0.4);
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a * 0.95);
}`;

/** the drawn lightning: colour and alpha per corner, `iSide` runs across the line (−1 … 1) for a soft painted edge */
const BOLT_VERTS = 4200;
const BOLT_VS = /* glsl */ `
attribute vec4 iCol;
attribute float iSide;
varying vec4 vCol;
varying float vSide;
void main() { vCol = iCol; vSide = iSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BOLT_FS = /* glsl */ `
precision highp float;
varying vec4 vCol;
varying float vSide;
void main() {
  float a = vCol.a * smoothstep(1.0, 0.6, abs(vSide));
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb, a);
}`;
const WHITE = new THREE.Color(1, 0.98, 0.92);
const B0 = new THREE.Vector3();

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
  private bolts: { pts: THREE.Vector3[]; t: number; life: number; colour: THREE.Color; ink: THREE.Color; width: number; path: THREE.Vector3[]; redraw: number }[] = [];
  private boltGeo = new THREE.BufferGeometry();
  private boltPos = new Float32Array(BOLT_VERTS * 3);
  private boltCol = new Float32Array(BOLT_VERTS * 4);
  private boltSide = new Float32Array(BOLT_VERTS);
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
        fragmentShader: SLASH_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(arc, mat);
      m.visible = false; m.renderOrder = 7;
      this.group.add(m);
      this.slashes.push({ m, mat, t: 1, life: 0 });
    }

    this.boltGeo.setAttribute('position', new THREE.BufferAttribute(this.boltPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.boltGeo.setAttribute('iCol', new THREE.BufferAttribute(this.boltCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.boltGeo.setAttribute('iSide', new THREE.BufferAttribute(this.boltSide, 1).setUsage(THREE.DynamicDrawUsage));
    const bolts = new THREE.Mesh(this.boltGeo, new THREE.ShaderMaterial({ vertexShader: BOLT_VS, fragmentShader: BOLT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    bolts.frustumCulled = false;
    bolts.renderOrder = 8;
    this.boltGeo.setDrawRange(0, 0);
    this.group.add(bolts);
  }

  burst(x: number, y: number, z: number, o: Burst) {
    const n = Math.max(1, Math.round((o.n ?? 10) * (o.n && o.n > 3 ? this.density : 1)));
    const c1 = new THREE.Color(o.colour), c2 = new THREE.Color(o.colour2 ?? o.colour), c = new THREE.Color();
    const pool = o.add === false || SOLID_ONLY.has(o.kind ?? K.glow) ? this.solid : this.add;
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

  /** one picture only, at full strength: a projectile's body (`K.drop`, solid) or its glow / streak (additive). `vx, vy, vz` stretch a
   * `K.spark` along the flight. Costs no draw call of its own (the shared pools) */
  dot(x: number, y: number, z: number, size: number, colour: THREE.Color, kind: Kind = K.drop, alpha = 1, vx = 0, vy = 0, vz = 0, rot = 0) {
    const solid = kind === K.drop || kind === K.dust || SOLID_ONLY.has(kind);
    (solid ? this.solid : this.add).add({ x, y, z, vx, vy, vz, t: 0, life: 1e9, size, grow: size, kind, seed: 0.5, rot, spin: 0, grav: 0, drag: 0, r: colour.r, g: colour.g, b: colour.b, alpha: solid ? alpha : alpha * 0.75, floor: false, splat: false, home: null, once: true });
  }

  /** like `halo`, but drawn over the blob (not thinned out where it stands): a sign it carries for this picture (the dazed spiral) */
  mark(x: number, y: number, z: number, size: number, colour: THREE.Color, kind: Kind = K.spiral, alpha = 1) {
    this.solid.add({ x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.09, size, grow: size, kind, seed: 0, rot: 0, spin: 0, grav: 0, drag: 0, r: colour.r, g: colour.g, b: colour.b, alpha, floor: false, splat: false, home: null });
  }

  /** one painted piece on its own path (a wind stroke, a chunk, a leaf, a cloud): no random spread, the caller aims it */
  piece(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, o: { size: number; grow?: number; life: number; colour: string | THREE.Color; grav?: number; drag?: number; delay?: number; floor?: boolean; spin?: number; alpha?: number }) {
    const c = new THREE.Color(o.colour);
    (kind === K.dust || HOLD.has(kind) || SOLID_ONLY.has(kind) ? this.solid : this.add).add({
      x, y, z, vx, vy, vz, t: -(o.delay ?? 0), life: o.life, size: o.size, grow: o.grow ?? o.size, kind, seed: Math.random(), rot: Math.random() * TAU,
      spin: (Math.random() - 0.5) * (o.spin ?? 2), grav: o.grav ?? 0, drag: o.drag ?? 1.6, r: c.r, g: c.g, b: c.b, alpha: o.alpha ?? 1, floor: o.floor ?? false, splat: false, home: null,
    });
  }

  /** the startled strokes over a head (upright, they shoot out, hold and slide off): a crit, a warning, a level-up */
  bang(x: number, y: number, z: number, size: number, colour: string, life = 0.6, delay = 0) {
    const c = new THREE.Color(colour);
    this.solid.add({ x, y, z, vx: 0, vy: 0, vz: 0, t: -delay, life, size, grow: size, kind: K.bang, seed: Math.random(), rot: 0, spin: 0, grav: 0, drag: 0, r: c.r, g: c.g, b: c.b, alpha: 1, floor: false, splat: false, home: null });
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

  /** a drawn lightning line through `pts`: an angular zigzag in three layers (warm ink, colour, bright core), drawn on fast, redrawn as a
   * new zigzag a few times a second (like hand-drawn frames), thinning as it goes. One shared mesh for all of them */
  bolt(pts: THREE.Vector3[], colour: string, life = 0.28, width = 0.1) {
    const c = new THREE.Color(colour);
    if (this.bolts.length >= 12) this.bolts.shift();
    this.bolts.push({ pts: pts.map((p) => p.clone()), t: 0, life, colour: c, ink: c.clone().multiply(new THREE.Color(0.36, 0.28, 0.34)).addScalar(0.04), width, path: [], redraw: 0 });
  }

  /** a new zigzag through the bolt's points: kinks to alternate sides, biggest mid-way, the ends where they belong */
  private zigzag(b: Fx['bolts'][number]) {
    b.path.length = 0;
    for (let i = 0; i < b.pts.length - 1; i++) {
      const a = b.pts[i], e = b.pts[i + 1];
      const dx = e.x - a.x, dz = e.z - a.z, len = Math.hypot(dx, dz, e.y - a.y) || 1, l2 = Math.hypot(dx, dz) || 1;
      const n = Math.min(9, 4 + Math.round(len * 1.1)), amp = Math.min(0.34, 0.1 + len * 0.045);
      const sx = -dz / l2, sz = dx / l2, flip = Math.random() < 0.5 ? 1 : -1;
      if (i === 0) b.path.push(a.clone());
      for (let s = 1; s <= n; s++) {
        const k = s / n, off = s === n ? 0 : (s % 2 ? 1 : -1) * flip * amp * (0.55 + Math.random() * 0.45) * Math.sqrt(Math.sin(k * Math.PI));
        b.path.push(new THREE.Vector3(a.x + dx * k + sx * off, a.y + (e.y - a.y) * k + (Math.random() - 0.5) * amp * 0.5 * (s === n ? 0 : 1), a.z + dz * k + sz * off));
      }
    }
  }

  private writeBolts(dt: number) {
    let v = 0;
    const P = this.boltPos, C = this.boltCol, S = this.boltSide;
    const quad = (a: THREE.Vector3, b: THREE.Vector3, wa: number, wb: number, c: THREE.Color, al: number) => {
      if (v + 6 > BOLT_VERTS) return;
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      // a little overlap at both ends: the corners of the zigzag close without a seam
      const ex = (dx / l) * wa * 0.5, ez = (dz / l) * wa * 0.5;
      const ax = a.x - ex, az = a.z - ez, bx = b.x + ex, bz = b.z + ez;
      const nx = -dz / l, nz = dx / l;
      const vs: [number, number, number, number, number][] = [[ax + nx * wa, a.y, az + nz * wa, 1, 0], [ax - nx * wa, a.y, az - nz * wa, -1, 0], [bx + nx * wb, b.y, bz + nz * wb, 1, 0], [bx + nx * wb, b.y, bz + nz * wb, 1, 0], [ax - nx * wa, a.y, az - nz * wa, -1, 0], [bx - nx * wb, b.y, bz - nz * wb, -1, 0]];
      for (const [x, y, z, side] of vs) {
        P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
        C[v * 4] = c.r; C[v * 4 + 1] = c.g; C[v * 4 + 2] = c.b; C[v * 4 + 3] = al;
        S[v] = side;
        v++;
      }
    };
    const core = new THREE.Color();
    // the three layers one after another for all bolts: every ink line lies under every colour, every colour under every core
    for (let layer = 0; layer < 3; layer++) {
      for (const b of this.bolts) {
        if (layer === 0) {
          b.redraw -= dt;
          if (b.redraw <= 0 || !b.path.length) { b.redraw = 0.075; this.zigzag(b); }
        }
        const k = b.t / b.life;
        // drawn on in the first fifth, thinning and fading in the second half
        const reach = Math.min(1, k / 0.18), fade = 1 - Math.max(0, (k - 0.45) / 0.55) ** 1.5, thin = 1 - Math.max(0, k - 0.5) * 0.9;
        const n = b.path.length - 1, upto = reach * n;
        const w = b.width * thin * [2.1, 1.35, 0.45][layer];
        const col = layer === 0 ? b.ink : layer === 1 ? b.colour : core.copy(b.colour).lerp(WHITE, 0.75);
        const al = fade * [0.85, 1, 1][layer];
        const taper = (u: number) => 0.4 + 0.6 * Math.sqrt(Math.sin(Math.PI * (0.08 + Math.min(1, u) * 0.84)));
        for (let i = 0; i < n && i < upto; i++) {
          const a = b.path[i], e = i + 1 <= upto ? b.path[i + 1] : B0.copy(a).lerp(b.path[i + 1], upto - i);
          quad(a, e, w * taper(i / n), w * taper((i + 1) / n), col, al);
        }
        // a little light where it strikes
        if (layer === 2 && reach >= 1) { const e = b.path[n]; this.add.add({ x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, t: 0, life: 1e9, size: 0.5 * fade, grow: 0.5 * fade, kind: K.glow, seed: 0.5, rot: 0, spin: 0, grav: 0, drag: 0, r: b.colour.r, g: b.colour.g, b: b.colour.b, alpha: 0.6 * fade, floor: false, splat: false, home: null, once: true }); }
      }
    }
    this.boltGeo.setDrawRange(0, v);
    for (const name of ['position', 'iCol', 'iSide']) this.boltGeo.attributes[name].needsUpdate = true;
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
    if (this.bolts.length || this.boltGeo.drawRange.count) {
      for (const b of this.bolts) b.t += dt;
      this.bolts = this.bolts.filter((b) => b.t < b.life);
      this.writeBolts(dt);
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
