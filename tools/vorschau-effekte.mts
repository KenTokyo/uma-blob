/** Gespräch 11, Schritt 9: the painted fight effects as a picture, without a browser and without a graphics card.
 *
 * Every pixel goes through the game's own shader source (src/gfx/fx.ts: particles, splats, the brush sweep, the drawn lightning), run by the
 * little GLSL interpreter of tools/glsl-lauf.mts. The particles' vertex stage is done here in JavaScript the way the shader does it (billboard,
 * flat on the ground, stretched along the flight), with a fixed camera looking down at 52°. Only change for the interpreter: `heroClear`
 * answers 1 (no blob in the picture, the interpreter knows no uniform arrays). The ground is a painted moss stand-in, not the game's.
 *
 *   node tools/vorschau-effekte.mts      → docs/ansehen/effekte-gemalt.png
 *
 * The sheet, top to bottom:
 *  1. the shapes, each at four moments of its life (left → right), two per row:
 *     Staubwolke · Glibber-Tropfen | Funke (Pinseltupfer) · Ring am Boden | Funkelstern · Farbfleck (Lasur) | Herz · Schockwelle |
 *     Seifenblase (platzt) · Blatt | Windstrich · Erdbrocken | Ausrufe-Striche · Leuchten | Scheren-Pinselbogen · Blitz (Zickzack) |
 *     Glibberfleck am Boden · Staubwolke in Käferfarbe
 *  2. whole moments of the fight, each twice (early, later): Tackle-Aufprall (Krit) · Scheren-Schnitt | Flügel-Sturz · Panzer-Beben |
 *     Spucke fliegt und platzt · Leuchtfühler-Blitz | Heilen · Tod-Plopp | Level-up
 *     (the director's own lines from src/game/game.ts are re-enacted here; the extras come from the real `KampfFx`). */
import { registerHooks } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});
// the same picture every time
let seed = 12345;
Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const { installDom } = await import('./minidom.mts');
installDom({ fine: true, storage: true });
const THREE = await import('three');
const { Fx, K } = await import('../src/gfx/fx.ts');
const { KampfFx } = await import('../src/gfx/kampffx.ts');
const { groundHeight } = await import('../src/game/layout.ts');
const { compile, DISCARD } = await import('./glsl-lauf.mts');
type Program = import('./glsl-lauf.mts').Program;

const here = dirname(fileURLToPath(import.meta.url));
const TAU = Math.PI * 2;

// ================================================================ the programs
const noHero = (s: string) => s.replace(/uniform vec3 uHero\[3\];[\s\S]*?return k;\n\}/, 'float heroClear(float keep) { return 1.0; }');
const probe = new Fx() as any;
const P_FS = compile(noHero(probe.solid.mesh.material.fragmentShader), {}, 'fragment');
const SLASH = compile(noHero(probe.slashes[0].mat.fragmentShader), {}, 'fragment');
const SPLAT = compile(noHero(probe.group.children[0].material.fragmentShader), {}, 'fragment');
const BOLT = compile(probe.group.children[probe.group.children.length - 1].material.fragmentShader, {}, 'fragment');
for (const p of [P_FS, SLASH, SPLAT, BOLT]) { if (p.vars.has('uTime')) p.set('uTime', 1.3); p.set('gl_FragCoord', [0, 0, 0, 1]); }

const run = (p: Program): number[] | null => {
  try { p.main(); } catch (e) { if (e === DISCARD) return null; throw e; }
  return p.get('gl_FragColor') as number[];
};

// ================================================================ a buffer and the ground
interface Buf { w: number; h: number; rgb: Float32Array }
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x: number, y: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
};
const hex = (h: string) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const MOSS = hex('#5a8442'), MOSS2 = hex('#7ea455'), SOIL = hex('#8c7452');
function ground(w: number, h: number, ox: number): Buf {
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + ox) / 46, v = y / 46;
    const n = vnoise(u, v) * 0.6 + vnoise(u * 2.3 + 5, v * 2.3) * 0.3 + vnoise(u * 6, v * 6) * 0.1;
    const soil = Math.max(0, Math.min(1, (vnoise(u * 0.6 + 9, v * 0.6 + 3) - 0.62) * 5));
    for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = (MOSS[c] + (MOSS2[c] - MOSS[c]) * n) * (1 - soil) + SOIL[c] * soil;
  }
  return { w, h, rgb };
}
const put = (b: Buf, x: number, y: number, col: number[], additive: boolean) => {
  const o = (y * b.w + x) * 3;
  if (additive) { for (let c = 0; c < 3; c++) b.rgb[o + c] += col[c]; return; }
  const a = Math.min(1, Math.max(0, col[3]));
  for (let c = 0; c < 3; c++) b.rgb[o + c] = col[c] * a + b.rgb[o + c] * (1 - a);
};

// ================================================================ the camera of the scenes
const DEP = (52 * Math.PI) / 180, CD = Math.cos(DEP), SD = Math.sin(DEP);
interface Cam { cx: number; cz: number; gy: number; ppm: number; w: number; h: number }
const project = (cam: Cam, x: number, y: number, z: number): [number, number] => [cam.w / 2 + (x - cam.cx) * cam.ppm, cam.h / 2 - ((y - cam.gy) * CD - (z - cam.cz) * SD) * cam.ppm];

/** the particle pools the way the shader draws them: instances in order, solid pool first, then the glowing one */
function drawPool(b: Buf, cam: Cam, pool: any, additive: boolean) {
  const geo = pool.mesh.geometry, n = geo.instanceCount;
  const P = geo.attributes.iPos.array, V = geo.attributes.iVel.array, C = geo.attributes.iColor.array, D = geo.attributes.iData.array;
  P_FS.set('uAdd', additive ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const size = D[i * 4], rot = D[i * 4 + 1], kz = D[i * 4 + 2], alpha = D[i * 4 + 3];
    const kind = Math.floor(kz + 0.001), sd = kz - kind;
    if (size <= 0 || alpha <= 0.002) continue;
    const stretch = kind === 1 || kind === 12, flat = kind === 3 || kind === 6 || kind === 8;
    P_FS.set('vColor', [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]]); P_FS.set('vKind', kind); P_FS.set('vSeed', sd); P_FS.set('vAlpha', alpha);
    P_FS.set('vK', stretch ? rot : V[i * 3]);
    const [sx, sy] = project(cam, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const s = size * cam.ppm;
    let ext = s, toUv: (px: number, py: number) => [number, number];
    if (flat) {
      toUv = (px, py) => [(px - sx) / s, (py - sy) / (s * SD)];
    } else if (stretch) {
      const vx = V[i * 3], vy = V[i * 3 + 1] * CD - V[i * 3 + 2] * SD, sp = Math.hypot(vx, vy);
      const dx = sp > 0.001 ? vx / sp : 0, dy = sp > 0.001 ? vy / sp : 1;
      const len = kind === 12 ? 2.4 + Math.min(sp * 0.2, 2) : 1 + Math.min(sp * 0.36, 4.5);
      ext = s * len;
      toUv = (px, py) => { const qx = (px - sx) / s, qy = -(py - sy) / s; return [(qx * dx + qy * dy) / len, (-qx * dy + qy * dx) / 0.5]; };
    } else {
      const c = Math.cos(rot), si = Math.sin(rot);
      toUv = (px, py) => { const qx = (px - sx) / s, qy = -(py - sy) / s; return [c * qx + si * qy, -si * qx + c * qy]; };
    }
    const x0 = Math.max(0, Math.floor(sx - ext - 1)), x1 = Math.min(b.w - 1, Math.ceil(sx + ext + 1));
    const y0 = Math.max(0, Math.floor(sy - ext - 1)), y1 = Math.min(b.h - 1, Math.ceil(sy + ext + 1));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const [u, v] = toUv(px + 0.5, py + 0.5);
      if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
      P_FS.set('vUv', [u, v]);
      const col = run(P_FS);
      if (col) put(b, px, py, col, additive);
    }
  }
}

function drawSplats(b: Buf, cam: Cam, fx: any) {
  const geo = fx.splatGeo, n = geo.instanceCount;
  const P = geo.attributes.iPos.array, C = geo.attributes.iColor.array, D = geo.attributes.iData.array;
  for (let i = 0; i < n; i++) {
    const size = D[i * 4], rot = D[i * 4 + 1];
    SPLAT.set('vColor', [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]]); SPLAT.set('vSeed', D[i * 4 + 2]); SPLAT.set('vAlpha', D[i * 4 + 3]);
    const [sx, sy] = project(cam, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const s = size * cam.ppm, c = Math.cos(rot), si = Math.sin(rot);
    for (let py = Math.max(0, Math.floor(sy - s)); py <= Math.min(b.h - 1, Math.ceil(sy + s)); py++) for (let px = Math.max(0, Math.floor(sx - s)); px <= Math.min(b.w - 1, Math.ceil(sx + s)); px++) {
      const wx = (px + 0.5 - sx) / s, wz = (py + 0.5 - sy) / (s * SD);
      const u = c * wx + si * wz, v = -si * wx + c * wz;
      if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
      SPLAT.set('vUv', [u, v]);
      const col = run(SPLAT);
      if (col) put(b, px, py, col, false);
    }
  }
}

/** a triangle list on the screen with interpolated varyings (the slashes' arcs and the drawn lightning) */
function triangles(b: Buf, pts: [number, number][], vary: (i: number) => Record<string, number | number[]>, tris: number[], prog: Program) {
  const lerp = (a: number | number[], bb: number | number[], c: number | number[], l0: number, l1: number, l2: number) =>
    typeof a === 'number' ? a * l0 + (bb as number) * l1 + (c as number) * l2 : (a as number[]).map((x, k) => x * l0 + (bb as number[])[k] * l1 + (c as number[])[k] * l2);
  for (let t = 0; t < tris.length; t += 3) {
    const [ia, ib, ic] = [tris[t], tris[t + 1], tris[t + 2]];
    const [x0, y0] = pts[ia], [x1, y1] = pts[ib], [x2, y2] = pts[ic];
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(det) < 1e-9) continue;
    const va = vary(ia), vb = vary(ib), vc = vary(ic);
    for (let py = Math.max(0, Math.floor(Math.min(y0, y1, y2))); py <= Math.min(b.h - 1, Math.ceil(Math.max(y0, y1, y2))); py++) {
      for (let px = Math.max(0, Math.floor(Math.min(x0, x1, x2))); px <= Math.min(b.w - 1, Math.ceil(Math.max(x0, x1, x2))); px++) {
        const X = px + 0.5, Y = py + 0.5;
        const l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / det, l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / det, l2 = 1 - l0 - l1;
        if (l0 < 0 || l1 < 0 || l2 < 0) continue;
        for (const k of Object.keys(va)) prog.set(k, lerp(va[k], vb[k], vc[k], l0, l1, l2));
        const col = run(prog);
        if (col) put(b, px, py, col, false);
      }
    }
  }
}

function drawSlashes(b: Buf, cam: Cam, fx: any) {
  for (const s of fx.slashes) {
    if (!s.m.visible) continue;
    s.m.updateMatrixWorld(true);
    const g = s.m.geometry, pos = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
    const pts: [number, number][] = [];
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(s.m.matrixWorld); pts.push(project(cam, v.x, v.y, v.z)); }
    SLASH.set('uK', s.mat.uniforms.uK.value); SLASH.set('uColor', s.mat.uniforms.uColor.value.toArray());
    triangles(b, pts, (i) => ({ vUv: [uv.getX(i), uv.getY(i)] }), Array.from(g.index.array), SLASH);
  }
}

function drawBolts(b: Buf, cam: Cam, fx: any) {
  const n = fx.boltGeo.drawRange.count;
  if (!n) return;
  const P = fx.boltPos, C = fx.boltCol, S = fx.boltSide, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) pts.push(project(cam, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  triangles(b, pts, (i) => ({ vCol: [C[i * 4], C[i * 4 + 1], C[i * 4 + 2], C[i * 4 + 3]], vSide: S[i] }), Array.from({ length: n }, (_, i) => i), BOLT);
}

function drawFx(b: Buf, cam: Cam, fx: any) {
  drawSplats(b, cam, fx);
  drawPool(b, cam, fx.solid, false);
  drawPool(b, cam, fx.add, true);
  drawSlashes(b, cam, fx);
  drawBolts(b, cam, fx);
}

/** supersampled buffer → 8-bit picture */
const down = (b: Buf, ss: number): Uint8Array => {
  const w = b.w / ss, h = b.h / ss, out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let acc = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) acc += b.rgb[((y * ss + j) * b.w + x * ss + i) * 3 + c];
    out[(y * w + x) * 3 + c] = Math.round(Math.min(1, Math.max(0, acc / (ss * ss))) * 255);
  }
  return out;
};

// ================================================================ 1. the shapes at four moments of their life
const SS = 2, CELL = 116, MOM = [0.1, 0.35, 0.6, 0.86];
/** the pool's fade at life k (as Pool.update writes it) */
function fadeAt(kind: number, k: number) {
  const hold = [K.drop, K.heart, K.bubble, K.leaf, K.chunk, K.bang].includes(kind as never);
  const flat = kind === K.ring || kind === K.shock;
  if (hold) return Math.min(1, k * 14) * (k > 0.75 && kind !== K.bubble && kind !== K.bang ? 1 - (k - 0.75) / 0.25 : 1);
  return Math.min(1, Math.min(1, k * 9) * (1 - k) ** (flat ? 1.1 : kind === K.dust ? 0.9 : 1.4) * (kind === K.pool ? 1 : 1.6));
}
interface Shape { kind?: number; colour: string; slash?: boolean; bolt?: boolean; splat?: boolean }
const SHAPES: Shape[] = [
  { kind: K.dust, colour: '#e2cfb2' }, { kind: K.drop, colour: '#ff7a8a' },
  { kind: K.spark, colour: '#ffb04a' }, { kind: K.ring, colour: '#ffd76a' },
  { kind: K.star, colour: '#ffe27a' }, { kind: K.pool, colour: '#3aff8a' },
  { kind: K.heart, colour: '#5af08a' }, { kind: K.shock, colour: '#ffd76a' },
  { kind: K.bubble, colour: '#ffb0e0' }, { kind: K.leaf, colour: '#7ccf52' },
  { kind: K.wind, colour: '#ffd6ee' }, { kind: K.chunk, colour: '#8a6a50' },
  { kind: K.bang, colour: '#ffe23a' }, { kind: K.glow, colour: '#ffb04a' },
  { slash: true, colour: '#ffa81c' }, { bolt: true, colour: '#3ad8ff' },
  { splat: true, colour: '#e86a86' }, { kind: K.dust, colour: '#ff6fc4' },
];
function shapeCell(sh: Shape, k: number, ox: number): Uint8Array {
  const W = CELL * SS, b = ground(W, W, ox * SS);
  const half = W * 0.44;
  if (sh.kind !== undefined) {
    const kind = sh.kind, add = [K.glow, K.spark, K.ring, K.star, K.pool, K.shock].includes(kind as never);
    const c = new THREE.Color(sh.colour);
    P_FS.set('uAdd', add ? 1 : 0); P_FS.set('vColor', [c.r, c.g, c.b]); P_FS.set('vKind', kind); P_FS.set('vSeed', 0.37); P_FS.set('vK', k);
    P_FS.set('vAlpha', fadeAt(kind, k) * (kind === K.ring || kind === K.shock || kind === K.pool ? 0.9 : 1));
    const stretch = kind === K.spark || kind === K.wind, len = kind === K.wind ? 3.6 : 3.16;
    for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
      let u = (px + 0.5 - W / 2) / half, v = -(py + 0.5 - W / 2) / half;
      if (stretch) v = (v * len) / 0.5; // the stroke runs left to right, as wide as the shader makes it
      if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
      P_FS.set('vUv', [u, v]);
      const col = run(P_FS);
      if (col) put(b, px, py, col, add);
    }
  } else if (sh.slash) {
    const c = new THREE.Color(sh.colour);
    SLASH.set('uK', k * 0.8); SLASH.set('uColor', [c.r, c.g, c.b]);
    for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
      const X = (px + 0.5 - W / 2) / half, Y = -(py + 0.5 - W / 2) / half + 0.55, r = Math.hypot(X, Y), a = Math.atan2(X, Y);
      const u = a / 2.7 + 0.5;
      if (u < 0 || u > 1) continue;
      const inner = 1 - 0.46 * Math.sin(u * Math.PI);
      if (r < inner || r > 1) continue;
      SLASH.set('vUv', [u, (r - inner) / (1 - inner)]);
      const col = run(SLASH);
      if (col) put(b, px, py, col, false);
    }
  } else if (sh.bolt) {
    const fx = new Fx() as any, life = 0.34;
    fx.bolt([new THREE.Vector3(-0.85, 0, 0.35), new THREE.Vector3(0.1, 0, -0.25), new THREE.Vector3(0.85, 0, 0.3)], sh.colour, life, 0.06);
    for (let t = 0; t < k * life; t += 1 / 60) fx.update(1 / 60);
    const cam: Cam = { cx: 0, cz: 0, gy: 0, ppm: half, w: W, h: W };
    // seen from straight above for the shapes
    const P = fx.boltPos, n = fx.boltGeo.drawRange.count, pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push([cam.w / 2 + P[i * 3] * cam.ppm, cam.h / 2 + P[i * 3 + 2] * cam.ppm]);
    triangles(b, pts, (i) => ({ vCol: [fx.boltCol[i * 4], fx.boltCol[i * 4 + 1], fx.boltCol[i * 4 + 2], fx.boltCol[i * 4 + 3]], vSide: fx.boltSide[i] }), Array.from({ length: n }, (_, i) => i), BOLT);
  } else if (sh.splat) {
    const c = new THREE.Color(sh.colour);
    SPLAT.set('vColor', [c.r, c.g, c.b]); SPLAT.set('vSeed', 0.2 + k * 0.5); SPLAT.set('vAlpha', 1);
    for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
      const u = (px + 0.5 - W / 2) / half, v = (py + 0.5 - W / 2) / half;
      SPLAT.set('vUv', [u, v]);
      const col = run(SPLAT);
      if (col) put(b, px, py, col, false);
    }
  }
  return down(b, SS);
}

// ================================================================ 2. whole moments of the fight
const SW = 236, SH = 176, PPM = 54;
type Setup = (fx: any, kfx: any, sim: any) => void;
function sceneCell(setup: Setup, at: number, ox: number, frame = false): Uint8Array {
  seed = 777;
  const fx = new Fx() as any;
  const blob = { id: 1, x: 0, z: 0, r: 0.85, alive: true };
  const foe = { id: 2, x: 1.4, z: -0.1, r: 0.55, sp: 'zwick', max: 30 };
  const foe2 = { id: 3, x: -1.2, z: -1.3, r: 0.55, sp: 'falter', max: 22 };
  const sim = { held: { def: { id: 'uma' }, ready: false, shield: 0, shieldT: 0 }, blobs: [blob], main: blob, enemies: [foe, foe2], shots: [] as any[], meteors: [] };
  const kfx = new KampfFx({ fx, rig: { shake() {} } as never, audio: { play() {} } as never, sim: () => sim as never, view: () => undefined, stop() {}, flash() {}, pan: () => 0, number() {} });
  setup(fx, kfx, sim);
  for (let t = 0; t < at; t += 1 / 60) {
    for (const s of sim.shots) { s.x += s.vx / 60; s.z += s.vz / 60; }
    if (frame) kfx.frame(1 / 60, true);
    fx.update(1 / 60);
  }
  if (frame) { kfx.frame(0, true); fx.update(0); }
  const W = SW * SS, H = SH * SS, b = ground(W, H, ox * SS);
  drawFx(b, { cx: 0.2, cz: -0.2, gy: groundHeight(0, 0), ppm: PPM * SS, w: W, h: H }, fx);
  return down(b, SS);
}

const gy = (x: number, z: number) => groundHeight(x, z);
const SCENES: [string, Setup, number[], boolean?][] = [
  ['Tackle-Aufprall (Krit)', (fx, kfx, sim) => {
    const f = sim.enemies[0], cx = f.x - 0.35, cz = f.z, y = gy(f.x, f.z) + 0.5;
    const ev = { e: 'hit', id: f.id, x: f.x, z: f.z, amount: 14, crit: true, source: 'tackle', dx: 1, dz: 0, dummy: false };
    // the director's own lines (src/game/game.ts, 'hit')
    fx.burst(cx, y, cz, { n: 12, kind: K.spark, colour: '#ffb07a', colour2: '#fff6d8', speed: 5.5, up: 0.7, size: 0.08, life: 0.2, drag: 4.5, dx: 0.5, dz: 0 });
    fx.burst(cx, y, cz, { n: 8, kind: K.drop, add: false, colour: '#c8902c', colour2: '#ffffff', speed: 3, up: 1.15, size: 0.085, life: 0.75, grav: 13, drag: 0.6, floor: true, splat: true, dx: 1, dz: 0 });
    fx.burst(cx, y, cz, { n: 1, kind: K.star, colour: '#ffb07a', speed: 0, up: 0, size: 0.7, grow: 0.12, life: 0.13 });
    kfx.event(ev); kfx.hit(ev, cx, y, cz);
  }, [0.07, 0.26]],
  ['Scheren-Schnitt', (fx, kfx, sim) => {
    const f = sim.enemies[0], y = gy(f.x, f.z) + 0.5, yaw = Math.atan2(1, 0);
    fx.slash(f.x - 0.5, y + 0.05, f.z, yaw + 0.25, 0.85, '#ffa81c', -0.25, 0.5);
    fx.slash(f.x - 0.5, y + 0.05, f.z, yaw - 0.25, 0.85, '#ffd45a', -0.25, Math.PI - 0.5);
    fx.burst(f.x - 0.35, y, f.z, { n: 6, kind: K.spark, colour: '#ffc23a', colour2: '#fff6d8', speed: 3.8, up: 0.7, size: 0.08, life: 0.2, drag: 4.5, dx: 0.5, dz: 0 });
    kfx.event({ e: 'hit', id: f.id, x: f.x, z: f.z, amount: 8, crit: false, source: 'schere', dx: 1, dz: 0, dummy: false });
  }, [0.07, 0.17]],
  ['Flügel-Sturz', (fx, kfx, sim) => {
    const f = sim.enemies[0], y = gy(f.x, f.z) + 0.5;
    kfx.event({ e: 'attack', who: 1, part: 'fluegel', dur: 0.6, tx: f.x, tz: f.z });
    kfx.event({ e: 'dive', who: 1 });
    fx.ground(0, 0, 0.5, 2.2, 0.4, '#ff8ad8', K.ring, 0.8);
    fx.slash(f.x, y, f.z, Math.atan2(1, 0) + 1.4, 1.0, '#ff4ab4', 0.1, 0.3);
    kfx.event({ e: 'hit', id: f.id, x: f.x, z: f.z, amount: 8, crit: false, source: 'fluegel', dx: 1, dz: 0, dummy: false });
  }, [0.1, 0.24]],
  ['Panzer-Beben', (fx, kfx) => {
    const r = 2.2;
    fx.ground(0, 0, 0.5, r * 1.2, 0.55, '#52f0c8', K.shock, 1);
    fx.ground(0, 0, 0.2, r * 1.05, 0.7, '#e8fff6', K.ring, 0.8, 0.14, 0.07);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU, rx = Math.cos(a) * r * 0.7, rz = Math.sin(a) * r * 0.7;
      fx.burst(rx, gy(rx, rz) + 0.15, rz, { n: 2, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#d8b0d0', speed: 1.8, up: 1, size: 0.3, grow: 0.85, life: 0.62, alpha: 0.72, dx: Math.cos(a), dz: Math.sin(a) });
    }
    kfx.event({ e: 'slam', x: 0, z: 0, r });
  }, [0.14, 0.4]],
  ['Spucke fliegt und platzt', (fx, kfx, sim) => {
    sim.shots.push({ id: 9, x: -0.9, z: 0.3, vx: 3, vz: -0.4, life: 1, foe: true, hero: undefined });
    kfx.event({ e: 'shot', shot: 9, foe: true });
    kfx.event({ e: 'burst', x: 1.4, z: -0.1, foe: true, r: 0.9 });
    fx.burst(1.4, gy(1.4, -0.1) + 0.55, -0.1, { n: 11, kind: K.spark, colour: '#ff6ab8', colour2: '#ffffff', speed: 4.2, up: 0.7, size: 0.08, life: 0.3, drag: 3 });
    fx.ground(1.4, -0.1, 0.2, 0.9, 0.32, '#ff6ab8', K.shock, 0.55);
  }, [0.06, 0.22], true],
  ['Leuchtfühler-Blitz', (fx, kfx, sim) => {
    const [a, b2] = sim.enemies;
    const pts = [new THREE.Vector3(0, gy(0, 0) + 1.2, 0), new THREE.Vector3(a.x, gy(a.x, a.z) + 0.7, a.z), new THREE.Vector3(b2.x, gy(b2.x, b2.z) + 0.7, b2.z)];
    fx.bolt(pts, '#3ad8ff', 0.34, 0.12);
    for (const p of pts.slice(1)) {
      fx.burst(p.x, p.y, p.z, { n: 10, kind: K.spark, colour: '#8af4ff', speed: 5, up: 0.6, size: 0.1, life: 0.3, drag: 3 });
      fx.ground(p.x, p.z, 0.9, 1.3, 0.22, '#3ac8ff', K.pool, 0.4);
    }
    kfx.event({ e: 'zap', pts: [[0, 0], [a.x, a.z], [b2.x, b2.z]], who: 1 });
  }, [0.05, 0.16]],
  ['Heilen', (fx, kfx) => {
    const p = { x: 0, y: gy(0, 0) + 0.8, z: 0 };
    for (let i = 0; i < 3; i++) fx.ground(p.x, p.z, 0.4, 2.4 + i * 0.5, 0.7, '#5aff9a', K.ring, 0.9, 0.14, i * 0.13);
    fx.burst(p.x, p.y - 0.4, p.z, { n: 18, kind: K.heart, add: false, colour: '#5af08a', colour2: '#c8ffd8', speed: 1.8, up: 2.2, size: 0.19, life: 1.2, delay: 0.35, spin: 1.5 });
    fx.burst(p.x, p.y - 0.5, p.z, { n: 30, kind: K.star, colour: '#8affb8', speed: 1.4, up: 3, size: 0.22, life: 0.9, delay: 0.4, spread: 0.8 });
    fx.ground(p.x, p.z, 2.4, 2.6, 0.8, '#3aff8a', K.pool, 0.75);
    kfx.event({ e: 'heal', who: 1, amount: 20 });
  }, [0.45, 0.85]],
  ['Tod-Plopp', (fx, kfx, sim) => {
    const f = sim.enemies[0], y = gy(f.x, f.z) + 0.55, colour = '#c8902c';
    fx.burst(f.x, y, f.z, { n: 22, kind: K.drop, add: false, colour, colour2: '#ffe0f0', speed: 4.6, up: 1.25, size: 0.15, life: 0.95, grav: 14, drag: 0.4, floor: true, splat: true });
    fx.burst(f.x, y, f.z, { n: 14, kind: K.spark, colour, colour2: '#fff2d8', speed: 6.5, up: 0.8, size: 0.08, life: 0.3, drag: 3.5 });
    fx.burst(f.x, y, f.z, { n: 1, kind: K.star, colour: '#fff2d8', speed: 0, up: 0, size: 0.8, grow: 0.25, life: 0.16 });
    fx.ground(f.x, f.z, 0.3, 1.6, 0.34, colour, K.shock, 0.6);
    fx.splat(f.x, f.z, 1.15, new THREE.Color(colour).multiplyScalar(0.82), 11);
    kfx.event({ e: 'kill', id: f.id, sp: 'zwick', x: f.x, z: f.z, xp: 10, dna: 1 });
  }, [0.08, 0.3]],
  ['Level-up', (fx, kfx) => {
    const p = { x: 0, y: gy(0, 0) + 0.8, z: 0 };
    fx.ground(p.x, p.z, 0.3, 3.6, 0.7, '#ffd76a', K.shock, 1);
    fx.ground(p.x, p.z, 2.6, 2.8, 0.9, '#ffc040', K.pool, 0.9);
    fx.burst(p.x, p.y - 0.6, p.z, { n: 44, kind: K.spark, colour: '#ffd76a', colour2: '#ffffff', speed: 4, up: 2.6, size: 0.13, life: 0.8, spread: 0.9, drag: 1.4 });
    kfx.event({ e: 'levelup', level: 3 });
  }, [0.22, 0.5]],
];

// ================================================================ the sheet
const GAP = 4;
const sheetW = 8 * CELL + 7 * GAP;
const rowsA = Math.ceil(SHAPES.length / 2);
const sceneCols = 4, rowsB = Math.ceil((SCENES.length * 2) / sceneCols);
const sceneW = Math.floor((sheetW - (sceneCols - 1) * GAP) / sceneCols);
if (sceneW !== SW) console.log(`(Szenen ${SW} px breit, Platz ${sceneW})`);
const sheetH = rowsA * (CELL + GAP) + 10 + rowsB * (SH + GAP);
const out = new Uint8Array(sheetW * sheetH * 3).fill(28);
const blit = (rgb: Uint8Array, w: number, h: number, ox: number, oy: number) => { for (let y = 0; y < h; y++) out.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), ((oy + y) * sheetW + ox) * 3); };

const t0 = Date.now();
SHAPES.forEach((sh, i) => {
  const row = Math.floor(i / 2), half = i % 2;
  MOM.forEach((k, j) => {
    const col = half * 4 + j;
    blit(shapeCell(sh, k, col * CELL), CELL, CELL, col * (CELL + GAP), row * (CELL + GAP));
  });
});
console.log(`Formen: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const oyB = rowsA * (CELL + GAP) + 10;
let n = 0;
for (const [name, setup, moments, frame] of SCENES) {
  const t1 = Date.now();
  for (const at of moments) {
    const col = n % sceneCols, row = Math.floor(n / sceneCols);
    blit(sceneCell(setup, at, col * SW, frame), SW, SH, col * (SW + GAP), oyB + row * (SH + GAP));
    n++;
  }
  console.log(`  ${name}: ${((Date.now() - t1) / 1000).toFixed(1)} s`);
}

function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const crcT = new Uint32Array(256).map((_, n0) => { let c = n0; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type, 'ascii'), data]); const s = Buffer.alloc(4); s.writeUInt32BE(crc(body)); return Buffer.concat([len, body, s]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const file = resolve(here, '../docs/ansehen/effekte-gemalt.png');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, png(sheetW, sheetH, out));
console.log(`→ ${file} (${sheetW} × ${sheetH})`);
