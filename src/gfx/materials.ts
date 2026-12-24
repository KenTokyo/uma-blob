/** The one lit material (vertex colours, gloss, glow, sway) and the thin coloured outline of the creatures. */
import * as THREE from 'three';
import { LIGHT_GLSL, SHARED } from './shared.ts';

export interface LitUniforms {
  uFlash: { value: THREE.Vector4 };
  uSway: { value: number };
  uGlow: { value: number };
  uTint: { value: THREE.Vector3 };
  uAlpha: { value: number };
}

const VS = /* glsl */ `
attribute vec3 color;
attribute vec3 aProp;
uniform float uTime;
uniform float uSway;
varying vec3 vColor, vN, vW, vProp;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 w = modelMatrix * p;
  float s = aProp.z * uSway;
  w.x += s * (sin(uTime * 1.5 + w.x * 0.9 + w.z * 0.7) * 0.11 + sin(uTime * 3.1 + w.z * 1.9) * 0.025);
  w.z += s * cos(uTime * 1.2 + w.x * 0.6 - w.z * 0.8) * 0.08;
  w.y += s * sin(uTime * 1.9 + w.x + w.z) * 0.03;
  vColor = color; vProp = aProp; vW = w.xyz;
  vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FS = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec4 uFlash;
uniform float uGlow, uAlpha;
uniform vec3 uTint;
varying vec3 vColor, vN, vW, vProp;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float ao = mix(0.62, 1.0, smoothstep(-0.15, 0.85, vW.y));
  vec3 albedo = vColor * uTint;
  vec3 c = shade(albedo, N, V, vProp.x, ao);
  float pulse = 0.82 + 0.18 * sin(uTime * 2.4 + vW.x * 1.7 + vW.z * 1.3);
  // Fassung 63: klar gezeichnete Kreaturen – etwas mehr Farbe/Kontrast und eine feine warme Tintenkante innen am Umriss
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(lum), c, 1.12);
  c = clamp((c - 0.5) * 1.08 + 0.5, 0.0, 4.0);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(1.0 - nv, 2.6);
  float inkK = smoothstep(0.35, 2.4, rim) * 0.62 * (1.0 - 0.75 * clamp(vProp.y, 0.0, 1.0)) * ao;
  c = mix(c, c * vec3(0.34, 0.22, 0.16) + vec3(0.012, 0.006, 0.003), inkK);
  c = mix(c, albedo * (0.92 + 0.4 * pulse * uGlow) + pow(max(dot(N, V), 0.0), 4.0) * 0.1, clamp(vProp.y, 0.0, 1.0));
  c = mix(c, uFlash.rgb, uFlash.a);
  gl_FragColor = vec4(c, uAlpha);
}
`;

export function litMaterial(opts: { double?: boolean; transparent?: boolean } = {}) {
  const uniforms = {
    ...SHARED,
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uSway: { value: 1 },
    uGlow: { value: 1 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uAlpha: { value: 1 },
  };
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, side: opts.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!opts.transparent });
  return m as THREE.ShaderMaterial & { uniforms: typeof uniforms };
}

export type Lit = ReturnType<typeof litMaterial>;

/** Gespräch 11, the painted look: a dark line is drawn in warm brown ink (it keeps a quarter of its own hue and its darkness);
 * light lines (ghost, glass) stay as they are */
export function inkColour(colour: THREE.ColorRepresentation) {
  const c = new THREE.Color(colour);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.l > 0.3) return c;
  // Fassung 63: tiefere, klarere Zeichenlinie statt heller Brauntöne
  const brown = new THREE.Color().setHSL(0.06, 0.55, Math.max(0.045, Math.min(0.13, hsl.l * 0.85)));
  return brown.lerp(c, 0.3);
}

export function outlineMaterial(width: number, colour: THREE.ColorRepresentation = '#3a2214') {
  return new THREE.ShaderMaterial({
    uniforms: { uW: { value: width }, uC: { value: inkColour(colour) }, uAlpha: { value: 1 } },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      uniform float uW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        w.xyz += n * uW;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uC; uniform float uAlpha;
      void main() { gl_FragColor = vec4(uC, uAlpha); }`,
  });
}
