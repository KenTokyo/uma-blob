/** The blob: wet living jelly with a glowing heart, big eyes, and whatever it has stolen so far. */
import * as THREE from 'three';
import { clamp, damp, easeElastic, easeOut, Spring, TAU } from '../core/math.ts';
import { at, ball, Builder } from '../gfx/builder.ts';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { groundHeight } from '../game/layout.ts';
import type { PartId } from '../game/data.ts';
import type { Fighter } from '../game/sim.ts';
import { deform, DEFORM_GLSL, jelly } from './deform.ts';
import { makeClaw, makeFeeler, makeGland, makeShell, makeWing, partMaterial, type Claw, type Wing } from './parts.ts';

const VS = /* glsl */ `
${DEFORM_GLSL}
uniform float uR;
varying vec3 vW, vN, vS, vL;
void main() {
  vec3 n = normalize(position);
  vec3 t1 = normalize(cross(n, abs(n.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(n, t1);
  vec3 p = deform(n);
  vec3 a = deform(normalize(n + t1 * 0.03)) - p;
  vec3 b = deform(normalize(n + t2 * 0.03)) - p;
  vec3 N = normalize(cross(a, b));
  if (dot(N, n) < 0.0) N = -N;
  vec4 w = modelMatrix * vec4(p * uR, 1.0);
  vW = w.xyz; vS = n; vL = p;
  vN = normalize(mat3(modelMatrix) * N);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FS = /* glsl */ `
precision highp float;
uniform float uTime, uBeat, uFlashK, uR;
uniform vec3 uLight, uFlash, uDeep, uSkin, uHeart;
uniform mat3 uInv;
varying vec3 vW, vN, vS, vL;
${NOISE_GLSL}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  // a wet skin is never quite smooth
  vec3 q = vS * 5.5;
  float wx = vnoise(q.yz + uTime * 0.6) - 0.5, wy = vnoise(q.zx - uTime * 0.5) - 0.5, wz = vnoise(q.xy + uTime * 0.4) - 0.5;
  vec3 Nw = normalize(N + vec3(wx, wy, wz) * 0.14);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float h = vS.y * 0.5 + 0.5;
  vec3 base = mix(uDeep, uSkin, smoothstep(0.05, 0.85, h));
  // freckles and slow veins under the skin
  float fk = vnoise(vS.xz * 9.0 + vS.y * 7.0);
  base = mix(base, uDeep * 0.82, smoothstep(0.68, 0.8, fk) * smoothstep(0.2, 0.9, h) * (1.0 - smoothstep(0.2, 0.7, vS.z)) * 0.75);
  float vein = 1.0 - smoothstep(0.0, 0.045, abs(vnoise(vS.xy * 3.4 + vnoise(vS.zy * 2.0) * 2.0 + uTime * 0.09) - 0.5));
  base = mix(base, uHeart, vein * 0.2);
  float d = clamp((dot(Nw, uLight) + 0.55) / 1.55, 0.0, 1.0);
  vec3 c = base * (vec3(0.52, 0.38, 0.62) + vec3(0.66, 0.6, 0.5) * d);
  // looking into the jelly: a beating heart and drifting bubbles
  vec3 rd = normalize(uInv * refract(-V, N, 0.74));
  vec3 ro = vL;
  vec3 hc = vec3(0.0, 0.52, 0.0);
  float dh = length(cross(hc - ro, rd));
  float beat = 1.0 + uBeat * 0.35;
  c = mix(c, uHeart, exp(-dh * dh * (10.0 / beat)) * (0.5 + uBeat * 0.35));
  c += vec3(1.0, 0.95, 0.7) * exp(-dh * dh * 70.0) * 0.28;
  for (int i = 0; i < 5; i++) {
    float f = float(i);
    float ph = fract(uTime * (0.07 + f * 0.017) + f * 0.37);
    vec3 bc = vec3(sin(f * 2.4 + uTime * 0.5) * 0.52, 0.2 + ph * 1.15, cos(f * 3.7 + uTime * 0.4) * 0.5);
    float br = 0.06 + fract(f * 0.618) * 0.06;
    float db = length(cross(bc - ro, rd));
    float ring = smoothstep(br, br * 0.72, db) * (0.25 + 0.75 * smoothstep(br * 0.35, br * 0.9, db));
    c = mix(c, vec3(1.0, 0.86, 0.82), ring * 0.42 * sin(ph * 3.14159));
  }
  // light bleeding through the thin edges
  float thin = pow(1.0 - nv, 2.0);
  c += uHeart * thin * (0.08 + 0.22 * clamp(dot(-V, uLight) * 0.5 + 0.5, 0.0, 1.0));
  c += uSkin * smoothstep(0.35, -0.7, vS.y) * 0.07;
  // gloss: a hard sun point, a soft window and the sky around the rim
  vec3 R = reflect(-V, Nw);
  vec3 H = normalize(uLight + V);
  c += vec3(1.0) * pow(max(dot(Nw, H), 0.0), 190.0) * 1.9;
  vec3 wd = normalize(vec3(-0.35, 0.78, 0.5));
  float win = dot(R, wd);
  float bar = 1.0 - 0.85 * smoothstep(0.012, 0.0, abs(dot(R, normalize(vec3(0.82, 0.55, -0.1))) - dot(wd, normalize(vec3(0.82, 0.55, -0.1)))));
  c = mix(c, vec3(1.0, 0.96, 0.98), smoothstep(0.945, 0.972, win) * bar * 0.82);
  c += vec3(1.0, 0.8, 0.9) * smoothstep(0.985, 0.992, dot(R, normalize(vec3(0.75, 0.45, 0.2)))) * 0.7;
  float fr = pow(1.0 - nv, 4.0);
  vec3 sky = mix(vec3(0.5, 0.22, 0.72), vec3(0.65, 0.95, 1.0), smoothstep(-0.3, 0.8, R.y));
  c = mix(c, sky, fr * 0.6);
  c += vec3(1.0, 0.6, 0.82) * smoothstep(0.28, 0.06, nv) * 0.2;
  c = mix(c, uFlash, uFlashK);
  gl_FragColor = vec4(c, 1.0);
}`;

const sphere = new THREE.IcosahedronGeometry(1, 30);
const tmp = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

export class BlobView {
  readonly group = new THREE.Group();
  /** turns with the blob */
  readonly body = new THREE.Group();
  readonly shadowProxy: THREE.Mesh;
  readonly jelly = jelly();
  private mat: THREE.ShaderMaterial;
  private partMat = partMaterial();
  private eyes: { g: THREE.Group; pupil: THREE.Group; n: THREE.Vector3 }[] = [];
  private mouth: THREE.Mesh;
  private squash = new Spring(1, 210, 11);
  private leanX = new Spring(0, 120, 10);
  private leanZ = new Spring(0, 120, 10);
  private stretch = new Spring(0, 260, 15);
  private dentT = 0;
  private beat = 0;
  private flashK = 0;
  private claws: Claw[] = [];
  private wings: Wing[] = [];
  private shell: THREE.Group | null = null;
  private gland: THREE.Group | null = null;
  private feelers: { root: THREE.Group; tip: THREE.Vector3; s: number }[] = [];
  private level = new Map<PartId, number>();
  private grown = new Map<PartId, number>();
  private blink = 2;
  private phase = 0;
  private t = 0;
  private last = new THREE.Vector2();
  height = 0;
  radius = 1.04;
  private appear = 1;
  private mouthOpen = 0;
  /** the face slides round and up so it stays toward the eye even when the body hunts away from it */
  private faceTurn = 0;
  private faceUp = 0;
  onStep: ((x: number, z: number) => void) | null = null;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...SHARED,
        uR: { value: 0.84 }, uSquash: { value: 1 }, uWob: { value: 0.03 }, uLean: { value: this.jelly.lean }, uStretch: { value: this.jelly.stretch }, uDent: { value: this.jelly.dents },
        uBeat: { value: 0 }, uFlash: { value: new THREE.Color('#ffffff') }, uFlashK: { value: 0 }, uInv: { value: new THREE.Matrix3() },
        uDeep: { value: new THREE.Color('#a8125e') }, uSkin: { value: new THREE.Color('#ff6a5c') }, uHeart: { value: new THREE.Color('#ffb62e') },
      },
      vertexShader: VS, fragmentShader: FS,
    });
    const skin = new THREE.Mesh(sphere, this.mat);
    skin.frustumCulled = false;
    this.body.add(skin);
    const edge = new THREE.ShaderMaterial({
      uniforms: this.mat.uniforms,
      vertexShader: `${DEFORM_GLSL}\nuniform float uR;\nvoid main() { vec3 n = normalize(position); vec3 p = deform(n) * uR; vec4 w = modelMatrix * vec4(p, 1.0); w.xyz += normalize(mat3(modelMatrix) * n) * 0.038; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `void main() { gl_FragColor = vec4(0.30, 0.03, 0.24, 1.0); }`,
      side: THREE.BackSide,
    });
    const rim = new THREE.Mesh(sphere, edge);
    rim.frustumCulled = false;
    this.body.add(rim);

    const white = new Builder();
    white.add(ball(26, 20), at(0, 0, 0, 0, 0, 0, 1, 1.12, 0.78), (_p, n) => new THREE.Color('#fff8f4').lerp(new THREE.Color('#c9a6da'), clamp(-n.y * 0.7)), 0.9, 0.12);
    const whiteGeo = white.build();
    const iris = new Builder();
    iris.add(ball(22, 16), at(0, 0, 0.58, 0, 0, 0, 0.6, 0.66, 0.26), '#3a0d55', 0.9);
    iris.add(ball(18, 14), at(0, -0.02, 0.72, 0, 0, 0, 0.4, 0.46, 0.17), '#12051f', 1);
    iris.add(ball(12, 10), at(-0.2, 0.25, 0.9, 0, 0, 0, 0.19), '#ffffff', 1, 1);
    iris.add(ball(8, 6), at(0.2, -0.2, 0.9, 0, 0, 0, 0.085), '#ffd9f2', 1, 1);
    const irisGeo = iris.build();
    const eyeMat = partMaterial();
    for (const side of [-1, 1]) {
      const g = new THREE.Group(), pupil = new THREE.Group();
      g.add(new THREE.Mesh(whiteGeo, eyeMat));
      pupil.add(new THREE.Mesh(irisGeo, eyeMat));
      g.add(pupil);
      this.eyes.push({ g, pupil, n: new THREE.Vector3(side * 0.37, 0.27, 0.89).normalize() });
      this.body.add(g);
    }
    const mouth = new Builder();
    mouth.add(new THREE.TorusGeometry(1, 0.26, 8, 18, Math.PI), at(0, 0, 0, 0, 0, Math.PI), '#5a0b38', 0.6);
    mouth.add(ball(14, 10), at(0, -0.42, -0.1, 0, 0, 0, 0.62, 0.38, 0.16), '#7a1048', 0.5);
    mouth.add(ball(10, 8), at(0, -0.66, 0.02, 0, 0, 0, 0.34, 0.2, 0.14), '#ff6a8a', 0.8, 0.2);
    this.mouth = new THREE.Mesh(mouth.build(), eyeMat);
    this.body.add(this.mouth);
    this.group.add(this.body);

    this.shadowProxy = new THREE.Mesh(ball(18, 12), new THREE.MeshBasicMaterial());
    this.shadowProxy.layers.set(1);
    this.group.add(this.shadowProxy);
  }

  /** make the visible parts match what the simulation owns; new ones grow out */
  setParts(parts: Map<PartId, number>) {
    for (const [id, lv] of parts) {
      if (id === 'tackle' || this.level.get(id) === lv) continue;
      this.level.set(id, lv);
      this.grown.set(id, 0);
      if (id === 'schere') {
        for (const c of this.claws) this.body.remove(c.root);
        this.claws = [-1, 1].map((s) => makeClaw(this.partMat, s));
        for (const c of this.claws) this.body.add(c.root);
      } else if (id === 'fluegel' && !this.wings.length) {
        this.wings = [makeWing(-1, false), makeWing(1, false), makeWing(-1, true), makeWing(1, true)];
        for (const w of this.wings) this.body.add(w.pivot);
      } else if (id === 'panzer') {
        if (this.shell) this.body.remove(this.shell);
        this.shell = makeShell(this.partMat, lv);
        this.body.add(this.shell);
      } else if (id === 'sporen' && !this.gland) {
        this.gland = makeGland(this.partMat);
        this.body.add(this.gland);
      } else if (id === 'fuehler' && !this.feelers.length) {
        this.feelers = [-1, 1].map((s) => ({ ...makeFeeler(this.partMat, s), s }));
        for (const f of this.feelers) this.body.add(f.root);
      }
    }
  }

  pop(scaleFrom = 0.3) { this.appear = scaleFrom; this.squash.kick(4); }
  bounce(v: number) { this.squash.kick(v); }
  poke(wx: number, wy: number, wz: number, amount: number) {
    tmp.set(wx, wy, wz).applyAxisAngle(up, -this.body.rotation.y).normalize();
    const d = this.jelly.dents[this.dentT++ % 3];
    d.set(tmp.x, tmp.y, tmp.z, amount);
    this.squash.kick(-amount * 5);
  }
  flash(colour: string, k = 0.8) { (this.mat.uniforms.uFlash.value as THREE.Color).set(colour); this.flashK = k; }
  surge() { this.beat = 1; }

  /** a point on the skin in world space */
  socket(n: THREE.Vector3, out: THREE.Vector3, sink = 0) {
    deform(this.jelly, SHARED.uTime.value, n.x, n.y, n.z, out).multiplyScalar(this.radius - sink);
    return out.applyAxisAngle(up, this.body.rotation.y).add(this.group.position);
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
    deform(this.jelly, time, tmpA.x, tmpA.y, tmpA.z, tmp);
    o.position.copy(tmp).multiplyScalar(this.radius);
    // pull the root a little under the skin so nothing floats
    o.position.addScaledVector(tmpA, -sink * this.radius);
    o.scale.setScalar(size);
  }

  update(dt: number, b: Fighter, flying: boolean, look: { x: number; z: number } | null, baseY: number | null = null) {
    this.t += dt;
    const time = SHARED.uTime.value, j = this.jelly;
    this.radius = damp(this.radius, 1.04 * (b.r / 0.72), 6, dt);
    this.appear = damp(this.appear, 1, 5, dt);
    const R = this.radius * this.appear;
    const gx = b.x, gz = b.z;
    const speed = Math.hypot(gx - this.last.x, gz - this.last.y) / Math.max(dt, 1e-3);
    const vx = (gx - this.last.x) / Math.max(dt, 1e-3), vz = (gz - this.last.y) / Math.max(dt, 1e-3);
    this.last.set(gx, gz);

    let lift = 0, squashTo = 1, stretchTo = 0, wobTo = 0.028;
    const a = b.body;
    const moving = speed > 0.5 && !a;
    if (flying) {
      lift = 0.62 + Math.sin(this.t * 5.2) * 0.1;
      squashTo = 1 + Math.sin(this.t * 5.2 + 1.4) * 0.035;
      if (moving) stretchTo = 0.07;
    } else if (moving) {
      const before = Math.floor(this.phase);
      this.phase += dt * (1.7 + Math.min(speed, 4) * 0.28);
      const k = this.phase % 1;
      lift = Math.sin(k * Math.PI) * 0.34;
      squashTo = 0.84 + Math.sin(k * Math.PI) * 0.3;
      if (Math.floor(this.phase) !== before) { this.squash.kick(-1.6); this.onStep?.(gx, gz); }
    } else squashTo = 1 + Math.sin(this.t * 2.4) * 0.028;

    let jaw = 0.12, mouthTo = 0;
    if (a) {
      if (a.part === 'tackle') {
        if (a.t < 0.26) { const k = a.t / 0.26; squashTo = 1 - 0.36 * easeOut(k); stretchTo = -0.12 * k; wobTo = 0.05; this.leanZ.target = -0.34 * k; }
        else if (a.t < 0.42) { squashTo = 1.04; stretchTo = 0.5; lift += 0.28 * Math.sin(((a.t - 0.26) / 0.16) * Math.PI); this.leanZ.target = 0.12; mouthTo = 1; }
        else { squashTo = 0.92; wobTo = 0.085; this.leanZ.target = 0; }
      } else if (a.part === 'fluegel') {
        if (a.t < 0.28) { lift += easeOut(a.t / 0.28) * 1.15; squashTo = 1.16; }
        else if (a.t < 0.62) { lift += (1 - easeOut((a.t - 0.28) / 0.34)) * 1.15 - 0.3; stretchTo = 0.46; mouthTo = 1; }
        else squashTo = 0.9;
      } else if (a.part === 'panzer') {
        if (a.t < 0.46) { const k = a.t / 0.46; lift += Math.sin(k * Math.PI * 0.92) * 1.5; squashTo = k < 0.18 ? 0.72 : 1.2; mouthTo = k; }
        else if (a.t < 0.55) { this.squash.x = 0.55; squashTo = 0.6; wobTo = 0.12; }
        else wobTo = 0.08;
      }
    } else this.leanZ.target = 0;

    // overlays: the claws bite, the gland coughs, the feelers whip
    let bite = -1, spit = 0, whip = 0;
    for (const o of b.overlays) {
      if (o.part === 'schere') bite = o.t;
      if (o.part === 'sporen') { spit = Math.sin(clamp(o.t / o.dur) * Math.PI); mouthTo = Math.max(mouthTo, 0.6); }
      if (o.part === 'fuehler') whip = Math.sin(clamp(o.t / o.dur) * Math.PI);
    }

    const localVX = vx * Math.cos(b.yaw) - vz * Math.sin(b.yaw), localVZ = vx * Math.sin(b.yaw) + vz * Math.cos(b.yaw);
    this.leanX.target = clamp(-localVX * 0.045, -0.2, 0.2);
    const drag = a ? 0 : clamp(-localVZ * 0.045, -0.2, 0.2);
    this.squash.target = squashTo;
    this.stretch.target = stretchTo;
    this.squash.step(dt); this.leanX.step(dt); this.leanZ.step(dt); this.stretch.step(dt);
    j.squash = clamp(this.squash.x, 0.45, 1.55);
    j.lean.set(this.leanX.x, this.leanZ.x + drag);
    j.stretch.set(0, 0, 1, clamp(this.stretch.x, -0.3, 0.6));
    j.wob = damp(j.wob, wobTo, 5, dt);
    for (const d of j.dents) d.w = damp(d.w, 0, 7, dt) * (1 + Math.sin(time * 30) * 0.02);

    this.height = damp(this.height, lift, 18, dt);
    const gy = baseY ?? Math.max(groundHeight(gx, gz), flying ? -0.1 : -0.2);
    this.group.position.set(gx, gy + this.height, gz);
    this.body.rotation.y = b.yaw;

    const u = this.mat.uniforms;
    u.uR.value = R; u.uSquash.value = j.squash; u.uWob.value = j.wob;
    this.flashK = damp(this.flashK, 0, 8, dt);
    this.beat = damp(this.beat, 0, 3, dt);
    u.uFlashK.value = this.flashK;
    u.uBeat.value = this.beat + Math.max(0, Math.sin(this.t * (b.hp / b.max < 0.35 ? 9 : 4.2))) ** 8 * 0.5;
    (u.uInv.value as THREE.Matrix3).setFromMatrix4(this.body.matrixWorld).transpose();
    this.partMat.uniforms.uFlash.value.set((u.uFlash.value as THREE.Color).r, (u.uFlash.value as THREE.Color).g, (u.uFlash.value as THREE.Color).b, this.flashK * 0.8);

    this.shadowProxy.scale.set(R * 1.05, R * 0.8 * j.squash, R * 1.05);
    this.shadowProxy.position.y = R * 0.6;

    // eyes: look at the prey, blink now and then
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 1.6 + Math.random() * 3;
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.14) * Math.PI) : 0;
    let ly = 0, lx = 0;
    if (look) {
      let d = Math.atan2(look.x - gx, look.z - gz) - b.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      lx = clamp(d * 0.5, -0.45, 0.45);
    }
    ly = this.flashK > 0.2 ? 0.25 : -0.16;
    const away = clamp((1 - Math.cos(b.yaw)) / 2 * 1.5 - 0.35, 0, 1);
    let toEye = Math.atan2(Math.sin(-b.yaw), Math.cos(-b.yaw));
    if (Math.abs(toEye) > 2.7 && this.faceTurn) toEye = Math.abs(toEye) * Math.sign(this.faceTurn);
    this.faceTurn = damp(this.faceTurn, toEye * 0.6 * away, 7, dt);
    this.faceUp = damp(this.faceUp, away * 0.62, 7, dt);
    const face = (n: THREE.Vector3, out: THREE.Vector3) => out.set(n.x, n.y + this.faceUp, n.z).normalize().applyAxisAngle(up, this.faceTurn);
    for (const e of this.eyes) {
      face(e.n, tmpB);
      deform(j, time, tmpB.x, tmpB.y, tmpB.z, tmp);
      e.g.position.copy(tmp).multiplyScalar(R * 0.985);
      e.g.rotation.set(-Math.asin(clamp(tmpB.y, -1, 1)) * 0.95, Math.atan2(tmpB.x, tmpB.z) * 0.85, 0, 'YXZ');
      const s = R * 0.235;
      e.g.scale.set(s, s * (1 - shut * 0.9) * (this.flashK > 0.3 ? 0.55 : 1), s);
      e.pupil.rotation.set(ly * 0.7, lx, 0);
    }
    this.mouthOpen = damp(this.mouthOpen, mouthTo, 18, dt);
    face(tmpB.set(0, -0.12, 1).normalize(), tmpA);
    deform(j, time, tmpA.x, tmpA.y, tmpA.z, tmp);
    this.mouth.position.copy(tmp).multiplyScalar(R * 1.012);
    this.mouth.rotation.set(-Math.asin(clamp(tmpA.y, -1, 1)), Math.atan2(tmpA.x, tmpA.z), 0, 'YXZ');
    this.mouth.scale.set(R * (0.13 + this.mouthOpen * 0.04), R * (0.085 + this.mouthOpen * 0.13), R * 0.09);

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
      const fast = a?.part === 'fluegel' ? 24 : flying && speed > 0.5 ? 15 : 8.5;
      const k = size('fluegel') * R * 1.5;
      this.wings.forEach((w, i) => {
        const s = i % 2 ? 1 : -1, rear = i > 1;
        this.attach(w.pivot, s * 0.55, rear ? 0.12 : 0.42, -0.72, time, 0.07, k * (rear ? 0.92 : 1));
        const flap = Math.sin(this.t * fast - (rear ? 0.5 : 0));
        w.pivot.rotation.set(a?.part === 'fluegel' && a.t > 0.28 ? -0.35 : 0, s * (0.2 - flap * 0.52), s * flap * 0.26);
        w.mat.uniforms.uFlashK.value = this.flashK * 0.7;
      });
    }
    if (this.shell) {
      const sq = 1 / Math.sqrt(j.squash), k = R * grow('panzer');
      this.shell.position.set(j.lean.x * 0.3 * R, 0.675 * j.squash * R, (j.lean.y * 0.3 - 0.02) * R);
      this.shell.scale.set(k * sq * 0.985, k * j.squash * 0.985, k * sq * 0.985);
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
  }
}
