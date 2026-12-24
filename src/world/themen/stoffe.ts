/** Shared special materials for the planet themes (Gespräch 11): each helper builds ONE mesh (one draw call) with its own small shader.
 * A theme hands the meshes to `s.done([...])` (src/world/props.ts); the world frees them on the next build. All read the shared clock / light
 * (SHARED, never freed). Colours are hex strings, positions world metres.
 *
 * - `tropfen(list, ton)`: glass beads – dew drops, bubbles, pearls (see-through, a rim of light, a twinkling glint, light gathered at the foot).
 * - `fall(baender, farben)`: flowing ribbons – a waterfall, a brook, a syrup or lava fall – and churning foam discs where they land.
 * - `schwebeLichter(n, …)`: motes drifting and twinkling over the field (additive).
 * - `lichtStrahlen(list, …)`: soft slanted shafts of sunlight that breathe (additive).
 * Every shader here is checked by tools/welt-check.mts (it validates every material of every theme's world). */
import * as THREE from 'three';
import { rng } from '../../core/math.ts';
import { LIGHT, NOISE_GLSL, SHARED } from '../../gfx/shared.ts';

const c3 = (hex: string) => ({ value: new THREE.Color(hex) });

// ================================================================ glass beads
const TROPFEN_VS = /* glsl */ `
varying vec3 vW, vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const TROPFEN_FS = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uLight, uTon;
varying vec3 vW, vN;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float nv = max(dot(N, V), 0.0);
  float fr = pow(1.0 - nv, 2.2);
  float tw = 0.55 + 0.45 * sin(uTime * 2.6 + vW.x * 7.0 + vW.z * 5.0);
  float spec = pow(max(dot(N, normalize(uLight + V)), 0.0), 90.0);
  // a soft window of sky on the upper side, and the light the bead gathers at its foot
  float win = pow(max(dot(N, normalize(vec3(-0.35, 0.9, 0.3))), 0.0), 24.0);
  float foot = smoothstep(0.25, 0.9, -N.y) * nv;
  vec3 c = mix(uTon, vec3(1.0), fr * 0.65) + vec3(1.0, 0.98, 0.9) * (spec * 2.4 * tw + win * 0.45) + vec3(1.0, 0.94, 0.7) * foot * 0.55;
  float a = 0.08 + fr * 0.62 + spec * tw + win * 0.25 + foot * 0.22;
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;

/** glass beads at `list` (x, y, z, radius); `ton` = the tint of the glass. Beads under 0.1 m get a coarser ball. */
export function tropfen(list: { x: number; y: number; z: number; r: number }[], ton = '#cfeee6'): THREE.Mesh {
  const fine = new THREE.SphereGeometry(1, 18, 12), coarse = new THREE.SphereGeometry(1, 8, 6);
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const d of list) {
    const ball = d.r >= 0.1 ? fine : coarse;
    const p = ball.getAttribute('position'), n = ball.getAttribute('normal'), bi = ball.getIndex()!;
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(d.x + p.getX(i) * d.r, d.y + p.getY(i) * d.r, d.z + p.getZ(i) * d.r);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    for (let i = 0; i < bi.count; i++) idx.push(base + bi.getX(i));
  }
  fine.dispose(); coarse.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: SHARED.uTime, uLight: SHARED.uLight, uTon: c3(ton) }, vertexShader: TROPFEN_VS, fragmentShader: TROPFEN_FS, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 3;
  mesh.name = 'tropfen';
  return mesh;
}

// ================================================================ flowing ribbons and foam
const FALL_VS = /* glsl */ `
attribute vec2 aFlow;
attribute float aArt;
varying vec2 vUv, vFlow;
varying float vArt;
varying vec3 vW;
void main() {
  vUv = uv; vFlow = aFlow; vArt = aArt;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FALL_FS = /* glsl */ `
precision highp float;
uniform float uTime, uSpeed, uGlow;
uniform vec3 uHell, uDunkel, uSchaum;
varying vec2 vUv, vFlow;
varying float vArt;
varying vec3 vW;
${NOISE_GLSL}
void main() {
  if (vArt < 0.5) {
    // the ribbon: x across (0–1), vFlow.x metres along, vFlow.y how steep it falls here (0 flat, 1 straight down)
    float f = vFlow.x * 1.5 - uTime * uSpeed * (1.0 + vFlow.y * 0.8);
    float x = vUv.x;
    float streak = vnoise(vec2(x * 7.0, f * 1.1)) * 0.6 + vnoise(vec2(x * 19.0 + 3.0, f * 2.6)) * 0.4;
    float edge = smoothstep(0.0, 0.2, x) * smoothstep(1.0, 0.8, x);
    vec3 c = mix(uDunkel, uHell, smoothstep(0.3, 0.75, streak));
    float white = smoothstep(0.68, 0.88, streak) * (0.45 + vFlow.y * 0.55);
    c = mix(c, uSchaum, white);
    float a = (0.5 + streak * 0.35 + white * 0.3) * edge;
    gl_FragColor = vec4(c * (1.0 + uGlow * (0.6 + 0.4 * sin(uTime * 2.0 + vFlow.x * 3.0))), clamp(a, 0.0, 1.0));
  } else {
    // foam: x = angle (0–1 round), y = 0 at the middle to 1 at the rim; it churns and breathes
    float r = vUv.y;
    float churn = vnoise(vec2(vUv.x * 14.0 + uTime * 0.9, r * 4.0 - uTime * 2.2)) * 0.6 + vnoise(vec2(vUv.x * 31.0 - uTime * 0.5, r * 9.0 - uTime * 3.1)) * 0.4;
    float body = 1.0 - smoothstep(0.45 + churn * 0.4, 1.0, r);
    vec3 c = mix(uHell, uSchaum, 0.55 + churn * 0.45);
    gl_FragColor = vec4(c * (1.0 + uGlow), clamp(body * (0.55 + churn * 0.45), 0.0, 1.0));
  }
}`;

/** one flowing ribbon: its middle line (top to bottom), its width (metres, may change along the way) */
export interface Band { punkte: THREE.Vector3[]; breite: number | ((t: number) => number) }
/** a foam disc where something lands: middle, radius */
export interface Gischt { x: number; y: number; z: number; r: number }
export interface FallFarben { hell: string; dunkel: string; schaum: string; tempo?: number; glow?: number }

/** ribbons + foam discs in one mesh (see-through, drawn after the ground and the pond) */
export function fall(baender: Band[], gischt: Gischt[], f: FallFarben): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], flow: number[] = [], art: number[] = [], idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), tan = new THREE.Vector3(), p = new THREE.Vector3();
  for (const b of baender) {
    const curve = new THREE.CatmullRomCurve3(b.punkte);
    const len = curve.getLength(), segs = Math.max(6, Math.round(len * 7)), across = 4;
    const base = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPointAt(t, p); curve.getTangentAt(t, tan);
      // across the flow, level with the ground (a fall still shows its face)
      side.crossVectors(tan, up);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      const w = typeof b.breite === 'number' ? b.breite : b.breite(t);
      for (let j = 0; j <= across; j++) {
        const k = j / across - 0.5;
        pos.push(p.x + side.x * w * k, p.y + side.y * w * k, p.z + side.z * w * k);
        uv.push(j / across, t);
        flow.push(t * len, Math.min(1, Math.max(0, -tan.y)));
        art.push(0);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < across; j++) {
      const a = base + i * (across + 1) + j, c = a + across + 1;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  for (const g of gischt) {
    const RING = 3, SIDE = 20, base = pos.length / 3;
    for (let i = 0; i <= RING; i++) for (let j = 0; j <= SIDE; j++) {
      const a = (j / SIDE) * Math.PI * 2, k = i / RING;
      pos.push(g.x + Math.cos(a) * g.r * k, g.y + Math.sin(k * Math.PI) * g.r * 0.12, g.z + Math.sin(a) * g.r * k);
      uv.push(j / SIDE, k); flow.push(0, 0); art.push(1);
    }
    for (let i = 0; i < RING; i++) for (let j = 0; j < SIDE; j++) {
      const a = base + i * (SIDE + 1) + j, c = a + SIDE + 1;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setAttribute('aArt', new THREE.Float32BufferAttribute(art, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uSpeed: { value: f.tempo ?? 1.6 }, uGlow: { value: f.glow ?? 0 }, uHell: c3(f.hell), uDunkel: c3(f.dunkel), uSchaum: c3(f.schaum) },
    vertexShader: FALL_VS, fragmentShader: FALL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.name = 'fall';
  return mesh;
}

// ================================================================ drifting motes
const QUAD = [-1, -1, 1, -1, 1, 1, -1, 1];
const MOTE_VS = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iSeed;
uniform float uTime;
varying vec2 vUv;
varying float vTw;
void main() {
  float ph = iSeed.x;
  vec3 p = iPos + vec3(sin(uTime * 0.31 + ph * 6.3) * 0.7, sin(uTime * 0.53 + ph * 9.1) * 0.35, cos(uTime * 0.27 + ph * 4.7) * 0.7);
  vTw = pow(0.5 + 0.5 * sin(uTime * (0.9 + ph * 1.3) + ph * 23.0), 2.0);
  vUv = position.xy;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * iSeed.y * (0.7 + vTw * 0.3);
  gl_Position = projectionMatrix * mv;
}`;
const MOTE_FS = /* glsl */ `
precision highp float;
uniform vec3 uFarbe;
uniform float uPower;
varying vec2 vUv;
varying float vTw;
void main() {
  float r2 = dot(vUv, vUv);
  float a = (exp(-r2 * 9.0) + exp(-r2 * 2.5) * 0.25) * (1.0 - smoothstep(0.7, 1.0, r2));
  gl_FragColor = vec4(uFarbe * a * uPower * (0.25 + vTw * 0.75), 1.0);
}`;

/** `n` motes over the rectangle x0…x1, z0…z1 between heights y0…y1 (sizes `size`), additive in `farbe` */
export function schwebeLichter(n: number, rect: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }, farbe = '#fff2b0', size = 0.09, power = 0.9, seed = 5): THREE.Mesh {
  const q = rng(seed);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([QUAD[0], QUAD[1], 0, QUAD[2], QUAD[3], 0, QUAD[4], QUAD[5], 0, QUAD[6], QUAD[7], 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(n * 3), sd = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    at.set([rect.x0 + q() * (rect.x1 - rect.x0), rect.y0 + q() * (rect.y1 - rect.y0), rect.z0 + q() * (rect.z1 - rect.z0)], i * 3);
    sd.set([q(), size * (0.6 + q() * 0.8)], i * 2);
  }
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(at, 3));
  geo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(sd, 2));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uFarbe: c3(farbe), uPower: { value: power } },
    vertexShader: MOTE_VS, fragmentShader: MOTE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = 'schwebelichter';
  return mesh;
}

// ================================================================ shafts of light
const STRAHL_VS = /* glsl */ `
attribute vec3 aFuss, aKopf;
attribute vec3 aSeite;
varying vec2 vS;
varying float vPh;
void main() {
  // aSeite: x = across (−1…1), y = along (0 foot … 1 top), z = width at the foot
  vec3 axis = aKopf - aFuss;
  vec3 p = aFuss + axis * aSeite.y;
  vec3 V = normalize(cameraPosition - p);
  vec3 s = normalize(cross(normalize(axis), V));
  p += s * aSeite.x * aSeite.z * (0.7 + aSeite.y * 0.9);
  vS = aSeite.xy;
  vPh = aFuss.x * 0.37 + aFuss.z * 0.21;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const STRAHL_FS = /* glsl */ `
precision highp float;
uniform float uTime, uPower;
uniform vec3 uFarbe;
varying vec2 vS;
varying float vPh;
void main() {
  float across = 1.0 - smoothstep(0.0, 1.0, abs(vS.x));
  float along = smoothstep(0.0, 0.3, vS.y) * (1.0 - smoothstep(0.55, 1.0, vS.y));
  float breathe = 0.65 + 0.35 * sin(uTime * 0.45 + vPh * 6.0) * sin(uTime * 0.23 + vPh * 3.0);
  gl_FragColor = vec4(uFarbe * across * across * along * breathe * uPower, 1.0);
}`;

/** soft shafts from the sun (along the shared light) down to `list` (foot x, z on the ground at height y, width w, length len) */
export function lichtStrahlen(list: { x: number; y: number; z: number; w: number; len: number }[], farbe = '#fff0c4', power = 0.07): THREE.Mesh {
  const pos: number[] = [], fuss: number[] = [], kopf: number[] = [], seite: number[] = [], idx: number[] = [];
  const SEG = 4;
  for (const s of list) {
    const base = pos.length / 3;
    const top = [s.x + LIGHT.x * s.len, s.y + LIGHT.y * s.len, s.z + LIGHT.z * s.len];
    for (let i = 0; i <= SEG; i++) for (const k of [-1, 1]) {
      const t = i / SEG;
      pos.push(s.x + (top[0] - s.x) * t, s.y + (top[1] - s.y) * t, s.z + (top[2] - s.z) * t);
      fuss.push(s.x, s.y, s.z); kopf.push(top[0], top[1], top[2]); seite.push(k, t, s.w);
    }
    for (let i = 0; i < SEG; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFuss', new THREE.Float32BufferAttribute(fuss, 3));
  geo.setAttribute('aKopf', new THREE.Float32BufferAttribute(kopf, 3));
  geo.setAttribute('aSeite', new THREE.Float32BufferAttribute(seite, 3));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uFarbe: c3(farbe), uPower: { value: power } },
    vertexShader: STRAHL_VS, fragmentShader: STRAHL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.name = 'lichtstrahlen';
  return mesh;
}
