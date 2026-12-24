/** The lobby's planets as pictures, without a browser and without a graphics card.
 *
 * The scene of src/gfx/planets.ts is drawn by a small software rasterizer; every vertex and every pixel goes through the game's own shader source
 * (src/gfx/planetshaders.ts), run by the little GLSL interpreter of tools/glsl-lauf.mts. So what you see is what the shaders compute – the colours, the
 * shapes, the grey of a locked planet, the glow, the ring's shadow. What it does NOT show: the soft edge the graphics chip's multisampling gives (a bit
 * of supersampling stands in for it), and the surrounding page (arrows, plaque, dots). It is slow (a picture takes some seconds); the game is not.
 *
 *   node tools/vorschau-planet.mts                  → docs/ansehen/planet-<id>.png for every planet (left: as the lobby shows it, right: open, a little later)
 *   node tools/vorschau-planet.mts moosmond         → only that planet
 *   node tools/vorschau-planet.mts blatt            → docs/ansehen/planeten.png: all five on one sheet
 * Environment: BREITE and HOEHE (a panel's size in pixels, default 420 × 300, the phone's stage drawn at 1.25 pixels per CSS pixel), SS (supersampling, default 2).
 */
import * as THREE from 'three';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PlanetStage } from '../src/gfx/planets.ts';
import { PLANETS } from '../src/ui/lobbydata.ts';
import { DISCARD, Mat, compile, type Program, type Val } from './glsl-lauf.mts';

const here = dirname(fileURLToPath(import.meta.url));

// ================================================================ the rasterizer
export interface Buffer4 { w: number; h: number; rgba: Float32Array; depth: Float32Array }

const toVal = (v: unknown): Val => {
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (v instanceof THREE.Color) return [v.r, v.g, v.b];
  if (v instanceof THREE.Vector2 || v instanceof THREE.Vector3 || v instanceof THREE.Vector4) return v.toArray();
  if (v instanceof THREE.Matrix4) return new Mat(4, v.elements.slice());
  if (v instanceof THREE.Matrix3) return new Mat(3, v.elements.slice());
  throw new Error(`vorschau-planet: cannot give a ${typeof v} to a shader`);
};

interface Prog { vs: Program; fs: Program; outs: { name: string; dim: number }[] }
const cache = new Map<string, Prog>();
function program(m: THREE.ShaderMaterial): Prog {
  const key = `${m.vertexShader}\u0000${m.fragmentShader}\u0000${JSON.stringify(m.defines)}`;
  let p = cache.get(key);
  if (!p) {
    const defs = (m.defines ?? {}) as Record<string, string | number | boolean>;
    const vs = compile(m.vertexShader, defs, 'vertex');
    const fs = compile(m.fragmentShader, defs, 'fragment');
    const outs = [...vs.vars].filter(([n, v]) => v.kind === 'out' && !n.startsWith('gl_')).map(([name, v]) => ({ name, dim: v.type === 'float' ? 1 : Number(v.type.slice(3)) }));
    for (const [n, v] of fs.vars) if (v.kind === 'in' && !n.startsWith('gl_') && !outs.some((o) => o.name === n) && !['position', 'normal', 'uv'].includes(n)) throw new Error(`the fragment shader reads "${n}", which the vertex shader does not write`);
    p = { vs, fs, outs };
    cache.set(key, p);
  }
  return p;
}

function drawMesh(buf: Buffer4, mesh: THREE.Mesh, camera: THREE.PerspectiveCamera) {
  const m = mesh.material as THREE.ShaderMaterial;
  const { vs, fs, outs } = program(m);
  const g = mesh.geometry;
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uvs = g.getAttribute('uv');
  const idx = g.index;
  // Fassung 65: auch nicht-indizierte Geometrien (Miniaturen) und eigene Attribute (aColor, aGlow)
  const extra: { name: string; dim: number; attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute }[] = [];
  for (const [name, v] of vs.vars) {
    if (v.kind !== 'in' || name === 'position' || name === 'normal' || name === 'uv') continue;
    const a = g.getAttribute(name);
    if (!a) throw new Error(`vorschau-planet: die Geometrie hat kein Attribut "${name}"`);
    extra.push({ name, dim: v.type === 'float' ? 1 : Number(v.type.slice(3)), attr: a });
  }
  const model = mesh.matrixWorld;
  const modelView = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, model);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(modelView);
  const builtin: Record<string, unknown> = { modelMatrix: model, viewMatrix: camera.matrixWorldInverse, modelViewMatrix: modelView, projectionMatrix: camera.projectionMatrix, normalMatrix, cameraPosition: camera.position };
  for (const prog of [vs, fs]) {
    for (const [name, v] of Object.entries(builtin)) if (prog.vars.has(name)) prog.set(name, toVal(v));
    for (const [name, u] of Object.entries(m.uniforms)) if (prog.vars.has(name)) prog.set(name, toVal(u.value));
  }
  // the vertex stage
  const n = pos.count;
  const clip = new Float64Array(n * 4);
  const vary = outs.map((o) => ({ ...o, data: new Float64Array(n * o.dim) }));
  for (let i = 0; i < n; i++) {
    vs.set('position', [pos.getX(i), pos.getY(i), pos.getZ(i)]);
    if (vs.vars.has('normal')) vs.set('normal', [nor.getX(i), nor.getY(i), nor.getZ(i)]);
    if (vs.vars.has('uv') && uvs) vs.set('uv', [uvs.getX(i), uvs.getY(i)]);
    for (const e of extra) {
      if (e.dim === 1) vs.set(e.name, e.attr.getX(i));
      else { const r: number[] = []; for (let k = 0; k < e.dim; k++) r.push(e.attr.getComponent(i, k)); vs.set(e.name, r); }
    }
    vs.main();
    const c = vs.get('gl_Position') as number[];
    clip.set(c, i * 4);
    for (const v of vary) { const val = vs.get(v.name); if (v.dim === 1) v.data[i] = val as number; else v.data.set(val as number[], i * v.dim); }
  }
  const { w: W, h: H } = buf;
  const sx = new Float64Array(n), sy = new Float64Array(n), sz = new Float64Array(n), iw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const cw = clip[i * 4 + 3];
    iw[i] = 1 / cw;
    sx[i] = (clip[i * 4] / cw * 0.5 + 0.5) * W;
    sy[i] = (1 - (clip[i * 4 + 1] / cw * 0.5 + 0.5)) * H;
    sz[i] = (clip[i * 4 + 2] / cw) * 0.5 + 0.5;
  }
  const transparent = m.transparent, depthWrite = m.depthWrite, both = m.side === THREE.DoubleSide;
  const useFw = fs.usesFwidth;
  const out4 = [0, 0, 0, 0];
  const setVaryings = (l0: number, l1: number, l2: number, a: number, b: number, c: number) => {
    const q0 = l0 * iw[a], q1 = l1 * iw[b], q2 = l2 * iw[c];
    const s = q0 + q1 + q2;
    const w0 = q0 / s, w1 = q1 / s, w2 = q2 / s;
    for (const v of vary) {
      if (v.dim === 1) fs.set(v.name, w0 * v.data[a] + w1 * v.data[b] + w2 * v.data[c]);
      else {
        const d = v.dim, r = new Array<number>(d);
        for (let k = 0; k < d; k++) r[k] = w0 * v.data[a * d + k] + w1 * v.data[b * d + k] + w2 * v.data[c * d + k];
        fs.set(v.name, r);
      }
    }
  };
  const triCount = idx ? idx.count : pos.count;
  for (let t = 0; t < triCount; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    if (iw[a] <= 0 || iw[b] <= 0 || iw[c] <= 0) continue;
    const x0 = sx[a], y0 = sy[a], x1 = sx[b], y1 = sy[b], x2 = sx[c], y2 = sy[c];
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (det === 0) continue;
    // the screen's y points down, so a front face (counter-clockwise on the screen) has a negative determinant here
    const front = det < 0;
    if (!front && !both) continue;
    const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    const bary = (px: number, py: number): [number, number, number] => {
      const l0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / det;
      const l1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / det;
      return [l0, l1, 1 - l0 - l1];
    };
    for (let py = ya; py <= yb; py++) {
      for (let px = xa; px <= xb; px++) {
        const [l0, l1, l2] = bary(px + 0.5, py + 0.5);
        if (l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9) continue;
        const z = l0 * sz[a] + l1 * sz[b] + l2 * sz[c];
        const at = py * W + px;
        if (z > buf.depth[at] || z < 0) continue;
        if (fs.vars.has('gl_FrontFacing')) fs.set('gl_FrontFacing', front);
        try {
          if (useFw) {
            fs.fw.mode = 1;
            const taps: [number, number][] = [[px + 0.5, py + 0.5], [px + 1.5, py + 0.5], [px + 0.5, py + 1.5]];
            for (let k = 0; k < 3; k++) { const [u, v] = bary(taps[k][0], taps[k][1]); setVaryings(u, v, 1 - u - v, a, b, c); fs.fw.slot = k; fs.main(); }
            fs.fw.mode = 2;
          }
          setVaryings(l0, l1, l2, a, b, c);
          fs.main();
        } catch (e) {
          if (e === DISCARD) continue;
          throw e;
        } finally { fs.fw.mode = 0; }
        const col = fs.get('gl_FragColor') as number[];
        for (let k = 0; k < 4; k++) out4[k] = col[k];
        const o = at * 4;
        if (transparent && m.blending === THREE.AdditiveBlending) {
          const al = Math.min(1, Math.max(0, out4[3]));
          for (let k = 0; k < 3; k++) buf.rgba[o + k] = Math.min(1, buf.rgba[o + k] + out4[k] * al);
          buf.rgba[o + 3] = Math.min(1, buf.rgba[o + 3] + al);
        } else if (transparent) {
          const al = Math.min(1, Math.max(0, out4[3]));
          for (let k = 0; k < 3; k++) buf.rgba[o + k] = out4[k] * al + buf.rgba[o + k] * (1 - al);
          buf.rgba[o + 3] = al + buf.rgba[o + 3] * (1 - al);
        } else {
          for (let k = 0; k < 4; k++) buf.rgba[o + k] = out4[k];
        }
        if (depthWrite) buf.depth[at] = z;
      }
    }
  }
}

/** the planets the way three.js would draw them: first everything solid, then everything see-through by render order and from far to near */
export function drawScene(stage: PlanetStage, W: number, H: number): Buffer4 {
  const buf: Buffer4 = { w: W, h: H, rgba: new Float32Array(W * H * 4), depth: new Float32Array(W * H).fill(1) };
  stage.scene.updateMatrixWorld(true);
  stage.camera.updateMatrixWorld(true);
  const list: { m: THREE.Mesh; z: number }[] = [];
  stage.scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    list.push({ m, z: new THREE.Vector3().setFromMatrixPosition(m.matrixWorld).applyMatrix4(stage.camera.matrixWorldInverse).z });
  });
  const solid = list.filter((e) => !(e.m.material as THREE.Material).transparent).sort((a, b) => a.m.renderOrder - b.m.renderOrder || b.z - a.z);
  const clear = list.filter((e) => (e.m.material as THREE.Material).transparent).sort((a, b) => a.m.renderOrder - b.m.renderOrder || a.z - b.z);
  for (const e of [...solid, ...clear]) drawMesh(buf, e.m, stage.camera);
  return buf;
}

// ================================================================ the page behind (the stage's night) and the picture file
function backdrop(W: number, H: number, seed: number): Float32Array {
  const bg = new Float32Array(W * H * 3);
  let s = seed >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = Math.min(1, Math.hypot((x / W - 0.5) / 0.9, (y / H - 0.5) / 0.9));
    const o = (y * W + x) * 3;
    bg[o] = (0.27 - 0.2 * r) * 0.9; bg[o + 1] = (0.16 - 0.13 * r) * 0.9; bg[o + 2] = (0.47 - 0.33 * r) * 0.9;
  }
  for (let i = 0; i < Math.round((W * H) / 2200); i++) {
    const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H), k = 0.5 + rnd() * 0.5;
    for (let c = 0; c < 3; c++) bg[(y * W + x) * 3 + c] = Math.min(1, bg[(y * W + x) * 3 + c] + k);
  }
  return bg;
}
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
}
function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** one panel: the stage's night, the planet over it, `ss` × supersampled down to w × h */
export function panel(stage: PlanetStage, w: number, h: number, ss: number): Uint8Array {
  const W = w * ss, H = h * ss;
  const f = drawScene(stage, W, H);
  const bg = backdrop(w, h, 77);
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const acc = [0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const o = ((y * ss + j) * W + x * ss + i) * 4;
      const a = f.rgba[o + 3];
      for (let c = 0; c < 3; c++) acc[c] += f.rgba[o + c] + bg[(y * w + x) * 3 + c] * (1 - a);
    }
    for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = Math.round(Math.min(1, Math.max(0, acc[c] / (ss * ss))) * 255);
  }
  return rgb;
}

// ================================================================ the command line
const num = (s: string | undefined, d: number) => (s && Number(s) > 0 ? Number(s) : d);
const PW = num(process.env.BREITE, 420), PH = num(process.env.HOEHE, 300), SS = num(process.env.SS, 2);

/** the stage as the lobby lays it out: a free band between the arrows, above the dots */
function stageFor(w: number, h: number) {
  const stage = new PlanetStage(PLANETS);
  stage.setView({ w, h, x0: w * 0.15, x1: w * 0.85, y0: h * 0.025, y1: h - h * 0.15 });
  return stage;
}

function view(index: number, open: boolean | null, seconds: number): Uint8Array {
  const stage = stageFor(PW, PH);
  stage.select(index, true);
  if (open !== null) { stage.bodies[index].def.open = open; stage.bodies[index].lock = open ? 0 : 1; }
  for (let t = 0; t < seconds; t += 1 / 30) stage.update(1 / 30);
  const t0 = Date.now();
  const rgb = panel(stage, PW, PH, SS);
  console.log(`  ${PLANETS[index].id}${open === null ? '' : open ? ' (offen)' : ' (gesperrt)'} nach ${seconds} s: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return rgb;
}

function sheet(panels: Uint8Array[], cols: number): { w: number; h: number; rgb: Uint8Array } {
  const rows = Math.ceil(panels.length / cols), gap = 4;
  const w = cols * PW + (cols - 1) * gap, h = rows * PH + (rows - 1) * gap;
  const rgb = new Uint8Array(w * h * 3).fill(18);
  panels.forEach((p, i) => {
    const ox = (i % cols) * (PW + gap), oy = Math.floor(i / cols) * (PH + gap);
    for (let y = 0; y < PH; y++) rgb.set(p.subarray(y * PW * 3, (y + 1) * PW * 3), ((oy + y) * w + ox) * 3);
  });
  return { w, h, rgb };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const outDir = resolve(here, '../docs/ansehen');
  mkdirSync(outDir, { recursive: true });
  const arg = process.argv[2];
  if (arg === 'blatt') {
    const all = PLANETS.map((_, i) => view(i, null, 1.5));
    const s = sheet(all, 3);
    writeFileSync(resolve(outDir, 'planeten.png'), png(s.w, s.h, s.rgb));
    console.log('geschrieben', resolve(outDir, 'planeten.png'));
  } else {
    const list = arg ? PLANETS.filter((p) => p.id === arg) : PLANETS;
    if (!list.length) { console.log(`kein Planet "${arg}" (${PLANETS.map((p) => p.id).join(', ')} oder blatt)`); process.exit(1); }
    for (const p of list) {
      const i = PLANETS.indexOf(p);
      const left = view(i, null, 1.5);
      const right = view(i, true, 9);
      const s = sheet([left, right], 2);
      const file = resolve(outDir, `planet-${p.id}.png`);
      writeFileSync(file, png(s.w, s.h, s.rgb));
      console.log('geschrieben', file);
    }
  }
}
