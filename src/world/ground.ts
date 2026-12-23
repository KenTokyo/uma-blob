/** The violet alien ground: painted once into a big texture, then lit cheaply with relief, soft shadows and light pools. */
import * as THREE from 'three';
import { quadCamera, quadScene } from '../gfx/shadow.ts';
import { NOISE_GLSL, SHARED } from '../gfx/shared.ts';
import { groundHeight, HALF_X, HALF_Z, METEORS, POND } from '../game/layout.ts';

export const GROUND = { x: -HALF_X - 9, z: -HALF_Z - 11, w: (HALF_X + 9) * 2, d: (HALF_Z + 11) * 2 };

const BAKE_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BAKE_FS = /* glsl */ `
precision highp float;
${NOISE_GLSL}
uniform vec4 uRect;
uniform vec3 uMeteor[3];
varying vec2 vUv;
// returns distance to nearest cell point, distance to the border, and the cell's own number
vec3 cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = 8.0, b = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 r = g + hash22(i + g) * 0.86 + 0.07 - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; id = hash21(i + g + 17.3); } else if (d < b) b = d;
  }
  return vec3(sqrt(a), sqrt(b) - sqrt(a), id);
}
float pondRadius(float a) { return ${POND.r.toFixed(2)} * (1.0 + 0.14 * sin(a * 2.0 + 0.6) + 0.08 * sin(a * 5.0 + 2.0) - 0.04 * sin(a * 3.0)); }
void main() {
  vec2 w = uRect.xy + vUv * uRect.zw;
  vec2 warp = vec2(fbm(w * 0.55), fbm(w * 0.55 + 9.1)) - 0.5;
  float big = fbm(w * 0.16 + warp * 0.7);
  float mid = fbm(w * 0.7 + 3.0);
  vec3 col = mix(vec3(0.350, 0.255, 0.395), vec3(0.480, 0.355, 0.490), smoothstep(0.28, 0.72, big));
  col = mix(col, vec3(0.565, 0.410, 0.505), smoothstep(0.55, 0.85, mid) * 0.5);
  col = mix(col, vec3(0.265, 0.215, 0.390), smoothstep(0.60, 0.86, fbm(w * 0.32 - 21.0)) * 0.65);
  float h = 0.5 + (big - 0.5) * 0.25 + (mid - 0.5) * 0.12;
  // dried plates with soft edged cracks
  vec3 plate = cells(w * 0.62 + warp * 0.9);
  float crackZone = smoothstep(0.55, 0.8, fbm(w * 0.23 + 41.0));
  float crack = (1.0 - smoothstep(0.008, 0.042, plate.y)) * crackZone;
  col = mix(col, vec3(0.215, 0.140, 0.285), crack * 0.45);
  col += vec3(0.07, 0.05, 0.06) * smoothstep(0.045, 0.08, plate.y) * (1.0 - smoothstep(0.08, 0.16, plate.y)) * crackZone;
  h -= crack * 0.17;
  col *= 0.95 + plate.z * 0.1;
  // pebbles: some small cells carry a rounded stone with a lit top and a shaded foot
  vec3 peb = cells(w * 2.15 + warp * 0.3);
  float keep = step(0.935, peb.z);
  float rad = 0.2 + fract(peb.z * 37.0) * 0.16;
  float stone = keep * (1.0 - smoothstep(rad - 0.05, rad, peb.x));
  float dome = sqrt(max(0.0, 1.0 - pow(peb.x / rad, 2.0))) * stone;
  vec3 sc = mix(vec3(0.34, 0.23, 0.43), vec3(0.66, 0.50, 0.66), fract(peb.z * 11.0));
  float foot = keep * (1.0 - smoothstep(rad, rad + 0.16, peb.x)) * (1.0 - stone);
  col *= 1.0 - foot * 0.28;
  col = mix(col, sc * (0.82 + dome * 0.34), stone);
  h += dome * 0.2;
  // pores and grit
  vec3 pore = cells(w * 4.6);
  float p = step(0.76, pore.z) * (1.0 - smoothstep(0.09, 0.2, pore.x));
  col *= 1.0 - p * 0.08;
  h -= p * 0.08;
  float grit = vnoise(w * 11.0);
  col *= 0.93 + grit * 0.14;
  h += (grit - 0.5) * 0.05;
  // sparse glowing specks of alien moss
  vec3 sp = cells(w * 3.1 + 5.0);
  float patchy = smoothstep(0.62, 0.8, fbm(w * 0.42 + 77.0));
  float speck = patchy * step(0.55, sp.z) * (1.0 - smoothstep(0.05, 0.14, sp.x));
  col = mix(col, mix(vec3(0.40, 0.95, 0.88), vec3(1.0, 0.55, 0.86), step(0.82, sp.z)), speck * 0.9);
  col = mix(col, col * vec3(0.86, 1.08, 0.82), patchy * 0.45);
  // the pond: wet shore, lime algae, deep teal bed
  vec2 d = w - vec2(${POND.x.toFixed(2)}, ${POND.z.toFixed(2)});
  float q = length(d) / pondRadius(atan(d.y, d.x));
  if (q < 1.6) {
    float wet = 1.0 - smoothstep(1.02, 1.42, q + (mid - 0.5) * 0.2);
    col = mix(col, col * vec3(0.55, 0.62, 0.86), wet);
    float algae = exp(-pow((q - 1.12 + (fbm(w * 2.4) - 0.5) * 0.34) / 0.085, 2.0));
    col = mix(col, mix(vec3(0.37, 0.55, 0.20), vec3(0.72, 0.83, 0.28), fbm(w * 5.0)), algae * smoothstep(0.35, 0.6, fbm(w * 1.3 + 2.0)));
    float bed = 1.0 - smoothstep(0.92, 1.05, q);
    vec3 bc = mix(vec3(0.020, 0.150, 0.245), vec3(0.100, 0.500, 0.480), smoothstep(0.35, 1.0, q));
    vec3 rock = cells(w * 1.7);
    bc = mix(bc, bc * 1.6 + vec3(0.04, 0.02, 0.06), (1.0 - smoothstep(0.2, 0.34, rock.x)) * step(0.6, rock.z));
    col = mix(col, bc, bed);
  }
  // meteor craters: scorched, with thrown dust
  for (int i = 0; i < 3; i++) {
    vec2 m = w - uMeteor[i].xz;
    float r = length(m), a = atan(m.y, m.x);
    float rays = smoothstep(0.45, 0.75, vnoise(vec2(a * 7.0, float(i) * 9.0))) * (1.0 - smoothstep(1.1, 3.0, r)) * smoothstep(0.8, 1.4, r);
    col = mix(col, vec3(0.70, 0.50, 0.64), rays * 0.35);
    float burn = 1.0 - smoothstep(0.6, 1.5, r + (mid - 0.5) * 0.7);
    col = mix(col, vec3(0.17, 0.09, 0.20), burn * 0.82);
  }
  // beyond the level the ground sinks into night
  float outside = max(abs(w.x) - ${(HALF_X - 0.4).toFixed(2)}, abs(w.y) - ${(HALF_Z - 0.4).toFixed(2)});
  col = mix(col, col * vec3(0.46, 0.38, 0.66), smoothstep(-0.6, 3.5, outside));
  gl_FragColor = vec4(col, clamp(h, 0.0, 1.0));
}`;

const VS = /* glsl */ `
varying vec3 vW, vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uLight;
uniform sampler2D uMap, uShadowS, uShadowD;
uniform vec4 uRect, uRectS, uRectD;
varying vec3 vW, vN;
float sh(sampler2D t, vec4 r) {
  vec2 uv = (vW.xz - r.xy) / r.zw;
  uv.y = 1.0 - uv.y;
  vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture2D(t, uv).r * e.x * e.y;
}
void main() {
  vec2 uv = (vW.xz - uRect.xy) / uRect.zw;
  vec4 a = texture2D(uMap, uv);
  float hx = texture2D(uMap, uv + vec2(1.6 / 2048.0, 0.0)).a - a.a;
  float hz = texture2D(uMap, uv + vec2(0.0, 1.6 / 2400.0)).a - a.a;
  // a finer grain from the same picture, so the ground stays crisp up close
  float fine = texture2D(uMap, uv * 7.3).a;
  vec3 N = normalize(vN + vec3(-hx * 5.5, 0.0, -hz * 5.5));
  float s = max(sh(uShadowS, uRectS) * 0.9, sh(uShadowD, uRectD));
  float d = clamp(dot(N, uLight) * 0.86 + 0.14, 0.0, 1.0);
  vec3 albedo = a.rgb * (0.9 + fine * 0.2);
  vec3 c = albedo * (vec3(0.52, 0.45, 0.66) * (0.76 + N.y * 0.16) + vec3(1.08, 0.98, 0.9) * d * 0.7 * (1.0 - s * 0.92));
  c *= 1.0 - s * vec3(0.20, 0.30, 0.12);
  // glints of the specks breathe
  float speck = smoothstep(0.78, 0.95, max(a.g, a.r) * step(a.r * 0.9, a.g + a.b));
  c += a.rgb * speck * (0.25 + 0.25 * sin(uTime * 2.0 + vW.x * 3.0 + vW.z * 2.0));
  gl_FragColor = vec4(c, 1.0);
}`;

export function makeGround(renderer: THREE.WebGLRenderer, shadowS: THREE.Texture, rectS: THREE.Vector4, shadowD: THREE.Texture, rectD: THREE.Vector4) {
  const width = Math.min(2048, renderer.capabilities.maxTextureSize);
  const height = Math.round(width * GROUND.d / GROUND.w);
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping });
  target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const bake = new THREE.ShaderMaterial({
    uniforms: { uRect: { value: new THREE.Vector4(GROUND.x, GROUND.z, GROUND.w, GROUND.d) }, uMeteor: { value: METEORS.map((m) => new THREE.Vector3(m.x, 0, m.z)) } },
    vertexShader: BAKE_VS, fragmentShader: BAKE_FS, depthTest: false, depthWrite: false,
  });
  const q = quadScene(bake);
  renderer.setRenderTarget(target);
  renderer.render(q.scene, quadCamera);
  renderer.setRenderTarget(null);
  bake.dispose();

  const segX = Math.round(GROUND.w / 0.27), segZ = Math.round(GROUND.d / 0.27);
  const geo = new THREE.PlaneGeometry(GROUND.w, GROUND.d, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(GROUND.x + GROUND.w / 2, 0, GROUND.z + GROUND.d / 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...SHARED,
      uMap: { value: target.texture }, uShadowS: { value: shadowS }, uShadowD: { value: shadowD },
      uRect: { value: new THREE.Vector4(GROUND.x, GROUND.z, GROUND.w, GROUND.d) }, uRectS: { value: rectS }, uRectD: { value: rectD },
    },
    vertexShader: VS, fragmentShader: FS,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
