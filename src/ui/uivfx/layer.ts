/** The interface effect picture, taken over from Vesperhollow (src/uivfx/layer.ts): sparks and lights only. */
import { SPARK_FLOATS } from './sparks.ts';

export const LIGHT_FLOATS = 12;
export const MAX_LIGHTS = 640;

export const Light = { Glow: 0, Flare: 1, Ring: 2, Line: 3, Jewel: 4 } as const;

const HEAD = `#version 300 es
precision highp float;
uniform vec2 uRes, uFrom;
vec2 corner(){ return vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); }
vec4 page(vec2 p){ p -= uFrom; return vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0); }
`;
const FHEAD = `#version 300 es
precision highp float;
out vec4 o;
/* added light that also dims a breath of what is under its brightest part: reads on light and dark alike */
vec4 lit(vec3 c){ return vec4(c, clamp(max(c.r, max(c.g, c.b)) * 0.45, 0.0, 0.8)); }
`;

const SPARK_VS = `${HEAD}
layout(location=0) in vec4 aWay; layout(location=1) in vec4 aSize; layout(location=2) in vec4 aTone;
out vec2 vP; flat out vec4 vWay, vTone; flat out vec2 vSize;
void main(){
  vec2 a = aWay.xy, b = aWay.zw, d = b - a; float len = length(d);
  vec2 dir = len > 0.01 ? d / len : vec2(1, 0), side = vec2(-dir.y, dir.x);
  float reach = aSize.x * 5.0 + 1.0; vec2 q = corner();
  vec2 p = mix(a - dir * reach, b + dir * reach, q.x) + side * (q.y - 0.5) * 2.0 * reach;
  vP = p; vWay = aWay; vSize = aSize.xy; vTone = aTone;
  gl_Position = page(p);
}`;
const SPARK_FS = `${FHEAD}
in vec2 vP; flat in vec4 vWay, vTone; flat in vec2 vSize;
void main(){
  vec2 a = vWay.xy, d = vWay.zw - a, w = vP - a;
  float h = clamp(dot(w, d) / max(dot(d, d), 1e-4), 0.0, 1.0), dist = length(w - d * h), r = vSize.x;
  float tail = mix(0.12, 1.0, h * h);
  float core = exp(-dist * dist / (r * r * 0.75)), halo = exp(-dist * dist / (r * r * 10.0)) * 0.27;
  vec3 c = vTone.rgb * (core * 1.25 + halo) + vec3(1.0, 0.96, 0.86) * exp(-dist * dist / (r * r * 0.16)) * smoothstep(0.6, 1.0, h) * 0.65;
  o = lit(c * tail * vSize.y);
}`;

/* kind: 0 soft light (half sizes), 1 four fine points, 2 ring of ticks, 3 a stretch of line, 4 the jewel */
const LIGHT_VS = `${HEAD}
layout(location=0) in vec4 aAt; layout(location=1) in vec4 aKind; layout(location=2) in vec4 aTone;
out vec2 vP; flat out vec4 vAt, vKind, vTone;
void main(){
  vec2 q = corner(), p;
  if (aKind.x > 2.5 && aKind.x < 3.5) {
    vec2 a = aAt.xy, b = aAt.zw, d = b - a; float len = length(d);
    vec2 dir = len > 0.01 ? d / len : vec2(1, 0), side = vec2(-dir.y, dir.x);
    float reach = aKind.w * 7.0 + 1.0;
    p = mix(a - dir * 0.5, b + dir * 0.5, q.x) + side * (q.y - 0.5) * 2.0 * reach;
  } else {
    vec2 half_ = aAt.zw * (aKind.x < 0.5 ? 2.4 : 1.15);
    p = aAt.xy + (q - 0.5) * 2.0 * half_;
  }
  vP = p; vAt = aAt; vKind = aKind; vTone = aTone;
  gl_Position = page(p);
}`;
const LIGHT_FS = `${FHEAD}
in vec2 vP; flat in vec4 vAt, vKind, vTone;
void main(){
  float kind = vKind.x, s0 = vKind.y, s1 = vKind.z, w = vKind.w, param = vTone.w;
  vec2 d = vP - vAt.xy; vec3 tone = vTone.rgb, c = vec3(0.0);
  if (kind < 0.5) {
    vec2 q = d / vAt.zw; c = tone * exp(-dot(q, q) * 1.0) * s0;
  } else if (kind < 1.5) {
    float h = exp(-d.y * d.y / 0.8) * pow(clamp(1.0 - abs(d.x) / vAt.z, 0.0, 1.0), 1.6);
    float v = exp(-d.x * d.x / 0.8) * pow(clamp(1.0 - abs(d.y) / vAt.w, 0.0, 1.0), 1.6);
    c = (mix(tone, vec3(1.0), 0.6) * (h + v) + tone * exp(-dot(d, d) / (vAt.z * 1.2))) * s0;
  } else if (kind < 2.5) {
    float R = vAt.z, r = length(d), a = atan(d.y, d.x) + param * 0.55;
    float ticks = clamp(cos(a * 40.0) * 2.4, 0.0, 1.0);
    c = tone * (clamp(1.0 - abs(r - R) / 4.0, 0.0, 1.0) * ticks * 0.9 + exp(-pow((r - R * 0.76) / 0.8, 2.0)) * 0.75) * s0;
  } else if (kind < 3.5) {
    vec2 a = vAt.xy, e = vAt.zw - a, q = vP - a;
    float h = clamp(dot(q, e) / max(dot(e, e), 1e-4), 0.0, 1.0), dist = length(q - e * h), s = mix(s0, s1, h);
    float along = dot(q, e) / max(dot(e, e), 1e-4);
    float inside = step(-0.0001, along) * step(along, 1.0001);
    c = (mix(tone, vec3(1.0, 0.97, 0.9), clamp(s - 0.55, 0.0, 1.0)) * exp(-dist * dist / (w * w)) + tone * exp(-dist * dist / (w * w * 16.0)) * 0.22) * s * inside;
  } else {
    float R = vAt.z, diamond = abs(d.x) + abs(d.y);
    c = vec3(0.85, 0.7, 0.43) * exp(-pow((diamond - R) / 1.1, 2.0));
    c += mix(tone, vec3(1.0), 0.45) * clamp(R * 0.47 - diamond + 0.5, 0.0, 1.0);
    c += vec3(0.85, 0.7, 0.43) * (exp(-d.y * d.y / 0.5) * clamp(1.0 - abs(abs(d.x) - R * 1.55) / (R * 0.45), 0.0, 1.0) + exp(-d.x * d.x / 0.5) * clamp(1.0 - abs(abs(d.y) - R * 1.55) / (R * 0.45), 0.0, 1.0));
    c *= s0;
  }
  o = lit(c);
}`;

interface Kit { program: WebGLProgram; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; res: WebGLUniformLocation | null; from: WebGLUniformLocation | null; time: WebGLUniformLocation | null; }

export class Layer {
  readonly canvas = document.createElement('canvas');
  readonly ok: boolean;
  private gl: WebGL2RenderingContext | null = null;
  private sparks!: Kit;
  private lights!: Kit;
  private shown = false;
  /** the covered part of the window: left, top, width, height in CSS pixels (width 0: none yet) */
  readonly box = { x: 0, y: 0, w: 0, h: 0, dpr: 1 };
  private need = [0, 0, 0, 0];

  constructor(parent: HTMLElement) {
    this.canvas.className = 'uv-layer';
    this.canvas.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.canvas);
    try {
      const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (gl) { this.gl = gl; this.build(); }
    } catch (e) { console.warn('interface effects', e); this.gl = null; }
    this.ok = !!this.gl;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; this.hide(); });
  }

  private kit(vs: string, fs: string, vecs: number, cap: number): Kit {
    const gl = this.gl!;
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
      gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
    const vao = gl.createVertexArray()!, buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, cap * vecs * 16, gl.DYNAMIC_DRAW);
    for (let i = 0; i < vecs; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, vecs * 16, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    return { program, vao, buffer, res: gl.getUniformLocation(program, 'uRes'), from: gl.getUniformLocation(program, 'uFrom'), time: gl.getUniformLocation(program, 'uTime') };
  }

  private build() {
    const gl = this.gl!;
    this.sparks = this.kit(SPARK_VS, SPARK_FS, SPARK_FLOATS / 4, 520);
    this.lights = this.kit(LIGHT_VS, LIGHT_FS, LIGHT_FLOATS / 4, MAX_LIGHTS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private reach(x0: number, y0: number, x1: number, y1: number) {
    const n = this.need;
    if (x0 < n[0]) n[0] = x0;
    if (y0 < n[1]) n[1] = y0;
    if (x1 > n[2]) n[2] = x1;
    if (y1 > n[3]) n[3] = y1;
  }

  /** the canvas follows what is to be painted: snapped to coarse steps, with room to spread */
  private fit(sparks: Float32Array, nSparks: number, lights: Float32Array, nLights: number) {
    const n = this.need;
    n[0] = n[1] = 1e9; n[2] = n[3] = -1e9;
    for (let i = 0; i < nSparks; i++) {
      const o = i * SPARK_FLOATS, r = sparks[o + 4] * 4 + 1;
      this.reach(Math.min(sparks[o], sparks[o + 2]) - r, Math.min(sparks[o + 1], sparks[o + 3]) - r, Math.max(sparks[o], sparks[o + 2]) + r, Math.max(sparks[o + 1], sparks[o + 3]) + r);
    }
    for (let i = 0; i < nLights; i++) {
      const o = i * LIGHT_FLOATS, kind = lights[o + 4];
      if (kind === Light.Line) { const r = lights[o + 7] * 7 + 1; this.reach(Math.min(lights[o], lights[o + 2]) - r, Math.min(lights[o + 1], lights[o + 3]) - r, Math.max(lights[o], lights[o + 2]) + r, Math.max(lights[o + 1], lights[o + 3]) + r); continue; }
      // (a soft light fades far out; rings and jewels keep close to their size)
      const rx = kind === Light.Glow ? lights[o + 2] * 2.2 : kind === Light.Flare ? lights[o + 2] * 1.1 : lights[o + 2] * 1.7 + 6;
      const ry = kind === Light.Glow ? lights[o + 3] * 2.2 : kind === Light.Flare ? Math.max(lights[o + 3] * 1.1, lights[o + 2]) : lights[o + 2] * 1.7 + 6;
      this.reach(lights[o] - rx, lights[o + 1] - ry, lights[o] + rx, lights[o + 1] + ry);
    }
    const W = window.innerWidth, H = window.innerHeight, dpr = Math.min(1.5, window.devicePixelRatio || 1), b = this.box;
    const x0 = Math.max(0, n[0]), y0 = Math.max(0, n[1]), x1 = Math.min(W, n[2]), y1 = Math.min(H, n[3]);
    if (x1 <= x0 || y1 <= y0) return false;
    // making the canvas anew is the dear part: its size stays from one showing to the next and only changes when the
    // picture no longer fits, or when it comes back far too large (a find after the whole room)
    const STEP = 128, ROOM = 176, fresh = !this.shown;
    const wantW = Math.min(W, Math.ceil((x1 - x0 + 2 * ROOM) / STEP) * STEP), wantH = Math.min(H, Math.ceil((y1 - y0 + 2 * ROOM) / STEP) * STEP);
    const remake = b.dpr !== dpr || b.w > W || b.h > H || x1 - x0 > b.w || y1 - y0 > b.h || (fresh && b.w * b.h > wantW * wantH * 2.4);
    if (remake) {
      const grow = !fresh && b.dpr === dpr;
      b.w = Math.min(W, Math.max(wantW, grow ? b.w : 0)); b.h = Math.min(H, Math.max(wantH, grow ? b.h : 0)); b.dpr = dpr;
      const c = this.canvas;
      c.width = Math.round(b.w * dpr); c.height = Math.round(b.h * dpr);
      c.style.width = `${b.w}px`; c.style.height = `${b.h}px`;
    }
    if (remake || fresh || x0 < b.x || y0 < b.y || x1 > b.x + b.w || y1 > b.y + b.h || b.x + b.w > W || b.y + b.h > H) {
      // centred on what is painted, inside the window, never cutting it; moving it costs next to nothing
      const place = (from: number, to: number, size: number, window_: number) => Math.min(Math.max(Math.floor((from + to - size) / 128) * 64, 0, to - size), from, window_ - size);
      b.x = place(x0, x1, b.w, W); b.y = place(y0, y1, b.h, H);
      this.canvas.style.transform = `translate(${b.x}px, ${b.y}px)`;
    }
    return true;
  }

  hide() {
    if (!this.shown) return;
    this.shown = false;
    this.canvas.style.display = 'none';
  }

  draw(time: number, sparks: Float32Array, nSparks: number, lights: Float32Array, nLights: number) {
    const gl = this.gl;
    if (!gl) return;
    if ((!nSparks && !nLights) || !this.fit(sparks, nSparks, lights, nLights)) { this.hide(); return; }
    if (!this.shown) { this.shown = true; this.canvas.style.display = 'block'; }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const run = (kit: Kit, data: Float32Array, n: number, floats: number) => {
      if (!n) return;
      gl.useProgram(kit.program);
      gl.uniform2f(kit.res, this.box.w, this.box.h);
      gl.uniform2f(kit.from, this.box.x, this.box.y);
      if (kit.time) gl.uniform1f(kit.time, time);
      gl.bindVertexArray(kit.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, kit.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * floats);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    };
    run(this.lights, lights, nLights, LIGHT_FLOATS);
    run(this.sparks, sparks, nSparks, SPARK_FLOATS);
    gl.bindVertexArray(null);
  }
}
