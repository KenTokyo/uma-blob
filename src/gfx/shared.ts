/** Uniforms and GLSL every material of the world shares: one clock, one key light, one palette. */
import * as THREE from 'three';

THREE.ColorManagement.enabled = false;

export const LIGHT = new THREE.Vector3(-0.5, 0.8, 0.44).normalize();

export const SHARED = {
  uTime: { value: 0 },
  uLight: { value: LIGHT },
};

export const LIGHT_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uLight;
// Gespräch 11, the painted look: warm soft daylight, light laid on in three gentle steps (like washes of paint, soft edges between them),
// a warm earthy bounce from below and a pale sky from above (no violet), a painted highlight, a warm rim and a soft brown edge at the silhouette
vec3 shade(vec3 albedo, vec3 N, vec3 V, float gloss, float ao) {
  float d = clamp((dot(N, uLight) + 0.42) / 1.42, 0.0, 1.0);
  float b = d * 3.0, bf = fract(b);
  float band = (b - bf + smoothstep(0.3, 0.7, bf)) / 3.0;
  d = mix(d * d * (3.0 - 2.0 * d), band, 0.55);
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(vec3(0.50, 0.38, 0.30), vec3(0.56, 0.66, 0.82), up);
  vec3 c = albedo * (amb * 0.76 * ao + vec3(1.18, 1.0, 0.78) * d * 0.76);
  vec3 H = normalize(uLight + V);
  float nh = max(dot(N, H), 0.0);
  float sp = pow(nh, mix(12.0, 110.0, gloss));
  sp = mix(sp, smoothstep(0.3, 0.62, sp), 0.6);
  c += vec3(1.0, 0.96, 0.86) * (sp * gloss * 0.85);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float fr = pow(1.0 - nv, 3.0);
  c += fr * mix(vec3(0.78, 0.50, 0.32), vec3(0.88, 0.9, 0.9), up) * (0.2 + gloss * 0.32) * ao;
  c *= 1.0 - smoothstep(0.78, 0.97, 1.0 - nv) * 0.3 * vec3(0.8, 0.9, 1.0);
  return c;
}
`;

export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.13 + 7.7) * 0.29 + vnoise(p * 4.37 - 3.1) * 0.16; }
`;
