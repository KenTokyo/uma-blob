/** A planet's world as a picture, without a browser and without a graphics card – to hold it next to the painted design.
 *
 * The world of the factory level (src/world/world.ts with the planet's theme, the Pond, the Caterpillar) is built as the game builds it and drawn
 * by a small software rasterizer through the game's OWN shader source, run by the GLSL interpreter of tools/glsl-lauf.mts:
 *   - the ground: the theme's painting (src/world/ground.ts `bakeMaterial`) is baked lazily, texel by texel, into a picture of the game's size
 *     (2048 wide, 8 bit, mirrored repeat, bilinear) – only the texels the camera really needs; the ground's run-time shader then reads it with
 *     `texture2D` exactly as on the graphics chip (relief from the alpha, light, the theme's `leben`). Its fine grain (the picture read again
 *     7.3 × smaller) comes from a point-baked 1/8 size level, the chip would take its mipmap there.
 *   - everything else (things, caterpillar, the pond's water and swimmer, waterfall, dew drops, lights, motes, shafts): vertex AND fragment
 *     shader of its material, sway included; see-through things after the solid ones by render order and from far to near, alpha or additive
 *     blending, no depth writes – like three.js.
 * Solid things are shaded once per pixel and triangle (like 4 × multisampling: SS × SS depth samples per pixel), so edges are smooth.
 * What it does NOT draw: the shadows (the shadow maps are empty, as in Node), the outlines of the caterpillar, the game's picture chain (bloom,
 * the painterly brush, paper, vignette – only the soft highlight roll-off of tools/vorschau.mts). It is slow; the game is not.
 *
 *   node tools/vorschau-welt.mts [planet=moosmond] [datei.png]    → docs/ansehen/welt-<planet>.png
 *     big: the game camera on the pond of the factory level (1100 × 800); below: the waterfall's root cave, a big fiddlehead with its glass drop,
 *     the first mossy boulder of layout.ts (360 × 270 each).
 * Environment: SS (samples per pixel along each side, default 2), ZEIT (uTime in seconds, default 12.3), KLEIN=1 (everything half size: a
 * quick look), BILDER=1,2,3 (only these pictures: 0 the big one, 1–3 the close-ups; the others stay grey).
 * Time: about 1.5 minutes, most of it painting the ground of the big picture (about 1.4 million texels, ~50 µs each in the interpreter).
 */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { compile, DISCARD, Mat, type Program, type Sampler, type Val } from './glsl-lauf.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

const here = dirname(fileURLToPath(import.meta.url));

// ================================================================ shaders: what glsl-lauf cannot read, said in words it can
const TYPE_WORDS = 'void|float|int|bool|vec2|vec3|vec4|mat3|mat4|sampler2D';

/** the index of the bracket that closes the one at `open` */
function closing(s: string, open: number): number {
  const o = s[open], c = o === '(' ? ')' : o === '[' ? ']' : '}';
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === o) depth++;
    else if (s[i] === c && --depth === 0) return i;
  }
  throw new Error(`vorschau-welt: no closing "${c}"`);
}
/** a list split at its top-level commas */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (ch === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  const last = s.slice(from).trim();
  if (last) out.push(last);
  return out;
}

/** A shader's text rewritten for the interpreter, meaning unchanged:
 *  - `attribute` → `in` (vertex shaders);
 *  - a uniform array `uniform T name[N]` → N uniforms `name__0 …` and a function `name__at(i)`, every `name[i]` reads through it;
 *  - `out` / `inout` parameters → a global per parameter (`f__name`) the function works on; a call `f(…, x);` (it has to be a statement
 *    of its own) copies x in before and out after. */
export function lower(source: string, stage: 'vertex' | 'fragment'): { src: string; arrays: Map<string, number> } {
  let s = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
  if (stage === 'vertex') s = s.replace(/\battribute\b/g, 'in');
  const arrays = new Map<string, number>();
  s = s.replace(/\buniform\s+(\w+)\s+(\w+)\s*\[\s*(\d+)\s*\]\s*;/g, (_m, ty: string, name: string, count: string) => {
    const n = Number(count);
    arrays.set(name, n);
    const decl = Array.from({ length: n }, (_, i) => `uniform ${ty} ${name}__${i};`).join('\n');
    const pick = Array.from({ length: n }, (_, i) => `if (i == ${i}) return ${name}__${i};`).join(' ');
    return `${decl}\n${ty} ${name}__at(int i) { ${pick} return ${name}__0; }`;
  });
  for (const name of arrays.keys()) {
    const re = new RegExp(`(?<![\\w.])${name}\\s*\\[`, 'g');
    let out = '', from = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const open = m.index + m[0].length - 1, close = closing(s, open);
      out += `${s.slice(from, m.index)}${name}__at(${s.slice(open + 1, close)})`;
      from = close + 1;
      re.lastIndex = from;
    }
    s = out + s.slice(from);
  }
  // functions with out / inout parameters
  const head = new RegExp(`\\b(${TYPE_WORDS})\\s+(\\w+)\\s*\\(([^()]*)\\)\\s*\\{`, 'g');
  const outFns = new Map<string, { pos: number; type: string; name: string; inout: boolean }[]>();
  for (let m = head.exec(s); m; m = head.exec(s)) {
    const params = splitTop(m[3]);
    if (!params.some((p) => /^(out|inout)\b/.test(p))) continue;
    const fn = m[2];
    const outs: { pos: number; type: string; name: string; inout: boolean }[] = [], keep: string[] = [];
    params.forEach((p, pos) => {
      const q = /^(out|inout)\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)$/.exec(p);
      if (q) outs.push({ pos, type: q[2], name: q[3], inout: q[1] === 'inout' });
      else keep.push(p);
    });
    const open = m.index + m[0].length - 1, close = closing(s, open);
    let body = s.slice(open, close + 1);
    for (const o of outs) body = body.replace(new RegExp(`(?<![\\w.])${o.name}\\b`, 'g'), `${fn}__${o.name}`);
    const text = `${outs.map((o) => `${o.type} ${fn}__${o.name};`).join(' ')}\n${m[1]} ${fn}(${keep.join(', ')}) ${body}`;
    s = s.slice(0, m.index) + text + s.slice(close + 1);
    head.lastIndex = m.index + text.length;
    outFns.set(fn, outs);
  }
  const isHead = new RegExp(`\\b(${TYPE_WORDS})\\s+$`);
  for (const [fn, outs] of outFns) {
    const re = new RegExp(`(?<![\\w.])${fn}\\s*\\(`, 'g');
    const pos = new Set(outs.map((o) => o.pos));
    let out = '', from = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const before = s.slice(Math.max(0, m.index - 40), m.index);
      if (isHead.test(before)) continue;
      const open = m.index + m[0].length - 1, close = closing(s, open);
      const semi = /^\s*;/.exec(s.slice(close + 1, close + 40));
      const prev = /(\S)\s*$/.exec(before)?.[1] ?? ';';
      if (!semi || !(';{})'.includes(prev) || /\belse\s*$/.test(before))) throw new Error(`vorschau-welt: ${fn}(…) has out parameters – only understood as a statement of its own`);
      const args = splitTop(s.slice(open + 1, close));
      const pre = outs.filter((o) => o.inout).map((o) => `${fn}__${o.name} = ${args[o.pos]};`).join(' ');
      const post = outs.map((o) => `${args[o.pos]} = ${fn}__${o.name};`).join(' ');
      out += `${s.slice(from, m.index)}{ ${pre} ${fn}(${args.filter((_, k) => !pos.has(k)).join(', ')}); ${post} }`;
      from = close + 1 + semi[0].length;
      re.lastIndex = from;
    }
    s = out + s.slice(from);
  }
  return { src: s, arrays };
}

// ================================================================ textures
const ZERO: Sampler = { sample: () => [0, 0, 0, 0] };
function wrap(i: number, n: number, mode: THREE.Wrapping): number {
  if (mode === THREE.RepeatWrapping) return ((i % n) + n) % n;
  if (mode === THREE.MirroredRepeatWrapping) { const k = ((i % (2 * n)) + 2 * n) % (2 * n); return k < n ? k : 2 * n - 1 - k; }
  return i < 0 ? 0 : i >= n ? n - 1 : i;
}
/** a three.js DataTexture (RGBA) as the chip reads it; a texture without data (the empty shadow maps) reads 0 */
const samplers = new Map<THREE.Texture, Sampler>();
function samplerOf(t: THREE.Texture): Sampler {
  let s = samplers.get(t);
  if (s) return s;
  const img = t.image as { data?: ArrayLike<number>; width: number; height: number } | undefined;
  if (!img?.data) s = ZERO;
  else {
    const { data, width: w, height: h } = img;
    const k = data instanceof Uint8Array ? 1 / 255 : 1;
    const at = (i: number, j: number, c: number) => data[(wrap(j, h, t.wrapT) * w + wrap(i, w, t.wrapS)) * 4 + c] * k;
    const linear = t.magFilter === THREE.LinearFilter;
    s = {
      sample(u, v) {
        if (!linear) { const i = Math.floor(u * w), j = Math.floor(v * h); return [at(i, j, 0), at(i, j, 1), at(i, j, 2), at(i, j, 3)]; }
        const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
        const out = [0, 0, 0, 0];
        for (let c = 0; c < 4; c++) out[c] = (at(i, j, c) * (1 - fx) + at(i + 1, j, c) * fx) * (1 - fy) + (at(i, j + 1, c) * (1 - fx) + at(i + 1, j + 1, c) * fx) * fy;
        return out;
      },
    };
  }
  samplers.set(t, s);
  return s;
}

/** The ground's painted picture, baked only where it is read. Like the game's render target: `w` × `h` texels of 8 bit RGBA, mirrored repeat,
 * bilinear. The ground shader reads it four times per pixel: at the point, a step to the side and a step deeper (the relief), and once 7.3 ×
 * smaller (the fine grain) – that last one the chip reads from a small mipmap; here from a 1/8 size level, one bake per texel. Which read is
 * which: the first read of a pixel is the anchor (`reset()` before every pixel), a read far from it is the fine one. */
class BakeMap implements Sampler {
  readonly lv: { w: number; h: number; data: Uint8Array; done: Uint8Array }[];
  baked = 0;
  ms = 0;
  private anchorU = NaN;
  private anchorV = 0;
  readonly fs: Program;
  constructor(fs: Program, w: number, h: number) {
    this.fs = fs;
    const level = (lw: number, lh: number) => ({ w: lw, h: lh, data: new Uint8Array(lw * lh * 4), done: new Uint8Array(lw * lh) });
    this.lv = [level(w, h), level(Math.max(1, w >> 3), Math.max(1, h >> 3))];
  }
  reset() { this.anchorU = NaN; }
  private texel(L: { w: number; h: number; data: Uint8Array; done: Uint8Array }, i: number, j: number): number {
    const at = j * L.w + i;
    if (!L.done[at]) {
      const t0 = performance.now();
      this.fs.set('vUv', [(i + 0.5) / L.w, (j + 0.5) / L.h]);
      this.fs.main();
      const c = this.fs.get('gl_FragColor') as number[];
      for (let k = 0; k < 4; k++) L.data[at * 4 + k] = Math.round(Math.min(1, Math.max(0, c[k])) * 255);
      L.done[at] = 1;
      this.baked++;
      this.ms += performance.now() - t0;
    }
    return at * 4;
  }
  sample(u: number, v: number): number[] {
    let L = this.lv[0];
    if (Number.isNaN(this.anchorU)) { this.anchorU = u; this.anchorV = v; }
    else if (Math.abs(u - this.anchorU) + Math.abs(v - this.anchorV) > 0.01) L = this.lv[1];
    const x = u * L.w - 0.5, y = v * L.h - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const M = THREE.MirroredRepeatWrapping;
    const i0 = wrap(i, L.w, M), i1 = wrap(i + 1, L.w, M), j0 = wrap(j, L.h, M), j1 = wrap(j + 1, L.h, M);
    const a = this.texel(L, i0, j0), b = this.texel(L, i1, j0), c = this.texel(L, i0, j1), d = this.texel(L, i1, j1), D = L.data;
    const out = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) out[k] = ((D[a + k] * (1 - fx) + D[b + k] * fx) * (1 - fy) + (D[c + k] * (1 - fx) + D[d + k] * fx) * fy) / 255;
    return out;
  }
}

// ================================================================ programs and their inputs
const toVal = (v: unknown): Val => {
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (v instanceof THREE.Color) return [v.r, v.g, v.b];
  if (v instanceof THREE.Vector2 || v instanceof THREE.Vector3 || v instanceof THREE.Vector4) return v.toArray();
  if (v instanceof THREE.Matrix4) return new Mat(4, v.elements.slice());
  if (v instanceof THREE.Matrix3) return new Mat(3, v.elements.slice());
  if (v instanceof THREE.Texture) return samplerOf(v) as unknown as Val;
  if (v && typeof (v as Sampler).sample === 'function') return v as unknown as Val;
  throw new Error(`vorschau-welt: cannot give a ${typeof v} to a shader`);
};
const dimOf = (type: string) => (type === 'float' || type === 'int' || type === 'bool' ? 1 : type.startsWith('vec') ? Number(type.slice(3)) : type === 'mat4' ? 16 : 9);

interface Prog {
  vs: Program; fs: Program; arrays: Map<string, number>;
  /** what the vertex stage hands on (only what the fragment stage reads), with its place in a vertex's record */
  outs: { name: string; dim: number; at: number }[]; stride: number;
  attrs: { name: string; dim: number }[];
}
const programs = new Map<string, Prog>();
function programOf(m: THREE.ShaderMaterial, extra: Record<string, string | number | boolean> = {}): Prog {
  const defs = { ...(m.defines ?? {}), ...extra } as Record<string, string | number | boolean>;
  const key = `${m.vertexShader}\u0000${m.fragmentShader}\u0000${JSON.stringify(defs)}`;
  let p = programs.get(key);
  if (p) return p;
  const lv = lower(m.vertexShader, 'vertex'), lf = lower(m.fragmentShader, 'fragment');
  const vs = compile(lv.src, defs, 'vertex'), fs = compile(lf.src, defs, 'fragment');
  const outs: Prog['outs'] = [];
  let stride = 0;
  for (const [name, v] of vs.vars) {
    if (v.kind !== 'out' || name.startsWith('gl_') || fs.vars.get(name)?.kind !== 'in') continue;
    const dim = dimOf(v.type);
    outs.push({ name, dim, at: stride });
    stride += dim;
  }
  for (const [n, v] of fs.vars) if (v.kind === 'in' && !n.startsWith('gl_') && !outs.some((o) => o.name === n)) throw new Error(`vorschau-welt: the fragment shader reads "${n}", which the vertex shader does not write`);
  const attrs = [...vs.vars].filter(([n, v]) => v.kind === 'in' && !n.startsWith('gl_')).map(([name, v]) => ({ name, dim: dimOf(v.type) }));
  p = { vs, fs, arrays: new Map([...lv.arrays, ...lf.arrays]), outs, stride, attrs };
  programs.set(key, p);
  return p;
}
/** a material's uniforms (or `over`'s instead) into one stage */
function setUniforms(prog: Program, arrays: Map<string, number>, m: THREE.ShaderMaterial, over: Record<string, unknown> = {}) {
  for (const [name, u] of Object.entries(m.uniforms)) {
    const value = name in over ? over[name] : (u as { value: unknown }).value;
    const n = arrays.get(name);
    if (n !== undefined) {
      const list = value as unknown[];
      for (let i = 0; i < n; i++) if (prog.vars.has(`${name}__${i}`) && list[i] !== undefined) prog.set(`${name}__${i}`, toVal(list[i]));
    } else if (prog.vars.has(name)) prog.set(name, toVal(value));
  }
}
function setBuiltins(prog: Program, mesh: THREE.Object3D, camera: THREE.PerspectiveCamera) {
  const modelView = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
  const b: Record<string, unknown> = {
    modelMatrix: mesh.matrixWorld, viewMatrix: camera.matrixWorldInverse, modelViewMatrix: modelView, projectionMatrix: camera.projectionMatrix,
    normalMatrix: new THREE.Matrix3().getNormalMatrix(modelView), cameraPosition: camera.position,
  };
  for (const [name, v] of Object.entries(b)) if (prog.vars.has(name)) prog.set(name, toVal(v));
}

// ================================================================ the vertex stage
/** a mesh after its vertex shader and the near plane: clip positions, what goes on to the fragments, triangles */
interface Geo { clip: Float64Array; vary: Float64Array; tris: Int32Array; n: number }

function vertexStage(mesh: THREE.Mesh, p: Prog, camera: THREE.PerspectiveCamera, over: Record<string, unknown>): Geo {
  const m = mesh.material as THREE.ShaderMaterial, g = mesh.geometry, vs = p.vs;
  setBuiltins(vs, mesh, camera);
  setUniforms(vs, p.arrays, m, over);
  const ig = g as THREE.InstancedBufferGeometry;
  const copies = ig.isInstancedBufferGeometry ? Math.min(ig.instanceCount, Infinity) : 1;
  const pos = g.getAttribute('position');
  const n = pos.count, all = n * copies, S = p.stride;
  type A = { name: string; a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null; dim: number; per: boolean };
  const attrs: A[] = p.attrs.map(({ name, dim }) => {
    const a = (g.getAttribute(name) as THREE.BufferAttribute | undefined) ?? null;
    return { name, a, dim, per: !!(a as THREE.InstancedBufferAttribute | null)?.isInstancedBufferAttribute };
  });
  const read = (a: A, i: number): Val => {
    if (!a.a) return a.dim === 1 ? 0 : new Array<number>(a.dim).fill(0);
    if (a.dim === 1) return a.a.getX(i);
    const r = [a.a.getX(i), a.a.getY(i)];
    if (a.dim > 2) r.push(a.a.getZ(i));
    if (a.dim > 3) r.push(a.a.getW(i));
    return r;
  };
  if (!Number.isFinite(copies)) throw new Error(`vorschau-welt: ${mesh.name || 'a mesh'} has no instance count`);
  const clip = new Float64Array(all * 4), vary = new Float64Array(all * S);
  for (const a of attrs) if (!a.a) vs.set(a.name, read(a, 0));
  for (let k = 0; k < copies; k++) {
    for (const a of attrs) if (a.per) vs.set(a.name, read(a, k));
    for (let i = 0; i < n; i++) {
      for (const a of attrs) if (a.a && !a.per) vs.set(a.name, read(a, i));
      vs.main();
      const c = vs.get('gl_Position') as number[], at = k * n + i;
      clip[at * 4] = c[0]; clip[at * 4 + 1] = c[1]; clip[at * 4 + 2] = c[2]; clip[at * 4 + 3] = c[3];
      for (const o of p.outs) {
        const v = vs.get(o.name);
        if (o.dim === 1) vary[at * S + o.at] = v as number;
        else for (let d = 0; d < o.dim; d++) vary[at * S + o.at + d] = (v as number[])[d];
      }
    }
  }
  // the triangles; those that cross the near plane are cut there (their parts get new corners), those wholly outside one side are dropped
  const idx = g.getIndex();
  const base = idx ? idx.count : n;
  const list: number[] = [];
  let cut = 0;
  const out = (a: number, b: number, c: number) => {
    const X = (v: number, k: number) => clip[v * 4 + k], Wv = (v: number) => clip[v * 4 + 3];
    for (const [k, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) if (sg * X(a, k) > Wv(a) && sg * X(b, k) > Wv(b) && sg * X(c, k) > Wv(c)) return 2;
    if (X(a, 2) > Wv(a) && X(b, 2) > Wv(b) && X(c, 2) > Wv(c)) return 2;
    if (X(a, 2) < -Wv(a) && X(b, 2) < -Wv(b) && X(c, 2) < -Wv(c)) return 2;
    return X(a, 2) < -Wv(a) || X(b, 2) < -Wv(b) || X(c, 2) < -Wv(c) ? 1 : 0;
  };
  for (let k = 0; k < copies; k++) {
    for (let t = 0; t < base; t += 3) {
      const a = k * n + (idx ? idx.getX(t) : t), b = k * n + (idx ? idx.getX(t + 1) : t + 1), c = k * n + (idx ? idx.getX(t + 2) : t + 2);
      const o = out(a, b, c);
      if (o === 2) continue;
      if (o === 1) cut++;
      list.push(a, b, c);
    }
  }
  if (!cut) return { clip, vary, tris: Int32Array.from(list), n: all };
  // cut at the near plane z = -w (each cut adds at most two corners)
  const clip2 = new Float64Array((all + cut * 2) * 4), vary2 = new Float64Array((all + cut * 2) * S);
  clip2.set(clip); vary2.set(vary);
  let next = all;
  const tris: number[] = [];
  const d = (v: number) => clip2[v * 4 + 2] + clip2[v * 4 + 3];
  const between = (a: number, b: number) => {
    const t = d(a) / (d(a) - d(b)), v = next++;
    for (let k = 0; k < 4; k++) clip2[v * 4 + k] = clip2[a * 4 + k] + (clip2[b * 4 + k] - clip2[a * 4 + k]) * t;
    for (let k = 0; k < S; k++) vary2[v * S + k] = vary2[a * S + k] + (vary2[b * S + k] - vary2[a * S + k]) * t;
    return v;
  };
  for (let t = 0; t < list.length; t += 3) {
    const tri = [list[t], list[t + 1], list[t + 2]];
    if (tri.every((v) => d(v) >= 0)) { tris.push(...tri); continue; }
    const poly: number[] = [];
    for (let i = 0; i < 3; i++) {
      const a = tri[i], b = tri[(i + 1) % 3];
      if (d(a) >= 0) poly.push(a);
      if ((d(a) >= 0) !== (d(b) >= 0)) poly.push(between(a, b));
    }
    for (let i = 1; i + 1 < poly.length; i++) tris.push(poly[0], poly[i], poly[i + 1]);
  }
  return { clip: clip2, vary: vary2, tris: Int32Array.from(tris), n: next };
}

// ================================================================ drawing one view
interface Item {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; prog: Prog; over: Record<string, unknown>; before?: () => void; geo?: Geo; z: number;
}
interface Scene { roots: THREE.Object3D[]; ground: THREE.Mesh; bake: BakeMap }
interface Times { vertex: number; raster: number; solid: number; clear: number; bake: number; texels: number }

const BG = new THREE.Color(0x1c0f2a);

/** the scene through `camera` into a w × h picture (`ss` × `ss` samples per pixel), linear colour before the finish */
function render(sc: Scene, camera: THREE.PerspectiveCamera, w: number, h: number, ss: number, times: Times): Float32Array {
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const W = w * ss, H = h * ss, N = W * H;
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  // what is drawn: every visible mesh with a shader material (not the outlines)
  const items: Item[] = [];
  const sphere = new THREE.Sphere();
  let warned = false;
  for (const root of sc.roots) {
    root.updateMatrixWorld(true);
    root.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.ShaderMaterial;
      if (Array.isArray(mat) || !mat.isShaderMaterial) { if (!warned) console.log(`  (übersprungen: ${mesh.name || 'ein Mesh'} ohne ShaderMaterial)`); warned = true; return; }
      if (!mat.visible || 'uW' in mat.uniforms) return;
      if (mesh.frustumCulled) {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
        sphere.radius += 0.4;
        if (!frustum.intersectsSphere(sphere)) return;
      }
      const isGround = mesh === sc.ground;
      const z = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
      items.push({ mesh, mat, prog: programOf(mat), over: isGround ? { uMap: sc.bake } : {}, before: isGround ? () => sc.bake.reset() : undefined, z });
    });
  }
  let t0 = performance.now();
  for (const it of items) it.geo = vertexStage(it.mesh, it.prog, camera, it.over);
  times.vertex += performance.now() - t0;

  // ---------------------------------------------------------------- solid things: which triangle is seen at each sample
  t0 = performance.now();
  const depth = new Float32Array(N).fill(Infinity);
  const who = new Int32Array(N).fill(-1), tri = new Int32Array(N), k0 = new Float32Array(N), k1 = new Float32Array(N), face = new Uint8Array(N);
  const solid = items.filter((it) => !it.mat.transparent);
  solid.forEach((it, d) => {
    const { clip, tris } = it.geo!;
    const side = it.mat.side;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const wa = clip[a * 4 + 3], wb = clip[b * 4 + 3], wc = clip[c * 4 + 3];
      const xa = (clip[a * 4] / wa * 0.5 + 0.5) * W, ya = (0.5 - clip[a * 4 + 1] / wa * 0.5) * H, za = clip[a * 4 + 2] / wa * 0.5 + 0.5;
      const xb = (clip[b * 4] / wb * 0.5 + 0.5) * W, yb = (0.5 - clip[b * 4 + 1] / wb * 0.5) * H, zb = clip[b * 4 + 2] / wb * 0.5 + 0.5;
      const xc = (clip[c * 4] / wc * 0.5 + 0.5) * W, yc = (0.5 - clip[c * 4 + 1] / wc * 0.5) * H, zc = clip[c * 4 + 2] / wc * 0.5 + 0.5;
      const area = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya);
      if (area === 0 || !Number.isFinite(area)) continue;
      // the screen's y points down: counter-clockwise in the picture (the front) is negative here
      const front = area < 0;
      if ((side === THREE.FrontSide && !front) || (side === THREE.BackSide && front)) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(xa, xb, xc) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(xa, xb, xc) - 0.5));
      const y0 = Math.max(0, Math.ceil(Math.min(ya, yb, yc) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ya, yb, yc) - 0.5));
      if (x0 > x1 || y0 > y1) continue;
      const inv = 1 / area, ia = 1 / wa, ib = 1 / wb, ic = 1 / wc;
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          const l0 = ((xb - px) * (yc - py) - (xc - px) * (yb - py)) * inv;
          if (l0 < 0) continue;
          const l1 = ((xc - px) * (ya - py) - (xa - px) * (yc - py)) * inv;
          const l2 = 1 - l0 - l1;
          if (l1 < 0 || l2 < 0) continue;
          const z = l0 * za + l1 * zb + l2 * zc, o = y * W + x;
          if (z < 0 || z > 1 || z >= depth[o]) continue;
          const q0 = l0 * ia, q1 = l1 * ib, q2 = l2 * ic, qs = 1 / (q0 + q1 + q2);
          depth[o] = z; who[o] = d; tri[o] = t; k0[o] = q0 * qs; k1[o] = q1 * qs; face[o] = front ? 1 : 0;
        }
      }
    }
  });
  times.raster += performance.now() - t0;

  // ---------------------------------------------------------------- solid things: shade once per pixel and triangle
  t0 = performance.now();
  const bake0 = sc.bake.ms, texels0 = sc.bake.baked;
  const color = new Float32Array(N * 3);
  const jobs: number[][] = solid.map(() => []);
  const SS2 = ss * ss;
  const kd = new Int32Array(SS2), kt = new Int32Array(SS2), km = new Int32Array(SS2), kr = new Int32Array(SS2);
  for (let fy = 0; fy < h; fy++) for (let fx = 0; fx < w; fx++) {
    let n = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const s = (fy * ss + j) * W + fx * ss + i, bit = 1 << (j * ss + i), d = who[s];
      if (d < 0) { color[s * 3] = BG.r; color[s * 3 + 1] = BG.g; color[s * 3 + 2] = BG.b; continue; }
      let k = 0;
      while (k < n && !(kd[k] === d && kt[k] === tri[s] && face[kr[k]] === face[s])) k++;
      if (k === n) { kd[n] = d; kt[n] = tri[s]; km[n] = 0; kr[n] = s; n++; }
      km[k] |= bit;
    }
    for (let k = 0; k < n; k++) jobs[kd[k]].push(kr[k], fy * w + fx, km[k]);
  }
  solid.forEach((it, d) => {
    const list = jobs[d];
    if (!list.length) return;
    const { fs, outs, stride: S } = it.prog;
    const { vary, tris } = it.geo!;
    setBuiltins(fs, it.mesh, camera);
    setUniforms(fs, it.prog.arrays, it.mat, it.over);
    const hasFace = fs.vars.has('gl_FrontFacing');
    for (let q = 0; q < list.length; q += 3) {
      const s = list[q], px = list[q + 1], mask = list[q + 2];
      const t = tri[s], a = tris[t], b = tris[t + 1], c = tris[t + 2], wa = k0[s], wb = k1[s], wc = 1 - wa - wb;
      for (const o of outs) {
        if (o.dim === 1) fs.set(o.name, vary[a * S + o.at] * wa + vary[b * S + o.at] * wb + vary[c * S + o.at] * wc);
        else {
          const v = new Array<number>(o.dim);
          for (let e = 0; e < o.dim; e++) v[e] = vary[a * S + o.at + e] * wa + vary[b * S + o.at + e] * wb + vary[c * S + o.at + e] * wc;
          fs.set(o.name, v);
        }
      }
      if (hasFace) fs.set('gl_FrontFacing', face[s] === 1);
      it.before?.();
      let col: number[];
      try { fs.main(); col = fs.get('gl_FragColor') as number[]; } catch (e) { if (e === DISCARD) continue; throw e; }
      const fy = Math.floor(px / w), fx = px - fy * w;
      for (let bit = 0; bit < SS2; bit++) {
        if (!(mask & (1 << bit))) continue;
        const o = ((fy * ss + Math.floor(bit / ss)) * W + fx * ss + (bit % ss)) * 3;
        color[o] = col[0]; color[o + 1] = col[1]; color[o + 2] = col[2];
      }
    }
  });
  times.solid += performance.now() - t0;
  times.bake += sc.bake.ms - bake0;
  times.texels += sc.bake.baked - texels0;

  // ---------------------------------------------------------------- see-through things, sorted like three.js, blended per sample
  t0 = performance.now();
  const clear = items.filter((it) => it.mat.transparent)
    .sort((a, b) => a.mesh.renderOrder - b.mesh.renderOrder || a.z - b.z || a.mesh.id - b.mesh.id);
  const cov = new Int32Array(SS2), cz = new Float32Array(SS2);
  for (const it of clear) {
    const { fs, outs, stride: S } = it.prog;
    const { clip, vary, tris } = it.geo!;
    setBuiltins(fs, it.mesh, camera);
    setUniforms(fs, it.prog.arrays, it.mat, it.over);
    const add = it.mat.blending === THREE.AdditiveBlending, side = it.mat.side, write = it.mat.depthWrite, hasFace = fs.vars.has('gl_FrontFacing');
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const wa = clip[a * 4 + 3], wb = clip[b * 4 + 3], wc = clip[c * 4 + 3];
      const xa = (clip[a * 4] / wa * 0.5 + 0.5) * W, ya = (0.5 - clip[a * 4 + 1] / wa * 0.5) * H, za = clip[a * 4 + 2] / wa * 0.5 + 0.5;
      const xb = (clip[b * 4] / wb * 0.5 + 0.5) * W, yb = (0.5 - clip[b * 4 + 1] / wb * 0.5) * H, zb = clip[b * 4 + 2] / wb * 0.5 + 0.5;
      const xc = (clip[c * 4] / wc * 0.5 + 0.5) * W, yc = (0.5 - clip[c * 4 + 1] / wc * 0.5) * H, zc = clip[c * 4 + 2] / wc * 0.5 + 0.5;
      const area = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya);
      if (area === 0 || !Number.isFinite(area)) continue;
      const front = area < 0;
      if ((side === THREE.FrontSide && !front) || (side === THREE.BackSide && front)) continue;
      const fx0 = Math.max(0, Math.floor((Math.min(xa, xb, xc) - 0.5) / ss)), fx1 = Math.min(w - 1, Math.floor((Math.max(xa, xb, xc) - 0.5) / ss));
      const fy0 = Math.max(0, Math.floor((Math.min(ya, yb, yc) - 0.5) / ss)), fy1 = Math.min(h - 1, Math.floor((Math.max(ya, yb, yc) - 0.5) / ss));
      const inv = 1 / area;
      const bary = (px: number, py: number) => {
        const l0 = ((xb - px) * (yc - py) - (xc - px) * (yb - py)) * inv, l1 = ((xc - px) * (ya - py) - (xa - px) * (yc - py)) * inv;
        return [l0, l1, 1 - l0 - l1];
      };
      for (let fy = fy0; fy <= fy1; fy++) for (let fx = fx0; fx <= fx1; fx++) {
        let n = 0, sx = 0, sy = 0;
        for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
          const X = fx * ss + i, Y = fy * ss + j, [l0, l1, l2] = bary(X + 0.5, Y + 0.5);
          if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          const z = l0 * za + l1 * zb + l2 * zc, o = Y * W + X;
          if (z < 0 || z > 1 || z >= depth[o]) continue;
          cov[n] = o; cz[n] = z; n++; sx += X + 0.5; sy += Y + 0.5;
        }
        if (!n) continue;
        // one shading per pixel and triangle, at the middle of the samples it covers
        const [l0, l1, l2] = bary(sx / n, sy / n);
        const q0 = l0 / wa, q1 = l1 / wb, q2 = l2 / wc, qs = 1 / (q0 + q1 + q2), ka = q0 * qs, kb = q1 * qs, kc = q2 * qs;
        for (const o of outs) {
          if (o.dim === 1) fs.set(o.name, vary[a * S + o.at] * ka + vary[b * S + o.at] * kb + vary[c * S + o.at] * kc);
          else {
            const v = new Array<number>(o.dim);
            for (let e = 0; e < o.dim; e++) v[e] = vary[a * S + o.at + e] * ka + vary[b * S + o.at + e] * kb + vary[c * S + o.at + e] * kc;
            fs.set(o.name, v);
          }
        }
        if (hasFace) fs.set('gl_FrontFacing', front);
        let col: number[];
        try { fs.main(); col = fs.get('gl_FragColor') as number[]; } catch (e) { if (e === DISCARD) continue; throw e; }
        const al = Math.min(1, Math.max(0, col[3]));
        for (let k = 0; k < n; k++) {
          const o = cov[k] * 3;
          if (add) { color[o] += col[0] * al; color[o + 1] += col[1] * al; color[o + 2] += col[2] * al; }
          else { color[o] = col[0] * al + color[o] * (1 - al); color[o + 1] = col[1] * al + color[o + 1] * (1 - al); color[o + 2] = col[2] * al + color[o + 2] * (1 - al); }
          if (write) depth[cov[k]] = cz[k];
        }
      }
    }
  }
  times.clear += performance.now() - t0;

  // the samples of a pixel averaged
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const o = ((y * ss + j) * W + x * ss + i) * 3;
      for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] += color[o + c] / SS2;
    }
  }
  return out;
}

/** the soft highlight roll-off and the gentle contrast of tools/vorschau.mts (not the game's brush, bloom, paper or vignette) */
function finish(lin: Float32Array, w: number, h: number): Shot {
  const rgb = new Uint8Array(w * h * 3);
  for (let p = 0; p < w * h; p++) {
    const c = [0, 1, 2].map((k) => { const v = lin[p * 3 + k], over = Math.max(v - 0.82, 0); return Math.min(v, 0.82) + 0.18 * (1 - Math.exp(-over / 0.3)); });
    const l = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    for (let k = 0; k < 3; k++) {
      let r = l + (c[k] - l) * 1.06;
      r = Math.min(1, Math.max(0, r));
      rgb[p * 3 + k] = Math.round((r + (r * r * (3 - 2 * r) - r) * 0.2) * 255);
    }
  }
  return { w, h, rgb };
}

// ================================================================ PNG and a small letter set for the labels (as tools/vorschau.mts)
interface Shot { w: number; h: number; rgb: Uint8Array }
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
}
function png(s: Shot): Buffer {
  const head = Buffer.alloc(13); head.writeUInt32BE(s.w, 0); head.writeUInt32BE(s.h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((s.w * 3 + 1) * s.h);
  for (let y = 0; y < s.h; y++) { raw[y * (s.w * 3 + 1)] = 0; Buffer.from(s.rgb.buffer, s.rgb.byteOffset + y * s.w * 3, s.w * 3).copy(raw, y * (s.w * 3 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// 5 x 7 letters, one row per 5-bit number
const FONT: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [30, 1, 1, 14, 1, 1, 30], '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  '+': [0, 4, 4, 31, 4, 4, 0], '-': [0, 0, 0, 31, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ' ': [0, 0, 0, 0, 0, 0, 0], '/': [1, 1, 2, 4, 8, 16, 16],
  ':': [0, 12, 12, 0, 12, 12, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8], ',': [0, 0, 0, 0, 12, 4, 8],
};
const fold = (s: string) => s.toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS');
/** a label on a dark band in the top left corner of a picture */
function label(s: Shot, text: string, k = 2) {
  const t = fold(text), bw = t.length * 6 * k + 10, bh = 7 * k + 10;
  for (let y = 0; y < Math.min(bh, s.h); y++) for (let x = 0; x < Math.min(bw, s.w); x++) for (let c = 0; c < 3; c++) s.rgb[(y * s.w + x) * 3 + c] = Math.round(s.rgb[(y * s.w + x) * 3 + c] * 0.35);
  let cx = 5;
  for (const ch of t) {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c)) {
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const px = cx + c * k + i, py = 5 + r * k + j;
        if (px < s.w && py < s.h) { const o = (py * s.w + px) * 3; s.rgb[o] = 250; s.rgb[o + 1] = 244; s.rgb[o + 2] = 225; }
      }
    }
    cx += 6 * k;
  }
}
function blit(dst: Shot, src: Shot, x: number, y: number) {
  for (let j = 0; j < src.h; j++) dst.rgb.set(src.rgb.subarray(j * src.w * 3, (j + 1) * src.w * 3), ((y + j) * dst.w + x) * 3);
}

// ================================================================ the command line
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const planet = args.find((a) => !a.endsWith('.png')) ?? 'moosmond';
  const file = resolve(args.find((a) => a.endsWith('.png')) ?? resolve(here, `../docs/ansehen/welt-${planet}.png`));
  const SS = Math.max(1, Math.round(Number(process.env.SS ?? 2))), ZEIT = Number(process.env.ZEIT ?? 12.3), K = process.env.KLEIN === '1' ? 0.5 : 1;
  const tAll = performance.now();

  const L = await import('../src/game/layout.ts');
  const { SHARED } = await import('../src/gfx/shared.ts');
  const { bakeMaterial, GROUND } = await import('../src/world/ground.ts');
  const { World } = await import('../src/world/world.ts');
  const { Pond } = await import('../src/world/pond.ts');
  const { Caterpillar } = await import('../src/world/caterpillar.ts');
  const { Rig } = await import('../src/game/camera.ts');
  const { THEMEN, themaFuer } = await import('../src/world/themen/index.ts');
  if (!(planet in THEMEN)) { console.log(`kein Planet "${planet}" (${Object.keys(THEMEN).join(', ')})`); process.exit(1); }
  if (!THEMEN[planet]) console.log(`  ${planet} hat noch kein eigenes Thema – gezeichnet im Look von Moosmond`);

  // the factory level, built as the game builds it (no renderer: the ground's picture is baked here, see BakeMap)
  L.setLayout(null);
  let t0 = performance.now();
  const pond = new Pond(), caterpillar = new Caterpillar();
  const world = new World(null, new THREE.Texture(), new THREE.Vector4(), new THREE.Texture(), new THREE.Vector4(), pond, caterpillar);
  world.setPlanet(planet);
  const thema = themaFuer(planet);
  // the game camera on the pond (src/game/camera.ts as it is now)
  const MW = Math.round(1100 * K), MH = Math.round(800 * K), PW = Math.round(360 * K), PH = Math.round(270 * K), GAP = Math.round(10 * K);
  const rig = new Rig();
  rig.resize(MW, MH);
  rig.look(L.POND.x + 3, L.POND.z + 2, true);
  rig.update(0);
  // let the world live until ZEIT: the swimmer swims and rings the water, the caterpillar breathes and looks at the middle of the view
  for (let t = 0; t < ZEIT; t += 1 / 30) {
    SHARED.uTime.value = t;
    pond.update(1 / 30);
    caterpillar.update(1 / 30, rig.target.x, rig.target.z);
  }
  SHARED.uTime.value = ZEIT;
  // the ground's painting: as big as the game's (makeGround), baked where it is read
  const G = GROUND;
  let tw = 2048, th = Math.round((tw * G.d) / G.w);
  if (th > 2560) { tw = Math.max(64, Math.round((tw * 2560) / th)); th = 2560; }
  const bm = bakeMaterial(thema);
  const bakeFs = compile(lower(bm.fragmentShader, 'fragment').src, {}, 'fragment');
  setUniforms(bakeFs, lower(bm.fragmentShader, 'fragment').arrays, bm);
  const bake = new BakeMap(bakeFs, tw, th);
  const sc: Scene = { roots: [world.group, pond.group, caterpillar.group], ground: world.ground, bake };
  console.log(`Welt ${thema.name} gebaut in ${((performance.now() - t0) / 1000).toFixed(1)} s (Bodenbild ${tw} × ${th}, uTime ${ZEIT}, SS ${SS})`);

  // the anchors of the close-ups
  const props = world.parts!.props;
  const named = (n: string) => props.children.find((o) => o.name === n) as THREE.Mesh | undefined;
  const fallMesh = named('fall'), dropMesh = named('tropfen');
  const PITCH = (53 * Math.PI) / 180;
  const close = (look: THREE.Vector3, dist: number) => {
    const c = new THREE.PerspectiveCamera(30, PW / PH, 0.05, 300);
    c.position.set(look.x, look.y + Math.sin(PITCH) * dist, look.z + Math.cos(PITCH) * dist);
    c.lookAt(look);
    return c;
  };
  const views: { name: string; cam: THREE.PerspectiveCamera; w: number; h: number }[] = [{ name: `${thema.name}: Spielkamera am Teich`, cam: rig.camera, w: MW, h: MH }];
  if (fallMesh) {
    fallMesh.geometry.computeBoundingSphere();
    const s = fallMesh.geometry.boundingSphere!;
    // a little beyond the fall's middle, away from the pond: the cave and its rocks are there
    const out = new THREE.Vector3(s.center.x - L.POND.x, 0, s.center.z - L.POND.z).normalize();
    const dist = Math.min(9, Math.max(5, (s.radius * 2) / Math.sin(Math.PI / 12)));
    console.log(`  Wasserfall: Mitte ${s.center.x.toFixed(2)}, ${s.center.y.toFixed(2)}, ${s.center.z.toFixed(2)}, Radius ${s.radius.toFixed(2)}`);
    views.push({ name: 'Wasserfall, Wurzelhoehle', cam: close(new THREE.Vector3(s.center.x + out.x * 0.4, s.center.y + 0.3, s.center.z + out.z * 0.4), dist), w: PW, h: PH });
  } else console.log('  (kein Wasserfall "fall" in dieser Welt)');
  if (dropMesh) {
    // the dew drops are spheres one after another: a fine one starts with 19 corners at its top pole, a coarse one with 9
    const p = dropMesh.geometry.getAttribute('position');
    let best: { x: number; y: number; z: number; r: number; inField: boolean } | null = null;
    for (let i = 0; i < p.count;) {
      let run = 1;
      while (i + run < p.count && p.getX(i + run) === p.getX(i) && p.getY(i + run) === p.getY(i) && p.getZ(i + run) === p.getZ(i)) run++;
      const n = run >= 19 ? 19 * 13 : 9 * 7, e = i + n - 1;
      const d = { x: (p.getX(i) + p.getX(e)) / 2, y: (p.getY(i) + p.getY(e)) / 2, z: (p.getZ(i) + p.getZ(e)) / 2, r: (p.getY(i) - p.getY(e)) / 2, inField: false };
      d.inField = Math.abs(d.x) < L.HALF_X && Math.abs(d.z) < L.HALF_Z;
      if (!best || (d.inField && !best.inField) || (d.inField === best.inField && d.r > best.r)) best = d;
      i += n;
    }
    if (best) console.log(`  größter Tautropfen${best.inField ? ' im Feld' : ''}: ${best.x.toFixed(2)}, ${best.y.toFixed(2)}, ${best.z.toFixed(2)}, Radius ${best.r.toFixed(2)}`);
    if (best) views.push({ name: 'Farnschnecke mit Tautropfen', cam: close(new THREE.Vector3(best.x, best.y + best.r * 1.2, best.z), 7.5), w: PW, h: PH });
  } else console.log('  (keine Tropfen "tropfen" in dieser Welt)');
  const [bx, bz, bs] = L.BOULDERS[0];
  views.push({ name: 'Moosfels (BOULDERS 1)', cam: close(new THREE.Vector3(bx, L.groundHeight(bx, bz) + bs * 0.35, bz), 2.3 + bs * 3.2), w: PW, h: PH });
  // Gespräch 6: more close-ups on request, NAH="x,z[,distance];…" (e.g. the prints in the ground, src/world/urzeit/abdruecke.ts)
  for (const [i, p] of (process.env.NAH ?? '').split(';').filter(Boolean).entries()) {
    const [x, z, d = 7] = p.split(',').map(Number);
    views.push({ name: `Nah ${i + 1}`, cam: close(new THREE.Vector3(x, L.groundHeight(x, z), z), d), w: PW, h: PH });
  }

  // draw
  const shots: Shot[] = [];
  const only = process.env.BILDER ? new Set(process.env.BILDER.split(',').map(Number)) : null;
  for (const [i, v] of views.entries()) {
    if (only && !only.has(i)) { shots.push({ w: v.w, h: v.h, rgb: new Uint8Array(v.w * v.h * 3).fill(40) }); continue; }
    const times: Times = { vertex: 0, raster: 0, solid: 0, clear: 0, bake: 0, texels: 0 };
    t0 = performance.now();
    const shot = finish(render(sc, v.cam, v.w, v.h, SS, times), v.w, v.h);
    label(shot, v.name, K < 1 ? 1 : 2);
    shots.push(shot);
    const s = (ms: number) => (ms / 1000).toFixed(1);
    console.log(`  ${v.name} (${v.w} × ${v.h}): ${s(performance.now() - t0)} s – Ecken ${s(times.vertex)}, Raster ${s(times.raster)}, Licht fest ${s(times.solid)} `
      + `(davon Boden malen ${s(times.bake)} s, ${times.texels} Texel), Durchsichtiges ${s(times.clear)}`);
  }

  // the sheet: the big picture on top, the close-ups in a row below
  const rowW = (views.length - 1) * PW + (views.length - 2) * GAP;
  const sheet: Shot = { w: Math.max(MW, rowW), h: MH + (views.length > 1 ? GAP + PH : 0), rgb: new Uint8Array(0) };
  sheet.rgb = new Uint8Array(sheet.w * sheet.h * 3).fill(20);
  blit(sheet, shots[0], 0, 0);
  for (let i = 1; i < shots.length; i++) blit(sheet, shots[i], (i - 1) * (PW + GAP) + Math.floor((sheet.w - rowW) / 2), MH + GAP);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png(sheet));
  console.log(`geschrieben ${file} (${sheet.w} × ${sheet.h}) in ${((performance.now() - tAll) / 1000).toFixed(1)} s`);
}
