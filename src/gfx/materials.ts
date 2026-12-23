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

export function outlineMaterial(width: number, colour = '#2b0f35') {
  return new THREE.ShaderMaterial({
    uniforms: { uW: { value: width }, uC: { value: new THREE.Color(colour) }, uAlpha: { value: 1 } },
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
