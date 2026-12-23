/** The picture chain: the scene at full native resolution, a bloom built in small steps, one last pass with colour and vignette. */
import * as THREE from 'three';
import { quadCamera, quadScene } from './shadow.ts';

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
const LAST = /* glsl */ `
uniform sampler2D uMap, uBloom; uniform float uStrength, uTime, uDim, uHurt, uHeal, uAspect, uFlash;
uniform vec2 uFocus;
varying vec2 vUv;
void main() {
  vec2 d = vUv - 0.5;
  vec3 c = texture2D(uMap, vUv).rgb;
  c += texture2D(uBloom, vUv).rgb * uStrength;
  // highlights roll off softly instead of clipping
  vec3 over = max(c - 0.82, 0.0);
  c = min(c, 0.82) + 0.18 * (1.0 - exp(-over / 0.3));
  // a touch more punch
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.06);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.2);
  float v = smoothstep(0.34, 0.86, length(d * vec2(1.05, 0.92)));
  c *= mix(vec3(1.0), vec3(0.50, 0.38, 0.66), v);
  c = mix(c, vec3(1.0, 0.18, 0.35), v * uHurt);
  c = mix(c, vec3(0.45, 1.0, 0.62), v * uHeal * 0.8);
  // when choosing, the world steps back and the hero keeps its light
  vec2 f = (vUv - uFocus) * vec2(uAspect, 1.0);
  c *= 1.0 - uDim * (0.52 + 0.3 * smoothstep(0.05, 0.5, length(f)));
  c += uFlash;
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, add = false) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NoBlending, transparent: add });

export class Screen {
  readonly renderer: THREE.WebGLRenderer;
  private main: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private down = pass(DOWN, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uCut: { value: 0 } });
  private up = pass(UP, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, true);
  readonly last = pass(LAST, {
    uMap: { value: null }, uBloom: { value: null }, uStrength: { value: 0.85 }, uTime: { value: 0 }, uDim: { value: 0 }, uHurt: { value: 0 }, uHeal: { value: 0 },
    uAspect: { value: 1 }, uFocus: { value: new THREE.Vector2(0.5, 0.55) }, uFlash: { value: 0 },
  });
  private quad = quadScene(this.down);
  bloom = true;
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
    this.last.uniforms.uAspect.value = w / h;
  }

  private blit(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.mesh.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad.scene, quadCamera);
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.setClearColor(0x1c0f2a, 1);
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
    this.last.uniforms.uMap.value = this.main.texture;
    this.last.uniforms.uBloom.value = this.mips[0].texture;
    this.last.uniforms.uStrength.value = this.bloom ? 0.45 : 0;
    this.blit(this.last, null);
    r.autoClear = true;
  }
}
