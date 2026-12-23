/** The jelly shape, once as GLSL for the skin and once as TypeScript for everything that holds on to it. Keep both the same. */
import * as THREE from 'three';
import { smooth } from '../core/math.ts';

export interface Jelly {
  squash: number;
  lean: THREE.Vector2;
  stretch: THREE.Vector4;
  wob: number;
  dents: THREE.Vector4[];
}

export const jelly = (): Jelly => ({ squash: 1, lean: new THREE.Vector2(), stretch: new THREE.Vector4(0, 0, 1, 0), wob: 0.03, dents: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] });

export const DEFORM_GLSL = /* glsl */ `
uniform float uTime, uSquash, uWob;
uniform vec2 uLean;
uniform vec4 uStretch;
uniform vec4 uDent[3];
vec3 deform(vec3 n) {
  vec3 p = n;
  p.xz *= 1.0 + 0.17 * (1.0 - smoothstep(-0.8, 0.3, n.y));
  float top = max(n.y - 0.62, 0.0);
  p.y += top * top * 0.75;
  if (p.y < -0.5) p.y = -0.5 + (p.y + 0.5) * 0.35;
  float k = 1.0 + uWob * sin(n.x * 3.2 + uTime * 6.1) * sin(n.y * 2.7 - uTime * 4.7) * sin(n.z * 3.0 + uTime * 5.3) * 1.6 + 0.016 * sin(uTime * 2.3 + n.y * 3.0 + n.x * 2.0);
  p *= k;
  for (int i = 0; i < 3; i++) {
    float d = max(dot(n, uDent[i].xyz), 0.0);
    p -= uDent[i].xyz * (uDent[i].w * d * d * d * d);
  }
  float a = dot(p, uStretch.xyz);
  vec3 side = p - uStretch.xyz * a;
  p = uStretch.xyz * (a * (1.0 + uStretch.w)) + side * (1.0 - uStretch.w * 0.35);
  float s = inversesqrt(uSquash);
  p.x *= s; p.z *= s; p.y *= uSquash;
  p.y += 0.675 * uSquash;
  float h = clamp(p.y, 0.0, 2.0) * 0.6;
  p.xz += uLean * h * h;
  return p;
}`;

/** same as the GLSL, in units of the blob's radius */
export function deform(j: Jelly, time: number, nx: number, ny: number, nz: number, out: THREE.Vector3) {
  const w = 1 + 0.17 * (1 - smooth(-0.8, 0.3, ny));
  let x = nx * w, y = ny, z = nz * w;
  const top = Math.max(ny - 0.62, 0);
  y += top * top * 0.75;
  if (y < -0.5) y = -0.5 + (y + 0.5) * 0.35;
  const k = 1 + j.wob * Math.sin(nx * 3.2 + time * 6.1) * Math.sin(ny * 2.7 - time * 4.7) * Math.sin(nz * 3 + time * 5.3) * 1.6 + 0.016 * Math.sin(time * 2.3 + ny * 3 + nx * 2);
  x *= k; y *= k; z *= k;
  for (const d of j.dents) {
    const c = Math.max(nx * d.x + ny * d.y + nz * d.z, 0), amt = d.w * c * c * c * c;
    x -= d.x * amt; y -= d.y * amt; z -= d.z * amt;
  }
  const st = j.stretch, a = x * st.x + y * st.y + z * st.z, keep = 1 - st.w * 0.35;
  x = st.x * a * (1 + st.w) + (x - st.x * a) * keep;
  y = st.y * a * (1 + st.w) + (y - st.y * a) * keep;
  z = st.z * a * (1 + st.w) + (z - st.z * a) * keep;
  const s = 1 / Math.sqrt(j.squash);
  x *= s; z *= s; y *= j.squash;
  y += 0.675 * j.squash;
  const h = Math.min(Math.max(y, 0), 2) * 0.6;
  return out.set(x + j.lean.x * h * h, y, z + j.lean.y * h * h);
}
