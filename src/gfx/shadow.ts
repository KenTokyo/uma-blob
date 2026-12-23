/** Soft shadows: casters are flattened along the key light into a small texture and blurred. Static once, moving ones per picture. */
import * as THREE from 'three';
import { LIGHT } from './shared.ts';

const FLAT_VS = /* glsl */ `
uniform vec3 uLight;
varying float vH;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 w = modelMatrix * p;
  float h = max(w.y, 0.0);
  w.xz -= uLight.xz * (h / uLight.y);
  w.y = 0.0;
  vH = h;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FLAT_FS = /* glsl */ `
varying float vH;
void main() { gl_FragColor = vec4(vec3(1.0 - clamp(vH / 7.0, 0.0, 0.45)), 1.0); }`;

const QUAD_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLUR_FS = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
void main() {
  float c = texture2D(uMap, vUv).r * 0.227;
  c += (texture2D(uMap, vUv + uStep * 1.385).r + texture2D(uMap, vUv - uStep * 1.385).r) * 0.316;
  c += (texture2D(uMap, vUv + uStep * 3.231).r + texture2D(uMap, vUv - uStep * 3.231).r) * 0.070;
  gl_FragColor = vec4(c);
}`;

export const quadScene = (material: THREE.Material) => {
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { scene, mesh };
};
export const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class ShadowMap {
  readonly rect = new THREE.Vector4(0, 0, 1, 1);
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private c: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private flat = new THREE.ShaderMaterial({ uniforms: { uLight: { value: LIGHT } }, vertexShader: FLAT_VS, fragmentShader: FLAT_FS, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  private blur = new THREE.ShaderMaterial({ uniforms: { uMap: { value: null as THREE.Texture | null }, uStep: { value: new THREE.Vector2() } }, vertexShader: QUAD_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false });
  private quad = quadScene(this.blur);
  private w: number;
  private h: number;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const make = (k: number) => new THREE.WebGLRenderTarget(w * k, h * k, { depthBuffer: false, stencilBuffer: false });
    this.a = make(1); this.b = make(0.5); this.c = make(0.5);
    this.cam.up.set(0, 0, -1);
  }

  get texture() { return this.c.texture; }

  render(renderer: THREE.WebGLRenderer, casters: THREE.Scene, cx: number, cz: number, sx: number, sz: number, layer: number, softness = 1) {
    const cam = this.cam;
    cam.left = -sx / 2; cam.right = sx / 2; cam.top = sz / 2; cam.bottom = -sz / 2;
    cam.position.set(cx, 100, cz); cam.lookAt(cx, 0, cz); cam.updateProjectionMatrix();
    cam.layers.set(layer);
    this.rect.set(cx - sx / 2, cz - sz / 2, sx, sz);
    const old = casters.overrideMaterial;
    casters.overrideMaterial = this.flat;
    renderer.setRenderTarget(this.a);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(casters, cam);
    casters.overrideMaterial = old;
    const pass = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
      this.blur.uniforms.uMap.value = from.texture;
      this.blur.uniforms.uStep.value.set(x, y);
      renderer.setRenderTarget(to);
      renderer.render(this.quad.scene, quadCamera);
    };
    pass(this.a, this.b, softness / this.w, 0);
    pass(this.b, this.c, 0, softness / this.h * 2);
    pass(this.c, this.b, (softness * 2) / this.w, 0);
    pass(this.b, this.c, 0, (softness * 2) / this.h);
    renderer.setRenderTarget(null);
  }
}
