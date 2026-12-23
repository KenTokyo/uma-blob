/** The shaders of the lobby planets: one surface shader with five faces (moss with a glowing pond, ice, lava, crystal, gas giant) plus the
 * moon face, and the cloud shell, the halo with its dark outline, and the ring.
 *
 * They are written like the shaders of the world (src/gfx/materials.ts): the same key light, the same soft `shade()`, the same violet air in
 * the shadows, so a planet looks like it belongs to the game. Everything is made of formulas – no texture, nothing to load.
 *
 * Plain GLSL ES 3.00 in the dress three.js gives a ShaderMaterial; tools/planeten-check.mts runs every program through the Khronos
 * validator (`glslangValidator`) when it is installed, so a typo is found here and not on the phone. The same sources are what
 * tools/vorschau-planet.mts draws the preview pictures with.
 *
 * Rules these sources keep (so they run alike on every graphics chip): no int→float mixing, no `pow` of a number that can be negative,
 * no names the newer GLSL versions reserve, loops only with fixed bounds, no textures, no `out` parameters (a face writes into the globals). */
import { LIGHT_GLSL } from './shared.ts';

/** which face of the surface shader a body wears: the number goes into `#define KIND` */
export const KIND_ID = { moos: 0, eis: 1, lava: 2, kristall: 3, gas: 4, fels: 5 } as const;
export type KindName = keyof typeof KIND_ID;

export const NOISE3_GLSL = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash13(i);
  float b = hash13(i + vec3(1.0, 0.0, 0.0));
  float c = hash13(i + vec3(0.0, 1.0, 0.0));
  float d = hash13(i + vec3(1.0, 1.0, 0.0));
  float e = hash13(i + vec3(0.0, 0.0, 1.0));
  float g = hash13(i + vec3(1.0, 0.0, 1.0));
  float h = hash13(i + vec3(0.0, 1.0, 1.0));
  float k = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  return vnoise3(p) * 0.5 + vnoise3(p * 2.03 + 11.7) * 0.27 + vnoise3(p * 4.11 - 5.3) * 0.15 + vnoise3(p * 8.3 + 2.9) * 0.08;
}
float ridge(float n) { return 1.0 - abs(2.0 * n - 1.0); }
`;

/** the colours every body ends with: a locked planet fades to a cold grey, bright light rolls off softly like in the picture of the world */
export const TONE_GLSL = /* glsl */ `
vec3 lockTone(vec3 c, float k) {
  float g = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 grey = vec3(g) * vec3(0.8, 0.83, 1.0) * 0.64 + vec3(0.025, 0.02, 0.05);
  return mix(c, grey, k * 0.93);
}
vec3 rolloff(vec3 c) {
  return min(c, vec3(0.82)) + 0.18 * (1.0 - exp(-max(c - 0.82, vec3(0.0)) / 0.3));
}
`;

/** the vertex shader of every body that is a ball or a ring: object position goes on as it is (the pattern turns with the body) */
export const BODY_VS = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vW;
void main() {
  vP = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** Uniforms of the surface shader:
 *   uT0..uT5   the six colours of the surface (see PlanetWorld.tones)
 *   uV0..uV2   moss: pond direction, shallow water, deep water · ice: glow of the cracks · gas giant: storm direction and its two tangents
 *   uAir/uAirK the light round the planet, uLock 0 open … 1 locked, uSeed moves the pattern
 *   uCenter/uRadius/uRingN/uRingR  where the planet stands in the scene and where its ring lies (for the ring's shadow; uRingR.y = 0: no ring) */
export const SURFACE_FS = /* glsl */ `
${LIGHT_GLSL}
${NOISE3_GLSL}
${TONE_GLSL}
uniform vec3 uT0, uT1, uT2, uT3, uT4, uT5;
uniform vec3 uV0, uV1, uV2;
uniform vec3 uAir;
uniform float uAirK, uLock, uSeed, uRadius;
uniform vec3 uCenter, uRingN;
uniform vec2 uRingR;
varying vec3 vP;
varying vec3 vN;
varying vec3 vW;

// what a face writes besides its colour: light of its own, how glossy, and a tilt of the facet it lies on
vec3 gEmis;
float gGloss;
vec3 gNudge;

// nearest and second nearest point of a jittered grid in 3D: x = distance to the nearest, y = to the second, z = a number for the nearest cell
vec3 cells3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float a = 8.0;
  float b = 8.0;
  float id = 0.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 r = g + hash33(i + g) * 0.9 + 0.05 - f;
        float d = dot(r, r);
        if (d < a) { b = a; a = d; id = hash13(i + g + 17.3); }
        else if (d < b) { b = d; }
      }
    }
  }
  return vec3(sqrt(a), sqrt(b), id);
}

// round bowls with a bright rim, one at most per cell and always inside its own cell (so one look-up finds it)
vec3 craters(vec3 p, float scale, float seed, vec3 base, vec3 bowlCol, vec3 rimCol, float density) {
  vec3 g = p * scale + seed;
  vec3 gi = floor(g);
  vec3 gf = fract(g);
  vec3 h = hash33(gi);
  vec3 ctr = 0.3 + 0.4 * h;
  float rad = 0.12 + 0.12 * fract(h.x * 7.31 + h.y * 3.17);
  float on = step(1.0 - density, fract(h.z * 5.7 + h.x * 2.3));
  float d = length(gf - ctr) / rad;
  float bowl = (1.0 - smoothstep(0.7, 0.95, d)) * on;
  float rim = smoothstep(0.78, 0.98, d) * (1.0 - smoothstep(0.98, 1.18, d)) * on;
  vec3 c = mix(base, bowlCol, bowl);
  return mix(c, rimCol, rim * 0.8);
}

#if KIND == 0
// ---- moss: green country, violet craters, glowing specks and the glowing pond
vec3 surface(vec3 p) {
  vec3 q = p * 2.3 + vec3(uSeed, uSeed * 0.61, -uSeed * 0.37);
  vec3 w = vec3(fbm3(q * 0.8 + 3.1), fbm3(q * 0.8 + 7.7), fbm3(q * 0.8 - 5.3)) - 0.5;
  float h = fbm3(q + w * 1.3);
  vec3 c = mix(uT0, uT1, smoothstep(0.32, 0.50, h));
  c = mix(c, uT2, smoothstep(0.48, 0.64, h));
  c = mix(c, uT3, smoothstep(0.68, 0.84, h) * 0.8);
  c *= 0.9 + 0.2 * vnoise3(p * 24.0 + uSeed);
  c = craters(p, 1.45, uSeed, c, uT4, uT5, 0.5);
  c = craters(p, 3.3, uSeed + 5.0, c, uT4, uT5, 0.62);
  // the pond: a soft oval round uV0 (like the pond of the world: lime algae on the shore, glassy teal water that shines from within)
  float ca = acos(clamp(dot(p, uV0), -1.0, 1.0));
  float wob = (vnoise3(p * 2.2 + 4.0) - 0.5) * 0.17 + (vnoise3(p * 6.0 + 9.0) - 0.5) * 0.035;
  float s = ca + wob;
  float pr = 0.36;
  float inside = 1.0 - smoothstep(pr - 0.025, pr, s);
  float depth = clamp(1.0 - s / pr, 0.0, 1.0);
  float da = (s - pr - 0.04) / 0.05;
  float algae = exp(-da * da);
  c = mix(c, vec3(0.42, 0.62, 0.16), algae * 0.65);
  c *= 1.0 - (1.0 - smoothstep(pr, pr + 0.2, s)) * (1.0 - inside) * 0.2;
  vec3 water = mix(uV1, uV2, smoothstep(0.05, 0.75, depth));
  float cau = pow(1.0 - abs(2.0 * vnoise3(p * 11.0 + vec3(0.0, uTime * 0.3, uTime * 0.18)) - 1.0), 4.0);
  water += vec3(0.5, 1.0, 0.9) * cau * 0.16 * (1.0 - depth * 0.4);
  float foam = smoothstep(pr - 0.06, pr - 0.012, s) * inside;
  water = mix(water, vec3(0.86, 1.0, 0.96), foam * 0.4);
  c = mix(c, water * 0.8, inside);
  gEmis += water * inside * (0.28 + 0.2 * depth + 0.2 * cau);
  // glowing specks of moss, cyan and pink, that twinkle
  vec3 g = p * 30.0 + 3.7;
  vec3 gh = hash33(floor(g));
  vec3 gp = fract(g) - 0.5 - (gh - 0.5) * 0.5;
  float spk = step(0.93, gh.z) * (1.0 - smoothstep(0.06, 0.2, length(gp))) * (1.0 - inside);
  float tw = 0.65 + 0.35 * sin(uTime * 2.1 + gh.x * 40.0);
  vec3 sc = mix(vec3(0.42, 1.0, 0.86), vec3(1.0, 0.55, 0.86), step(0.5, gh.y));
  c = mix(c, sc, spk * 0.5);
  gEmis += sc * spk * tw * 0.85;
  gGloss = 0.22 + 0.7 * inside;
  return c;
}
#elif KIND == 1
// ---- ice: glassy frozen seas, cracked plates, snow at the poles and ribbons of northern light
vec3 surface(vec3 p) {
  vec3 q = p * 2.0 + vec3(uSeed, -uSeed * 0.4, uSeed * 0.8);
  vec3 w = vec3(fbm3(q + 4.3), fbm3(q + 9.1), fbm3(q - 2.2)) - 0.5;
  float h = fbm3(q + w * 1.1);
  vec3 c = mix(uT1, uT2, smoothstep(0.44, 0.64, h));
  c = mix(uT0, c, smoothstep(0.30, 0.46, h));
  float sea = 1.0 - smoothstep(0.40, 0.50, h);
  gGloss = mix(0.45, 0.95, sea);
  float cr = ridge(fbm3(p * 3.6 + 2.0 + uSeed));
  float crack = smoothstep(0.90, 0.985, cr);
  crack = max(crack, smoothstep(0.93, 0.995, ridge(vnoise3(p * 9.0 + uSeed * 2.0))) * 0.6);
  c = mix(c, uV0, crack * 0.8);
  gEmis += uV0 * crack * 0.22;
  float lat = abs(p.y);
  float cap = smoothstep(0.58, 0.8, lat + (h - 0.5) * 0.4);
  c = mix(c, uT3, cap);
  gGloss = mix(gGloss, 0.2, cap);
  // tiny glints that come and go
  vec3 gl = floor(p * 60.0);
  float glint = step(0.985, hash13(gl + floor(uTime * 2.5))) * (1.0 - cap * 0.6);
  gEmis += vec3(0.9, 1.0, 1.0) * glint * 0.6;
  // northern light: a wavy ribbon near each pole
  float dl = (lat - 0.74 + (fbm3(p * 3.0 + vec3(0.0, uTime * 0.05, 0.0)) - 0.5) * 0.18) / 0.07;
  float band = exp(-dl * dl);
  float flow = 0.5 + 0.5 * sin(atan(p.z, p.x) * 6.0 + uTime * 0.7 + fbm3(p * 4.0) * 5.0);
  vec3 aur = mix(uT4, uT5, smoothstep(0.3, 0.9, fbm3(p * 2.0 + 3.3)));
  gEmis += aur * band * (0.35 + 0.5 * flow) * 0.55;
  return c;
}
#elif KIND == 2
// ---- lava: dark plates of crust with wide glowing cracks that breathe
vec3 surface(vec3 p) {
  vec3 q = p * 2.6 + uSeed;
  vec3 warp = vec3(vnoise3(q * 1.3 + 1.7), vnoise3(q * 1.3 + 8.1), vnoise3(q * 1.3 - 4.9)) - 0.5;
  vec3 cl = cells3(q + warp * 0.55);
  float edge = cl.y - cl.x;
  float crack = 1.0 - smoothstep(0.0, 0.22, edge);
  float hot = fbm3(p * 3.0 + vec3(0.0, 0.0, uTime * 0.04));
  vec3 crust = mix(uT0, uT1, fract(cl.z * 7.1));
  crust = mix(crust, uT2, smoothstep(0.15, 0.7, cl.x) * 0.55);
  float pulse = 0.82 + 0.18 * sin(uTime * 1.6 + cl.z * 20.0 + hot * 6.0);
  float spot = smoothstep(0.62, 0.86, fbm3(p * 1.7 + 6.0 + uSeed)) * 0.55;
  float heat = clamp((crack * (0.65 + 0.7 * hot) + spot) * pulse, 0.0, 1.0);
  vec3 lava = mix(uT3, uT4, smoothstep(0.2, 0.7, heat));
  lava = mix(lava, uT5, smoothstep(0.65, 1.0, heat));
  vec3 c = mix(crust, lava, smoothstep(0.08, 0.5, heat));
  gEmis += lava * smoothstep(0.1, 0.9, heat) * 0.95;
  gGloss = mix(0.12, 0.6, heat);
  return c;
}
#elif KIND == 3
// ---- crystal: a ball of cut gems, every facet its own colour, tilt and glow, with bright edges and sparkles
vec3 surface(vec3 p) {
  vec3 q = p * 3.4 + uSeed;
  vec3 cl = cells3(q);
  float edge = cl.y - cl.x;
  float k = fract(cl.z * 5.37);
  vec3 c = mix(uT0, uT1, step(0.25, k));
  c = mix(c, uT2, step(0.5, k));
  c = mix(c, uT3, step(0.75, k));
  c = mix(c, c * 1.15 + 0.06, smoothstep(0.5, 0.0, cl.x));
  float core = 1.0 - smoothstep(0.0, 0.5, cl.x);
  float breath = 0.7 + 0.3 * sin(uTime * 1.2 + cl.z * 30.0);
  gEmis += c * core * breath * 0.55;
  float e2 = 1.0 - smoothstep(0.05, 0.13, edge);
  float e1 = 1.0 - smoothstep(0.0, 0.05, edge);
  c = mix(c, uT5, e2 * 0.55);
  c = mix(c, uT4, e1 * 0.9);
  gEmis += uT4 * e1 * 0.5;
  gNudge = (hash33(vec3(cl.z * 91.7, cl.z * 13.1, cl.z * 7.3)) - 0.5) * 1.2;
  float sparkle = step(0.985, hash13(floor(p * 55.0) + floor(uTime * 3.0)));
  gEmis += vec3(1.0) * sparkle * 0.7;
  gGloss = 0.9;
  return c;
}
#elif KIND == 4
// ---- gas giant: wavy bands of cream, orange, rose and teal, and a great swirling storm with flickers of lightning
vec3 surface(vec3 p) {
  float lat = p.y;
  float wob = (fbm3(vec3(p.x * 2.2 + uTime * 0.03, lat * 7.0, p.z * 2.2) + uSeed) - 0.5) * 0.3;
  float y = lat + wob * (1.0 - lat * lat * 0.6);
  float b = sin(y * 15.0 + 0.8) * 0.5 + sin(y * 31.0 + 2.1) * 0.25 + (vnoise3(vec3(0.0, y * 9.0, uSeed)) - 0.5) * 0.9;
  vec3 c = mix(uT1, uT2, smoothstep(-0.7, -0.1, b));
  c = mix(c, uT3, smoothstep(-0.1, 0.35, b));
  c = mix(c, uT4, smoothstep(0.35, 0.8, b));
  c = mix(c, uT0, smoothstep(0.85, 1.2, b) * 0.9);
  c *= 0.93 + 0.14 * vnoise3(vec3(p.x * 3.0, y * 40.0, p.z * 3.0));
  float near = dot(p, uV0);
  float sx = dot(p, uV1) * 0.62;
  float sz = dot(p, uV2) * 1.2;
  float rr = sqrt(sx * sx + sz * sz);
  float ang = atan(sz, sx);
  float spiral = sin(ang * 2.0 - rr * 17.0 + uTime * 0.35 + fbm3(p * 4.0) * 2.5) * 0.5 + 0.5;
  float mask = (1.0 - smoothstep(0.32, 0.5, rr)) * smoothstep(0.2, 0.5, near);
  vec3 sc = mix(uT0, uT5, smoothstep(0.2, 0.8, spiral));
  sc = mix(sc, uT1, (1.0 - smoothstep(0.03, 0.2, rr)) * 0.85);
  float shell = smoothstep(0.34, 0.42, rr) * (1.0 - smoothstep(0.42, 0.52, rr)) * smoothstep(0.2, 0.5, near);
  c = mix(c, uT0, shell * 0.45);
  c = mix(c, sc, mask * 0.95);
  // now and then the whole storm flashes with lightning
  float strike = step(0.94, hash13(vec3(floor(uTime * 3.0), 1.7, 4.2)));
  gEmis += vec3(0.75, 0.85, 1.0) * strike * mask * (1.0 - smoothstep(0.0, 0.4, rr)) * 0.7;
  gGloss = 0.35;
  return c;
}
#else
// ---- a small moon: round, pale, with craters (uT0 body, uT1 shade, uT2 rim)
vec3 surface(vec3 p) {
  vec3 c = uT0 * (0.86 + 0.28 * fbm3(p * 4.0 + uSeed));
  c = craters(p, 2.1, uSeed, c, uT1, uT2, 0.6);
  c = craters(p, 4.6, uSeed + 3.0, c, uT1, uT2, 0.55);
  gGloss = 0.3;
  return c;
}
#endif

void main() {
  gEmis = vec3(0.0);
  gGloss = 0.3;
  gNudge = vec3(0.0);
  vec3 p = normalize(vP);
  vec3 albedo = surface(p);
  vec3 N = normalize(normalize(vN) + gNudge);
  vec3 V = normalize(cameraPosition - vW);
  vec3 c = shade(albedo, N, V, gGloss, 1.0);
  // the shadow of the ring falls on the lit side of the planet
  if (uRingR.y > 0.0) {
    float dn = dot(uLight, uRingN);
    if (abs(dn) > 0.02) {
      float t = dot(uCenter - vW, uRingN) / dn;
      if (t > 0.0) {
        float rr = length(vW + uLight * t - uCenter) / uRadius;
        float band = smoothstep(uRingR.x - 0.02, uRingR.x + 0.03, rr) * (1.0 - smoothstep(uRingR.y - 0.03, uRingR.y + 0.02, rr));
        float lit = clamp(dot(N, uLight) + 0.2, 0.0, 1.0);
        c *= 1.0 - band * 0.55 * lit;
      }
    }
  }
  c += gEmis * (1.0 - uLock * 0.75);
  // the atmosphere: a rim of light that is strongest on the lit side
  float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
  float day = clamp(dot(N, uLight) * 0.7 + 0.45, 0.0, 1.0);
  c += uAir * fr * uAirK * (0.35 + 0.65 * day) * (1.0 - uLock * 0.6);
  c = rolloff(lockTone(c, uLock));
  gl_FragColor = vec4(c, 1.0);
}
`;

/** a shell of clouds over a planet: soft white (or ash) patches that the planet's light shades */
export const CLOUD_FS = /* glsl */ `
${LIGHT_GLSL}
${NOISE3_GLSL}
${TONE_GLSL}
uniform vec3 uCloud;
uniform float uCover, uAlpha, uSeed, uLock;
varying vec3 vP;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 p = normalize(vP);
  float d = fbm3(p * 3.2 + uSeed) * 0.8 + vnoise3(p * 7.5 + uSeed * 1.7) * 0.2;
  float a = smoothstep(1.0 - uCover, 1.0 - uCover + 0.16, d) * uAlpha;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 c = shade(uCloud, N, V, 0.0, 1.0);
  c = rolloff(lockTone(c, uLock));
  gl_FragColor = vec4(c, a * (1.0 - uLock * 0.35));
}
`;

/** a flat square that always faces the player, behind its body: the dark outline round the ball (like the thin outline of the creatures)
 * and the glow of the air outside it. The quad runs from -uExtent to +uExtent planet radii. */
export const HALO_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const HALO_FS = /* glsl */ `
uniform vec3 uGlow;
uniform float uExtent, uPower, uOutline, uLock;
varying vec2 vUv;
void main() {
  float d = length(vUv) * uExtent;
  float aa = max(fwidth(d), 0.0001) * 1.2;
  float body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float line = (1.0 - smoothstep(1.0 + uOutline - aa, 1.0 + uOutline + aa, d)) * (1.0 - body);
  float x = max(d - 1.0, 0.0);
  // a bright edge and a soft tail that is gone at 0.62 radii: the picture's edge never cuts the glow
  float glow = (exp(-x * 9.0) * 0.8 + exp(-x * 3.6) * 0.26) * (1.0 - smoothstep(0.3, 0.62, x)) * uPower * (1.0 - uLock * 0.7);
  float a = max(clamp(glow, 0.0, 1.0) * (1.0 - body), line);
  vec3 c = mix(uGlow, vec3(0.168, 0.059, 0.208), line);
  gl_FragColor = vec4(c, a * step(0.0001, a));
}
`;

/** the ring: bands that fade in and out, a gap, a dark outline at both edges, the planet's shadow across it */
export const RING_FS = /* glsl */ `
${LIGHT_GLSL}
${NOISE3_GLSL}
${TONE_GLSL}
uniform vec3 uRingA, uRingB, uCenter;
uniform vec2 uRingR;
uniform float uRadius, uSeed, uLock;
varying vec3 vP;
varying vec3 vN;
varying vec3 vW;
void main() {
  float r = length(vP.xy);
  float u = clamp((r - uRingR.x) / (uRingR.y - uRingR.x), 0.0, 1.0);
  float bands = 0.55 + 0.45 * sin(u * 40.0 + vnoise3(vec3(u * 14.0, uSeed, 1.0)) * 5.0);
  float fine = vnoise3(vec3(u * 90.0, uSeed, 3.0));
  float gap = smoothstep(0.52, 0.56, u) * (1.0 - smoothstep(0.6, 0.64, u));
  float edge = min(u, 1.0 - u);
  float alpha = (0.5 + 0.22 * bands + 0.15 * fine) * (1.0 - gap * 0.85) * smoothstep(0.0, 0.03, edge);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  vec3 c = shade(mix(uRingA, uRingB, u) * (0.8 + 0.3 * bands), N, V, 0.2, 1.0);
  // the planet's shadow: the ray to the light passes through the ball
  float t = dot(uCenter - vW, uLight);
  float dd = length(vW + uLight * t - uCenter);
  float shadow = step(0.0, t) * (1.0 - smoothstep(uRadius * 0.96, uRadius * 1.05, dd));
  c *= 1.0 - shadow * 0.7;
  c = mix(c, vec3(0.168, 0.059, 0.208), (1.0 - smoothstep(0.0, 0.05, edge)) * 0.8);
  gl_FragColor = vec4(rolloff(lockTone(c, uLock)), clamp(alpha, 0.0, 1.0));
}
`;
