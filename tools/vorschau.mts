/** A tiny software drawing of the beetles into PNG files: no browser, no graphics card.
 *
 * It walks the scene graph of a `Beetle` and draws every mesh the way the game does (same vertex colours, same light formula `shade()`,
 * the same thin dark outline), so the placement and shape of the workshop parts can be looked at without a browser. It does NOT
 * draw the game's picture chain (bloom, vignette, the wing and glow shimmer), so colours are close but not identical.
 *
 *   node tools/vorschau.mts blatt                 → one sheet per species in docs/ansehen/ (factory look, each part alone, everything at once)
 *   node tools/vorschau.mts blatt zwick           → only that species
 *   node tools/vorschau.mts nippel [datei.png]   → the Nippelzwicker like its design sheet (front, side, back, top, game view, walking,
 *                                                    the pinch, the stare, hurt, dying, without its traits) → docs/ansehen/nippelzwicker.png
 *   node tools/vorschau.mts gemalt [datei.png]   → alle sechs Arten im gemalten Look (Gespräch 11): Ruhe, Laufen, Ausholen, Zuschlag,
 *                                                    Nachfedern, Treffer, Tod → docs/ansehen/gegner-gemalt.png
 *   node tools/vorschau.mts uma                 → the Nippelzwicker's five traits (and the Blutzwicker) on the five beetles → docs/ansehen/teile-uma.png
 *   node tools/vorschau.mts varianten [datei.png] → its four variants and five area colours like the design's "Varianten / Upgrades" and
 *                                                    "Farbvarianten (Biom)", once from the front and once in the game view → docs/ansehen/nippel-varianten.png
 *   node tools/vorschau.mts eins zwick hoerner,helm [azimut] [pose] [datei.png]
 *                                                 → one big picture (azimut in degrees: 0 = seen from the front, 180 = from behind;
 *                                                    pose: idle | wind | struck | run | stare)
 */
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_SPECIES, SPECIES, type Species } from '../src/game/data.ts';
import { FARBEN, FARBE_IDS, MODS, SLOT_IDS, VARIANTS, loadAliens, resetAll, setFarbe, setSlot, setVariant, type FarbeChoice, type VariantChoice } from '../src/game/aliens.ts';
import { groundHeight } from '../src/game/layout.ts';
import { Sim, type Enemy } from '../src/game/sim.ts';
import { flatSet } from '../src/game/encounters.ts';
/** every species at hand from the start (the level as before stages, src/game/encounters.ts) */
const ALL = { set: flatSet() };
import { Beetle } from '../src/creatures/beetles.ts';
import { SHARED, LIGHT } from '../src/gfx/shared.ts';

const here = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- the picture
export interface Shot { w: number; h: number; rgb: Uint8Array }
interface Cam { az: number; pitch: number; fov: number }

const mat4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();

/** the game's light, as `shade()` in src/gfx/shared.ts (Gespräch 11: the painted light – three soft washes, warm bounce, painted highlight,
 * warm rim, soft brown edge at the silhouette) */
function shade(out: number[], albedo: number[], N: number[], V: number[], gloss: number, ao: number) {
  const L = LIGHT;
  const nl = N[0] * L.x + N[1] * L.y + N[2] * L.z;
  let d = Math.min(1, Math.max(0, (nl + 0.42) / 1.42));
  const b3 = d * 3, bf = b3 - Math.floor(b3);
  const band = (b3 - bf + smoothstep(0.3, 0.7, bf)) / 3;
  d = d * d * (3 - 2 * d) + (band - d * d * (3 - 2 * d)) * 0.55;
  const up = N[1] * 0.5 + 0.5;
  const amb = [0.5 + (0.64 - 0.5) * up, 0.38 + (0.66 - 0.38) * up, 0.3 + (0.7 - 0.3) * up];
  const key = [1.16, 1.0, 0.8];
  let hx = L.x + V[0], hy = L.y + V[1], hz = L.z + V[2];
  const hl = Math.hypot(hx, hy, hz) || 1; hx /= hl; hy /= hl; hz /= hl;
  const nh = Math.max(0, N[0] * hx + N[1] * hy + N[2] * hz);
  let sp = Math.pow(nh, 12 + (110 - 12) * gloss);
  sp = sp + (smoothstep(0.3, 0.62, sp) - sp) * 0.6;
  const spec = sp * gloss * 0.85;
  const nv = Math.min(1, Math.max(0, N[0] * V[0] + N[1] * V[1] + N[2] * V[2]));
  const fr = Math.pow(1 - nv, 3);
  const fc = [0.78 + (1 - 0.78) * up, 0.5 + (0.88 - 0.5) * up, 0.32 + (0.66 - 0.32) * up];
  const fk = fr * (0.2 + gloss * 0.32) * ao;
  const edge = smoothstep(0.78, 0.97, 1 - nv) * 0.3;
  for (let i = 0; i < 3; i++) out[i] = (albedo[i] * (amb[i] * 0.76 * ao + key[i] * d * 0.76) + [1, 0.96, 0.86][i] * spec + fc[i] * fk) * (1 - edge * [0.8, 0.9, 1][i]);
}
function smoothstep(a: number, b: number, x: number) { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }

/** draw one object (a beetle's group) into an RGB picture */
export function draw(root: THREE.Object3D, w: number, h: number, cam: Cam, ss = 3, fit = 1): Shot {
  root.updateMatrixWorld(true);
  const W = w * ss, H = h * ss;
  const box = new THREE.Box3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const mt = m.material as THREE.ShaderMaterial;
    if (mt.uniforms && 'uW' in mt.uniforms) return; // the outline is not part of the size
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() * 0.5;
  const camera = new THREE.PerspectiveCamera(cam.fov, w / h, 0.1, 100);
  const dist = (radius / Math.sin((cam.fov * Math.PI) / 360)) * 1.04 / fit;
  const az = (cam.az * Math.PI) / 180, pt = (cam.pitch * Math.PI) / 180;
  camera.position.set(centre.x + Math.sin(az) * Math.cos(pt) * dist, centre.y + Math.sin(pt) * dist, centre.z + Math.cos(az) * Math.cos(pt) * dist);
  camera.lookAt(centre);
  camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const viewProj = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const eye = camera.position;

  const color = new Float32Array(W * H * 3);
  const depth = new Float32Array(W * H).fill(Infinity);

  type Pass = 'opaque' | 'clear';
  const meshes: { m: THREE.Mesh; kind: 'lit' | 'edge' | 'wing'; clear: boolean; z: number }[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) return;
    const mt = m.material as THREE.ShaderMaterial;
    if (!mt.uniforms) return;
    const kind = 'uW' in mt.uniforms ? 'edge' : 'uHind' in mt.uniforms ? 'wing' : 'uFlash' in mt.uniforms ? 'lit' : null;
    if (!kind) return;
    m.geometry.computeBoundingSphere();
    const c = m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld);
    meshes.push({ m, kind, clear: mt.transparent === true, z: c.distanceTo(eye) });
  });
  void ({} as Pass);
  // the game draws opaque things first, then see-through ones from far to near
  meshes.sort((a, b) => (a.clear === b.clear ? (a.clear ? b.z - a.z : 0) : a.clear ? 1 : -1));

  const px = [0, 0, 0], out = [0, 0, 0], alb = [0, 0, 0], N = [0, 0, 0], V = [0, 0, 0];
  for (const { m, kind, clear } of meshes) {
    const g = m.geometry, mt = m.material as THREE.ShaderMaterial;
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    const col = g.getAttribute('color'), prop = g.getAttribute('aProp');
    const idx = g.getIndex();
    const n = pos.count;
    mat4.copy(m.matrixWorld);
    const e = mat4.elements;
    const wx = new Float64Array(n), wy = new Float64Array(n), wz = new Float64Array(n);
    const nx = new Float64Array(n), ny = new Float64Array(n), nz = new Float64Array(n);
    const sx = new Float64Array(n), sy = new Float64Array(n), sz = new Float64Array(n), iw = new Float64Array(n);
    const edgeW = kind === 'edge' ? (mt.uniforms.uW.value as number) : 0;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      let X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const ax = nor.getX(i), ay = nor.getY(i), az2 = nor.getZ(i);
      let NX = e[0] * ax + e[4] * ay + e[8] * az2, NY = e[1] * ax + e[5] * ay + e[9] * az2, NZ = e[2] * ax + e[6] * ay + e[10] * az2;
      const nl = Math.hypot(NX, NY, NZ) || 1; NX /= nl; NY /= nl; NZ /= nl;
      if (edgeW) { X += NX * edgeW; Y += NY * edgeW; Z += NZ * edgeW; }
      wx[i] = X; wy[i] = Y; wz[i] = Z; nx[i] = NX; ny[i] = NY; nz[i] = NZ;
      const p = viewProj.elements;
      const cx = p[0] * X + p[4] * Y + p[8] * Z + p[12], cy = p[1] * X + p[5] * Y + p[9] * Z + p[13], cz = p[2] * X + p[6] * Y + p[10] * Z + p[14], cw = p[3] * X + p[7] * Y + p[11] * Z + p[15];
      iw[i] = 1 / cw;
      sx[i] = (cx * iw[i] * 0.5 + 0.5) * W; sy[i] = (1 - (cy * iw[i] * 0.5 + 0.5)) * H; sz[i] = cz * iw[i];
    }
    const count = idx ? idx.count : n;
    const front = kind === 'edge' ? -1 : kind === 'wing' ? 0 : 1; // which faces to draw: 1 front, -1 back, 0 both
    const u = mt.uniforms;
    const tint = kind === 'lit' ? (u.uTint.value as THREE.Vector3) : null;
    const alpha = kind === 'lit' ? (u.uAlpha.value as number) : kind === 'wing' ? 0.9 : 1;
    const flash = kind === 'lit' ? (u.uFlash.value as THREE.Vector4) : null;
    const edgeC = kind === 'edge' ? (u.uC.value as THREE.Color) : null;
    const wingC = kind === 'wing' ? new THREE.Color().copy(u.uA.value as THREE.Color).lerp(u.uB.value as THREE.Color, 0.55) : null;
    for (let t = 0; t < count; t += 3) {
      const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
      if (iw[a] < 0 || iw[b] < 0 || iw[c] < 0) continue;
      const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]); // screen y points down: counter-clockwise on screen is negative
      if (area === 0) continue;
      const isFront = area < 0;
      if (front === 1 && !isFront) continue;
      if (front === -1 && isFront) continue;
      const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[c]))), x1 = Math.min(W - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c])));
      const y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c]))), y1 = Math.min(H - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
      const inv = 1 / area;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const X = x + 0.5, Y = y + 0.5;
          const l0 = ((sx[b] - X) * (sy[c] - Y) - (sx[c] - X) * (sy[b] - Y)) * inv;
          const l1 = ((sx[c] - X) * (sy[a] - Y) - (sx[a] - X) * (sy[c] - Y)) * inv;
          const l2 = 1 - l0 - l1;
          if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          const z = l0 * sz[a] + l1 * sz[b] + l2 * sz[c];
          const o = y * W + x;
          if (z >= depth[o]) continue;
          if (kind === 'edge') { depth[o] = z; color[o * 3] = edgeC!.r; color[o * 3 + 1] = edgeC!.g; color[o * 3 + 2] = edgeC!.b; continue; }
          // perspective-correct weights
          const q0 = l0 * iw[a], q1 = l1 * iw[b], q2 = l2 * iw[c], qs = 1 / (q0 + q1 + q2);
          const k0 = q0 * qs, k1 = q1 * qs, k2 = q2 * qs;
          N[0] = nx[a] * k0 + nx[b] * k1 + nx[c] * k2; N[1] = ny[a] * k0 + ny[b] * k1 + ny[c] * k2; N[2] = nz[a] * k0 + nz[b] * k1 + nz[c] * k2;
          const nl = Math.hypot(N[0], N[1], N[2]) || 1; N[0] /= nl; N[1] /= nl; N[2] /= nl;
          if (!isFront) { N[0] = -N[0]; N[1] = -N[1]; N[2] = -N[2]; }
          const X3 = wx[a] * k0 + wx[b] * k1 + wx[c] * k2, Y3 = wy[a] * k0 + wy[b] * k1 + wy[c] * k2, Z3 = wz[a] * k0 + wz[b] * k1 + wz[c] * k2;
          V[0] = eye.x - X3; V[1] = eye.y - Y3; V[2] = eye.z - Z3;
          const vl = Math.hypot(V[0], V[1], V[2]) || 1; V[0] /= vl; V[1] /= vl; V[2] /= vl;
          let al = alpha;
          if (kind === 'wing') {
            const lit = 0.78 + 0.34 * Math.abs(N[0] * LIGHT.x + N[1] * LIGHT.y + N[2] * LIGHT.z);
            px[0] = wingC!.r * lit; px[1] = wingC!.g * lit; px[2] = wingC!.b * lit;
          } else {
            alb[0] = (col.getX(a) * k0 + col.getX(b) * k1 + col.getX(c) * k2) * tint!.x;
            alb[1] = (col.getY(a) * k0 + col.getY(b) * k1 + col.getY(c) * k2) * tint!.y;
            alb[2] = (col.getZ(a) * k0 + col.getZ(b) * k1 + col.getZ(c) * k2) * tint!.z;
            const gloss = prop.getX(a) * k0 + prop.getX(b) * k1 + prop.getX(c) * k2;
            const glow = prop.getY(a) * k0 + prop.getY(b) * k1 + prop.getY(c) * k2;
            const ao = 0.62 + 0.38 * smoothstep(-0.15, 0.85, Y3);
            shade(out, alb, N, V, gloss, ao);
            const nvv = Math.pow(Math.max(0, N[0] * V[0] + N[1] * V[1] + N[2] * V[2]), 4) * 0.1;
            const gk = Math.min(1, Math.max(0, glow));
            for (let i = 0; i < 3; i++) out[i] = out[i] + (alb[i] * (0.92 + 0.4 * 0.9 * (u.uGlow.value as number)) + nvv - out[i]) * gk;
            for (let i = 0; i < 3; i++) px[i] = out[i] + ([flash!.x, flash!.y, flash!.z][i] - out[i]) * flash!.w;
          }
          if (!clear) { depth[o] = z; al = 1; }
          else depth[o] = z; // three.js writes depth for see-through materials, too
          color[o * 3] = color[o * 3] * (1 - al) + px[0] * al;
          color[o * 3 + 1] = color[o * 3 + 1] * (1 - al) + px[1] * al;
          color[o * 3 + 2] = color[o * 3 + 2] * (1 - al) + px[2] * al;
        }
      }
    }
  }

  // the ground: the view ray meets the plane y = 0; a soft shadow lies under the beetle
  const ground = [0.45, 0.30, 0.58];
  const inverse = new THREE.Matrix4().copy(viewProj).invert();
  const dir = new THREE.Vector3();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      if (depth[o] !== Infinity) continue;
      v3.set((x + 0.5) / W * 2 - 1, 1 - (y + 0.5) / H * 2, 1).applyMatrix4(inverse);
      dir.copy(v3).sub(eye).normalize();
      let c = [0.18, 0.1, 0.27];
      if (dir.y < -1e-4) {
        const t = -eye.y / dir.y, gx = eye.x + dir.x * t, gz = eye.z + dir.z * t;
        const dd = Math.hypot(gx - centre.x, (gz - centre.z) * 1.15);
        const sh = 1 - 0.5 * (1 - smoothstep(0.1, 0.95 * radius * 1.2, dd));
        const fade = 1 - smoothstep(radius * 2.4, radius * 4.6, Math.hypot(gx - centre.x, gz - centre.z));
        c = [ground[0] * sh * (0.55 + 0.45 * fade), ground[1] * sh * (0.55 + 0.45 * fade), ground[2] * sh * (0.55 + 0.45 * fade)];
      }
      color[o * 3] = c[0]; color[o * 3 + 1] = c[1]; color[o * 3 + 2] = c[2];
    }
  }

  // average the samples, then the game's soft highlight roll-off
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = [0, 0, 0];
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
        const o = ((y * ss + j) * W + x * ss + i) * 3;
        s[0] += color[o]; s[1] += color[o + 1]; s[2] += color[o + 2];
      }
      const k = 1 / (ss * ss);
      const c = [s[0] * k, s[1] * k, s[2] * k].map((v) => { const over = Math.max(v - 0.82, 0); return Math.min(v, 0.82) + 0.18 * (1 - Math.exp(-over / 0.3)); });
      const l = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
      const q = c.map((v) => { let r = l + (v - l) * 1.06; r = Math.min(1, Math.max(0, r)); return r + (r * r * (3 - 2 * r) - r) * 0.2; });
      const o = (y * w + x) * 3;
      rgb[o] = Math.round(q[0] * 255); rgb[o + 1] = Math.round(q[1] * 255); rgb[o + 2] = Math.round(q[2] * 255);
    }
  }
  return { w, h, rgb };
}

// ---------------------------------------------------------------- PNG and a small letter set for the labels
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
}
export function png(s: Shot): Buffer {
  const head = Buffer.alloc(13); head.writeUInt32BE(s.w, 0); head.writeUInt32BE(s.h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((s.w * 3 + 1) * s.h);
  for (let y = 0; y < s.h; y++) { raw[y * (s.w * 3 + 1)] = 0; Buffer.from(s.rgb.buffer, s.rgb.byteOffset + y * s.w * 3, s.w * 3).copy(raw, y * (s.w * 3 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// 5 x 7 letters (A-Z, 0-9 and a few signs), one row per 5-bit number
const FONT: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [30, 1, 1, 14, 1, 1, 30], '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  '+': [0, 4, 4, 31, 4, 4, 0], '-': [0, 0, 0, 31, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ' ': [0, 0, 0, 0, 0, 0, 0], '/': [1, 1, 2, 4, 8, 16, 16],
};
const fold = (s: string) => s.toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS');
function label(s: Shot, text: string, x: number, y: number, k = 2, rgb = [255, 255, 255]) {
  let cx = x;
  for (const ch of fold(text)) {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c)) {
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const px = cx + c * k + i, py = y + r * k + j;
        if (px < 0 || py < 0 || px >= s.w || py >= s.h) continue;
        const o = (py * s.w + px) * 3; s.rgb[o] = rgb[0]; s.rgb[o + 1] = rgb[1]; s.rgb[o + 2] = rgb[2];
      }
    }
    cx += 6 * k;
  }
}
function blit(dst: Shot, src: Shot, x: number, y: number) {
  for (let j = 0; j < src.h; j++) dst.rgb.set(src.rgb.subarray(j * src.w * 3, (j + 1) * src.w * 3), ((y + j) * dst.w + x) * 3);
}

// ---------------------------------------------------------------- beetles with workshop changes
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
export type Pose = 'idle' | 'wind' | 'struck' | 'run' | 'stare';

/** a beetle of one species with the given changes (`ids`, one per place at most), settled into the pose */
export function beetle(sp: Species, ids: string[] = [], pose: Pose = 'idle', flies?: boolean): { b: Beetle; e: Enemy } {
  loadAliens(mem()); resetAll();
  for (const id of ids) { const m = MODS.find((q) => q.id === id); if (!m) throw new Error(`unknown change ${id}`); setSlot(sp, m.slot, id); }
  if (flies !== undefined) SPECIES[sp].flies = flies;
  const sim = new Sim(7, ALL);
  const e = sim.enemies.find((q) => q.sp === sp && q.alive && !q.dummy)!;
  e.x = 0; e.z = 0; e.yaw = 0; e.speedNow = pose === 'run' ? 2 : 0;
  e.state = pose === 'wind' ? 'windup' : pose === 'struck' ? 'recover' : pose === 'run' ? 'chase' : 'idle';
  e.t = pose === 'wind' ? 0.45 : pose === 'struck' ? 0.02 : 0;
  const b = new Beetle(e);
  for (let i = 0; i < 40; i++) { SHARED.uTime.value = i / 30 + 3; if (pose === 'stare') e.stare = i < 28 ? 0 : 0.08; b.update(1 / 30, e, SHARED.uTime.value); }
  b.group.position.y -= groundHeight(0, 0);
  return { b, e };
}

const CAM = { az: 28, pitch: 53, fov: 30 };

function sheet(sp: Species) {
  const cell = 280, cols = 6;
  const cells: { text: string; ids: string[]; az: number; pose: Pose; fit?: number; pitch?: number }[] = [{ text: `${BASE_SPECIES[sp].name} ab Werk`, ids: [], az: 28, pose: 'idle' }];
  // the Nippelzwicker stands upright: its feet are seen from the side and low, its back from behind and a little lower
  const up = sp === 'nippel';
  for (const m of MODS) cells.push({ text: m.name, ids: [m.id], az: m.slot === 'fuesse' ? (up ? 40 : 152) : m.slot === 'ruecken' || (up && (m.id === 'teilen' || m.id === 'explosion')) ? (up ? 165 : 152) : 28, pitch: up && m.slot === 'fuesse' ? 18 : up && m.slot === 'ruecken' ? 35 : undefined, pose: m.slot === 'hand' ? 'wind' : 'idle' });
  // one change per place, three ways round
  const all = SLOT_IDS.map((slot, i) => { const list = MODS.filter((m) => m.slot === slot); return list[i % list.length].id; });
  const all2 = SLOT_IDS.map((slot, i) => { const list = MODS.filter((m) => m.slot === slot); return list[(i + 1) % list.length].id; });
  cells.push({ text: 'alle sechs A vorn', ids: all, az: 28, pose: 'idle' }, { text: 'alle sechs A hinten', ids: all, az: 152, pose: 'idle' }, { text: 'alle sechs B vorn', ids: all2, az: 28, pose: 'idle' }, { text: 'alle sechs B hinten', ids: all2, az: 152, pose: 'idle' });
  const rows = Math.ceil(cells.length / cols);
  const out: Shot = { w: cell * cols, h: (cell + 18) * rows, rgb: new Uint8Array(cell * cols * (cell + 18) * rows * 3).fill(30) };
  cells.forEach((c, i) => {
    const { b } = beetle(sp, c.ids, c.pose);
    const s = draw(b.group, cell, cell, { ...CAM, az: c.az, pitch: c.pitch ?? CAM.pitch }, 2, 1);
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18);
    blit(out, s, x, y);
    label(out, c.text, x + 6, y + cell + 4, 2, [235, 225, 255]);
  });
  return out;
}

/** the Nippelzwicker's five traits on the five beetles: one row per beetle (factory, each trait alone, all five at once) */
function umaSheet() {
  // (and the Blutzwicker, the part of its blood variant, step 3)
  const own = ['hypnoaugen', 'nippelbauch', 'zwickhand', 'minifuesse', 'hypnoblick'];
  const cell = 260, cols = 8;
  const cells: { text: string; sp: Species; ids: string[]; az: number; pose: Pose }[] = [];
  for (const sp of ['zwick', 'falter', 'panzer', 'spucker', 'heiler'] as Species[]) {
    cells.push({ text: `${BASE_SPECIES[sp].name}`, sp, ids: [], az: 28, pose: 'idle' });
    for (const id of own) cells.push({ text: MODS.find((m) => m.id === id)!.name, sp, ids: [id], az: id === 'minifuesse' ? 60 : id === 'nippelbauch' ? 150 : 28, pose: id === 'zwickhand' ? 'struck' : id === 'hypnoblick' ? 'stare' : 'idle' });
    cells.push({ text: 'alle fuenf', sp, ids: own, az: 35, pose: 'idle' });
    cells.push({ text: 'Blutzwicker', sp, ids: ['blutzwicker'], az: 28, pose: 'wind' });
  }
  const rows = Math.ceil(cells.length / cols);
  const out: Shot = { w: cell * cols, h: (cell + 18) * rows, rgb: new Uint8Array(cell * cols * (cell + 18) * rows * 3).fill(30) };
  cells.forEach((c, i) => {
    const { b } = beetle(c.sp, c.ids, c.pose);
    const s = draw(b.group, cell, cell, { ...CAM, az: c.az }, 2, 1);
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18);
    blit(out, s, x, y);
    label(out, c.text, x + 6, y + cell + 4, 2, [235, 225, 255]);
  });
  return out;
}

/** the Nippelzwicker (Lowkey's design): views like the design sheet, its moves, and the plain shapes when its traits are taken off */
function nippelSheet() {
  type Cell = { text: string; az: number; pitch: number; pose?: Pose; stare?: number; hit?: boolean; die?: number; off?: string[]; fit?: number };
  const cells: Cell[] = [
    { text: 'Vorne', az: 0, pitch: 6 }, { text: 'Seite', az: 90, pitch: 6 }, { text: 'Hinten', az: 180, pitch: 6 }, { text: 'Oben', az: 0, pitch: 88 },
    { text: 'Spielblick', az: 28, pitch: 53 }, { text: 'Gehen', az: 30, pitch: 20, pose: 'run' }, { text: 'Angriff ausholen', az: 35, pitch: 25, pose: 'wind' }, { text: 'Angriff Zwick', az: 35, pitch: 25, pose: 'struck' },
    { text: 'Hypnoblick', az: 10, pitch: 12, stare: 0.08 }, { text: 'Treffer', az: 20, pitch: 15, hit: true }, { text: 'Tod', az: 25, pitch: 25, die: 1.0 }, { text: 'ohne Merkmale', az: 15, pitch: 12, off: ['kopf', 'koerper', 'hand', 'fuesse', 'spezial'] },
  ];
  const cell = 300, cols = 4, rows = Math.ceil(cells.length / cols);
  const out: Shot = { w: cell * cols, h: (cell + 18) * rows, rgb: new Uint8Array(cell * cols * (cell + 18) * rows * 3).fill(30) };
  cells.forEach((c, i) => {
    loadAliens(mem()); resetAll();
    for (const slot of c.off ?? []) setSlot('nippel', slot as (typeof SLOT_IDS)[number], null);
    const sim = new Sim(7, ALL);
    const e = sim.enemies.find((q) => q.sp === 'nippel' && q.alive)!;
    e.x = 0; e.z = 0; e.yaw = 0; e.speedNow = c.pose === 'run' ? 1 : 0;
    e.state = c.pose === 'wind' ? 'windup' : c.pose === 'struck' ? 'recover' : c.pose === 'run' ? 'chase' : 'idle';
    e.t = c.pose === 'wind' ? 0.3 : c.pose === 'struck' ? 0.06 : 0;
    const b = new Beetle(e);
    for (let k = 0; k < 40; k++) {
      SHARED.uTime.value = k / 30 + 3;
      if (c.stare !== undefined) e.stare = k < 30 ? 0 : c.stare;
      if (c.hit && k === 36) b.hurt(0, -1, false);
      b.update(1 / 30, e, SHARED.uTime.value);
    }
    if (c.die !== undefined) { b.die(0, 0); for (let k = 0; k < Math.round(c.die * 30); k++) b.update(1 / 30, null, 5 + k / 30); }
    b.group.position.set(0, 0, 0);
    const s = draw(b.group, cell, cell, { az: c.az, pitch: c.pitch, fov: 30 }, 3, c.fit ?? 1);
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18);
    blit(out, s, x, y);
    label(out, c.text, x + 6, y + cell + 4, 2, [235, 225, 255]);
  });
  return out;
}

/** the Nippelzwicker's variants and colours (step 3): row 1 the four variants from the front, row 2 the five colours, row 3 the variants
 * in the game view (the hypnotic one staring) */
function variantSheet() {
  type Cell = { text: string; variant: VariantChoice; farbe: FarbeChoice; az: number; pitch: number; stare?: boolean };
  const V: VariantChoice[] = ['standard', 'hypnose', 'blutung', 'elite'];
  const cells: Cell[] = [
    ...V.map((variant): Cell => ({ text: VARIANTS[variant].name, variant, farbe: 'gebiet', az: 12, pitch: 10 })),
    { text: 'Elite Seite', variant: 'elite', farbe: 'gebiet', az: 70, pitch: 14 },
    ...FARBE_IDS.map((farbe): Cell => ({ text: FARBEN[farbe].name, variant: 'standard', farbe, az: 12, pitch: 10 })),
    ...V.map((variant): Cell => ({ text: `${VARIANTS[variant].name} Spiel`, variant, farbe: 'gebiet', az: 28, pitch: 53, stare: variant === 'hypnose' })),
    { text: 'Blutung Sumpf', variant: 'blutung', farbe: 'sumpf', az: 20, pitch: 20 },
  ];
  const cell = 260, cols = 5, rows = Math.ceil(cells.length / cols);
  const out: Shot = { w: cell * cols, h: (cell + 18) * rows, rgb: new Uint8Array(cell * cols * (cell + 18) * rows * 3).fill(30) };
  cells.forEach((c, i) => {
    loadAliens(mem()); resetAll();
    setVariant('nippel', c.variant); setFarbe('nippel', c.farbe);
    const sim = new Sim(7, ALL);
    const e = sim.enemies.find((q) => q.sp === 'nippel' && q.alive)!;
    e.x = 0; e.z = 0; e.yaw = 0; e.speedNow = 0; e.state = 'idle'; e.t = 0;
    const b = new Beetle(e);
    for (let k = 0; k < 40; k++) { SHARED.uTime.value = k / 30 + 3; if (c.stare) e.stare = k < 30 ? 0 : 0.2; b.update(1 / 30, e, SHARED.uTime.value); }
    b.group.position.set(0, 0, 0);
    const s = draw(b.group, cell, cell, { az: c.az, pitch: c.pitch, fov: 30 }, 3, 1);
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18);
    blit(out, s, x, y);
    label(out, c.text, x + 6, y + cell + 4, 2, [235, 225, 255]);
  });
  return out;
}

/** Gespräch 11, Schritt 8: alle sechs Arten im gemalten Look nebeneinander, je Zeile eine Art: Ruhe, Ausholen, Zuschlag (am Scheitel),
 * Nachfedern, Treffer (gestaucht), Tod (sackt zusammen) – im Spielblick */
function gemaltSheet() {
  type Cell = { text: string; state: Enemy['state']; t: number; hit?: boolean; die?: number; run?: boolean };
  const cols: Cell[] = [
    { text: 'Ruhe', state: 'idle', t: 0 }, { text: 'Laufen', state: 'chase', t: 0, run: true }, { text: 'Ausholen', state: 'windup', t: 0.47 },
    { text: 'Zuschlag', state: 'recover', t: 0.075 }, { text: 'Nachfedern', state: 'recover', t: 0.22 }, { text: 'Treffer', state: 'idle', t: 0, hit: true },
    { text: 'Tod', state: 'idle', t: 0, die: 0.2 },
  ];
  const list = ['zwick', 'falter', 'panzer', 'spucker', 'heiler', 'nippel'] as Species[];
  const cell = 230, W = cell * cols.length, rowH = cell + 18;
  const out: Shot = { w: W, h: rowH * list.length, rgb: new Uint8Array(W * rowH * list.length * 3).fill(30) };
  list.forEach((sp, r) => cols.forEach((c, i) => {
    loadAliens(mem()); resetAll();
    const sim = new Sim(7, ALL);
    const e = sim.enemies.find((q) => q.sp === sp && q.alive && !q.dummy)!;
    e.x = 0; e.z = 0; e.yaw = 0; e.speedNow = c.run ? 2 : 0; e.state = 'idle'; e.t = 0;
    const b = new Beetle(e);
    for (let k = 0; k < 40; k++) {
      SHARED.uTime.value = k / 30 + 3;
      // the moves run their own clock: the pose is reached as in the game (the windup grows, the blow follows it)
      if (k >= 40 - 16 && c.state !== 'idle') { e.state = c.state; e.t = Math.max(0, c.t - (39 - k) / 30); if (c.state === 'recover' && e.t <= 0) { e.state = 'windup'; e.t = 0.5; } }
      if (c.run) e.state = 'chase';
      if (c.hit && k === 36) b.hurt(0, -1, false);
      b.update(1 / 30, e, SHARED.uTime.value);
    }
    if (c.die !== undefined) { b.die(0, 0); for (let k = 0; k < Math.round(c.die * 30); k++) b.update(1 / 30, null, 5 + k / 30); }
    b.group.position.set(0, 0, 0);
    const s = draw(b.group, cell, cell, { ...CAM }, 2, 0.92);
    const x = i * cell, y = r * rowH;
    blit(out, s, x, y);
    label(out, i ? c.text : `${BASE_SPECIES[sp].name}`, x + 6, y + cell + 4, 2, [235, 225, 255]);
  }));
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const [cmd, a1, a2, a3, a4, a5] = process.argv.slice(2);
  const outDir = resolve(here, '../docs/ansehen');
  if (cmd === 'blatt') {
    mkdirSync(outDir, { recursive: true });
    const list = a1 ? [a1 as Species] : (Object.keys(BASE_SPECIES) as Species[]);
    for (const sp of list) {
      const file = resolve(outDir, `teile-${sp}.png`);
      writeFileSync(file, png(sheet(sp)));
      console.log('geschrieben', file);
    }
  } else if (cmd === 'uma') {
    const file = a1 ? resolve(a1) : resolve(outDir, 'teile-uma.png');
    writeFileSync(file, png(umaSheet()));
    console.log('geschrieben', file);
  } else if (cmd === 'varianten') {
    const file = a1 ? resolve(a1) : resolve(outDir, 'nippel-varianten.png');
    writeFileSync(file, png(variantSheet()));
    console.log('geschrieben', file);
  } else if (cmd === 'gemalt') {
    const file = a1 ? resolve(a1) : resolve(outDir, 'gegner-gemalt.png');
    writeFileSync(file, png(gemaltSheet()));
    console.log('geschrieben', file);
  } else if (cmd === 'nippel') {
    const file = a1 ? resolve(a1) : resolve(outDir, 'nippelzwicker.png');
    writeFileSync(file, png(nippelSheet()));
    console.log('geschrieben', file);
  } else if (cmd === 'reihe') {
    // reihe <datei.png> <art:ids:azimut:pose:flug> ...   (every part after the first colon is optional, ids separated by commas, flug = fliegt | boden)
    const file = resolve(a1);
    const specs = process.argv.slice(4).filter(Boolean);
    const cell = Number(process.env.ZELLE ?? 320), cols = Number(process.env.SPALTEN ?? 4);
    const rows = Math.ceil(specs.length / cols);
    const out: Shot = { w: cell * cols, h: (cell + 18) * rows, rgb: new Uint8Array(cell * cols * (cell + 18) * rows * 3).fill(30) };
    specs.forEach((spec, i) => {
      const [sp, ids = '', az = '28', pose = 'idle', flug = ''] = spec.split(':');
      const { b } = beetle(sp as Species, ids.split(',').filter(Boolean), (pose || 'idle') as Pose, flug === 'fliegt' ? true : flug === 'boden' ? false : undefined);
      const s = draw(b.group, cell, cell, { ...CAM, az: Number(az), pitch: Number(process.env.NEIGUNG ?? CAM.pitch) }, 3, 1);
      const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 18);
      blit(out, s, x, y);
      label(out, `${sp} ${ids} ${az}`.slice(0, Math.floor(cell / 12)), x + 6, y + cell + 4, 2, [235, 225, 255]);
    });
    writeFileSync(file, png(out));
    console.log('geschrieben', file);
  } else if (cmd === 'eins') {
    const sp = a1 as Species, ids = a2 ? a2.split(',').filter(Boolean) : [];
    const { b } = beetle(sp, ids, (a4 as Pose) || 'idle');
    const s = draw(b.group, 640, 640, { ...CAM, az: a3 ? Number(a3) : 28 }, 3, 1);
    const file = resolve(a5 ?? resolve(process.env.TMPDIR ?? '/tmp', 'vorschau.png'));
    writeFileSync(file, png(s));
    console.log('geschrieben', file);
  } else {
    console.log('node tools/vorschau.mts blatt [art] | eins <art> <ids,...> [azimut] [pose] [datei.png]');
    process.exit(1);
  }
}
