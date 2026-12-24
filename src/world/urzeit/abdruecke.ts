/** Abdrücke im Boden (Gespräch 6, Lowkey: „echtere Umwelt“): flat ground details that lie on the painted ground of every planet.
 *
 * - Fossils, 1.5–3 m: pinnate fern fronds (two kinds) and a dragonfly's wing pair with its veins, pressed into the ground, often on a soft plate of
 *   stone / ice / earth; a few small spiral fossils (0.4–0.7 m) on the side. Never on the blob's lanes, never under water, never on ice / lava cells.
 * - Small things, loosely strewn: flat tufts (moss, lichen, hoar frost, glowing crumbs, crystal splinters, cracks) and 3D pebbles in small groups,
 *   a few round every fossil.
 * - Each planet its look (`STIL`; an unknown planet plays in Moosmond's): moosmond dark moss-and-earth prints, zuckerfrost blue fronds under
 *   ice with white cracks and glints, glutklumpen pale prints on basalt plates whose seams glow, kristallgarten mother-of-pearl, sturmriese ochre
 *   in sandstone. `dichte` scales how many (0 = off).
 *
 * Cheap: ONE shared atlas (1024², painted once per session in JS into a Uint8Array, a new DataTexture per build that goes with the material),
 * ONE merged see-through mesh for all flat things (it follows the ground's height, lifted 2 cm, polygon offset) and ONE merged lit mesh for the
 * pebbles – 2 draw calls, well under 20 000 triangles on the factory level. The flat mesh is lit like the ground itself (same light formula; the
 * ground's shadow textures and light colours are borrowed at render time from the mesh named 'ground'), so it sits in shade and sun like paint.
 * Under Node nothing needs graphics: the atlas is plain numbers and the shader's textures are plain readers of them (`Leser`, read by the offline
 * picture tools/vorschau-welt.mts), so the world's own bookkeeping (src/world/world.ts counts only what it made) stays exact; `onBeforeRender`
 * never runs there. Random only from `s.r` (one draw) → `rng`.
 *
 * Checked by tools/urzeit-abdruecke-check.mts. */
import * as THREE from 'three';
import { noise2, rng } from '../../core/math.ts';
import { at, Builder, rockGeo } from '../../gfx/builder.ts';
import { litMaterial } from '../../gfx/materials.ts';
import { SHARED } from '../../gfx/shared.ts';
import { BOULDERS, GRID, groundChar, groundHeight, HALF_X, HALF_Z, STALKS } from '../../game/layout.ts';
import type { Streu } from '../props.ts';
import { themaFuer } from '../themen/index.ts';

// ================================================================ the planets' looks
interface Tupf { /** sub-cell of the detail cell (0–15) */ zelle: number; /** palette 0 / 1 */ farbe: 0 | 1 }
interface Stil {
  /** how many on the factory field (scaled with the field by `s.count`): fossils, pebble groups, flat tufts; small spiral fossils */
  abdruecke: number; kiesel: number; tupfen: number; spiralen: number;
  /** chance of a wing (else a fern) */
  fluegel: number;
  /** the pressed print, its alpha; the plate round it, its alpha; relief depth (m per unit); seam: 0 dark lines, else the glow / ice */
  ton: string; tonA: number; platte: string; platteA: number; relief: number;
  glut: string; glutK: number; eis: number; perl: number; fuge: number;
  /** flat tufts: two palettes (dark, light) and their glow */
  tupfen0: [string, string]; tupfen1: [string, string]; glut0: string; glut1: string; tupfA: number;
  tupfArten: Tupf[]; tupfGroesse: [number, number];
  /** pebbles */
  kieselArt: 'stein' | 'moos' | 'zucker' | 'glut' | 'kristall';
  kieselFarben: string[]; kieselGloss: number; kieselGroesse: [number, number];
}

const T = (zelle: number, farbe: 0 | 1): Tupf => ({ zelle, farbe });
/** the five looks; the numbers are meant for the factory field (33 × 41 first drawn; `s.count` grows them with the field) */
export const STIL: Readonly<Record<string, Stil>> = {
  moosmond: {
    abdruecke: 4, kiesel: 9, tupfen: 20, spiralen: 1.5, fluegel: 0.25,
    ton: '#1a2410', tonA: 0.82, platte: '#6b6232', platteA: 0.42, relief: 0.026,
    glut: '#000000', glutK: 0, eis: 0, perl: 0, fuge: 0.35,
    tupfen0: ['#3f7a1e', '#9cc843'], tupfen1: ['#9aa968', '#e1dfa2'], glut0: '#000000', glut1: '#000000', tupfA: 0.85,
    tupfArten: [T(0, 0), T(1, 0), T(0, 0), T(2, 1), T(3, 1), T(6, 1)], tupfGroesse: [0.3, 0.7],
    kieselArt: 'moos', kieselFarben: ['#7d8378', '#93978a', '#6a6f66'], kieselGloss: 0.2, kieselGroesse: [0.06, 0.15],
  },
  zuckerfrost: {
    abdruecke: 4, kiesel: 8, tupfen: 18, spiralen: 1, fluegel: 0.2,
    ton: '#2d4c72', tonA: 0.55, platte: '#d8ecfb', platteA: 0.3, relief: 0.006,
    glut: '#000000', glutK: 0, eis: 1, perl: 0, fuge: 0,
    tupfen0: ['#cfe3f7', '#ffffff'], tupfen1: ['#f2bcd6', '#fff0f6'], glut0: '#000000', glut1: '#000000', tupfA: 0.8,
    tupfArten: [T(4, 0), T(5, 0), T(4, 0), T(6, 1), T(7, 1)], tupfGroesse: [0.3, 0.65],
    kieselArt: 'zucker', kieselFarben: ['#fbe6ef', '#f4d2e2', '#eaf4fb'], kieselGloss: 0.6, kieselGroesse: [0.05, 0.12],
  },
  glutklumpen: {
    abdruecke: 4, kiesel: 8, tupfen: 16, spiralen: 1, fluegel: 0.15,
    ton: '#a8988f', tonA: 0.6, platte: '#2f272c', platteA: 0.62, relief: 0.02,
    glut: '#ff7418', glutK: 1.15, eis: 0, perl: 0, fuge: 0,
    tupfen0: ['#2c2023', '#4c3a36'], tupfen1: ['#3a2b2b', '#5a4038'], glut0: '#ffa030', glut1: '#ff6a14', tupfA: 0.85,
    tupfArten: [T(6, 0), T(7, 0), T(6, 0), T(10, 1), T(11, 1)], tupfGroesse: [0.3, 0.7],
    kieselArt: 'glut', kieselFarben: ['#3a3034', '#2b2428', '#4a3e40'], kieselGloss: 0.25, kieselGroesse: [0.06, 0.15],
  },
  kristallgarten: {
    abdruecke: 4, kiesel: 8, tupfen: 18, spiralen: 1, fluegel: 0.45,
    ton: '#d4a2e2', tonA: 0.52, platte: '#8a6aae', platteA: 0.16, relief: 0.012,
    glut: '#000000', glutK: 0, eis: 0, perl: 1, fuge: 0.25,
    tupfen0: ['#8f62c8', '#f1dcff'], tupfen1: ['#86ad2e', '#d9e46a'], glut0: '#000000', glut1: '#000000', tupfA: 0.85,
    tupfArten: [T(8, 0), T(9, 0), T(8, 0), T(0, 1), T(1, 1)], tupfGroesse: [0.3, 0.65],
    kieselArt: 'kristall', kieselFarben: ['#b993e6', '#d9c2f5', '#7d5aa8'], kieselGloss: 0.85, kieselGroesse: [0.06, 0.15],
  },
  sturmriese: {
    abdruecke: 4, kiesel: 9, tupfen: 18, spiralen: 1, fluegel: 0.6,
    ton: '#6a3616', tonA: 0.6, platte: '#dca062', platteA: 0.26, relief: 0.02,
    glut: '#000000', glutK: 0, eis: 0, perl: 0, fuge: 0.45,
    tupfen0: ['#94541f', '#e2a860'], tupfen1: ['#a8902a', '#ead060'], glut0: '#000000', glut1: '#000000', tupfA: 0.85,
    tupfArten: [T(6, 0), T(7, 0), T(6, 0), T(2, 1), T(3, 1)], tupfGroesse: [0.3, 0.7],
    kieselArt: 'stein', kieselFarben: ['#b8743a', '#8f5228', '#d29558'], kieselGloss: 0.2, kieselGroesse: [0.06, 0.16],
  },
};

/** how much each planet strews (1 = as in `STIL`, 0 = nothing); a theme or the GM may turn it down */
export const DICHTE: Record<string, number> = { moosmond: 1, zuckerfrost: 1, glutklumpen: 1, kristallgarten: 1, sturmriese: 1 };

// ================================================================ the atlas (painted once, plain numbers)
/** atlas side; cells of 512: 0 fern A, 1 fern B, 2 wing pair, 3 small things (4 × 4 sub-cells of 128) */
export const ATLAS = 1024;
const CELL = 512, SUB = 128;
/** sub-cells of cell 3: 0/1 moss, 2/3 lichen, 4/5 hoar frost, 6/7 crumbs, 8/9 crystal splinters, 10/11 cracks, 12/13 spiral fossils */
const SPIRALE = [12, 13];

class Mal {
  readonly r = new Float32Array(ATLAS * ATLAS);
  readonly g = new Float32Array(ATLAS * ATLAS);
  readonly b = new Float32Array(ATLAS * ATLAS);
  /** painting stays inside this rectangle (x0, y0, x1, y1), so no cell bleeds into the next */
  clip = [0, 0, ATLAS, ATLAS];
  private box(x0: number, y0: number, x1: number, y1: number) {
    return [Math.max(this.clip[0], Math.floor(x0)), Math.max(this.clip[1], Math.floor(y0)), Math.min(this.clip[2] - 1, Math.ceil(x1)), Math.min(this.clip[3] - 1, Math.ceil(y1))];
  }
  /** a rounded stroke from a to b, radius ra → rb; `v` at its middle line, rounded towards its sides (a groove) */
  strich(ch: Float32Array, ax: number, ay: number, bx: number, by: number, ra: number, rb: number, v: number) {
    const m = Math.max(ra, rb) + 2;
    const [x0, y0, x1, y1] = this.box(Math.min(ax, bx) - m, Math.min(ay, by) - m, Math.max(ax, bx) + m, Math.max(ay, by) + m);
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
      const rr = ra + (rb - ra) * t, d = Math.hypot(px - ax - vx * t, py - ay - vy * t);
      if (d > rr + 1) continue;
      const cov = Math.max(0, Math.min(1, rr + 0.5 - d)), prof = Math.sqrt(Math.max(0, 1 - (d / Math.max(rr, 0.5)) ** 2));
      const val = v * cov * (0.55 + 0.45 * prof), i = y * ATLAS + x;
      if (val > ch[i]) ch[i] = val;
    }
  }
  /** an oval round cx, cy (radii rx along `ang`, ry across), rounded like a cushion / a dent */
  oval(ch: Float32Array, cx: number, cy: number, rx: number, ry: number, ang: number, v: number) {
    const m = Math.max(rx, ry) + 2;
    const [x0, y0, x1, y1] = this.box(cx - m, cy - m, cx + m, cy + m);
    const c = Math.cos(ang), s = Math.sin(ang), k = Math.min(rx, ry);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const lx = dx * c + dy * s, ly = -dx * s + dy * c, q = Math.hypot(lx / rx, ly / ry);
      if (q > 1 + 2 / k) continue;
      const cov = Math.max(0, Math.min(1, 0.5 - (q - 1) * k)), prof = Math.sqrt(Math.max(0, 1 - q * q));
      const val = v * cov * (0.5 + 0.5 * prof), i = y * ATLAS + x;
      if (val > ch[i]) ch[i] = val;
    }
  }
  /** the soft plate under a fossil: an oval round cx, cy (half axes a along `ang`, b across) with a ragged rim; its seam (a crack along the
   * rim) goes into B, and `risse` cracks run in from the rim */
  platte(cx: number, cy: number, a: number, b: number, ang: number, q: () => number, risse: number) {
    const [x0, y0, x1, y1] = this.box(cx - a - b, cy - a - b, cx + a + b, cy + a + b);
    const c = Math.cos(ang), s = Math.sin(ang), seed = q() * 100;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      const w = (noise2(x * 0.018 + seed, y * 0.018) - 0.5) * 0.34 + (noise2(x * 0.06 - seed, y * 0.06) - 0.5) * 0.08;
      const r = Math.hypot(lx / a, ly / b) + w;
      const i = y * ATLAS + x;
      const plate = 1 - smoothstep(0.86, 1.0, r);
      if (plate > this.g[i]) this.g[i] = plate;
      // the seam runs only along parts of the rim
      const seam = Math.exp(-(((r - 0.95) / 0.022) ** 2)) * 0.9 * smoothstep(0.45, 0.62, noise2(x * 0.012 - seed, y * 0.012 + seed));
      if (seam > this.b[i]) this.b[i] = seam;
    }
    for (let k = 0; k < risse; k++) {
      // a crack from the rim inwards, wandering
      const from = q() * Math.PI * 2;
      let x = cx + Math.cos(from) * a * 0.92 * c - Math.sin(from) * b * 0.92 * s, y = cy + Math.cos(from) * a * 0.92 * s + Math.sin(from) * b * 0.92 * c;
      let dir = Math.atan2(cy - y, cx - x) + (q() - 0.5) * 0.9;
      const steps = 5 + Math.floor(q() * 6);
      for (let j = 0; j < steps; j++) {
        const len = 9 + q() * 10, nx = x + Math.cos(dir) * len, ny = y + Math.sin(dir) * len;
        this.strich(this.b, x, y, nx, ny, 1.6 - j * 0.1, 1.4 - j * 0.1, 0.85);
        x = nx; y = ny; dir += (q() - 0.5) * 0.9;
      }
    }
  }
  pack(): Uint8Array {
    const out = new Uint8Array(ATLAS * ATLAS * 4);
    for (let i = 0; i < ATLAS * ATLAS; i++) {
      out[i * 4] = Math.round(Math.min(1, this.r[i]) * 255);
      out[i * 4 + 1] = Math.round(Math.min(1, this.g[i]) * 255);
      out[i * 4 + 2] = Math.round(Math.min(1, this.b[i]) * 255);
      out[i * 4 + 3] = 255;
    }
    return out;
  }
}
function smoothstep(a: number, b: number, x: number) { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
/** a fixed jitter per grid cell (no Math.random): two numbers 0–1 */
function jitter(ix: number, iy: number): [number, number] {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  const a = (h >>> 0) / 4294967296;
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35); h ^= h >>> 15;
  return [a, (h >>> 0) / 4294967296];
}

/** a pinnate fern frond in the cell at ox, oy: stem from below to the top, `bend` sideways, `n` pinna pairs */
function farn(m: Mal, ox: number, oy: number, q: () => number, bend: number, lean: number, n: number, laenge = 0.84, bx = 0.5, by = 0.93, platte = true) {
  const L = laenge * CELL;
  const base = { x: ox + bx * CELL, y: oy + by * CELL };
  const cl = Math.cos(lean), sl = Math.sin(lean);
  const rot = (x: number, y: number) => ({ x: base.x + x * cl - y * sl, y: base.y + x * sl + y * cl });
  const P = (t: number) => rot(bend * L * t * t * 0.5, -L * t);
  const Tn = (t: number) => { const tx = bend * L * t, ty = -L, l = Math.hypot(tx, ty); const r = rot(tx / l, ty / l); return { x: r.x - base.x, y: r.y - base.y }; };
  let widest = 0;
  for (let i = 0; i < n; i++) { const t = 0.08 + (0.86 * i) / n; widest = Math.max(widest, pinnaLen(t)); }
  if (platte) {
    const mid = P(0.48), tm = Tn(0.48);
    m.platte(mid.x, mid.y, L * 0.6, widest * L * 1.3, Math.atan2(tm.y, tm.x), q, 2 + Math.floor(q() * 2));
  }
  // the stem: a deep groove, thick at the foot
  const SEG = 28;
  for (let i = 0; i < SEG; i++) {
    const a = P(i / SEG), b = P((i + 1) / SEG);
    m.strich(m.r, a.x, a.y, b.x, b.y, 5.2 - (i / SEG) * 4, 5.2 - ((i + 1) / SEG) * 4, 0.95);
  }
  // the pinnae: both sides, longest a third up, leaning towards the tip; each with its lobes (pinnules)
  for (let i = 0; i < n; i++) {
    const t = 0.08 + (0.86 * i) / n + (q() - 0.5) * 0.01;
    const len = pinnaLen(t) * L;
    const p = P(t), tg = Tn(t);
    for (const side of [-1, 1]) {
      const ang = Math.atan2(tg.y, tg.x) + side * (1.05 - t * 0.45 + (q() - 0.5) * 0.08);
      const curl = -side * (0.18 + t * 0.2);
      // the pinna's own midrib, slightly curving up
      const pts: { x: number; y: number }[] = [];
      const K = 8;
      for (let k = 0; k <= K; k++) {
        const u = k / K, a2 = ang + curl * u * u;
        const prev = pts[k - 1] ?? p;
        pts.push(k === 0 ? p : { x: prev.x + Math.cos(a2) * len / K, y: prev.y + Math.sin(a2) * len / K });
      }
      for (let k = 0; k < K; k++) m.strich(m.r, pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y, 1.9 - k * 0.12, 1.9 - (k + 1) * 0.12, 0.9);
      // lobes along it on both sides, pointing forward, smaller to the pinna's tip
      const lobes = Math.max(3, Math.round(len / 7.5));
      for (let k = 0; k < lobes; k++) {
        const u = (k + 0.6) / (lobes + 0.4), at2 = pts[Math.min(K - 1, Math.floor(u * K))], nx2 = pts[Math.min(K, Math.floor(u * K) + 1)];
        const f = u * K - Math.floor(u * K);
        const cx = at2.x + (nx2.x - at2.x) * f, cy = at2.y + (nx2.y - at2.y) * f;
        const dir = Math.atan2(nx2.y - at2.y, nx2.x - at2.x);
        const size = (len / lobes) * (1.25 - u * 0.65);
        for (const s2 of [-1, 1]) {
          const la = dir + s2 * 0.95;
          m.oval(m.r, cx + Math.cos(la) * size * 0.72, cy + Math.sin(la) * size * 0.72, size * 0.78, size * 0.36, la - s2 * 0.35, 0.72);
        }
      }
    }
  }
  // the very tip: a few small lobes
  const tip = P(0.97);
  m.oval(m.r, tip.x, tip.y, 6, 3.5, Math.atan2(Tn(0.97).y, Tn(0.97).x), 0.75);
}
/** a pinna's length along the frond (share of the frond): longest a third up, tapering to the tip */
function pinnaLen(t: number) { return 0.25 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.95)) ** 0.8 * (1 - t * 0.3) + 0.012; }

/** a dragonfly's wing pair in the cell at ox, oy: membrane shallow, veins deep (long veins, a net of cross veins, the dark wing spot) */
function fluegel(m: Mal, ox: number, oy: number, q: () => number) {
  const base = { x: ox + 0.1 * CELL, y: oy + 0.56 * CELL };
  const wings = [
    { ang: -0.2, L: 0.82 * CELL, W: 0.1, broad: 0 },
    { ang: 0.16, L: 0.74 * CELL, W: 0.115, broad: 1 },
  ];
  m.platte(ox + 0.5 * CELL, oy + 0.55 * CELL, CELL * 0.45, CELL * 0.27, -0.02, q, 2);
  const lead = (t: number) => -0.012 * Math.sin(Math.PI * t);
  const trail = (w: typeof wings[0], t: number) => w.W * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(t, 0.999)))) * (1 + w.broad * 0.55 * Math.exp(-(((t - 0.22) / 0.16) ** 2)));
  const VEINS = [0.1, 0.24, 0.4, 0.58, 0.78];
  const [x0, y0, x1, y1] = [ox, oy, ox + CELL, oy + CELL];
  for (const w of wings) {
    const c = Math.cos(w.ang), s = Math.sin(w.ang);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - base.x, dy = y + 0.5 - base.y;
      const t = (dx * c + dy * s) / w.L, sv = (-dx * s + dy * c) / w.L;
      if (t < 0 || t > 1) continue;
      const sl = lead(t), st = trail(w, t);
      const inPx = Math.min(sv - sl, st - sv) * w.L;
      if (inPx < -1.5) continue;
      const i = y * ATLAS + x;
      const cov = Math.max(0, Math.min(1, inPx + 0.5));
      let v = 0.3 * cov;
      // the strong front vein and the rim
      v = Math.max(v, Math.max(0, 1 - Math.abs(sv - sl) * w.L / 2.6) * 0.95, Math.max(0, 1 - Math.abs(sv - st) * w.L / 1.5) * 0.8);
      // the long veins, meeting at the root
      const k = (sv - sl) / Math.max(1e-4, st - sl);
      for (const f of VEINS) {
        const ff = f ** (1 + 0.35 * (1 - t));
        const d = Math.abs(k - ff) * (st - sl) * w.L;
        v = Math.max(v, Math.max(0, 1 - d / 1.4) * 0.85 * cov);
      }
      // cross veins: a net of small cells (the edges of a jittered grid's nearest points), finer towards the root and the front
      const cellPx = 8 + 5 * k + 3 * t;
      const gx = (t * w.L) / cellPx, gy = (sv * w.L) / cellPx, ix = Math.floor(gx), iy = Math.floor(gy);
      let f1 = 1e9, f2 = 1e9;
      for (let jy = -1; jy <= 1; jy++) for (let jx = -1; jx <= 1; jx++) {
        const [hx, hy] = jitter(ix + jx + Math.round(w.ang * 100), iy + jy);
        const d = Math.hypot(ix + jx + 0.15 + hx * 0.7 - gx, iy + jy + 0.15 + hy * 0.7 - gy);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      const edge = (f2 - f1) * cellPx;
      v = Math.max(v, Math.max(0, 1 - edge / 1.2) * 0.62 * cov);
      if (v > m.r[i]) m.r[i] = v;
    }
    // the dark wing spot near the tip on the front edge
    const tt = 0.86, sp = (lead(tt) + trail(w, tt) * 0.12) * w.L;
    const px = base.x + c * tt * w.L - s * sp, py = base.y + s * tt * w.L + c * sp;
    m.oval(m.r, px, py, 9, 3.2, w.ang, 1);
  }
  // the root of the wings: a small dent where the body was
  m.oval(m.r, base.x - 4, base.y + 2, 12, 7, 0.4, 0.8);
}

/** the small things in cell 3 (see `SPIRALE` and the list above) */
function kleinzeug(m: Mal, q: () => number) {
  const sub = (k: number) => ({ x: CELL + (k % 4) * SUB, y: CELL + Math.floor(k / 4) * SUB });
  const inSub = (k: number, fn: (cx: number, cy: number) => void) => {
    const o = sub(k);
    m.clip = [o.x + 2, o.y + 2, o.x + SUB - 2, o.y + SUB - 2];
    fn(o.x + SUB / 2, o.y + SUB / 2);
  };
  const pol = (r: number) => { const a = q() * Math.PI * 2, d = Math.sqrt(q()) * r; return [Math.cos(a) * d, Math.sin(a) * d]; };
  // 0/1 moss cushions: a cluster of round dabs
  for (const k of [0, 1]) inSub(k, (cx, cy) => {
    const n = 11 + Math.floor(q() * 6);
    for (let i = 0; i < n; i++) {
      const [dx, dy] = pol(36), rr = 7 + q() * 9 * (1 - Math.hypot(dx, dy) / 60);
      m.oval(m.r, cx + dx, cy + dy, rr, rr * (0.8 + q() * 0.3), q() * 3, 1);
      m.oval(m.g, cx + dx - rr * 0.25, cy + dy - rr * 0.25, rr * 0.7, rr * 0.6, 0, 0.35 + q() * 0.65);
    }
  });
  // 2/3 lichen rosettes: lobes round a disc, the rim lighter
  for (const k of [2, 3]) inSub(k, (cx, cy) => {
    m.oval(m.r, cx, cy, 20, 18, 0, 0.8);
    m.oval(m.g, cx, cy, 20, 18, 0, 0.3);
    const n = 11 + Math.floor(q() * 4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + q() * 0.3, rr = 24 + q() * 10;
      m.oval(m.r, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 10 + q() * 4, 6.5, a, 1);
      m.oval(m.g, cx + Math.cos(a) * (rr + 3), cy + Math.sin(a) * (rr + 3), 7, 4.5, a, 1);
      if (q() < 0.5) m.oval(m.r, cx + Math.cos(a) * (rr + 13), cy + Math.sin(a) * (rr + 13), 5, 3.5, a, 0.9);
    }
  });
  // 4/5 hoar frost: six arms with side twigs
  for (const k of [4, 5]) inSub(k, (cx, cy) => {
    const rot = q() * 1.0, L = 40 + q() * 10;
    m.oval(m.r, cx, cy, 6, 6, 0, 1); m.oval(m.g, cx, cy, 6, 6, 0, 1);
    for (let i = 0; i < 6; i++) {
      const a = rot + (i / 6) * Math.PI * 2, ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L;
      for (const ch of [m.r, m.g]) m.strich(ch, cx, cy, ex, ey, 2.4, 0.8, 1);
      for (const [u, l] of [[0.35, 13], [0.6, 10], [0.82, 6]] as const) for (const sd of [-1, 1]) {
        const px = cx + Math.cos(a) * L * u, py = cy + Math.sin(a) * L * u, b = a + sd * 1.05;
        for (const ch of [m.r, m.g]) m.strich(ch, px, py, px + Math.cos(b) * l, py + Math.sin(b) * l, 1.5, 0.6, 1);
      }
    }
  });
  // 6/7 crumbs: small grains in two heaps, some with a glowing core
  for (const k of [6, 7]) inSub(k, (cx, cy) => {
    const heaps = [pol(18), pol(22)];
    const n = 16 + Math.floor(q() * 8);
    for (let i = 0; i < n; i++) {
      const h = heaps[i % 2], [dx, dy] = pol(26), rr = 2.5 + q() * 4.5;
      const x = cx + h[0] + dx, y = cy + h[1] + dy;
      m.oval(m.r, x, y, rr, rr * (0.7 + q() * 0.3), q() * 3, 1);
      m.oval(m.g, x - rr * 0.3, y - rr * 0.3, rr * 0.7, rr * 0.6, 0, 0.3 + q() * 0.7);
      if (q() < 0.55) m.oval(m.b, x, y, rr * 0.6, rr * 0.5, 0, 1);
    }
  });
  // 8/9 crystal splinters: pointed shards, one facet lit
  for (const k of [8, 9]) inSub(k, (cx, cy) => {
    const n = 4 + Math.floor(q() * 3);
    for (let i = 0; i < n; i++) {
      const a = q() * Math.PI * 2, len = 20 + q() * 24, [dx, dy] = pol(12);
      const x = cx + dx, y = cy + dy, ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, w = 4 + q() * 3;
      m.strich(m.r, x, y, ex, ey, w, 0.6, 1);
      m.strich(m.g, x, y, ex, ey, w, 0.6, 0.4);
      const nx = -Math.sin(a) * w * 0.35, ny = Math.cos(a) * w * 0.35;
      m.strich(m.g, x + nx, y + ny, ex, ey, w * 0.5, 0.4, 1);
    }
  });
  // 10/11 cracks: a wandering, forking line (deep; B for a glow)
  for (const k of [10, 11]) inSub(k, (cx, cy) => {
    const arms = 3 + Math.floor(q() * 2);
    for (let i = 0; i < arms; i++) {
      let x = cx, y = cy, dir = (i / arms) * Math.PI * 2 + q() * 0.8;
      for (let j = 0; j < 7; j++) {
        const len = 6 + q() * 4, nx = x + Math.cos(dir) * len, ny = y + Math.sin(dir) * len;
        m.strich(m.r, x, y, nx, ny, 2.0 - j * 0.18, 1.8 - j * 0.18, 0.9);
        m.strich(m.b, x, y, nx, ny, 1.7 - j * 0.15, 1.5 - j * 0.15, 1);
        x = nx; y = ny; dir += (q() - 0.5) * 0.9;
      }
    }
  });
  // 12/13 spiral fossils: a coiled shell with ribs on a small plate
  for (const k of SPIRALE) inSub(k, (cx, cy) => {
    const turns = 3 + q() * 0.4, rot = q() * 6.3, maxR = 46;
    m.platte(cx, cy, 58, 54, rot, q, 1);
    const N = 90;
    let px = cx, py = cy;
    for (let i = 1; i <= N; i++) {
      const u = i / N, a = rot + u * turns * Math.PI * 2, r = 3 + u * (maxR - 3);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      m.strich(m.r, px, py, x, y, 1.2 + u * 3.2, 1.2 + u * 3.2, 0.92);
      if (i % 3 === 0 && u > 0.25) {
        // a rib across the whorl
        const w = 3 + u * 9;
        m.strich(m.r, x - Math.cos(a) * w, y - Math.sin(a) * w, x - Math.cos(a) * 1.5, y - Math.sin(a) * 1.5, 1.3, 1.0, 0.7);
      }
      px = x; py = y;
    }
    m.oval(m.r, cx, cy, maxR * 0.9, maxR * 0.9, 0, 0.32);
  });
  m.clip = [0, 0, ATLAS, ATLAS];
}

let atlasDaten: Uint8Array | null = null;
/** the atlas as RGBA bytes (R = how deep pressed / how much there, G = the plate / a lighter shade, B = a seam that may glow), painted once */
export function atlasBytes(): Uint8Array {
  if (atlasDaten) return atlasDaten;
  const m = new Mal(), q = rng(4711);
  m.clip = [0, 0, CELL, CELL];
  farn(m, 0, 0, q, 0.18, -0.12, 17);
  m.clip = [CELL, 0, ATLAS, CELL];
  // fern B: a bent frond and a small one crossing it, on one plate
  farn(m, CELL, 0, q, -0.55, 0.32, 15, 0.8, 0.38, 0.92);
  farn(m, CELL, 0, q, 0.4, -0.75, 10, 0.42, 0.72, 0.9, false);
  m.clip = [0, CELL, CELL, ATLAS];
  fluegel(m, 0, CELL, q);
  m.clip = [0, 0, ATLAS, ATLAS];
  kleinzeug(m, q);
  atlasDaten = m.pack();
  return atlasDaten;
}

// ================================================================ the flat things' material
const VS = /* glsl */ `
attribute vec4 aAxes, aInfo;
varying vec2 vUv;
varying vec3 vW, vN;
varying vec4 vAxes, vInfo;
void main() {
  vUv = uv; vAxes = aAxes; vInfo = aInfo; vN = normal;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uLight;
uniform sampler2D uAtlas, uShadowS, uShadowD;
uniform vec4 uRectS, uRectD;
uniform vec3 uAmbHi, uAmbLo, uSun, uShade;
uniform vec3 uTon, uPlatte, uGlut, uTupf0A, uTupf0B, uTupf1A, uTupf1B, uTupfGlut0, uTupfGlut1;
// x: alpha of the print, y: of the plate, z: of the tufts, w: the seam darkening
uniform vec4 uStaerke;
uniform float uGlutK, uEis, uPerl, uTexel;
varying vec2 vUv;
varying vec3 vW, vN;
// vAxes: the atlas' u and v directions on the ground (x, z); vInfo: x kind (0 print, 1 / 2 tuft palette), y a random 0-1, z alpha, w relief
varying vec4 vAxes, vInfo;
float abSh(sampler2D t, vec4 r) {
  vec2 uv = (vW.xz - r.xy) / r.zw;
  uv.y = 1.0 - uv.y;
  vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture2D(t, uv).r * e.x * e.y;
}
float abHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec4 a = texture2D(uAtlas, vUv);
  float gu = texture2D(uAtlas, vUv + vec2(uTexel, 0.0)).r - a.r;
  float gv = texture2D(uAtlas, vUv + vec2(0.0, uTexel)).r - a.r;
  vec2 g = (gu * vAxes.xy + gv * vAxes.zw) * vInfo.w;
  vec3 N0 = normalize(vN);
  vec3 N = normalize(N0 + vec3(g.x, 0.0, g.y));
  vec3 V = normalize(cameraPosition - vW);
  // the ground's light (src/world/ground.ts): sky and earth, the sun, the shade
  float s = max(abSh(uShadowS, uRectS) * 0.9, abSh(uShadowD, uRectD));
  float d = clamp(dot(N, uLight) * 0.86 + 0.14, 0.0, 1.0);
  vec3 amb = mix(uAmbLo, uAmbHi, 0.76 + N.y * 0.16);
  vec3 light = (amb + uSun * d * 0.8 * (1.0 - s * 0.92)) * (1.0 - s * uShade);
  float pulse = 0.65 + 0.35 * sin(uTime * 2.1 + vW.x * 1.3 + vW.z * 0.9 + vInfo.y * 6.0);
  vec3 albedo, glow = vec3(0.0);
  float alpha;
  float hv = 0.5 + 0.5 * cos(6.2832 * (dot(N, V) * 1.3 + vW.x * 0.11 + vW.z * 0.07 + a.r * 0.35));
  vec3 rainbow = 0.55 + 0.45 * cos(6.2832 * (vec3(hv) + vec3(0.0, 0.33, 0.67)));
  if (vInfo.x < 0.5) {
    // a print: the pressed shape on its plate, a seam along the plate's rim and its cracks
    float press = smoothstep(0.04, 0.55, a.r), plate = a.g, seam = a.b * step(0.02, plate);
    albedo = mix(uPlatte, uTon, press);
    albedo = mix(albedo, albedo * 0.55, seam * uStaerke.w);
    alpha = max(plate * uStaerke.y, press * uStaerke.x);
    // ice: the print lies under a pale sheet with white cracks, a glint and a few twinkles
    if (uEis > 0.0) {
      albedo = mix(albedo, vec3(0.93, 0.97, 1.0), seam * 0.85 * uEis);
      alpha = max(alpha, seam * 0.7 * uEis);
      vec3 H = normalize(uLight + V);
      float spec = pow(max(dot(N0, H), 0.0), 70.0) * 0.6 + pow(1.0 - max(dot(N0, V), 0.0), 4.0) * 0.25;
      vec2 cell = floor(vW.xz * 16.0);
      float tw = step(0.975, abHash(cell)) * (0.5 + 0.5 * sin(uTime * 3.0 + abHash(cell + 7.0) * 40.0));
      glow += vec3(0.92, 0.97, 1.0) * (spec + tw * 0.8) * plate * uEis * (1.0 - s * 0.7);
    }
    // mother-of-pearl: the print shimmers in rainbow hues with the view
    albedo = mix(albedo, albedo * rainbow * 1.35, uPerl * press * 0.8);
    glow += rainbow * 0.05 * uPerl * (press + plate * 0.4);
    // glowing seams (and a faint glow deep in the stem)
    glow += uGlut * uGlutK * (seam + smoothstep(0.88, 1.0, a.r) * 0.12) * pulse;
    alpha = max(alpha, seam * 0.9 * step(0.001, uGlutK));
  } else {
    // a tuft: R = how much is there, G = lighter, B = a glowing core
    bool p1 = vInfo.x > 1.5;
    vec3 lo = p1 ? uTupf1A : uTupf0A, hi = p1 ? uTupf1B : uTupf0B;
    albedo = mix(lo, hi, clamp(a.g * 0.85 + vInfo.y * 0.25, 0.0, 1.0));
    albedo = mix(albedo, albedo * rainbow * 1.3, uPerl * a.g * 0.6);
    alpha = smoothstep(0.05, 0.45, a.r) * uStaerke.z;
    glow += (p1 ? uTupfGlut1 : uTupfGlut0) * a.b * pulse * 1.2;
    if (uEis > 0.0) glow += vec3(0.9, 0.96, 1.0) * pow(max(dot(N, normalize(uLight + V)), 0.0), 40.0) * a.g * 0.5 * uEis;
  }
  vec3 c = albedo * light + glow;
  gl_FragColor = vec4(c, clamp(alpha * vInfo.z, 0.0, 1.0));
}`;

/** the shader texts (for the checks) */
export const abdruckShader = { VS, FS } as const;

/** is there a graphics chip (a browser)? Not under Node, even with a stand-in DOM */
export const mitGrafik = () => typeof WebGL2RenderingContext !== 'undefined' || typeof WebGLRenderingContext !== 'undefined';
/** the atlas as a texture for the chip (bilinear, mipmapped) */
function atlasTextur() {
  const t = new THREE.DataTexture(atlasBytes(), ATLAS, ATLAS, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** what a shader reads under Node: `sample(u, v)` → RGBA 0–1 (the way tools/vorschau-welt.mts reads textures: bilinear, clamped) */
export interface Leser { sample(u: number, v: number): number[] }
function leser(bytes: Uint8Array, n: number): Leser {
  const at = (i: number, j: number, c: number) => bytes[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 4 + c] / 255;
  return {
    sample(u, v) {
      const x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
      const out = [0, 0, 0, 0];
      for (let c = 0; c < 4; c++) out[c] = (at(i, j, c) * (1 - fx) + at(i + 1, j, c) * fx) * (1 - fy) + (at(i, j + 1, c) * (1 - fx) + at(i + 1, j + 1, c) * fx) * fy;
      return out;
    },
  };
}
const NULL_LESER: Leser = { sample: () => [0, 0, 0, 0] };

const c3 = (hex: string) => ({ value: new THREE.Color(hex) });
const v3 = (hex: string) => { const c = new THREE.Color(hex); return { value: new THREE.Vector3(c.r, c.g, c.b) }; };

function abdruckMaterial(planet: string, st: Stil) {
  const f = themaFuer(planet).boden.farben;
  // with graphics: a real texture (mipmapped) and an empty one for the shadow until the ground lends its own (render time; it reads 0);
  // under Node (the checks, the offline picture tools/vorschau-welt.mts): plain readers of the same bytes – the world counts only what it
  // made itself (src/world/world.ts), so no texture of ours may hang in a uniform there
  const gpu = mitGrafik();
  const atlas = gpu ? atlasTextur() : leser(atlasBytes(), ATLAS);
  const keinSchatten = gpu ? new THREE.Texture() : NULL_LESER;
  const uniforms = {
    uTime: SHARED.uTime, uLight: SHARED.uLight,
    uAtlas: { value: atlas as THREE.Texture }, uShadowS: { value: keinSchatten as THREE.Texture }, uShadowD: { value: keinSchatten as THREE.Texture },
    uRectS: { value: new THREE.Vector4(0, 0, 1, 1) }, uRectD: { value: new THREE.Vector4(0, 0, 1, 1) },
    uAmbHi: c3(f.himmel), uAmbLo: c3(f.erde), uSun: c3(f.sonne), uShade: v3(f.schatten),
    uTon: c3(st.ton), uPlatte: c3(st.platte), uGlut: c3(st.glut),
    uTupf0A: c3(st.tupfen0[0]), uTupf0B: c3(st.tupfen0[1]), uTupf1A: c3(st.tupfen1[0]), uTupf1B: c3(st.tupfen1[1]),
    uTupfGlut0: c3(st.glut0), uTupfGlut1: c3(st.glut1),
    uStaerke: { value: new THREE.Vector4(st.tonA, st.platteA, st.tupfA, st.fuge) },
    uGlutK: { value: st.glutK }, uEis: { value: st.eis }, uPerl: { value: st.perl }, uTexel: { value: 1 / ATLAS },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VS, fragmentShader: FS,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  });
  mat.name = 'abdruecke';
  // the atlas and the empty shadow go with the material (the world frees the material on the next build)
  mat.addEventListener('dispose', () => { for (const t of [atlas, keinSchatten]) if (t instanceof THREE.Texture) t.dispose(); });
  return mat;
}

/** borrow the ground's shadows and light colours at render time (the ground is the mesh whose material has `uShadowS` and `uMap`) */
function leiheBodenLicht(mesh: THREE.Mesh, mat: THREE.ShaderMaterial) {
  let boden: THREE.ShaderMaterial | null = null, gesucht = false;
  const KEYS = ['uShadowS', 'uShadowD', 'uRectS', 'uRectD', 'uAmbHi', 'uAmbLo', 'uSun', 'uShade'] as const;
  mesh.onBeforeRender = (_r, scene) => {
    if (!boden && !gesucht) {
      gesucht = true;
      const named = scene.getObjectByName('ground') as THREE.Mesh | undefined;
      const isGround = (o: THREE.Object3D | undefined) => { const m = (o as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined; return m?.uniforms?.uShadowS && m.uniforms.uMap ? m : null; };
      boden = isGround(named);
      if (!boden) scene.traverse((o) => { boden ??= isGround(o); });
    }
    if (!boden) return;
    for (const k of KEYS) { const from = boden.uniforms[k]; if (from) mat.uniforms[k].value = from.value; }
  };
}

// ================================================================ placing and building
interface Platz { x: number; z: number; r: number }
const hashText = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };

/** the flat ground details and pebbles of `planet` on the live level, strewn with the kit `s` (src/world/props.ts); [] when the planet's density
 * is 0. Two meshes at most: 'abdruecke' (all flat things, see-through) and 'abdruck-kiesel' (pebbles, lit). */
export function abdruecke(planet: string, s: Streu): THREE.Object3D[] {
  const id = planet in STIL ? planet : 'moosmond';
  const st = STIL[id];
  const dichte = Math.max(0, DICHTE[id] ?? 1);
  if (dichte <= 0) return [];
  // one number from the shared sequence, the rest from our own (the things strewn after us move by one step only)
  const q = rng((Math.floor(s.r() * 0x7fffffff) ^ hashText(id)) >>> 0);
  const between = (a: number, b: number) => a + q() * (b - a);
  const n = (k: number) => (k * dichte > 0 ? s.count(k * dichte) : 0);

  const badChar = (x: number, z: number) => { if (!GRID) return false; const c = groundChar(x, z); return c === 'e' || c === 'l' || c === 'w'; };
  const placed: Platz[] = [];
  /** a place for something of radius r: off lanes / water / obstacles (`s.free`), off boulders and stalks, inside the field, not on another */
  const frei = (x: number, z: number, r: number, gap: number) => {
    if (Math.abs(x) > HALF_X - r - 0.6 || Math.abs(z) > HALF_Z - r - 0.6) return false;
    if (!s.free(x, z, r)) return false;
    if (badChar(x, z) || badChar(x + r, z) || badChar(x - r, z) || badChar(x, z + r) || badChar(x, z - r)) return false;
    if (BOULDERS.some(([bx, bz, sc]) => Math.hypot(x - bx, z - bz) < r + sc + 0.35)) return false;
    if (STALKS.some(([bx, bz, sc]) => Math.hypot(x - bx, z - bz) < r + sc * 0.5 + 0.3)) return false;
    return !placed.some((p) => Math.hypot(x - p.x, z - p.z) < (r + p.r) * gap);
  };

  // ---- the geometry of the flat things
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], axes: number[] = [], info: number[] = [], idx: number[] = [];
  const LIFT = 0.022;
  const normalAt = (x: number, z: number) => {
    const e = 0.15, hx = groundHeight(x + e, z) - groundHeight(x - e, z), hz = groundHeight(x, z + e) - groundHeight(x, z - e);
    const v = new THREE.Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
    return v;
  };
  /** a square of side `size` round x, z turned by `ang`, on the atlas rectangle u0, v0 (+ du, dv), `cells` × `cells` quads following the ground */
  const flach = (x: number, z: number, size: number, ang: number, u0: number, v0: number, du: number, dv: number, cells: number, kind: number, alpha: number, relief: number, flip: boolean) => {
    const base = pos.length / 3;
    const c = Math.cos(ang), sn = Math.sin(ang), fu = flip ? -1 : 1;
    // relief per atlas texel step: depth (m) × texels per metre
    const texPerM = (du * ATLAS) / size, rel = relief * texPerM;
    const rnd = q();
    for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) {
      const lx = (i / cells - 0.5) * size, lz = (j / cells - 0.5) * size;
      const wx = x + lx * c - lz * sn, wz = z + lx * sn + lz * c;
      pos.push(wx, groundHeight(wx, wz) + LIFT, wz);
      const nn = normalAt(wx, wz);
      nor.push(nn.x, nn.y, nn.z);
      const uu = flip ? 1 - i / cells : i / cells;
      uv.push(u0 + uu * du, v0 + (j / cells) * dv);
      axes.push(c * fu, sn * fu, -sn, c);
      info.push(kind, rnd, alpha, rel);
    }
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const a = base + j * (cells + 1) + i, b = a + cells + 1;
      // facing up whatever the turn
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  };
  const CELL_UV = CELL / ATLAS, SUB_UV = SUB / ATLAS;
  const zelle = (k: number) => ({ u: (k % 2) * CELL_UV, v: Math.floor(k / 2) * CELL_UV });
  const sub = (k: number) => ({ u: CELL_UV + (k % 4) * SUB_UV, v: CELL_UV + Math.floor(k / 4) * SUB_UV });

  // ---- the fossils: wings by their share, at least one of each when there are three or more
  const want = n(st.abdruecke);
  const kinds: number[] = [];
  const wings = want >= 3 ? Math.max(1, Math.round(want * st.fluegel)) : Math.round(want * st.fluegel);
  for (let i = 0; i < want; i++) kinds.push(i < wings ? 2 : i % 2);
  const fossils: Platz[] = [], spiralen: Platz[] = [], tupfen: Platz[] = [], arten: string[] = [];
  for (let i = 0, tries = 0; i < kinds.length && tries < want * 60; tries++) {
    const size = between(1.6, 3.0), r = size * 0.47;
    const x = between(-HALF_X + r + 0.6, HALF_X - r - 0.6), z = between(-HALF_Z + r + 0.6, HALF_Z - r - 0.6);
    if (!frei(x, z, r, 1.25)) continue;
    const k = kinds[i], c = zelle(k);
    flach(x, z, size, between(0, Math.PI * 2), c.u, c.v, CELL_UV, CELL_UV, Math.max(10, Math.round(size / 0.2)), 0, 1, st.relief, q() < 0.5);
    const p = { x, z, r };
    placed.push(p); fossils.push(p); arten.push(k === 2 ? 'fluegel' : 'farn');
    i++;
  }
  // small spiral fossils
  for (let i = 0, want2 = n(st.spiralen), tries = 0; i < want2 && tries < want2 * 40; tries++) {
    const size = between(0.45, 0.75), r = size * 0.48;
    const x = between(-HALF_X, HALF_X), z = between(-HALF_Z, HALF_Z);
    if (!frei(x, z, r, 1.2)) continue;
    const c = sub(SPIRALE[i % 2]);
    flach(x, z, size, between(0, Math.PI * 2), c.u, c.v, SUB_UV, SUB_UV, 4, 0, 1, st.relief * 0.8, q() < 0.5);
    placed.push({ x, z, r }); spiralen.push({ x, z, r }); i++;
  }

  // ---- pebbles: small groups, and a few round every fossil
  const kiesel: { x: number; z: number; r: number }[] = [];
  const stein = (x: number, z: number) => {
    if (!s.free(x, z, 0.05) || badChar(x, z) || Math.abs(x) > HALF_X - 0.5 || Math.abs(z) > HALF_Z - 0.5) return;
    if (BOULDERS.some(([bx, bz, sc]) => Math.hypot(x - bx, z - bz) < sc * 0.9)) return;
    kiesel.push({ x, z, r: between(st.kieselGroesse[0], st.kieselGroesse[1]) });
  };
  const groups: { x: number; z: number }[] = [];
  for (let i = 0, want3 = n(st.kiesel), tries = 0; i < want3 && tries < want3 * 20; tries++) {
    const x = between(-HALF_X + 1, HALF_X - 1), z = between(-HALF_Z + 1, HALF_Z - 1);
    if (!s.free(x, z, 0.2) || badChar(x, z)) continue;
    groups.push({ x, z });
    const k = 2 + Math.floor(q() * 4);
    for (let j = 0; j < k; j++) stein(x + between(-0.45, 0.45), z + between(-0.45, 0.45));
    i++;
  }
  for (const f of fossils) {
    const k = 2 + Math.floor(q() * 3);
    for (let j = 0; j < k; j++) { const a = q() * Math.PI * 2, d = f.r * between(0.85, 1.15); stein(f.x + Math.cos(a) * d, f.z + Math.sin(a) * d); }
  }

  // ---- flat tufts: a third by the pebbles and fossils, the rest loosely
  const tuftWant = n(st.tupfen);
  for (let i = 0, tries = 0; i < tuftWant && tries < tuftWant * 20; tries++) {
    let x: number, z: number;
    const anchors = [...groups, ...fossils];
    if (q() < 0.35 && anchors.length) {
      const a = anchors[Math.floor(q() * anchors.length)], ang = q() * Math.PI * 2, d = ('r' in a ? (a as Platz).r : 0.3) + between(0.1, 0.6);
      x = a.x + Math.cos(ang) * d; z = a.z + Math.sin(ang) * d;
    } else { x = between(-HALF_X + 0.8, HALF_X - 0.8); z = between(-HALF_Z + 0.8, HALF_Z - 0.8); }
    const size = between(st.tupfGroesse[0], st.tupfGroesse[1]);
    if (Math.abs(x) > HALF_X - 0.5 || Math.abs(z) > HALF_Z - 0.5 || !s.free(x, z, size * 0.5) || badChar(x, z)) continue;
    // not over a fossil (the prints stay readable)
    if (fossils.some((f) => Math.hypot(x - f.x, z - f.z) < f.r * 0.8)) continue;
    const t = st.tupfArten[Math.floor(q() * st.tupfArten.length)], c = sub(t.zelle);
    flach(x, z, size, q() * Math.PI * 2, c.u, c.v, SUB_UV, SUB_UV, 2, 1 + t.farbe, between(0.75, 1), -0.012, q() < 0.5);
    tupfen.push({ x, z, r: size * 0.5 });
    i++;
  }

  const out: THREE.Object3D[] = [];
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aAxes', new THREE.Float32BufferAttribute(axes, 4));
    geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mat = abdruckMaterial(id, st);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'abdruecke';
    // under the light pools and splats on the ground, over the ground itself
    mesh.renderOrder = -1;
    mesh.matrixAutoUpdate = false;
    leiheBodenLicht(mesh, mat);
    // where things lie (for the checks, tools/urzeit-abdruecke-check.mts)
    mesh.userData = { abdruecke: fossils.map((f, i) => ({ ...f, art: arten[i] })), spiralen, tupfen };
    out.push(mesh);
  }
  if (kiesel.length) { const k = kieselMesh(kiesel, st, q); k.userData = { kiesel }; out.push(k); }
  return out;
}

/** the pebbles of one planet in one lit mesh (layer 2: the static shadow sees them) */
function kieselMesh(list: { x: number; z: number; r: number }[], st: Stil, q: () => number) {
  const b = new Builder();
  const rocks = [rockGeo(21, 0, 0.25), rockGeo(22, 0, 0.3), rockGeo(23, 0, 0.22)];
  const box = new THREE.BoxGeometry(1, 1, 1), kristall = new THREE.OctahedronGeometry(1, 0);
  const farbe = () => st.kieselFarben[Math.floor(q() * st.kieselFarben.length)];
  for (const k of list) {
    const y = groundHeight(k.x, k.z), ry = q() * Math.PI * 2, f = farbe();
    switch (st.kieselArt) {
      case 'zucker':
        if (q() < 0.6) b.add(box, at(k.x, y + k.r * 0.3, k.z, (q() - 0.5) * 0.5, ry, (q() - 0.5) * 0.5, k.r * 1.3), f, st.kieselGloss);
        else b.add(rocks[Math.floor(q() * 3)], at(k.x, y + k.r * 0.15, k.z, 0, ry, 0, k.r, k.r * 0.6, k.r * 0.9), '#eaf4fb', st.kieselGloss);
        break;
      case 'kristall':
        if (q() < 0.55) b.add(kristall, at(k.x, y + k.r * 0.6, k.z, (q() - 0.5) * 0.9, ry, (q() - 0.5) * 0.9, k.r * 0.5, k.r * 1.5, k.r * 0.5), f, st.kieselGloss, 0.12);
        else b.add(rocks[Math.floor(q() * 3)], at(k.x, y + k.r * 0.1, k.z, 0, ry, 0, k.r, k.r * 0.65, k.r * 0.9), '#6c5590', 0.35);
        break;
      case 'glut': {
        const hot = q() < 0.3;
        b.add(rocks[Math.floor(q() * 3)], at(k.x, y + k.r * 0.1, k.z, 0, ry, 0, k.r, k.r * 0.6, k.r * 0.9),
          hot ? (p) => (p.y < -0.05 ? new THREE.Color('#ff8a2a') : new THREE.Color(f)) : f, st.kieselGloss, hot ? (p) => (p.y < -0.05 ? 0.9 : 0) : 0);
        break;
      }
      case 'moos': {
        const moss = new THREE.Color('#5d8a2c'), grey = new THREE.Color(f);
        b.add(rocks[Math.floor(q() * 3)], at(k.x, y + k.r * 0.1, k.z, 0, ry, 0, k.r, k.r * 0.6, k.r * 0.9), (_p, nn) => (nn.y > 0.62 ? moss : grey), st.kieselGloss);
        break;
      }
      default:
        b.add(rocks[Math.floor(q() * 3)], at(k.x, y + k.r * 0.1, k.z, 0, ry, 0, k.r, k.r * 0.6, k.r * 0.9), f, st.kieselGloss);
    }
  }
  for (const g of [...rocks, box, kristall]) g.dispose();
  const mesh = new THREE.Mesh(b.build(), litMaterial());
  mesh.name = 'abdruck-kiesel';
  mesh.matrixAutoUpdate = false;
  mesh.layers.enable(2);
  return mesh;
}
