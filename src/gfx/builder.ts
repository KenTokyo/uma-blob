/** Builds models out of rounded shapes with painted vertex colours, gloss, glow and sway, merged into one geometry. */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noise3 } from '../core/math.ts';

export type Paint = string | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color);
type Amount = number | ((p: THREE.Vector3) => number);

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const NM = new THREE.Matrix3();
const cache = new Map<string, THREE.Color>();
export const col = (hex: string) => { let c = cache.get(hex); if (!c) { c = new THREE.Color(hex); cache.set(hex, c); } return c; };
const tmp = new THREE.Color();
/** blend of two hex colours */
export const mixCol = (a: string, b: string, k: number) => tmp.copy(col(a)).lerp(col(b), Math.min(1, Math.max(0, k)));

/** three stops */
export const grad3 = (a: string, b: string, c: string, k: number) => (k < 0.5 ? mixCol(a, b, k * 2) : mixCol(b, c, k * 2 - 1));

export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private rgb: number[] = [];
  private prop: number[] = [];
  private index: number[] = [];

  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, gloss = 0.35, glow: Amount = 0, sway: Amount = 0) {
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
    const base = this.pos.length / 3;
    NM.getNormalMatrix(m);
    const flip = m.determinant() < 0;
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i); N.fromBufferAttribute(n, i);
      const c = typeof paint === 'string' ? col(paint) : paint(V, N);
      const g = typeof glow === 'number' ? glow : glow(V);
      const s = typeof sway === 'number' ? sway : sway(V);
      this.rgb.push(c.r, c.g, c.b);
      this.prop.push(gloss, g, s);
      V.applyMatrix4(m); N.applyMatrix3(NM).normalize();
      this.pos.push(V.x, V.y, V.z);
      this.nor.push(N.x, N.y, N.z);
    }
    const idx = geo.getIndex();
    const count = idx ? idx.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      if (flip) this.index.push(base + a, base + c, base + b);
      else this.index.push(base + a, base + b, base + c);
    }
    return this;
  }

  get empty() { return !this.pos.length; }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute('aProp', new THREE.Float32BufferAttribute(this.prop, 3));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
/** position, rotation (xyz euler), scale */
export function at(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));
}
/** place with the local +y axis pointing along `dir` */
export function along(from: THREE.Vector3, dir: THREE.Vector3, sx = 1, sy = sx, sz = sx) {
  Q.setFromUnitVectors(P.set(0, 1, 0), V.copy(dir).normalize());
  return new THREE.Matrix4().compose(from.clone(), Q.clone(), new THREE.Vector3(sx, sy, sz));
}

const balls = new Map<string, THREE.SphereGeometry>();
export function ball(wide = 20, high = 14) {
  const k = `${wide}:${high}`;
  let g = balls.get(k);
  if (!g) { g = new THREE.SphereGeometry(1, wide, high); balls.set(k, g); }
  return g;
}

/** a tube along points with its own radius along the way, rounded at the end */
export function tube(points: THREE.Vector3[], radius: (t: number) => number, segs = 18, round = 9) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    const r = radius(t);
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      nor.push(n.x, n.y, n.z);
      uv.push(t, j / round);
    }
  }
  const w = round + 1;
  for (let i = 0; i < segs; i++) for (let j = 0; j < round; j++) {
    const a = i * w + j, b = a + w;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  // caps
  for (const end of [0, segs]) {
    curve.getPointAt(end / segs, p);
    const t = curve.getTangentAt(end / segs).multiplyScalar(end ? 1 : -1);
    const tip = pos.length / 3, r = radius(end / segs);
    pos.push(p.x + t.x * r * 0.8, p.y + t.y * r * 0.8, p.z + t.z * r * 0.8);
    nor.push(t.x, t.y, t.z); uv.push(end / segs, 0);
    for (let j = 0; j < round; j++) {
      const a = end * w + j;
      if (end) idx.push(a, a + 1, tip); else idx.push(a + 1, a, tip);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** a faceted, lumpy stone */
export function rockGeo(seed: number, detail = 2, rough = 0.34) {
  const g = new THREE.IcosahedronGeometry(1, detail * 2 + 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    V.fromBufferAttribute(p, i);
    const k = 1 + (noise3(V.x * 1.7 + seed, V.y * 1.7, V.z * 1.7 - seed) - 0.5) * rough * 2.2 + (noise3(V.x * 4 - seed, V.y * 4, V.z * 4) - 0.5) * rough * 0.6;
    V.multiplyScalar(k);
    if (V.y < -0.35) V.y = -0.35 + (V.y + 0.35) * 0.3;
    p.setXYZ(i, V.x, V.y, V.z);
  }
  // weld the corners so the stone is rounded instead of faceted
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const welded = mergeVertices(g, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** a domed shell: part of a sphere from the top down to `angle` */
export function cap(angle: number, wide = 22, high = 8) {
  return new THREE.SphereGeometry(1, wide, high, 0, Math.PI * 2, 0, angle);
}

export const cone = new THREE.ConeGeometry(1, 1, 10, 3);
cone.translate(0, 0.5, 0);
export const torus = new THREE.TorusGeometry(1, 0.28, 8, 20);
