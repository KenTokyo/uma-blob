/** Pictures of the blobs (src/creatures/blob.ts) without a browser.
 *
 *   node tools/vorschau-helden.mts [datei.png]         → docs/ansehen/helden.png: columns UMA · PIP · BORK; rows: from the front, the game's
 *                                                        view from above, from the side, in action (UMA winds up, PIP runs on its legs, BORK
 *                                                        under its shield – the shield itself is additive glow and is not drawn here)
 *   node tools/vorschau-helden.mts gemalt [datei.png]  → docs/ansehen/blob-gemalt.png (Gespräch 11, the painted look): one row each for the
 *                                                        classic blob (the design's red blob), UMA, PIP and BORK; columns: front, side,
 *                                                        game view, hop (in the air), wind-up, the snap, the impact, hit, dying
 *
 * The skin is a shader of its own, which the software drawing (tools/vorschau.mts `draw`) cannot run; it is therefore baked for each
 * picture: the same shape (`shaped`: jelly, BORK's plates and rolls, the hero's proportions) as a mesh whose colour is the painted skin
 * itself, `BlobView.paintAt` (the same as the GLSL: washes of light, dabs, hem, nucleus, edges, highlight – seen from this camera), drawn
 * unlit. Only the wet wobble of the light and the paper bloom are missing; eyes, lids, tube and legs go through the preview's own light. */
import * as THREE from 'three';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { draw, png, type Shot } from './vorschau.mts';
import { BlobView } from '../src/creatures/blob.ts';
import { factoryBlob } from '../src/game/blobprofile.ts';
import { COMBAT, HERO_IDS, HEROES, type HeroId } from '../src/game/helden.ts';
import { partMaterial } from '../src/creatures/parts.ts';
import { SHARED } from '../src/gfx/shared.ts';

const here = dirname(fileURLToPath(import.meta.url));

type Pose = 'idle' | 'act' | 'hop' | 'wind' | 'snap' | 'impact' | 'hit' | 'die';
interface Cam { az: number; pitch: number; fov: number }

function fighter() {
  return { id: 1, main: true, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, r: 0.72, hp: 80, max: 100, alive: true, body: null, overlays: [], aim: null } as never as {
    x: number; z: number; yaw: number; body: { part: string; t: number; dur: number; done: boolean } | null; aim: { t: number; dur: number } | null;
  };
}

/** a blob (a hero, or null = the classic blob) in a pose, the skin baked for a camera from `cam` */
function blob(id: HeroId | null, pose: Pose, cam: Cam) {
  SHARED.uTime.value = 1.3;
  const v = new BlobView(factoryBlob(), id);
  const f = fighter();
  const step = (n = 1) => { for (let i = 0; i < n; i++) { SHARED.uTime.value += 1 / 60; v.update(1 / 60, f as never, false, { x: f.x + 2, z: 3 }, 0); } };
  if (pose === 'hop') {
    // run to the right, stop at the top of a hop (PIP: legs spread)
    f.yaw = Math.PI / 2;
    let top = 0;
    for (let i = 0; i < 120; i++) { f.x += 0.05; step(); top = Math.max(top, v.group.position.y); }
    for (let i = 0; i < 120; i++) { f.x += 0.05; step(); if (v.group.position.y >= top * 0.97) break; }
  } else if (pose === 'wind' || pose === 'snap' || pose === 'impact') {
    step(60);
    if (id === 'pip') {
      // PIP aims (the tube swells), then the shot's recoil
      const dur = 0.3;
      f.aim = { t: 0, dur };
      const end = pose === 'wind' ? dur * 0.95 : dur;
      while (f.aim.t < end) { f.aim.t += 1 / 60; step(); }
      f.aim = null;
      if (pose !== 'wind') { v.shoot(1); step(pose === 'snap' ? 3 : 8); }
    } else {
      // the melee tackle with the hero's real timing: gather, snap, impact when the sim lands it
      const dur = (HEROES[id ?? 'uma'].primary.windup ?? 0.22) * 2 + COMBAT.recover, W = dur - COMBAT.recover, L = W * COMBAT.lungeAt;
      f.body = { part: 'tackle', t: 0, dur, done: false };
      const end = pose === 'wind' ? L * 0.97 : pose === 'snap' ? L + (W - L) * 0.7 : W;
      while (f.body.t < end) { f.body.t += 1 / 60; step(); }
      if (pose === 'impact') { f.body.done = true; for (let i = 0; i < 4; i++) { f.body.t += 1 / 60; step(); } }
    }
  } else if (pose === 'hit') {
    step(60);
    v.poke(-1, 0.2, 0.2, 0.34); v.flash('#ff2a5e', 0.32);
    step(5);
  } else if (pose === 'die') {
    step(60);
    v.die();
    for (let i = 0; i < 40; i++) { SHARED.uTime.value += 1 / 60; v.fade(1 / 60); }
  } else {
    for (let i = 0; i < 120; i++) {
      if (pose === 'act') {
        if (id === 'uma') v.windup(1);
        if (id === 'pip') f.x += 0.06;
        if (id === 'bork') v.shield(1);
      }
      v.update(1 / 60, f as never, false, { x: f.x + 2, z: 3 }, 0);
    }
    if (pose === 'act' && id === 'pip') {
      // stop the run where the legs are spread
      for (let i = 0; i < 4; i++) { f.x += 0.06; v.update(1 / 60, f as never, false, { x: f.x + 2, z: 3 }, 0); }
    }
  }
  // keep the picture centred where the body is, the height above the ground stays
  v.group.position.x = 0; v.group.position.z = 0;
  bake(v, cam);
  return v.group;
}

function bake(v: BlobView, cam: Cam) {
  const p = v as unknown as { mat: THREE.ShaderMaterial; shaped(j: unknown, t: number, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3; jelly: unknown; stand: number };
  const u = p.mat.uniforms;
  const R = u.uR.value as number;
  const [skinMesh, rimMesh] = v.body.children as THREE.Mesh[];
  const g = new THREE.IcosahedronGeometry(1, 30);
  const pos = g.getAttribute('position');
  const n = pos.count;
  const col = new Float32Array(n * 3), prop = new Float32Array(n * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), N = new THREE.Vector3();
  const rot = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(v.body.rotation.y));
  const inv = rot.clone().transpose();
  // the way to the camera (world), far enough away to be one direction for the whole body
  const az = (cam.az * Math.PI) / 180, pt = (cam.pitch * Math.PI) / 180;
  const V = new THREE.Vector3(Math.sin(az) * Math.cos(pt), Math.sin(pt), Math.cos(az) * Math.cos(pt));
  const t = SHARED.uTime.value;
  const out = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const Nw = new THREE.Vector3(), rd = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
    p.shaped(p.jelly, t, s.x, s.y, s.z, q);
    t1.crossVectors(s, Math.abs(s.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    t2.crossVectors(s, t1);
    p.shaped(p.jelly, t, ...(a.copy(s).addScaledVector(t1, 0.03).normalize().toArray() as [number, number, number]), a).sub(q);
    p.shaped(p.jelly, t, ...(b.copy(s).addScaledVector(t2, 0.03).normalize().toArray() as [number, number, number]), b).sub(q);
    N.crossVectors(a, b).normalize();
    if (N.dot(s) < 0) N.negate();
    out.set([q.x * R, q.y * R, q.z * R], i * 3);
    nor.set([N.x, N.y, N.z], i * 3);
    Nw.copy(N).applyMatrix3(rot).normalize();
    refract(rd.copy(V).negate(), Nw, 0.74).applyMatrix3(inv).normalize();
    v.paintAt(s, q, Nw, V, rd, c);
    // drawn unlit: the preview shows a glowing colour × 0.92
    col.set([c.r / 0.92, c.g / 0.92, c.b / 0.92], i * 3);
    prop.set([0, 1, 0], i * 3);
  }
  const baked = new THREE.BufferGeometry();
  baked.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  baked.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  baked.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  baked.setAttribute('aProp', new THREE.Float32BufferAttribute(prop, 3));
  baked.setIndex(g.getIndex());
  skinMesh.geometry = baked;
  const m = partMaterial();
  m.uniforms.uGlow.value = 0;
  skinMesh.material = m;
  rimMesh.geometry = baked;
  rimMesh.material = new THREE.ShaderMaterial({ uniforms: { uW: { value: v.inkW }, uC: { value: v.ink.clone() }, uAlpha: { value: 1 } }, side: THREE.BackSide });
  v.shadowProxy.visible = false;
}

/** the GLSL refract (THREE.Vector3 has none): bends the ray `i` (unit) at the normal `nn`, in place */
function refract(i: THREE.Vector3, nn: THREE.Vector3, eta: number) {
  const d = i.dot(nn), k = 1 - eta * eta * (1 - d * d);
  if (k < 0) return i.set(0, 0, 0);
  return i.multiplyScalar(eta).addScaledVector(nn, -(eta * d + Math.sqrt(k)));
}

// 5 x 7 letters for the labels
const FONT: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};
function label(s: Shot, text: string, x: number, y: number, k = 2) {
  let cx = x;
  for (const ch of text.toUpperCase().replace(/Ü/g, 'UE').replace(/Ä/g, 'AE').replace(/Ö/g, 'OE')) {
    const gl = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (gl[r] & (16 >> c)) {
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const px = cx + c * k + i, py = y + r * k + j;
        if (px < 0 || py < 0 || px >= s.w || py >= s.h) continue;
        const o = (py * s.w + px) * 3; s.rgb[o] = 240; s.rgb[o + 1] = 230; s.rgb[o + 2] = 220;
      }
    }
    cx += 6 * k;
  }
}

function sheet(file: string) {
  const W = 300, H = 300;
  const rows: { cam: Cam; pose: Pose }[] = [
    { cam: { az: 0, pitch: 8, fov: 30 }, pose: 'idle' },
    { cam: { az: 25, pitch: 52, fov: 30 }, pose: 'idle' },
    { cam: { az: 80, pitch: 12, fov: 30 }, pose: 'idle' },
    { cam: { az: 30, pitch: 22, fov: 30 }, pose: 'act' },
  ];
  const all: Shot = { w: W * HERO_IDS.length, h: H * rows.length, rgb: new Uint8Array(W * HERO_IDS.length * H * rows.length * 3) };
  rows.forEach((r, y) => HERO_IDS.forEach((id, x) => {
    const s = draw(blob(id, r.pose, r.cam), W, H, r.cam, 2, 0.95);
    for (let j = 0; j < H; j++) all.rgb.set(s.rgb.subarray(j * W * 3, (j + 1) * W * 3), ((y * H + j) * all.w + x * W) * 3);
  }));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png(all));
  console.log(`Vorschau: ${file} (Spalten UMA · PIP · BORK; Reihen: vorn, Spielblick, Seite, in Aktion)`);
}

/** Gespräch 11: the painted blobs in their moves */
function painted(file: string) {
  const C = 220, T = 20;
  const cols: { text: string; cam: Cam; pose: Pose }[] = [
    { text: 'vorne', cam: { az: 0, pitch: 8, fov: 30 }, pose: 'idle' },
    { text: 'seite', cam: { az: 90, pitch: 10, fov: 30 }, pose: 'idle' },
    { text: 'spielblick', cam: { az: 20, pitch: 52, fov: 30 }, pose: 'idle' },
    { text: 'huepfen', cam: { az: 20, pitch: 14, fov: 30 }, pose: 'hop' },
    { text: 'ausholen', cam: { az: 70, pitch: 14, fov: 30 }, pose: 'wind' },
    { text: 'zuschlag', cam: { az: 70, pitch: 14, fov: 30 }, pose: 'snap' },
    { text: 'aufprall', cam: { az: 70, pitch: 14, fov: 30 }, pose: 'impact' },
    { text: 'treffer', cam: { az: 15, pitch: 14, fov: 30 }, pose: 'hit' },
    { text: 'tod', cam: { az: 15, pitch: 30, fov: 30 }, pose: 'die' },
  ];
  const ids: (HeroId | null)[] = [null, ...HERO_IDS];
  const all: Shot = { w: C * cols.length, h: (C + T) * ids.length, rgb: new Uint8Array(C * cols.length * (C + T) * ids.length * 3).fill(28) };
  ids.forEach((id, y) => cols.forEach((c, x) => {
    const s = draw(blob(id, c.pose, c.cam), C, C, c.cam, 2, c.pose === 'hop' ? 0.75 : 0.9);
    for (let j = 0; j < C; j++) all.rgb.set(s.rgb.subarray(j * C * 3, (j + 1) * C * 3), ((y * (C + T) + j) * all.w + x * C) * 3);
    label(all, `${id ?? 'blob'} ${c.text}`, x * C + 6, y * (C + T) + C + 3);
  }));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png(all));
  console.log(`Vorschau: ${file} (Reihen Blob · UMA · PIP · BORK; Spalten: ${cols.map((c) => c.text).join(', ')})`);
}

const [a1, a2] = process.argv.slice(2);
if (a1 === 'gemalt') painted(resolve(a2 ?? resolve(here, '../docs/ansehen/blob-gemalt.png')));
else sheet(resolve(a1 ?? resolve(here, '../docs/ansehen/helden.png')));
