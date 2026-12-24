/** The picture chain: the scene at full native resolution, a bloom built in small steps, a painted layer at half resolution (Gespräch 11),
 * one last pass that lays the paint, the ink lines, the paper, the warm colour and the vignette over it. */
import * as THREE from 'three';
import { quadCamera, quadScene } from './shadow.ts';
import { NOISE_GLSL, SHARED } from './shared.ts';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DOWN = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uCut; varying vec2 vUv;
// a single broken pixel must never smear into a patch
vec3 s(vec2 o) { return min(max(texture2D(uMap, vUv + o * uTexel).rgb, 0.0), 32.0); }
void main() {
  vec3 c = s(vec2(0.0)) * 0.5 + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125;
  if (uCut > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= max(l - uCut, 0.0) / max(l, 1e-3); }
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(uMap, vUv + o * uTexel).rgb; }
void main() {
  vec3 c = (s(vec2(-1.0, 0.0)) + s(vec2(1.0, 0.0)) + s(vec2(0.0, -1.0)) + s(vec2(0.0, 1.0))) * 0.125
    + (s(vec2(-0.7, -0.7)) + s(vec2(0.7, -0.7)) + s(vec2(-0.7, 0.7)) + s(vec2(0.7, 0.7))) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
/** The brush (Gespräch 11): a soft four-sector Kuwahara filter, drawn at half resolution. Each sector is four taps that land on pixel corners,
 * so the linear filter averages 2 × 2 pixels per tap (16 taps cover an 8 × 8 patch). The sector that is calmest wins smoothly: flat areas
 * become dabs of paint, edges stay crisp. The alpha keeps how strongly the inner taps disagree across the centre: where the ink goes. */
const PAINT = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uStep; varying vec2 vUv;
vec3 t(vec2 o) { return min(max(texture2D(uMap, vUv + o * uTexel * uStep).rgb, 0.0), 4.0); }
// one sector: mean colour and how much it varies
vec4 sector(vec3 a, vec2 s) {
  vec3 b = t(s * vec2(3.0, 1.0)), c = t(s * vec2(1.0, 3.0)), d = t(s * vec2(3.0, 3.0));
  vec3 m = (a + b + c + d) * 0.25;
  vec3 q = max((a * a + b * b + c * c + d * d) * 0.25 - m * m, 0.0);
  return vec4(m, q.r + q.g + q.b);
}
float weight(float v) { v += 0.002; return 1.0 / (v * v); }
void main() {
  vec3 a0 = t(vec2(1.0, 1.0)), a1 = t(vec2(-1.0, 1.0)), a2 = t(vec2(1.0, -1.0)), a3 = t(vec2(-1.0, -1.0));
  vec4 s0 = sector(a0, vec2(1.0, 1.0)), s1 = sector(a1, vec2(-1.0, 1.0)), s2 = sector(a2, vec2(1.0, -1.0)), s3 = sector(a3, vec2(-1.0, -1.0));
  float w0 = weight(s0.a), w1 = weight(s1.a), w2 = weight(s2.a), w3 = weight(s3.a);
  vec3 c = (s0.rgb * w0 + s1.rgb * w1 + s2.rgb * w2 + s3.rgb * w3) / (w0 + w1 + w2 + w3);
  // ink: the inner taps across the centre disagree, measured against the brightness so dark parts get lines too
  float e = length(a0 - a3) + length(a1 - a2);
  float lum = dot(a0 + a1 + a2 + a3, vec3(0.0748, 0.1468, 0.0285));
  gl_FragColor = vec4(c, e / (0.18 + lum));
}`;
const LAST = /* glsl */ `
uniform sampler2D uMap, uBloom, uPaint; uniform float uStrength, uTime, uDim, uHurt, uHeal, uAspect, uFlash;
// the painted look: how much paint over the sharp picture, how strong the ink lines, display pixels per CSS pixel (so the paper keeps its size),
// how much the sharpener lifts edges, and one scene pixel for the crisp edge measurements
uniform float uPaintK, uInk, uPx, uSharp; uniform vec2 uMapTexel;
// sunlight through leaves: the camera (to find the ground under each pixel), how strong the sun patches and the leaves at the corners are
uniform mat4 uInvProj, uCamWorld; uniform float uSun, uLeaves;
uniform vec2 uFocus;
// the planet (src/game/planetprofile.ts): light tint, haze colour and strength, night (all neutral on Moosmond)
uniform vec3 uGrade, uFogC; uniform float uFogK, uNight;
varying vec2 vUv;
${NOISE_GLSL}
// one soft, out-of-focus leaf: base of the stalk, direction, length, width; how much it covers p
float leaf(vec2 p, vec2 base, float ang, float len, float wid, float blur) {
  float s = sin(ang), co = cos(ang);
  vec2 q = p - base;
  q = vec2(co * q.x + s * q.y, co * q.y - s * q.x);
  float x = clamp(q.x / len, 0.0, 1.0);
  float w = wid * pow(max(sin(3.14159 * x), 0.0), 0.7) * (1.0 - 0.3 * x);
  float dd = max(abs(q.y) - w, max(-q.x, q.x - len));
  return 1.0 - smoothstep(-blur, blur, dd);
}
// a sprig of leaves in one corner, p measured inward from the corner in units of the screen's short side; the leaf colours shift sunlit to deep
vec4 sprig(vec2 p, float big, float t) {
  vec3 deep = vec3(0.07, 0.15, 0.05), lit = vec3(0.36, 0.48, 0.12);
  // the colour is kept even where nothing covers (alpha 0), so soft edges never fade through black
  vec4 o = vec4(mix(deep, lit, 0.15), 0.0);
  if (length(p) > 0.42 * big) return o;
  float a = leaf(p, vec2(-0.05, 0.0), 0.28 + sin(t * 0.8) * 0.035, 0.30 * big, 0.055 * big, 0.022);
  o = vec4(mix(o.rgb, mix(deep, lit, 0.15), a), max(o.a, a));
  a = leaf(p, vec2(0.0, -0.05), 1.22 + sin(t * 0.7 + 1.3) * 0.04, 0.27 * big, 0.05 * big, 0.02);
  o = vec4(mix(o.rgb, mix(deep, lit, 0.35), a), max(o.a, a));
  a = leaf(p, vec2(-0.03, -0.03), 0.75 + sin(t * 0.9 + 2.1) * 0.045, 0.24 * big, 0.048 * big, 0.016);
  o = vec4(mix(o.rgb, mix(deep, lit, 0.7), a), max(o.a, a));
  a = leaf(p, vec2(0.04, -0.04), 1.0 + sin(t * 1.1 + 0.4) * 0.05, 0.16 * big, 0.034 * big, 0.012);
  o = vec4(mix(o.rgb, lit, a), max(o.a, a));
  return o;
}
void main() {
  vec2 d = vUv - 0.5;
  // the sharp scene at full native resolution and its four neighbours, for crisp ink and a light sharpener
  vec3 sharp = min(max(texture2D(uMap, vUv).rgb, 0.0), 4.0);
  vec3 sx1 = min(max(texture2D(uMap, vUv + vec2(uMapTexel.x, 0.0)).rgb, 0.0), 4.0);
  vec3 sx0 = min(max(texture2D(uMap, vUv - vec2(uMapTexel.x, 0.0)).rgb, 0.0), 4.0);
  vec3 sy1 = min(max(texture2D(uMap, vUv + vec2(0.0, uMapTexel.y)).rgb, 0.0), 4.0);
  vec3 sy0 = min(max(texture2D(uMap, vUv - vec2(0.0, uMapTexel.y)).rgb, 0.0), 4.0);
  vec3 lw = vec3(0.299, 0.587, 0.114);
  float grad = length(vec2(dot(sx1 - sx0, lw), dot(sy1 - sy0, lw))) * 0.5;
  float crisp = smoothstep(0.05, 0.28, grad);
  vec4 paint = texture2D(uPaint, vUv);
  // where the picture is busy (eyes, small marks, outlines) the sharp picture shows through even more, so faces stay readable
  float edge = max(crisp, smoothstep(0.2, 0.6, paint.a) * 0.4);
  // mostly the sharp picture; the brush lends only a light painted touch instead of blurring the whole field
  vec3 c = mix(sharp, paint.rgb, uPaintK * (1.0 - 0.75 * edge));
  // bring back the edge the brush took away: a small, clamped sharpener so nothing rings
  c += clamp(sharp - (sx0 + sx1 + sy0 + sy1) * 0.25, vec3(-0.12), vec3(0.12)) * uSharp;
  c = max(c, 0.0);
  // warm sun patches through a canopy, lying on the ground (they stay in place when the camera moves) and drifting slowly with the leaves
  if (uSun > 0.0) {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec4 pn = uInvProj * vec4(ndc, -1.0, 1.0), pf = uInvProj * vec4(ndc, 1.0, 1.0);
    vec3 o = (uCamWorld * vec4(pn.xyz / pn.w, 1.0)).xyz, e = (uCamWorld * vec4(pf.xyz / pf.w, 1.0)).xyz;
    vec3 dir = e - o;
    if (dir.y < -1e-4) {
      vec2 w = o.xz - dir.xz * (o.y / dir.y);
      float n = vnoise(w * 0.62 + vec2(sin(uTime * 0.13), cos(uTime * 0.11)) * 0.5) * 0.6 + vnoise(w * 1.7 + vec2(3.1, -uTime * 0.06)) * 0.4;
      float sun = smoothstep(0.56, 0.62, n) * uSun * (1.0 - uNight);
      c *= mix(vec3(0.96, 0.95, 0.98), vec3(1.18, 1.05, 0.88), sun);
    }
  }
  // fine warm-brown ink where colour or light jumps (never black), drawn from the sharp full-resolution edge
  float ink = edge * uInk;
  c = mix(c, c * vec3(0.32, 0.22, 0.15) + vec3(0.025, 0.014, 0.007), ink);
  vec3 bloom = texture2D(uBloom, vUv).rgb * uStrength;
  c += bloom;
  // soft leaves in the corners, out of focus like a frame (the planet's haze and light tint them); small on a phone, swaying a little
  if (uLeaves > 0.0) {
    float aspect = max(uAspect, 0.01), side = min(aspect, 1.0);
    vec2 sc = vec2(aspect, 1.0) / side;
    float t = uTime;
    vec4 l1 = sprig(vec2(vUv.x, 1.0 - vUv.y) * sc, 1.15, t);
    vec4 l2 = sprig(vec2(1.0 - vUv.x, vUv.y) * sc, 1.1, t + 2.0);
    vec4 l3 = sprig((vec2(1.0) - vUv) * sc, 0.6, t + 4.0);
    vec4 l4 = sprig(vUv * sc, 0.55, t + 6.0);
    vec4 lv = l1;
    lv = vec4(mix(lv.rgb, l2.rgb, l2.a), max(lv.a, l2.a));
    lv = vec4(mix(lv.rgb, l3.rgb, l3.a), max(lv.a, l3.a));
    lv = vec4(mix(lv.rgb, l4.rgb, l4.a), max(lv.a, l4.a));
    lv.rgb = mix(lv.rgb, uFogC, uFogK * 0.4);
    c = mix(c, lv.rgb, lv.a * 0.94 * uLeaves);
  }
  // paper and brush: tooth, slow watercolour washes and soft diagonal strokes, fixed on the page (before the roll-off, so pale colours never burn white)
  vec2 g = gl_FragCoord.xy / uPx;
  float tooth = vnoise(g * 0.85) - 0.5;
  float wash = vnoise(g * 0.011 + 5.3) * 0.6 + vnoise(g * 0.037 - 2.1) * 0.4 - 0.5;
  float stroke = vnoise(vec2(g.x * 0.7071 + g.y * 0.7071, g.y * 0.7071 - g.x * 0.7071) * vec2(0.05, 0.42)) - 0.5;
  // only a breath of paper grain and brush stroke, so the picture stays clear instead of washing out
  c *= 1.0 + tooth * 0.024 + wash * 0.014 + stroke * 0.006;
  // highlights roll off softly instead of clipping
  vec3 over = max(c - 0.82, 0.0);
  c = min(c, 0.82) + 0.18 * (1.0 - exp(-over / 0.26));
  // warm picture-book colour: rich but not loud, a clear contrast curve, light leaning a touch to cream, a breath of paper over all
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.12);
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.20);
  c *= mix(vec3(1.0), vec3(1.015, 0.995, 0.94), smoothstep(0.35, 1.0, l) * 0.55);
  c += vec3(0.018, 0.011, 0.006) * (1.0 - smoothstep(0.0, 0.32, l));
  c = mix(c, vec3(0.98, 0.95, 0.89), 0.005 + tooth * 0.006);
  // a soft warm vignette, like the edge of a painted page (kept light so the corners do not muddy)
  float v = smoothstep(0.36, 0.92, length(d * vec2(1.05, 0.92)));
  c *= mix(vec3(1.0), vec3(0.88, 0.78, 0.66), v);
  // the planet: its light tints the picture, its haze lies over the far (upper) part and the edges, its night darkens away from the hero
  // while what glows keeps its light
  c *= uGrade;
  float haze = uFogK * clamp(0.18 + 0.62 * smoothstep(0.35, 1.0, vUv.y) + 0.5 * v, 0.0, 1.0);
  c = mix(c, uFogC, haze * 0.42);
  float away = smoothstep(0.06, 0.6, length((vUv - uFocus) * vec2(uAspect, 1.0)));
  c *= 1.0 - uNight * (0.22 + 0.42 * away);
  c += bloom * uNight * 0.9;
  c = mix(c, vec3(1.0, 0.18, 0.35), v * uHurt);
  c = mix(c, vec3(0.45, 1.0, 0.62), v * uHeal * 0.8);
  // when choosing, the world steps back and the hero keeps its light
  vec2 f = (vUv - uFocus) * vec2(uAspect, 1.0);
  c *= 1.0 - uDim * (0.52 + 0.3 * smoothstep(0.05, 0.5, length(f)));
  c += uFlash;
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

/** the sources, for the offline checks (tools/gemalt-check.mts) */
export const SCREEN_GLSL = { VS, DOWN, UP, PAINT, LAST };
/** how the painted look is laid on: paint over the sharp picture, ink strength, sun patches on the ground, leaves in the corners (0 = off) */
export const PAINT_LOOK = { paint: 0.16, ink: 0.9, sharp: 0.42, sun: 1, leaves: 1 };
/** the brush's step in source pixels for a display with this many pixels per CSS pixel (wider strokes on dense screens, never thinner than 1) */
export const paintStep = (dpr: number) => Math.min(1.4, Math.max(1, dpr * 0.5));

const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, add = false) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NoBlending, transparent: add });

export class Screen {
  readonly renderer: THREE.WebGLRenderer;
  private main: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private canvas: THREE.WebGLRenderTarget;
  private down = pass(DOWN, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uCut: { value: 0 } });
  private up = pass(UP, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, true);
  private brush = pass(PAINT, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uStep: { value: 1 } });
  readonly last = pass(LAST, {
    uMap: { value: null }, uBloom: { value: null }, uPaint: { value: null }, uStrength: { value: 0.85 }, uTime: SHARED.uTime, uDim: { value: 0 }, uHurt: { value: 0 }, uHeal: { value: 0 },
    uAspect: { value: 1 }, uFocus: { value: new THREE.Vector2(0.5, 0.55) }, uFlash: { value: 0 },
    uGrade: { value: new THREE.Color(1, 1, 1) }, uFogC: { value: new THREE.Color(0, 0, 0) }, uFogK: { value: 0 }, uNight: { value: 0 },
    uPaintK: { value: PAINT_LOOK.paint }, uInk: { value: PAINT_LOOK.ink }, uPx: { value: 1 },
    uSharp: { value: PAINT_LOOK.sharp }, uMapTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
    uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uSun: { value: PAINT_LOOK.sun }, uLeaves: { value: PAINT_LOOK.leaves },
  });
  /** the colour behind everything (the planet's sky) */
  private clear = new THREE.Color(0x1c0f2a);
  private quad = quadScene(this.down);
  bloom = true;
  /** the painted look (brush, ink); off only as a switch for very weak devices – paper, warm colour and vignette stay */
  paint = true;
  width = 1;
  height = 1;
  readonly samples: number;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.samples = window.devicePixelRatio >= 2 ? 2 : 4;
    this.main = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.samples });
    for (let i = 0; i < 4; i++) this.mips.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.canvas = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  }

  /** the planet's look (src/game/planetprofile.ts, `klima`): light tint, haze colour and strength (0 – 1), sky colour */
  planet(light: string, haze: string, hazeK: number, sky: string) {
    const u = this.last.uniforms;
    (u.uGrade.value as THREE.Color).set(light);
    (u.uFogC.value as THREE.Color).set(haze);
    u.uFogK.value = Math.min(1, Math.max(0, hazeK || 0));
    this.clear.set(sky);
  }

  resize(w: number, h: number) {
    // always the display's own pixels: the picture is never scaled down
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    this.width = W; this.height = H;
    this.main.setSize(W, H);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, Math.round(w * 0.5) >> i), Math.max(2, Math.round(h * 0.5) >> i)));
    // the paint layer: half the display's pixels, so each of its pixels sits on a corner of four scene pixels
    this.canvas.setSize(Math.max(2, Math.ceil(W / 2)), Math.max(2, Math.ceil(H / 2)));
    this.brush.uniforms.uStep.value = paintStep(dpr);
    this.last.uniforms.uAspect.value = w / h;
    this.last.uniforms.uPx.value = dpr;
  }

  private blit(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.mesh.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad.scene, quadCamera);
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.setClearColor(this.clear, 1);
    r.clear();
    r.render(scene, camera);
    r.autoClear = false;
    if (this.bloom) {
      let src = this.main.texture, sw = this.width, sh = this.height;
      this.mips.forEach((m, i) => {
        this.down.uniforms.uMap.value = src;
        this.down.uniforms.uTexel.value.set(1 / sw, 1 / sh);
        this.down.uniforms.uCut.value = i === 0 ? 0.96 : 0;
        this.blit(this.down, m);
        src = m.texture; sw = m.width; sh = m.height;
      });
      for (let i = this.mips.length - 1; i > 0; i--) {
        const from = this.mips[i];
        this.up.uniforms.uMap.value = from.texture;
        this.up.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
        this.blit(this.up, this.mips[i - 1]);
      }
    }
    const u = this.last.uniforms;
    if (this.paint) {
      this.brush.uniforms.uMap.value = this.main.texture;
      this.brush.uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
      this.blit(this.brush, this.canvas);
    }
    u.uMap.value = this.main.texture;
    u.uBloom.value = this.mips[0].texture;
    u.uPaint.value = this.paint ? this.canvas.texture : this.main.texture;
    u.uPaintK.value = this.paint ? PAINT_LOOK.paint : 0;
    u.uInk.value = this.paint ? PAINT_LOOK.ink : 0;
    u.uStrength.value = this.bloom ? 0.26 : 0;
    (u.uMapTexel.value as THREE.Vector2).set(1 / this.width, 1 / this.height);
    // the ground under each pixel, for the sun patches (a camera without a projection inverse, e.g. a test double, gets no patches)
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.projectionMatrixInverse) {
      (u.uInvProj.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
      (u.uCamWorld.value as THREE.Matrix4).copy(cam.matrixWorld);
      u.uSun.value = PAINT_LOOK.sun;
    } else u.uSun.value = 0;
    this.blit(this.last, null);
    r.autoClear = true;
  }
}
