/** The 3D parts of the alien workshop's changes (src/game/aliens.ts, `MODS`): what a beetle wears for each of the six places.
 *
 * Cost: parts that sit still are built into ONE geometry together with the beetle's body (the outline comes along for nothing), so a
 * beetle with every such part still draws as two things. Only parts that move on their own (stalk eyes, snapping pincers, flapping
 * wings, spring legs, the call horn) are separate meshes, one geometry per species and change that all beetles share.
 *
 * Where things sit: every species has a `Rig` (its back as a few ellipsoids, its head, shoulder, hand and hip) taken from the body
 * kits in beetles.ts; the parts are placed from those numbers, so they follow every species and, because they live in the beetle's
 * own space, every size. The colour of a change comes from `MODS` and is turned lighter or darker where it would melt into the body.
 *
 * The Nippelzwicker's five traits (gespraech-4) are parts like the others: Hypnoaugen (hollows built in, the spirals turn in a glowing
 * material of their own), Nippelbauch (a dome on the back that later back parts ride on), Zwicker-Hand (long arms that shoot forward),
 * Mini-Füße (in the legs or as stubs), Hypnoblick (a third eye with spiral and halo). On the Nippelzwicker itself the old parts are
 * built through frames into its own pieces (`nip…` below): the head, the torso (as if it lay on its back or front), its arms and legs. */
import * as THREE from 'three';
import { clamp, damp, rng, TAU } from '../core/math.ts';
import { at, along, ball as ballFull, Builder, cap, cone, mixCol, tube as tubeFull } from '../gfx/builder.ts';
import { litMaterial, type Lit } from '../gfx/materials.ts';
import { MODS, modDef, SLOT_IDS, type ModId } from '../game/aliens.ts';
import { BASE_SPECIES, type Species } from '../game/data.ts';
import { makeWing, outlined, type Wing } from './parts.ts';
import { TINTE } from './gemalt.ts';

type V3 = THREE.Vector3;
/** The parts are small on the screen and every triangle is drawn twice (the outline), so their primitives are coarser than the bodies':
 * balls, tubes and rings get about two thirds of the segments the call asks for (smooth shading keeps them round). */
const ball = (wide = 20, high = 14) => ballFull(Math.max(6, Math.round(wide * 0.62)), Math.max(4, Math.round(high * 0.62)));
const tube = (points: THREE.Vector3[], radius: (t: number) => number, segs = 18, round = 9) => tubeFull(points, radius, Math.max(6, Math.round(segs * 0.6)), Math.max(5, Math.round(round * 0.7)));
const torus = new THREE.TorusGeometry(1, 0.28, 5, 14);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** what a part needs of a Builder: only `add` (so a part can be built through a frame, see `framed`) */
export type Adder = { add: Builder['add'] };
/** an Adder that moves everything it gets by `F` first (the Nippelzwicker's parts: built as if it lay on its back or front, then stood up) */
export const framed = (b: Adder, F: THREE.Matrix4): Adder => ({ add: (geo, m, ...rest) => b.add(geo, F.clone().multiply(m), ...rest) });

// ---------------------------------------------------------------- helpers
const Q = new THREE.Quaternion();
const AXZ = new THREE.Vector3(0, 0, 1);
const T = new THREE.Vector3();
/** like `along`, but the local +z axis points along `dir` (rings and discs that face somewhere) */
const alongZ = (from: V3, dir: V3, sx: number, sy = sx, sz = sx) => {
  Q.setFromUnitVectors(AXZ, T.copy(dir).normalize());
  return new THREE.Matrix4().compose(from.clone(), Q.clone(), new THREE.Vector3(sx, sy, sz));
};
const hexOf = (c: THREE.Color) => `#${c.getHexString()}`;
const mixHex = (a: string, b: string, k: number) => hexOf(new THREE.Color(a).lerp(new THREE.Color(b), k));
const seedOf = (s: string) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** gradient on a unit ball (local y −1…1), bottom to top */
const grad = (a: string, b: string) => (p: V3) => mixCol(a, b, p.y * 0.5 + 0.5);
/** Gespräch 11: dunkle Akzente in der warmbraunen Tinte des gemalten Looks (gemalt.ts) */
const INK = TINTE;

// ---------------------------------------------------------------- where things sit
interface Ell { c: V3; r: V3; tilt: number }
const ell = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, tilt = 0): Ell => ({ c: v(cx, cy, cz), r: v(rx, ry, rz), tilt });

/** the highest point of an ellipsoid (tilted about x like the shells in beetles.ts) above ground position (x, z), and its normal */
function ellTop(e: Ell, x: number, z: number): { p: V3; n: V3 } | null {
  const a = Math.cos(e.tilt), s = Math.sin(e.tilt);
  const ox = x - e.c.x, oz = z - e.c.z;
  const ix = 1 / (e.r.x * e.r.x), iy = 1 / (e.r.y * e.r.y), iz = 1 / (e.r.z * e.r.z);
  const A = a * a * iy + s * s * iz, B = 2 * a * s * oz * (iy - iz), C = oz * oz * (s * s * iy + a * a * iz) + ox * ox * ix - 1;
  const D = B * B - 4 * A * C;
  if (D < 0) return null;
  const u = (-B + Math.sqrt(D)) / (2 * A);
  const gx = ox * ix, gy = (a * u + s * oz) * iy, gz = (-s * u + a * oz) * iz;
  return { p: v(x, e.c.y + u, z), n: v(gx, gy * a - gz * s, gy * s + gz * a).normalize() };
}
/** a point on an ellipsoid by longitude (0 = front, +x = π/2) and latitude (0 = equator, π/2 = top) */
function ellAt(e: Ell, lon: number, lat: number): { p: V3; n: V3 } {
  const dx = Math.cos(lat) * Math.sin(lon), dy = Math.sin(lat), dz = Math.cos(lat) * Math.cos(lon);
  const a = Math.cos(e.tilt), s = Math.sin(e.tilt);
  const lx = e.r.x * dx, ly = e.r.y * dy, lz = e.r.z * dz;
  const gx = dx / e.r.x, gy = dy / e.r.y, gz = dz / e.r.z;
  return { p: v(e.c.x + lx, e.c.y + ly * a - lz * s, e.c.z + ly * s + lz * a), n: v(gx, gy * a - gz * s, gy * s + gz * a).normalize() };
}

interface Rig {
  /** the back: the higher of these ellipsoids is the surface */
  top: Ell[];
  head: Ell;
  /** the forehead on the middle line: horns, the call horn and the anger mark start here (on what is really seen of the head) */
  crown: V3;
  /** the dome of the helmet: centre, radii, tilt about x */
  helm: Ell;
  /** a glowing core goes here (glass body) */
  core: { c: V3; r: number };
  /** right shoulder and right wrist (hands are mirrored) */
  shoulder: V3; hand: V3;
  /** right hind hip (spring legs) */
  hip: V3;
  /** size of parts on the head / on the body, against the Zwickkäfer */
  hs: number; bs: number;
  /** front and rear end of a row along the back (spikes, plates, seam) */
  rows: [number, number];
  /** the species' own legs (width for `legs()` in beetles.ts) or none */
  legW: number | null;
  /** where the soles would be, and x / z of a little foot row on species without legs */
  ground: number; stub: { x: number; z: number[] };
  /** the small wings: walking and flying position (right wing) */
  wing: { walk: V3; fly: V3 };
  /** the species' own right eye (as in beetles.ts): centre and radius – the Hypnoaugen sit here */
  eye: { x: number; y: number; z: number; r: number };
  /** the forehead: where the glowing third eye of Hypnoblick sits (the crown when not given) */
  brow?: V3;
}

const RIGS = {
  zwick: {
    top: [ell(0, 0.46, -0.1, 0.6, 0.42, 0.54, -0.12)],
    head: ell(0, 0.36, 0.38, 0.32, 0.24, 0.24), crown: v(0, 0.72, 0.3), helm: ell(0, 0.6, 0.2, 0.4, 0.3, 0.38, -0.12),
    core: { c: v(0, 0.5, -0.08), r: 0.3 },
    shoulder: v(0.36, 0.4, 0.24), hand: v(0.64, 0.36, 0.54), hip: v(0.3, 0.42, -0.3),
    hs: 1, bs: 1, rows: [0.2, -0.56], legW: 0.46, ground: 0, stub: { x: 0.3, z: [0.2, -0.3] },
    wing: { walk: v(0.12, 0.84, -0.12), fly: v(0.1, 0.8, -0.34) },
    eye: { x: 0.17, y: 0.6, z: 0.47, r: 0.14 }, brow: v(0, 0.74, 0.34),
  },
  falter: {
    top: [ell(0, 0.42, 0.1, 0.3, 0.3, 0.34), ell(0, 0.38, -0.2, 0.26, 0.234, 0.208), ell(0, 0.34, -0.39, 0.215, 0.1935, 0.172), ell(0, 0.3, -0.58, 0.17, 0.153, 0.136), ell(0, 0.26, -0.77, 0.125, 0.1125, 0.1)],
    head: ell(0, 0.52, 0.28, 0.26, 0.23, 0.22), crown: v(0, 0.8, 0.2), helm: ell(0, 0.62, 0.14, 0.32, 0.27, 0.3, -0.2),
    core: { c: v(0, 0.42, 0.04), r: 0.2 },
    shoulder: v(0.26, 0.34, 0.18), hand: v(0.5, 0.28, 0.46), hip: v(0.14, 0.34, -0.3),
    hs: 1.1, bs: 1.0, rows: [0.1, -0.76], legW: null, ground: -0.2, stub: { x: 0.16, z: [0.1, -0.3] },
    wing: { walk: v(0.1, 0.66, -0.2), fly: v(0.08, 0.5, -0.62) },
    eye: { x: 0.14, y: 0.56, z: 0.37, r: 0.115 },
  },
  panzer: {
    top: [ell(0, 0.38, -0.06, 0.8, 0.66, 0.82, -0.08)],
    head: ell(0, 0.36, 0.76, 0.27, 0.23, 0.25), crown: v(0, 0.58, 0.7), helm: ell(0, 0.42, 0.62, 0.34, 0.27, 0.32, -0.25),
    core: { c: v(0, 0.5, -0.06), r: 0.42 },
    shoulder: v(0.56, 0.38, 0.5), hand: v(0.8, 0.34, 0.86), hip: v(0.5, 0.42, -0.42),
    hs: 1, bs: 1.35, rows: [0.5, -0.72], legW: 0.62, ground: 0, stub: { x: 0.4, z: [0.3, -0.4] },
    wing: { walk: v(0.16, 1.02, -0.14), fly: v(0.14, 0.98, -0.5) },
    eye: { x: 0.13, y: 0.48, z: 0.94, r: 0.1 }, brow: v(0, 0.58, 0.9),
  },
  spucker: {
    top: [ell(0, 0.36, 0.08, 0.4, 0.28, 0.46), ell(0, 0.66, -0.28, 0.44, 0.42, 0.46, -0.3)],
    head: ell(0, 0.45, 0.44, 0.25, 0.22, 0.22), crown: v(0, 0.66, 0.36), helm: ell(0, 0.54, 0.3, 0.32, 0.27, 0.28, -0.25),
    core: { c: v(0, 0.64, -0.26), r: 0.28 },
    shoulder: v(0.3, 0.36, 0.3), hand: v(0.52, 0.3, 0.62), hip: v(0.32, 0.4, -0.32),
    hs: 1, bs: 1, rows: [0.16, -0.62], legW: 0.38, ground: 0, stub: { x: 0.26, z: [0.2, -0.3] },
    wing: { walk: v(0.12, 1.02, -0.14), fly: v(0.1, 0.96, -0.4) },
    eye: { x: 0.15, y: 0.66, z: 0.5, r: 0.13 },
  },
  heiler: {
    top: [ell(0, 0.52, 0.36, 0.3, 0.3, 0.3), ell(0, 0.34, 0.14, 0.34, 0.323, 0.292), ell(0, 0.305, -0.15, 0.285, 0.27, 0.245), ell(0, 0.27, -0.44, 0.23, 0.2185, 0.198), ell(0, 0.235, -0.73, 0.175, 0.166, 0.15)],
    head: ell(0, 0.52, 0.36, 0.3, 0.3, 0.3), crown: v(0, 0.82, 0.3), helm: ell(0, 0.6, 0.24, 0.38, 0.32, 0.34, -0.22),
    core: { c: v(0, 0.4, 0.12), r: 0.24 },
    shoulder: v(0.26, 0.4, 0.36), hand: v(0.5, 0.34, 0.62), hip: v(0.2, 0.3, -0.2),
    hs: 1.15, bs: 1, rows: [0.04, -0.8], legW: null, ground: -0.12, stub: { x: 0.2, z: [0.1, -0.3] },
    wing: { walk: v(0.1, 0.66, -0.12), fly: v(0.1, 0.5, -0.5) },
    eye: { x: 0.13, y: 0.57, z: 0.62, r: 0.1 },
  },
  // the Nippelzwicker (its own body in nippel.ts): pear belly, big head on a thin neck, standing upright. Its own traits are drawn there;
  // this rig gives the places on its head (horns, helmet, anger, stalk eyes, horn, third eye) and for the small wings. Back and body
  // parts are built on `nipTorso` (as if it lay on its back or its front), hands and feet in the space of its arms and legs.
  nippel: {
    top: [ell(0, 0.36, 0, 0.31, 0.28, 0.28), ell(0, 1.38, 0, 0.46, 0.42, 0.42)],
    head: ell(0, 1.38, 0, 0.46, 0.42, 0.42), crown: v(0, 1.76, 0.1), helm: ell(0, 1.56, -0.08, 0.5, 0.34, 0.47, -0.42),
    core: { c: v(0, 0.4, 0), r: 0.2 },
    shoulder: v(0.15, 0.84, 0.02), hand: v(0.95, 0.66, 0.5), hip: v(0.1, 0.22, 0),
    hs: 1.1, bs: 1, rows: [0.2, -0.25], legW: null, ground: 0, stub: { x: 0.12, z: [0.04] },
    wing: { walk: v(0.12, 0.8, -0.22), fly: v(0.12, 0.8, -0.3) },
    eye: { x: 0.22, y: 1.42, z: 0.36, r: 0.2 }, brow: v(0, 1.72, 0.25),
  },
} as Record<Species, Rig>;
Object.assign(RIGS, { schimmerfalter: RIGS.falter, schimmerlaeufer: RIGS.zwick, schimmerkriecher: RIGS.spucker });
// Gespräch 2: die neuen UMA-Arten leihen sich die Grundform ihres Körpers (Rig) – ihre Farbe kommt über den Tint im Material
import { NEUE_ARTEN as NEUE_ARTEN_RIG } from '../game/erweiterungDaten.ts';
for (const [id, a] of Object.entries(NEUE_ARTEN_RIG)) (RIGS as unknown as Record<string, Rig>)[id] = RIGS[a.rig];


/** surface of the back at ground position (x, z): the highest ellipsoid there */
function topAt(r: Rig, x: number, z: number): { p: V3; n: V3 } | null {
  let best: { p: V3; n: V3 } | null = null;
  for (const e of r.top) { const s = ellTop(e, x, z); if (s && (!best || s.p.y > best.p.y)) best = s; }
  return best;
}
/** half the width of the body at z */
function halfWidth(r: Rig, z: number) {
  let w = 0;
  for (const e of r.top) { const k = 1 - ((z - e.c.z) / e.r.z) ** 2; if (k > 0) w = Math.max(w, e.r.x * Math.sqrt(k)); }
  return w;
}
/** `n` places in a row along the back, front to rear (k runs 0…1) */
function ridge(r: Rig, n: number, x = 0, from = r.rows[0], to = r.rows[1]) {
  const out: { p: V3; n: V3; k: number }[] = [];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1), s = topAt(r, x, lerp(from, to, k));
    if (s) out.push({ ...s, k });
  }
  return out;
}
/** a line over the back through ground positions, lifted off the surface */
function over(r: Rig, pts: [number, number][], lift: number) {
  const out: V3[] = [];
  for (const [x, z] of pts) { const s = topAt(r, x, z); if (s) out.push(s.p.addScaledVector(s.n, lift)); }
  return out;
}

// ---------------------------------------------------------------- colours
export interface Tone { base: string; deep: string; light: string; hot: string }
/** the change's colour from MODS; where it is nearly the body's own colour it goes darker or lighter so it still stands out */
export function tone(sp: Species, id: ModId): Tone {
  const m = modDef(id)!.colour;
  const a = { h: 0, s: 0, l: 0 }, b = { h: 0, s: 0, l: 0 };
  new THREE.Color(m).getHSL(a); new THREE.Color(BASE_SPECIES[sp].colour).getHSL(b);
  const dh = Math.min(Math.abs(a.h - b.h), 1 - Math.abs(a.h - b.h));
  // nearly the body's own colour: same hue, but clearly lighter or darker (and never washed out)
  const base = dh < 0.07 && Math.abs(a.l - b.l) < 0.24 ? hexOf(new THREE.Color().setHSL(a.h, Math.max(a.s, 0.7), b.l > 0.52 ? Math.max(0.24, b.l - 0.3) : Math.min(0.8, b.l + 0.28))) : m;
  return { base, deep: mixHex(base, INK, 0.5), light: mixHex(base, '#ffffff', 0.4), hot: mixHex(base, '#ffffff', 0.2) };
}

// ---------------------------------------------------------------- what a beetle wears
export type FootStyle = 'plain' | 'pads' | 'slim' | 'mini' | 'stomp' | 'zick';
export interface Dress {
  /** '' for nothing; one key per distinct look */
  key: string;
  ids: readonly ModId[];
  has(id: ModId): boolean;
  /** a small helper from "Teilen": only the seam, no buds */
  mini: boolean;
  /** hands are changed (the Zwickkäfer's own pincers give way) */
  hands: boolean;
  glass: boolean;
  stalkEyes: boolean;
  /** the species' own eyes stay (stalk eyes and Hypnoaugen take their place) */
  ownEyes: boolean;
  foot: FootStyle;
}
const MOVERS: readonly ModId[] = ['sprung', 'ruft', 'fluegelchen', 'zwickhand', 'kreisch', 'schwabbel', 'kamm', 'schreck'];
const FEET: readonly ModId[] = ['saugfuesse', 'flink', 'minifuesse', 'trampel', 'zickzack'];

export function dressOf(list: readonly string[] | undefined, mini = false): Dress {
  const want = new Set(list ?? []);
  const ids = MODS.filter((m) => want.has(m.id)).sort((a, b) => SLOT_IDS.indexOf(a.slot) - SLOT_IDS.indexOf(b.slot)).map((m) => m.id);
  const has = (id: ModId) => ids.includes(id);
  return {
    key: ids.join(',') + (mini ? '~' : ''), ids, has, mini,
    hands: has('scheren') || has('gift') || has('saugnapf') || has('blutzwicker') || has('zwickhand') || has('fress') || has('wuerg'), glass: has('glas'), stalkEyes: has('augen'),
    ownEyes: !has('augen') && !has('hypnoaugen'),
    foot: has('saugfuesse') ? 'pads' : has('flink') ? 'slim' : has('minifuesse') ? 'mini' : has('trampel') ? 'stomp' : has('zickzack') ? 'zick' : 'plain',
  };
}
export const NONE: Dress = dressOf([]);
/** the part of the key that changes the body geometry (the movers are separate meshes, the feet of a species with legs sit in its legs) */
export const bodyKey = (sp: Species, d: Dress) => d.ids.filter((id) => !MOVERS.includes(id) && (RIGS[sp].legW === null || !FEET.includes(id))).join(',') + (d.mini ? '~' : '');

interface Ctx { b: Adder; r: Rig; t: Tone; sp: Species; d: Dress; rnd: () => number }
type Fixed = (c: Ctx) => void;

// ---------------------------------------------------------------- head: horns, helmet
const hoerner: Fixed = ({ b, r, t }) => {
  const h = r.hs, C = r.crown;
  for (const s of [-1, 1]) {
    const P = [v(C.x + s * 0.17 * h, C.y - 0.06 * h, C.z + 0.02 * h), v(C.x + s * 0.4 * h, C.y + 0.0 * h, C.z - 0.02 * h), v(C.x + s * 0.6 * h, C.y + 0.28 * h, C.z - 0.07 * h), v(C.x + s * 0.5 * h, C.y + 0.66 * h, C.z - 0.12 * h)];
    const len = 1.05 * h, rad = (u: number) => 0.125 * h * (1 - u) ** 0.8 + 0.02 * h;
    b.add(tube(P, rad, 24, 10), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp((p.distanceTo(P[0]) / len) * 1.2 - 0.15)), 0.75);
    const curve = new THREE.CatmullRomCurve3(P);
    for (const u of [0.22, 0.46]) b.add(torus, alongZ(curve.getPointAt(u), curve.getTangentAt(u), rad(u) + 0.01, rad(u) + 0.01, rad(u) * 0.8), t.deep, 0.5);
    b.add(ball(10, 8), at(P[0].x, P[0].y - 0.01, P[0].z, 0, 0, 0, 0.15 * h, 0.1 * h, 0.14 * h), t.deep, 0.6);
  }
};

const helm: Fixed = ({ b, r, t }) => {
  const { c, r: R, tilt } = r.helm;
  // the darker band under the dome (the brim), then the glossy dome itself
  b.add(cap(1.7, 30, 10), at(c.x, c.y - R.y * 0.06, c.z, tilt, 0, 0, R.x * 1.05, R.y, R.z * 1.05), t.deep, 0.7);
  b.add(cap(1.36, 30, 10), at(c.x, c.y, c.z, tilt, 0, 0, R.x, R.y * 1.06, R.z), (p) => mixCol(t.base, t.light, clamp(p.y * 1.5 - 0.3)), 0.98);
  // a gold ridge from front to back and a gold stud in front
  const arc = (a: number) => {
    const y = Math.cos(a) * R.y * 1.1, z = Math.sin(a) * R.z * 1.1;
    return v(0, c.y + y * Math.cos(tilt) - z * Math.sin(tilt), c.z + y * Math.sin(tilt) + z * Math.cos(tilt));
  };
  const pts = [-1.05, -0.6, -0.15, 0.3, 0.75, 1.1].map(arc);
  b.add(tube(pts, () => 0.035 * r.hs, 16, 7), at(0, 0, 0), '#ffd25a', 0.9);
  b.add(ball(10, 8), at(pts[5].x, pts[5].y, pts[5].z, 0, 0, 0, 0.055 * r.hs), '#fff0a0', 0.95, 0.3);
};

// ---------------------------------------------------------------- body: glow spots, warty skin, glass, giant
const leucht: Fixed = ({ b, r, t }) => {
  const s = r.bs;
  const spot = (p: V3, n: V3, size: number) => {
    b.add(ballFull(9, 5), along(p.clone().addScaledVector(n, 0.012), n, size, size * 0.34, size), t.base, 0.6, 1);
    b.add(ballFull(7, 4), along(p.clone().addScaledVector(n, 0.03), n, size * 0.52, size * 0.26, size * 0.52), '#e8fff2', 0.8, 1);
  };
  const row = ridge(r, 4, 0, r.rows[0] - 0.05, r.rows[1] + 0.05);
  row.forEach((q, i) => spot(q.p, q.n, (0.11 - i * 0.012) * s));
  for (const sx of [-1, 1]) ridge(r, 3, 0, r.rows[0] - 0.08, r.rows[1] + 0.1).forEach((q, i) => {
    const w = halfWidth(r, q.p.z);
    const f = topAt(r, sx * w * 0.74, q.p.z);
    if (f) spot(f.p, f.n, (0.085 - i * 0.008) * s);
  });
  // glowing veins joining the spots under the skin
  for (const sx of [-1, 1]) {
    const z0 = r.rows[0] - 0.05, z1 = r.rows[1] + 0.05;
    const line = over(r, [[0, z0], [sx * halfWidth(r, lerp(z0, z1, 0.25)) * 0.4, lerp(z0, z1, 0.25)], [sx * halfWidth(r, lerp(z0, z1, 0.55)) * 0.74, lerp(z0, z1, 0.55)], [sx * halfWidth(r, lerp(z0, z1, 0.85)) * 0.5, lerp(z0, z1, 0.85)], [0, z1]], 0.012);
    if (line.length > 2) b.add(tube(line, () => 0.016 * s, 24, 6), at(0, 0, 0), t.hot, 0.5, 0.9);
  }
};

const dickhaut: Fixed = ({ b, r, t, rnd }) => {
  const s = r.bs;
  // warty, padded skin: many bumps, each on a darker foot so it stands out from the body
  for (let i = 0; i < 20; i++) {
    const z = lerp(r.rows[0] + 0.08, r.rows[1] - 0.02, rnd()), w = halfWidth(r, z), q = topAt(r, (rnd() * 2 - 1) * w * 0.88, z);
    if (!q) continue;
    const size = (0.07 + rnd() * 0.06) * s;
    b.add(ballFull(8, 6), along(q.p.clone().addScaledVector(q.n, size * 0.15), q.n, size * 1.1, size * 0.9, size * 1.1), (p) => mixCol(t.deep, t.light, p.y * 0.5 + 0.55), 0.3);
  }
};

/** the glass body's core sits inside the body: it is built first so the see-through shell blends over it */
const glasCore: Fixed = ({ b, r, t }) => {
  const { c, r: R } = r.core;
  b.add(ball(16, 12), at(c.x, c.y, c.z, 0, 0, 0, R, R * 0.9, R), (p) => mixCol(t.base, t.light, p.y * 0.4 + 0.5), 0.9, 1);
  b.add(ball(12, 8), at(c.x, c.y + R * 0.1, c.z, 0, 0, 0, R * 0.55), '#ffffff', 1, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU, d = R * 1.08;
    b.add(cone, along(v(c.x + Math.cos(a) * d * 0.7, c.y + Math.sin(a * 2) * R * 0.3, c.z + Math.sin(a) * d * 0.7), v(Math.cos(a), Math.sin(a * 2) * 0.3, Math.sin(a)), R * 0.18, R * 0.55, R * 0.18), t.hot, 0.9, 0.9);
  }
};
const glas: Fixed = ({ b, r, t, rnd }) => {
  for (let i = 0; i < 5; i++) {
    const z = lerp(r.rows[0], r.rows[1], rnd()), q = topAt(r, (rnd() * 2 - 1) * halfWidth(r, z) * 0.6, z);
    if (q) b.add(ball(8, 6), along(q.p.clone().addScaledVector(q.n, 0.012), q.n, 0.05 * r.bs, 0.02 * r.bs, 0.05 * r.bs), '#ffffff', 1, 1);
  }
};

const riese: Fixed = ({ b, r, t, sp }) => {
  const s = r.bs, body = BASE_SPECIES[sp].colour;
  // thick shoulders: more body on both sides of the back
  for (const sx of [-1, 1]) {
    const z = lerp(r.rows[0], r.rows[1], 0.2), w = halfWidth(r, z), q = topAt(r, sx * w * 0.72, z);
    if (q) b.add(ball(14, 10), along(q.p.clone().addScaledVector(q.n, -0.01), q.n, 0.24 * s, 0.15 * s, 0.26 * s), grad(mixHex(body, INK, 0.3), body), 0.55);
  }
  // veins over the back
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const z = lerp(r.rows[0] - 0.02, r.rows[1] + 0.12, i / 3), w = halfWidth(r, z);
    const line = over(r, [[sx * w * 0.06, z + 0.04], [sx * w * 0.3, z - 0.02], [sx * w * 0.5, z + 0.05], [sx * w * 0.74, z - 0.03], [sx * w * 0.9, z + 0.04]], 0.016);
    if (line.length > 3) b.add(tube(line, (u) => 0.034 * s * (1 - u * 0.5), 16, 6), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp(p.y * 1.4 - 0.5)), 0.5);
  }
};

// ---------------------------------------------------------------- hands
/** the big pincers are bigger than the other hands */
const BIG = 1.25;
/** both arms from shoulder to wrist (shared by the three hand changes) */
function arms(b: Adder, r: Rig, t: Tone, k = 1) {
  const s = r.bs * k;
  for (const sx of [-1, 1]) {
    const S = v(sx * r.shoulder.x, r.shoulder.y, r.shoulder.z), W = v(sx * r.hand.x, r.hand.y, r.hand.z);
    const M = S.clone().lerp(W, 0.5).add(v(sx * 0.05 * s, 0.07 * s, 0));
    b.add(tube([S, M, W], (u) => (0.095 - u * 0.012) * s, 12, 9), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp(p.distanceTo(S) / (0.45 * s))), 0.6);
    b.add(ball(12, 9), at(S.x, S.y, S.z, 0, 0, 0, 0.12 * s), t.deep, 0.6);
    b.add(ball(16, 12), at(W.x, W.y, W.z + 0.03 * s, 0, 0, 0, 0.17 * s, 0.15 * s, 0.19 * s), (p) => mixCol(t.deep, t.base, p.y * 0.5 + 0.55), 0.8);
  }
}
/** a curved pincer jaw from the wrist: `up` = +1 upper, −1 lower; both are built the same way so the jaws meet */
function jaw(b: Adder, r: Rig, t: Tone, sx: number, up: number, withTeeth: boolean, k = 1) {
  const s = r.bs * k, W = v(sx * r.hand.x, r.hand.y, r.hand.z);
  const P = [W.clone().add(v(0, up * 0.05 * s, 0.1 * s)), W.clone().add(v(-sx * 0.05 * s, up * 0.1 * s, 0.3 * s)), W.clone().add(v(-sx * 0.2 * s, up * 0.075 * s, 0.52 * s)), W.clone().add(v(-sx * 0.32 * s, up * 0.025 * s, 0.62 * s))];
  b.add(tube(P, (u) => 0.115 * s * (1 - u) ** 0.7 + 0.02 * s, 18, 9), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp((p.z - W.z) / (0.55 * s) - 0.1)), 0.85);
  if (withTeeth) for (let i = 0; i < 3; i++) {
    const u = 0.4 + i * 0.2, curve = new THREE.CatmullRomCurve3(P), q = curve.getPointAt(u);
    b.add(cone, along(q.clone().add(v(sx * 0.03 * s, -up * 0.06 * s, 0)), v(sx * 0.12, -up, 0.2), 0.03 * s, 0.1 * s, 0.03 * s), '#fff4d0', 0.9, 0.1);
  }
}
/** one hand of the three hand changes without its arm (the Nippelzwicker puts it on its own arm), `sx` = side */
type Hand = (b: Adder, r: Rig, t: Tone, sx: number) => void;
const schereHand: Hand = (b, r, t, sx) => jaw(b, r, t, sx, -1, true, BIG);
const giftHand: Hand = (b, r, t, sx) => {
  const s = r.bs, W = v(sx * r.hand.x, r.hand.y, r.hand.z);
  // venom sac over the wrist, a long needle in front of it, a drop at its point
  b.add(ball(14, 10), at(W.x, W.y + 0.1 * s, W.z + 0.08 * s, 0, 0, 0, 0.17 * s, 0.14 * s, 0.18 * s), (p) => mixCol(t.base, t.light, p.y * 0.5 + 0.5), 0.95, 0.6);
  const P = [W.clone().add(v(0, 0, 0.14 * s)), W.clone().add(v(-sx * 0.02 * s, 0.02 * s, 0.36 * s)), W.clone().add(v(-sx * 0.04 * s, 0, 0.58 * s)), W.clone().add(v(-sx * 0.05 * s, -0.1 * s, 0.74 * s))];
  b.add(tube(P, (u) => 0.09 * s * (1 - u) + 0.014 * s, 16, 8), at(0, 0, 0), (p) => mixCol(t.deep, t.light, clamp((p.z - W.z) / (0.7 * s))), 0.98);
  b.add(ball(10, 8), at(P[3].x, P[3].y - 0.08 * s, P[3].z, 0, 0, 0, 0.04 * s, 0.056 * s, 0.04 * s), t.hot, 0.95, 1);
};
const saugHand: Hand = (b, r, t, sx) => {
  const s = r.bs, W = v(sx * r.hand.x, r.hand.y, r.hand.z);
  for (const a of [-0.62, 0, 0.62]) {
    const d = v(Math.sin(a) * sx * 0.9 + sx * 0.12, -0.12, Math.cos(a)).normalize();
    const F0 = W.clone().add(v(0, 0, 0.12 * s)), F2 = F0.clone().addScaledVector(d, 0.3 * s);
    const F1 = F0.clone().lerp(F2, 0.5).add(v(0, 0.05 * s, 0));
    b.add(tube([F0, F1, F2], (u) => (0.06 - u * 0.016) * s, 10, 8), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp(p.distanceTo(F0) / (0.32 * s))), 0.7);
    const dir = F2.clone().sub(F1).normalize();
    b.add(ball(12, 8), along(F2.clone().addScaledVector(dir, 0.02 * s), dir, 0.1 * s, 0.047 * s, 0.1 * s), t.light, 0.9);
    b.add(ball(10, 6), along(F2.clone().addScaledVector(dir, 0.058 * s), dir, 0.065 * s, 0.026 * s, 0.065 * s), t.deep, 0.5);
  }
};
/** the Blutzwicker's serrated pincer: unlike the big pincers its two jaws sit side by side and close sideways (seen from above they make a
 * toothed ring). The pincer points forward and a little inward; `j` = +1 the outer jaw, −1 the inner one. */
const BLUT_JAW: [number, number, number][] = [[0.06, 0.07, 0], [0.17, 0.22, 0.02], [0.165, 0.41, 0.02], [0.045, 0.56, -0.01]];
function blutFrame(r: Rig, sx: number) {
  const s = r.bs, W = v(sx * r.hand.x, r.hand.y, r.hand.z), f = v(-sx * 0.28, 0, 1).normalize(), l = v(sx * f.z, 0, -sx * f.x);
  return { s, W, f, l, at: (a: number, c: number, y: number) => W.clone().addScaledVector(l, a * s).addScaledVector(f, c * s).add(v(0, y * s, 0)) };
}
const blutTip = (r: Rig, sx: number, j: number) => { const F = blutFrame(r, sx), [a, c, y] = BLUT_JAW[3]; return F.at(j * a, c, y); };
/** a cheap cone for small points (saw teeth, the tip of a drop): they are tiny on the screen */
const spike = new THREE.ConeGeometry(1, 1, 6, 1);
/** a glossy drop of blood: a ball with a little point on top */
function bloodDrop(b: Adder, p: V3, R: number) {
  b.add(ballFull(10, 8), at(p.x, p.y, p.z, 0, 0, 0, R, R * 1.12, R), (q) => mixCol('#c0102a', '#ff4a5a', q.y * 0.5 + 0.5), 0.95, 0.3);
  b.add(spike, at(p.x, p.y + R * 1.3, p.z, 0, 0, 0, R * 0.6, R * 1.1, R * 0.6), '#ff4a5a', 0.95, 0.3);
}
/** how far the drops hang under the jaw tips */
const BLUT_HANG = 0.1;
const blutHand: Hand = (b, r, t, sx) => {
  const { s, W, f, l, at: P } = blutFrame(r, sx);
  // the knuckle the two jaws grow from
  const K = W.clone().addScaledVector(f, 0.07 * s), dark = mixHex(t.deep, '#3a0010', 0.25);
  b.add(ball(12, 9), at(K.x, K.y, K.z, 0, Math.atan2(f.x, f.z), 0, 0.15 * s, 0.1 * s, 0.12 * s), (p) => mixCol(dark, t.base, p.y * 0.5 + 0.5), 0.75);
  // dark red at the knuckle, a brighter red to the points
  const shade = (p: V3) => { const k = clamp(p.distanceTo(W) / (0.58 * s)); return k < 0.55 ? mixCol(dark, t.base, k / 0.55) : mixCol(t.base, t.hot, (k - 0.55) / 0.45); };
  let outer: V3[] = [];
  for (const j of [-1, 1]) {
    const pts = BLUT_JAW.map(([a, c, y]) => P(j * a, c, y)), rad = (u: number) => 0.078 * s * (1 - u) ** 0.75 + 0.016 * s;
    if (j > 0) outer = pts;
    b.add(tube(pts, rad, 16, 8), at(0, 0, 0), shade, 0.85);
    // a row of pale saw teeth on the inner edge, leaning forward
    const curve = new THREE.CatmullRomCurve3(pts), inward = l.clone().multiplyScalar(-j);
    for (let i = 0; i < 5; i++) {
      const u = 0.3 + i * 0.13, q = curve.getPointAt(u), dir = inward.clone().addScaledVector(f, 0.35 + u * 0.4).normalize(), h = (0.085 - i * 0.008) * s;
      b.add(spike, along(q.clone().addScaledVector(inward, rad(u) * 0.75).addScaledVector(dir, h * 0.35), dir, 0.027 * s, h, 0.027 * s), (p) => mixCol('#ffb0b4', '#fff6f0', p.y + 0.5), 0.9, 0.1);
    }
    // blood hangs from the tip
    bloodDrop(b, pts[3].clone().add(v(0, -BLUT_HANG * s, 0)), (j > 0 ? 0.05 : 0.044) * s);
  }
  // and a third drop from the outer jaw's teeth, in the gap between the jaws (seen from above)
  const M = new THREE.CatmullRomCurve3(outer).getPointAt(0.66).addScaledVector(l, -0.1 * s).add(v(0, -0.08 * s, 0));
  bloodDrop(b, M, 0.036 * s);
};
const HANDS: Partial<Record<ModId, Hand>> = { scheren: schereHand, gift: giftHand, saugnapf: saugHand, blutzwicker: blutHand };
/** the hands of Gespräch 5 come later in the file (they are built after the other parts) */
const lateHands = (): Partial<Record<ModId, Hand>> => ({ fress: fressHand, wuerg: wuergHand });
const scheren: Fixed = ({ b, r, t }) => {
  arms(b, r, t, BIG);
  for (const sx of [-1, 1]) schereHand(b, r, t, sx);
};
const gift: Fixed = ({ b, r, t }) => {
  arms(b, r, t);
  for (const sx of [-1, 1]) giftHand(b, r, t, sx);
};
const saugnapf: Fixed = ({ b, r, t }) => {
  arms(b, r, t);
  for (const sx of [-1, 1]) saugHand(b, r, t, sx);
};
const blutzwicker: Fixed = ({ b, r, t }) => {
  arms(b, r, t);
  for (const sx of [-1, 1]) blutHand(b, r, t, sx);
};

// ---------------------------------------------------------------- back: plates, spikes
const platten: Fixed = ({ b, r, t }) => {
  const s = r.bs, n = 5;
  ridge(r, n, 0, r.rows[0] - 0.04, r.rows[1] + 0.05).forEach(({ p, n: nn, k }) => {
    const w = halfWidth(r, p.z) * (0.82 + 0.1 * Math.sin(k * Math.PI)), len = 0.3 * s * (1 - k * 0.25);
    b.add(ballFull(12, 6), along(p.clone().addScaledVector(nn, 0.004), nn, w * 1.04, 0.05 * s, len * 1.06), t.deep, 0.7);
    b.add(ballFull(14, 7), along(p.clone().addScaledVector(nn, 0.026), nn, w, 0.052 * s, len), (q) => mixCol(t.base, t.light, clamp(q.y * 0.5 + 0.55)), 0.92);
    for (const sx of [-1, 1]) b.add(ball(8, 6), at(p.x + sx * w * 0.55, p.y + nn.y * 0.07, p.z + nn.z * 0.07, 0, 0, 0, 0.032 * s), '#ffe08a', 0.9, 0.25);
  });
};
const stacheln: Fixed = ({ b, r, t }) => {
  const s = r.bs * 1.25;
  ridge(r, 7, 0, r.rows[0] - 0.02, r.rows[1] + 0.04).forEach(({ p, n: nn, k }) => {
    const size = (0.6 + 0.4 * Math.sin(k * Math.PI)) * s, dir = nn.clone().add(v(0, 0, -0.55)).normalize();
    b.add(ball(9, 6), along(p.clone().addScaledVector(nn, -0.01), nn, 0.11 * size, 0.055 * size, 0.11 * size), t.deep, 0.5);
    b.add(cone, along(p, dir, 0.09 * size, 0.36 * size, 0.09 * size), (q) => mixCol(t.base, '#fff3d6', q.y ** 1.6), 0.9);
  });
  for (const sx of [-1, 1]) ridge(r, 3, 0, r.rows[0] - 0.1, r.rows[1] + 0.2).forEach(({ p }, i) => {
    const q = topAt(r, sx * halfWidth(r, p.z) * 0.8, p.z);
    if (!q) return;
    const size = (0.45 - i * 0.04) * s, dir = q.n.clone().add(v(sx * 0.5, 0, -0.3)).normalize();
    b.add(cone, along(q.p, dir, 0.07 * size, 0.3 * size, 0.07 * size), (c) => mixCol(t.base, '#fff3d6', c.y ** 1.6), 0.9);
  });
};

// ---------------------------------------------------------------- special: anger, split, bomb
const wut: Fixed = ({ b, r, t }) => {
  const h = r.hs;
  // the anger mark: four bent strokes hover over the head
  const c = r.crown.clone().add(v(0, 0.34 * h, 0.02 * h));
  const g = 0.06 * h, L = 0.2 * h;
  for (const qx of [-1, 1]) for (const qz of [-1, 1]) {
    const P = [v(c.x + qx * g, c.y, c.z + qz * (g + L)), v(c.x + qx * g * 1.15, c.y, c.z + qz * g * 1.15), v(c.x + qx * (g + L), c.y, c.z + qz * g)];
    b.add(tube(P, (u) => 0.042 * h * (1 - Math.abs(u - 0.5) * 0.7), 12, 7), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp(0.3 + (p.x - c.x) * qx * 2)), 0.8, 0.5);
  }
};

const teilen: Fixed = ({ b, r, t, sp, d }) => {
  const s = r.bs;
  // a stitched seam from the head to the tail
  const line = over(r, Array.from({ length: 12 }, (_, i) => [0, lerp(r.rows[0] + 0.1, r.rows[1] - 0.04, i / 11)] as [number, number]), 0.008);
  if (line.length > 3) b.add(tube(line, () => 0.017 * s, 40, 6), at(0, 0, 0), t.deep, 0.5);
  ridge(r, 8, 0, r.rows[0] + 0.04, r.rows[1]).forEach(({ p, n }) => b.add(ball(8, 6), along(p.clone().addScaledVector(n, 0.012), n, 0.075 * s, 0.025 * s, 0.025 * s), t.base, 0.8, 0.7));
  if (d.mini) return;
  // two buds on the back: small copies of the beetle that will come out of it
  const body = BASE_SPECIES[sp].colour;
  const light = mixHex(body, '#ffffff', 0.35), dark = mixHex(body, INK, 0.25);
  for (const sx of [-1, 1]) {
    const z = lerp(r.rows[0], r.rows[1], 0.4), w = halfWidth(r, z), q = topAt(r, sx * w * 0.5, z);
    if (!q) continue;
    const R = 0.18 * s, c = q.p.clone().addScaledVector(q.n, R * 0.65);
    b.add(ball(16, 12), at(c.x, c.y, c.z, 0, 0, 0, R, R * 0.85, R * 1.05), grad(dark, light), 0.7);
    b.add(torus, along(q.p.clone().addScaledVector(q.n, 0.01), q.n, R * 0.95, R * 0.95, R * 0.4), t.base, 0.8, 0.5);
    for (const e of [-1, 1]) {
      const ex = c.clone().add(v(e * R * 0.38, R * 0.22, R * 0.82));
      b.add(ball(8, 6), at(ex.x, ex.y, ex.z, 0, 0, 0, R * 0.26), '#ffffff', 0.9, 0.2);
      b.add(ball(6, 5), at(ex.x, ex.y, ex.z + R * 0.16, 0, 0, 0, R * 0.14), '#2a1018', 1);
    }
  }
};

/** the bomb on the back: where it sits, how big, the fuse and its glowing end */
function bomb(r: Rig) {
  const s = r.bs, q = topAt(r, 0, lerp(r.rows[0], r.rows[1], 0.6));
  if (!q) return null;
  const R = 0.25 * s, c = q.p.clone().addScaledVector(q.n, R * 0.5), top = c.clone().add(v(0, R * 0.95, 0));
  const fuse = [top, top.clone().add(v(0.02 * s, 0.1 * s, -0.02 * s)), top.clone().add(v(0.07 * s, 0.18 * s, -0.08 * s)), top.clone().add(v(0.06 * s, 0.24 * s, -0.16 * s))];
  return { s, R, c, fuse, tip: fuse[3] };
}
const explosion: Fixed = ({ b, r, t }) => {
  const k = bomb(r);
  if (!k) return;
  const { s, R, c, fuse, tip } = k;
  // a charred bomb bulging out of the back, red-hot in its cracks, with an iron band and a burning fuse
  b.add(ball(18, 14), at(c.x, c.y, c.z, 0, 0, 0, R * 1.05, R, R * 1.05), (p) => mixCol('#2a0e14', '#8a3220', p.y * 0.5 + 0.5), 0.5);
  b.add(torus, at(c.x, c.y + R * 0.1, c.z, Math.PI / 2, 0, 0, R * 1.02, R * 1.02, R * 0.5), '#3a3040', 0.8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.4, lat = 0.45 + (i % 2) * 0.4;
    const d = v(Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat));
    b.add(ball(8, 6), along(c.clone().addScaledVector(d, R * 0.97), d, 0.075 * s, 0.028 * s, 0.19 * s), i % 2 ? '#ffb02e' : t.base, 0.5, 1);
  }
  b.add(tube(fuse, () => 0.024 * s, 12, 6), at(0, 0, 0), '#d8c8a0', 0.4);
  b.add(ball(10, 8), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.07 * s), '#fff1a0', 1, 1);
  b.add(ball(8, 6), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.115 * s), t.base, 1, 1);
};

// ---------------------------------------------------------------- the Nippelzwicker's traits on the others
const AY = new THREE.Vector3(0, 1, 0);
const quatZ = (dir: V3, roll = 0) => new THREE.Quaternion().setFromUnitVectors(AXZ, T.copy(dir).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(AXZ, roll));
/** the two Hypnoaugen: where they sit, which way they look, how big (they take the place of the species' own eyes) */
function hypnoEyes(r: Rig) {
  const e = r.eye, R = e.r * 1.62;
  return [-1, 1].map((s) => {
    const E = v(s * (e.x * 1.08 + R * 0.12), e.y + R * 0.1, e.z);
    const n = E.clone().sub(r.head.c).normalize().add(v(0, 0, 0.7)).normalize();
    // almonds, the upper ends leaning out (like the design)
    return { s, E, n, R, q: quatZ(n, -s * 0.38) };
  });
}
/** the hollow of a Hypnoauge: a pale almond in a dark rim with a lid over it; the glowing spiral turns in front (a moving part) */
const hypnoaugen: Fixed = ({ b, r, sp }) => {
  const body = BASE_SPECIES[sp].colour, lid = mixHex(body, INK, 0.35);
  for (const { E, n, R, q } of hypnoEyes(r)) {
    const m = (d: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().compose(E.clone().addScaledVector(n, d * R), q, v(sx * R, sy * R, sz * R));
    // the dark wall, the pale inside a little in front of it, and a thick rim standing out around it: the inside lies deep
    b.add(ball(16, 12), m(-0.25, 1.02, 1.36, 0.5), (p) => mixCol('#3a0a14', '#7e2214', p.z * 0.5 + 0.5), 0.5);
    b.add(ball(16, 12), m(-0.02, 0.84, 1.16, 0.2), (p) => mixCol('#b06c52', '#fff4dc', clamp(p.z * 1.4 - 0.1 - Math.max(0, p.y) * 0.5)), 0.7);
    b.add(torus, m(0.24, 0.92, 1.24, 0.9), (p) => mixCol('#3a0a14', '#8e2a18', p.y * 0.5 + 0.5), 0.6);
    // the lid: a thick brow over the upper half
    const brow: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (0.08 + 0.84 * i / 8);
      brow.push(v(Math.cos(a) * 1.0 * R, Math.sin(a) * 1.32 * R, 0.4 * R).applyQuaternion(q).add(E));
    }
    b.add(tube(brow, (u) => (0.09 + Math.sin(u * Math.PI) * 0.1) * R, 12, 7), at(0, 0, 0), (p) => mixCol(lid, body, clamp((p.y - E.y) / R + 0.4)), 0.7);
  }
};

/** Nippelbauch: a round belly bulging out of the back with two little nipples on its front slope and a navel */
function bellyOf(r: Rig) {
  const s = r.bs, z = lerp(r.rows[0], r.rows[1], 0.4), q = topAt(r, 0, z);
  if (!q) return null;
  const R = v(Math.min(halfWidth(r, z) * 0.84, 0.36 * s), 0.21 * s, 0.32 * s);
  const tilt = Math.atan2(q.n.z, q.n.y), c = q.p.clone().addScaledVector(q.n, R.y * 0.28);
  return { e: ell(c.x, c.y, c.z, R.x, R.y, R.z, tilt), s };
}
const nippelbauch: Fixed = ({ b, r, t }) => {
  const k = bellyOf(r);
  if (!k) return;
  const { e, s } = k;
  b.add(ball(20, 14), at(e.c.x, e.c.y, e.c.z, e.tilt, 0, 0, e.r.x, e.r.y, e.r.z), (p) => mixCol(t.deep, t.light, p.y * 0.55 + 0.5), 0.8);
  for (const sx of [-1, 1]) {
    const { p, n } = ellAt(e, sx * 0.62, 0.72);
    b.add(ball(10, 8), along(p.clone().addScaledVector(n, 0.012 * s), n, 0.075 * s, 0.024 * s, 0.075 * s), mixHex(t.base, '#ff6a5a', 0.5), 0.6);
    b.add(ball(10, 8), along(p.clone().addScaledVector(n, 0.04 * s), n, 0.04 * s, 0.06 * s, 0.04 * s), (q) => mixCol(t.deep, '#ffb09a', q.y * 0.4 + 0.6), 0.9);
  }
  const nv = ellAt(e, 0, 0.42);
  b.add(ball(8, 6), along(nv.p.clone().addScaledVector(nv.n, 0.004), nv.n, 0.035 * s, 0.012 * s, 0.026 * s), t.deep, 0.3);
};

/** Hypnoblick: a third eye on the forehead (on the helmet when there is one); its glowing spiral and halo turn (a moving part) */
function browOf(r: Rig, d: Dress) {
  if (d.has('helm')) { const q = ellAt(r.helm, 0, 0.62); return { p: q.p.addScaledVector(q.n, 0.012), n: q.n, k: r.hs * 0.9 }; }
  const p = (r.brow ?? r.crown).clone();
  return { p, n: p.clone().sub(r.head.c).normalize().add(v(0, 0, 0.5)).normalize(), k: r.hs };
}
const hypnoblick: Fixed = ({ b, r, t, d, sp }) => {
  const { p, n, k } = browOf(r, d), q = quatZ(n), lid = mixHex(BASE_SPECIES[sp].colour, INK, 0.4);
  const m = (lift: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().compose(p.clone().addScaledVector(n, lift * k), q, v(sx * k, sy * k, sz * k));
  b.add(ball(14, 10), m(-0.035, 0.16, 0.18, 0.045), (c) => mixCol('#2a0a20', '#5a1a30', c.z * 0.5 + 0.5), 0.4);
  b.add(torus, m(0.014, 0.15, 0.17, 0.1), (c) => mixCol(lid, t.deep, c.y * 0.5 + 0.5), 0.7);
};
/** the spot of the third eye (for the moving spiral) */
export const thirdEye = (sp: Species, d: Dress) => browOf(RIGS[sp], d);

/** Mini-Füße on a species with legs or without: a short thin leg and a tiny round foot with three toes */
export function miniFoot(b: Adder, hip: V3, foot: V3, s: number, side: number, t: Tone) {
  const knee = hip.clone().lerp(foot, 0.5).add(v(side * 0.025 * s, 0.01, 0));
  b.add(tube([hip, knee, foot.clone().add(v(0, 0.03 * s, 0))], (u) => (0.036 - u * 0.01) * s, 8, 7), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp((p.y - foot.y) / (0.2 * s))), 0.6);
  b.add(ball(12, 8), at(foot.x, foot.y + 0.03 * s, foot.z + 0.02 * s, 0, 0, 0, 0.06 * s, 0.038 * s, 0.08 * s), (p) => mixCol(t.deep, t.light, p.y * 0.5 + 0.5), 0.75);
  for (const dx of [-1, 0, 1]) b.add(ball(6, 5), at(foot.x + dx * 0.03 * s, foot.y + 0.022 * s, foot.z + 0.09 * s, 0, 0, 0, 0.02 * s, 0.018 * s, 0.022 * s), '#fff1d6', 0.7);
}

// ---------------------------------------------------------------- Gespräch 5: the changes named after Lowkey's list
/** Schwabbelleib (Gwobbler): glossy jelly bulges along the back and on the flanks, each with a bright highlight. On the beetles they wobble
 * as a moving part; on the Nippelzwicker they sit in its torso (built all round like its other body parts) */
function jelly(b: Adder, r: Rig, t: Tone) {
  const s = r.bs, spots: { p: V3; n: V3; R: number }[] = [];
  ridge(r, 3, 0, r.rows[0] - 0.02, r.rows[1] + 0.1).forEach((q, i) => spots.push({ p: q.p, n: q.n, R: (0.17 - i * 0.025) * s }));
  for (const sx of [-1, 1]) {
    const z = lerp(r.rows[0], r.rows[1], 0.45), q = topAt(r, sx * halfWidth(r, z) * 0.76, z);
    if (q) spots.push({ p: q.p, n: q.n, R: 0.12 * s });
  }
  for (const { p, n, R } of spots) {
    b.add(ball(14, 10), along(p.clone().addScaledVector(n, R * 0.2), n, R, R * 0.7, R), (q) => mixCol(t.deep, t.light, q.y * 0.5 + 0.55), 0.98, 0.25);
    b.add(ball(8, 6), along(p.clone().addScaledVector(n, R * 0.8).add(v(-R * 0.25, 0, R * 0.2)), n, R * 0.3, R * 0.12, R * 0.24), '#ffffff', 1, 0.8);
  }
}
/** the middle of the back (where the wobbling jelly and the crest turn) */
const backMid = (r: Rig) => topAt(r, 0, lerp(r.rows[0], r.rows[1], 0.45))?.p ?? r.core.c.clone();

/** Elektrohaut (Zwuuk): glowing zigzag lines over the back, spark knots in dark sockets and two little rods with a glowing ball (it flickers,
 * see `shimmer` in beetles.ts) */
const elektro: Fixed = ({ b, r, t }) => {
  const s = r.bs, hot = mixHex(t.base, '#ffffff', 0.55);
  for (const sx of [-1, 1]) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 6; i++) { const z = lerp(r.rows[0], r.rows[1] + 0.06, i / 6); pts.push([sx * halfWidth(r, z) * (i % 2 ? 0.66 : 0.24), z]); }
    const line = over(r, pts, 0.014);
    // one short straight tube per stroke: the corners stay sharp like a lightning
    for (let i = 0; i + 1 < line.length; i++) b.add(tube([line[i], line[i].clone().lerp(line[i + 1], 0.5), line[i + 1]], () => 0.022 * s, 6, 6), at(0, 0, 0), hot, 0.6, 1);
  }
  ridge(r, 3, 0, r.rows[0] - 0.02, r.rows[1] + 0.1).forEach(({ p, n }) => {
    b.add(ball(10, 6), along(p.clone().addScaledVector(n, -0.005), n, 0.075 * s, 0.03 * s, 0.075 * s), t.deep, 0.5);
    b.add(ball(8, 6), at(p.x + n.x * 0.03 * s, p.y + n.y * 0.03 * s, p.z + n.z * 0.03 * s, 0, 0, 0, 0.045 * s), '#effdff', 1, 1);
  });
  for (const sx of [-1, 1]) {
    const z = lerp(r.rows[0], r.rows[1], 0.25), q = topAt(r, sx * halfWidth(r, z) * 0.42, z);
    if (!q) continue;
    const tip = q.p.clone().addScaledVector(q.n.clone().add(v(sx * 0.3, 0, 0)).normalize(), 0.2 * s);
    b.add(tube([q.p, q.p.clone().lerp(tip, 0.5), tip], (u) => (0.024 - u * 0.008) * s, 6, 6), at(0, 0, 0), t.deep, 0.7);
    b.add(ball(8, 6), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.055 * s), (c) => mixCol(t.base, '#ffffff', c.y * 0.5 + 0.5), 1, 1);
  }
};

/** Fressmaul (Mnum): the hand is one round mouth – two fat lips gaping, pale teeth, a dark gullet and a tongue */
const fressHand: Hand = (b, r, t, sx) => {
  const s = r.bs, W = v(sx * r.hand.x, r.hand.y, r.hand.z), M = W.clone().add(v(-sx * 0.02 * s, 0.03 * s, 0.15 * s)), R = 0.19 * s;
  b.add(ball(10, 8), at(M.x, M.y, M.z, 0, 0, 0, R * 0.78, R * 0.32, R * 0.72), '#3a0c14', 0.3);
  for (const up of [1, -1]) {
    b.add(ball(14, 10), at(M.x, M.y + up * R * 0.44, M.z, -up * 0.3, 0, 0, R * 1.02, R * 0.38, R * 0.92), (p) => mixCol(t.deep, t.light, p.y * up * 0.45 + 0.5), 0.8);
    for (let i = 0; i < 4; i++) {
      const a = (i / 3 - 0.5) * 1.7;
      b.add(spike, along(M.clone().add(v(Math.sin(a) * R * 0.66, up * R * 0.1, Math.cos(a) * R * 0.58)), v(0, -up, 0.15), 0.03 * s, 0.07 * s, 0.03 * s), '#fff8ec', 0.9, 0.1);
    }
  }
  b.add(ball(8, 6), at(M.x, M.y - R * 0.08, M.z + R * 0.3, 0, 0, 0, R * 0.32, R * 0.12, R * 0.38), '#ff7a9a', 0.8);
};
/** Würgeschleim (Gweup): a fist of green slime with bubbles in it and drips hanging from it */
const wuergHand: Hand = (b, r, t, sx) => {
  const s = r.bs, W = v(sx * r.hand.x, r.hand.y, r.hand.z), C = W.clone().add(v(0, 0.03 * s, 0.12 * s)), R = 0.16 * s;
  b.add(ball(14, 10), at(C.x, C.y, C.z, 0, 0, 0, R * 1.1, R * 0.95, R * 1.2), (p) => mixCol(t.deep, t.light, p.y * 0.5 + 0.55), 1, 0.3);
  for (const [lon, lat, k] of [[0.4, 0.5, 0.26], [-0.6, 0.2, 0.2], [1.6, 0.7, 0.16]] as const) {
    const d = v(Math.cos(lat) * Math.sin(lon * sx), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
    const p = C.clone().add(v(d.x * R * 1.08, d.y * R * 0.92, d.z * R * 1.16));
    b.add(ball(8, 6), at(p.x, p.y, p.z, 0, 0, 0, R * k), mixHex(t.light, '#ffffff', 0.5), 1, 0.6);
  }
  // drips: stretched hanging blobs, a drop under each
  for (const k of [-0.55, 0.15, 0.6]) {
    const top = C.clone().add(v(k * R * 0.9 * sx, -R * 0.7, k * R * 0.4)), len = (0.08 + Math.abs(k) * 0.03) * s;
    b.add(ball(8, 6), at(top.x, top.y - len * 0.5, top.z, 0, 0, 0, R * 0.2, len * 0.6, R * 0.2), t.base, 1, 0.2);
    b.add(ball(8, 6), at(top.x, top.y - len * 1.05, top.z, 0, 0, 0, R * 0.25), (p) => mixCol(t.base, t.light, p.y * 0.5 + 0.5), 1, 0.3);
  }
};
const fress: Fixed = ({ b, r, t }) => { arms(b, r, t); for (const sx of [-1, 1]) fressHand(b, r, t, sx); };
const wuerg: Fixed = ({ b, r, t }) => { arms(b, r, t); for (const sx of [-1, 1]) wuergHand(b, r, t, sx); };

/** Stachelkamm (Tzrak): a tall crest along the middle of the back – red spikes with a fin of skin between them. On the beetles it stands
 * up when it shoots (a moving part); on the Nippelzwicker it sits on its back */
function crest(b: Adder, r: Rig, t: Tone) {
  const s = r.bs * 1.1;
  ridge(r, 6, 0, r.rows[0] + 0.02, r.rows[1] + 0.06).forEach(({ p, n, k }) => {
    const hgt = (0.3 + 0.22 * Math.sin(k * Math.PI)) * s, dir = n.clone().add(v(0, 0, -0.35)).normalize();
    b.add(cone, along(p.clone().addScaledVector(n, -0.01), dir, 0.03 * s, hgt * 0.8, 0.12 * s), (q) => mixCol(t.deep, t.base, q.y), 0.6);
    b.add(cone, along(p, dir, 0.05 * s, hgt * 1.12, 0.05 * s), (q) => mixCol(t.base, '#fff0f4', q.y ** 1.5), 0.9);
  });
}

/** Schattenschleier (Ghade): a dark cloak laid over the back, a ragged hem, wisps of shadow rising at the rear and a glowing clasp */
const schleier: Fixed = ({ b, r, t }) => {
  const s = r.bs, dark = mixHex(t.base, INK, 0.6);
  ridge(r, 4, 0, lerp(r.rows[0], r.rows[1], 0.1), r.rows[1] + 0.04).forEach(({ p, n, k }) => {
    const w = halfWidth(r, p.z) * (0.95 + k * 0.12) + 0.02 * s;
    b.add(ballFull(14, 7), along(p.clone().addScaledVector(n, 0.018 * s), n, w, 0.05 * s, 0.22 * s), (q) => mixCol(dark, t.base, clamp(q.y * 0.6 + 0.45)), 0.35, 0.1);
  });
  // the hem: dark points hanging down at the sides
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const z = lerp(r.rows[0], r.rows[1], 0.2 + i * 0.25), q = topAt(r, sx * halfWidth(r, z) * 0.9, z);
    if (q) b.add(cone, along(q.p.clone().addScaledVector(q.n, 0.02 * s), v(sx * 0.4, -1, -0.1), 0.05 * s, (0.11 + (i % 2) * 0.04) * s, 0.03 * s), dark, 0.3);
  }
  // wisps of shadow curling up from the rear, fading to the change's colour
  for (const sx of [-1, 1]) {
    const q = topAt(r, sx * 0.08 * s, r.rows[1] + 0.06);
    if (!q) continue;
    const P = [q.p.clone(), q.p.clone().add(v(sx * 0.05 * s, 0.14 * s, -0.04 * s)), q.p.clone().add(v(sx * 0.14 * s, 0.26 * s, 0.0)), q.p.clone().add(v(sx * 0.06 * s, 0.36 * s, 0.04 * s))];
    b.add(tube(P, (u) => 0.045 * s * (1 - u * 0.8), 12, 6), at(0, 0, 0), (p) => mixCol(dark, t.light, clamp((p.y - P[0].y) / (0.36 * s))), 0.3, (p) => clamp((p.y - P[0].y) / (0.36 * s)) * 0.6);
  }
  const front = topAt(r, 0, lerp(r.rows[0], r.rows[1], 0.1));
  if (front) {
    b.add(torus, alongZ(front.p.clone().addScaledVector(front.n, 0.05 * s), front.n, 0.06 * s, 0.06 * s, 0.06 * s), '#c8b0ff', 0.9);
    b.add(ball(8, 6), at(front.p.x + front.n.x * 0.07 * s, front.p.y + front.n.y * 0.07 * s, front.p.z + front.n.z * 0.07 * s, 0, 0, 0, 0.045 * s), t.light, 1, 1);
  }
};

/** Trampelfüße (Dromp): a heavy round hoof with a dark sole rim and three blunt pale toes (on a species with legs, at each leg's tip) */
export function stompFoot(b: Adder, p: V3, s: number, t: Tone) {
  b.add(ball(12, 8), at(p.x, p.y + 0.06 * s, p.z + 0.02 * s, 0, 0, 0, 0.13 * s, 0.075 * s, 0.15 * s), (q) => mixCol(t.deep, t.base, q.y * 0.5 + 0.5), 0.6);
  b.add(torus, at(p.x, p.y + 0.025 * s, p.z + 0.02 * s, Math.PI / 2, 0, 0, 0.125 * s, 0.145 * s, 0.1 * s), t.deep, 0.5);
  for (const dx of [-1, 0, 1]) b.add(ball(6, 5), at(p.x + dx * 0.065 * s, p.y + 0.04 * s, p.z + 0.155 * s, 0, 0, 0, 0.042 * s, 0.036 * s, 0.042 * s), '#fff1d6', 0.7);
}
/** Zickzack-Beine (Wizik): a thin leg that bends like a lightning (three strokes, light and colour in turn), sharp knees, a pointed foot */
export function zickLeg(b: Adder, hip: V3, knee: V3, foot: V3, s: number, side: number, t: Tone) {
  const k2 = knee.clone().lerp(foot, 0.5).add(v(-side * 0.08 * s, 0.07 * s, 0.03 * s)), end = foot.clone().add(v(0, 0.02 * s, 0));
  const pts = [hip, knee, k2, end];
  for (let i = 0; i < 3; i++) b.add(tube([pts[i], pts[i].clone().lerp(pts[i + 1], 0.5), pts[i + 1]], () => (0.04 - i * 0.007) * s, 6, 6), at(0, 0, 0), i % 2 ? t.light : t.base, 0.75);
  for (const k of [knee, k2]) b.add(ball(8, 6), at(k.x, k.y, k.z, 0, 0, 0, 0.045 * s), t.deep, 0.7);
  b.add(cone, along(end, v(side * 0.2, -0.12, 1), 0.035 * s, 0.14 * s, 0.035 * s), (q) => mixCol(t.base, '#ffffff', q.y), 0.85);
}

/** Unbeugsam (Brutluk): a riveted iron band round the brow with three blunt studs, and a stitched scar over the crown */
const unbeugsam: Fixed = ({ b, r, t }) => {
  const h = r.hs, H = r.head, lat = 0.42;
  const band = (lon: number, lift: number) => { const q = ellAt(H, lon, lat); return { p: q.p.addScaledVector(q.n, lift), n: q.n }; };
  const pts = Array.from({ length: 9 }, (_, i) => band(-1.35 + (2.7 * i) / 8, 0.02 * h).p);
  b.add(tube(pts, () => 0.042 * h, 16, 6), at(0, 0, 0), (p) => mixCol(t.deep, t.light, clamp((p.y - H.c.y) / H.r.y + 0.2)), 0.95);
  for (const lon of [-1.0, -0.33, 0.33, 1.0]) { const q = band(lon, 0.06 * h); b.add(ball(6, 5), at(q.p.x, q.p.y, q.p.z, 0, 0, 0, 0.028 * h), '#eef3fb', 1); }
  for (const lon of [-0.7, 0, 0.7]) { const q = band(lon, 0.04 * h); b.add(cone, along(q.p, q.n, 0.05 * h, 0.1 * h, 0.05 * h), (p) => mixCol(t.base, '#f4f8ff', p.y), 0.95); }
  // the scar: a dark line across the crown, three stitches over it
  const C = r.crown, A = C.clone().add(v(-0.14 * h, -0.02 * h, -0.05 * h)), B = C.clone().add(v(0.12 * h, 0.005 * h, 0.05 * h));
  b.add(tube([A, A.clone().lerp(B, 0.5).add(v(0, 0.02 * h, 0)), B], () => 0.018 * h, 8, 5), at(0, 0, 0), '#5a1820', 0.4);
  for (let i = 1; i <= 3; i++) {
    const m = A.clone().lerp(B, i / 4).add(v(0, 0.02 * h, 0)), d = v(-(B.z - A.z), 0, B.x - A.x).normalize().multiplyScalar(0.05 * h);
    b.add(tube([m.clone().sub(d), m.clone().add(v(0, 0.012 * h, 0)), m.clone().add(d)], () => 0.009 * h, 6, 4), at(0, 0, 0), '#f2e6d0', 0.6);
  }
};

const FIXED: Partial<Record<ModId, Fixed>> = { hoerner, helm, hypnoaugen, leucht, dickhaut, glas, riese, nippelbauch, scheren, gift, saugnapf, blutzwicker, platten, stacheln, wut, teilen, explosion, hypnoblick, elektro, fress, wuerg, schleier, unbeugsam };
/** what the Nippelzwicker builds into itself: the fixed parts, and the two that move on the beetles (jelly, crest) sit still on it */
const NIP_FIXED: Partial<Record<ModId, Fixed>> = { ...FIXED, schwabbel: ({ b, r, t }) => jelly(b, r, t), kamm: ({ b, r, t }) => crest(b, r, t) };

/** the little feet of a species without legs (the others get theirs in `legs()` of beetles.ts) */
const stubFeet: Fixed = ({ b, r, t, d }) => {
  const s = r.bs, slim = d.foot === 'slim';
  for (const sx of [-1, 1]) for (const z of r.stub.z) {
    const hip = v(sx * r.stub.x * 0.7, r.ground + 0.34 * s, z), foot = v(sx * (r.stub.x + 0.12 * s), r.ground + 0.02, z + 0.05);
    const knee = hip.clone().lerp(foot, 0.55).add(v(sx * 0.1 * s, 0.02, 0));
    if (d.foot === 'mini') {
      miniFoot(b, v(sx * r.stub.x * 0.8, r.ground + 0.2 * s, z), v(sx * (r.stub.x + 0.04 * s), r.ground + 0.01, z + 0.03), s, sx, t);
    } else if (slim) {
      b.add(tube([hip, knee, foot], (u) => (0.042 - u * 0.018) * s, 14, 7), at(0, 0, 0), (p) => mixCol(t.base, '#e8f0ff', Math.floor(p.y * 22) % 2), 0.7);
      for (let i = 0; i < 2; i++) b.add(cone, along(foot.clone().add(v(sx * (0.02 + i * 0.03), 0.05 + i * 0.03, -0.03)), v(sx * 0.3, 0.2, -1), 0.03 * s, 0.22 * s, 0.03 * s), (q) => mixCol(t.base, '#ffffff', q.y), 0.8);
    } else if (d.foot === 'stomp') {
      // Gespräch 5: a short thick leg on a heavy hoof
      b.add(tube([hip, knee, foot.clone().add(v(0, 0.08 * s, 0))], (u) => (0.075 - u * 0.02) * s, 10, 7), at(0, 0, 0), t.deep, 0.5);
      stompFoot(b, v(foot.x, r.ground, foot.z), s, t);
    } else if (d.foot === 'zick') {
      zickLeg(b, hip, knee, foot, s, sx, t);
    } else {
      b.add(tube([hip, knee, foot.clone().add(v(0, 0.05, 0))], (u) => (0.06 - u * 0.025) * s, 10, 7), at(0, 0, 0), t.deep, 0.5);
      pad(b, foot, 0.12 * s, t);
    }
  }
};

/** a suction foot: a flat disc with a rim and a dimple */
export function pad(b: Adder, p: V3, R: number, t: Tone) {
  b.add(ball(14, 8), at(p.x, p.y + 0.01, p.z, 0, 0, 0, R, R * 0.36, R), (q) => mixCol(t.deep, t.base, q.y * 0.5 + 0.5), 0.9);
  b.add(torus, at(p.x, p.y + R * 0.22, p.z, Math.PI / 2, 0, 0, R * 0.92, R * 0.92, R * 0.7), t.light, 0.85);
  b.add(ball(10, 6), at(p.x, p.y + R * 0.3, p.z, 0, 0, 0, R * 0.5, R * 0.14, R * 0.5), t.deep, 0.4);
}
/** speed fins behind a foot (fast feet) */
export function streaks(b: Adder, p: V3, s: number, side: number, t: Tone) {
  for (let i = 0; i < 3; i++) b.add(cone, along(p.clone().add(v(side * 0.03 * i, 0.04 + i * 0.045 * s, -0.03)), v(side * 0.25, 0.12 + i * 0.1, -1), 0.045 * s, (0.42 - i * 0.07) * s, 0.045 * s), (q) => mixCol(t.base, '#ffffff', q.y ** 1.3), 0.8, 0.3);
}

// ---------------------------------------------------------------- building
function build(sp: Species, d: Dress, ids: readonly ModId[], fn: (id: ModId) => Fixed | undefined, b: Adder, rig: Rig = RIGS[sp]) {
  // a copy of the rig: the Nippelbauch raises the back, so what sits on the back later (plates, spikes, the bomb) rides on it
  const r = { ...rig, top: [...rig.top] };
  for (const id of ids) {
    const f = fn(id);
    if (f) f({ b, r, t: tone(sp, id), sp, d, rnd: rng(seedOf(sp + id)) });
    if (id === 'nippelbauch') { const k = bellyOf(r); if (k) r.top.push(k.e); }
  }
}
/** before the body: the glass body's core (the see-through shell is drawn over it) */
export function addFirst(sp: Species, d: Dress, b: Builder) {
  build(sp, d, d.ids.filter((id) => id === 'glas'), () => glasCore, b);
}
/** after the body: every part that sits still */
export function addFixed(sp: Species, d: Dress, b: Builder) {
  build(sp, d, d.ids, (id) => FIXED[id], b);
  if (RIGS[sp].legW === null && d.foot !== 'plain') build(sp, d, [d.foot === 'pads' ? 'saugfuesse' : d.foot === 'mini' ? 'minifuesse' : d.foot === 'stomp' ? 'trampel' : d.foot === 'zick' ? 'zickzack' : 'flink'], () => stubFeet, b);
}
export const rigOf = (sp: Species) => RIGS[sp];

// ---------------------------------------------------------------- the Nippelzwicker: the workshop's parts on its own body
/** its torso as if it lay on its back (for the back parts) or on its front (for the body parts): the same numbers serve both, `FRAME`
 * stands the parts up again (lying +y → its back −z or its belly +z, lying +z → up). With or without its pear belly. */
function nipTorso(belly: boolean): Rig {
  const top = belly
    ? [ell(0, 0, 0.36, 0.31, 0.28, 0.28), ell(0, 0, 0.6, 0.19, 0.17, 0.22), ell(0, 0, 0.83, 0.085, 0.085, 0.17)]
    : [ell(0, 0, 0.42, 0.24, 0.22, 0.3), ell(0, 0, 0.83, 0.085, 0.085, 0.17)];
  return { ...RIGS.nippel, top, rows: [0.68, belly ? 0.14 : 0.18], bs: 0.78, core: { c: v(0, belly ? 0.38 : 0.42, 0), r: belly ? 0.16 : 0.13 } };
}
const FRAME = {
  back: new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1),
  front: new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1),
};
const NIP_BACK: readonly ModId[] = ['platten', 'stacheln', 'teilen', 'explosion', 'kamm', 'schleier'];
const NIP_BODY: readonly ModId[] = ['leucht', 'dickhaut', 'glas', 'riese', 'schwabbel', 'elektro'];
const NIP_HEAD: readonly ModId[] = ['hoerner', 'helm', 'wut', 'unbeugsam'];
/** the key of what the Nippelzwicker's torso, head, hands and feet wear from the workshop (its own traits are in nippel.ts) */
export function nipParts(d: Dress) {
  const pick = (list: readonly ModId[]) => d.ids.filter((id) => list.includes(id));
  return {
    torso: pick([...NIP_BODY, ...NIP_BACK]).join(',') + (d.mini ? '~' : ''),
    head: [...pick(NIP_HEAD), ...(d.has('hypnoblick') && !d.has('hypnoaugen') ? ['hypnoblick'] : [])].join(','),
    hand: (['zwickhand', 'scheren', 'gift', 'saugnapf', 'blutzwicker', 'fress', 'wuerg'] as const).find((id) => d.has(id)) ?? '',
    foot: d.has('minifuesse') ? 'mini' : d.has('sprung') ? 'spring' : d.has('saugfuesse') ? 'pads' : d.has('flink') ? 'slim' : d.has('trampel') ? 'stomp' : d.has('zickzack') ? 'zick' : 'plain',
  };
}
export type NipFoot = ReturnType<typeof nipParts>['foot'];
/** before its torso: the glass body's core */
export function nipFirst(d: Dress, belly: boolean, b: Adder) {
  if (d.has('glas')) build('nippel', d, ['glas'], () => glasCore, b, nipTorso(belly));
}
/** after its torso: the body parts over its belly, the back parts down its back */
export function nipTorsoParts(d: Dress, belly: boolean, b: Adder) {
  const r = nipTorso(belly), body = d.ids.filter((id) => NIP_BODY.includes(id) && id !== 'riese');
  // the body parts go all round: over the belly and down the back (seen from above it is mostly the big head)
  build('nippel', d, body, (id) => NIP_FIXED[id], framed(b, FRAME.front), r);
  build('nippel', d, body.filter((id) => id !== 'glas'), (id) => NIP_FIXED[id], framed(b, FRAME.back), r);
  // Riesenwuchs: the thick muscles sit up at its shoulders, the veins run over its chest
  if (d.has('riese')) build('nippel', d, ['riese'], (id) => FIXED[id], framed(b, FRAME.front), { ...r, rows: [0.9, 0.36] });
  build('nippel', d, d.ids.filter((id) => NIP_BACK.includes(id)), (id) => NIP_FIXED[id], framed(b, FRAME.back), r);
}
/** into its head (built around the top of the neck, `neck`): horns, helmet, the anger mark, the socket of the third eye */
export function nipHeadParts(d: Dress, b: Adder, neck: V3) {
  const ids = d.ids.filter((id) => NIP_HEAD.includes(id) || (id === 'hypnoblick' && !d.has('hypnoaugen')));
  build('nippel', d, ids, (id) => FIXED[id], framed(b, new THREE.Matrix4().makeTranslation(-neck.x, -neck.y, -neck.z)));
}
/** a hand change on its arm, built around the wrist: the hand points along the arm (out to the side), its top stays up */
const NIP_HAND = 0.7;
const handRig = (): Rig => ({ ...RIGS.nippel, hand: v(0, 0, 0), bs: NIP_HAND });
const handFrame = (side: number) => new THREE.Matrix4().makeRotationY(side * Math.PI / 2);
export function nipHand(id: string, side: number, b: Adder) {
  const f = HANDS[id as ModId] ?? lateHands()[id as ModId];
  if (f) f(framed(b, handFrame(side)), handRig(), tone('nippel', id as ModId), side);
}
/** the part of a hand that snaps (the upper jaw of the big pincers), built around the wrist; false when the hand has none */
export function nipSnap(id: string, side: number, b: Adder) {
  if (id !== 'scheren') return false;
  jaw(framed(b, handFrame(side)), handRig(), tone('nippel', 'scheren'), side, 1, false, BIG);
  return true;
}
/** a foot change on one of its legs, built around the hip (`hipY` above the ground) */
export function nipFoot(style: NipFoot, side: number, hipY: number, b: Adder) {
  const s = side, g = -hipY;
  if (style === 'pads') {
    const t = tone('nippel', 'saugfuesse');
    b.add(tube([v(0, 0, 0), v(s * 0.03, -0.09, 0.01), v(s * 0.05, g + 0.06, 0.04)], (u) => 0.05 - u * 0.015, 8, 8), at(0, 0, 0), t.deep, 0.5);
    pad(b, v(s * 0.05, g, 0.05), 0.1, t);
  } else if (style === 'slim') {
    const t = tone('nippel', 'flink'), foot = v(s * 0.07, g + 0.02, 0.04);
    b.add(tube([v(0, 0, 0), v(s * 0.08, -0.08, -0.01), foot], (u) => 0.036 - u * 0.014, 12, 7), at(0, 0, 0), (p) => mixCol(t.base, '#e8f0ff', Math.floor(p.y * 30 + 30) % 2), 0.7);
    b.add(ball(10, 8), at(foot.x, foot.y + 0.01, foot.z + 0.03, 0, 0, 0, 0.045, 0.03, 0.08), t.light, 0.8);
    streaks(b, foot, 0.55, s, t);
  } else if (style === 'spring') {
    // a short thigh to the back, then a coil spring down to a broad foot
    const t = tone('nippel', 'sprung'), K = v(s * 0.08, 0.0, -0.1), A = v(s * 0.06, g + 0.07, -0.02);
    b.add(tube([v(0, 0, 0), v(s * 0.05, 0.02, -0.05), K], (u) => 0.06 - u * 0.015, 8, 8), at(0, 0, 0), t.deep, 0.6);
    b.add(ball(10, 8), at(K.x, K.y, K.z, 0, 0, 0, 0.05), t.deep, 0.7);
    const dir = A.clone().sub(K), len = dir.length(); dir.normalize();
    const e1 = new THREE.Vector3().crossVectors(dir, AY).normalize(), e2 = new THREE.Vector3().crossVectors(dir, e1).normalize(), helix: V3[] = [];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30, a = u * 3.5 * TAU, rad = 0.05 * Math.min(1, u * 8, (1 - u) * 8 + 0.2);
      helix.push(K.clone().addScaledVector(dir, len * u).addScaledVector(e1, Math.cos(a) * rad).addScaledVector(e2, Math.sin(a) * rad));
    }
    b.add(tube(helix, () => 0.02, 60, 6), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp((p.y - A.y) / (K.y - A.y))), 0.9);
    b.add(ball(12, 8), at(A.x, g + 0.03, A.z + 0.05, 0, 0, 0, 0.08, 0.035, 0.12), (p) => mixCol(t.deep, t.base, p.y * 0.5 + 0.5), 0.6);
    for (const k of [-1, 0, 1]) b.add(ball(6, 5), at(A.x + k * 0.04, g + 0.025, A.z + 0.16, 0, 0, 0, 0.026, 0.022, 0.04), t.light, 0.6);
  } else if (style === 'stomp') {
    // Gespräch 5 – Trampelfüße: a thick short leg on a heavy hoof
    const t = tone('nippel', 'trampel');
    b.add(tube([v(0, 0, 0), v(s * 0.03, g * 0.5, 0.02), v(s * 0.05, g + 0.07, 0.04)], (u) => 0.065 - u * 0.012, 8, 8), at(0, 0, 0), t.deep, 0.5);
    stompFoot(b, v(s * 0.05, g, 0.03), 0.75, t);
  } else if (style === 'zick') {
    // Gespräch 5 – Zickzack-Beine: the lightning leg
    zickLeg(b, v(0, 0, 0), v(s * 0.1, g * 0.4, 0.05), v(s * 0.06, g, 0.05), 0.7, s, tone('nippel', 'zickzack'));
  }
}

// ---------------------------------------------------------------- parts that move
export type MoverKind = 'augen' | 'scheren' | 'sprung' | 'ruft' | 'fluegelchen' | 'zwickhand' | 'hypnoaugen' | 'hypnoblick' | 'kreisch' | 'schwabbel' | 'kamm' | 'schreck';
/** what the animation needs to know about the beetle this picture (`stare` 0..1: the warning of Hypnoblick) */
export interface Live { dt: number; time: number; id: number; phase: number; moving: boolean; wind: number; struck: number; call: number; flies: boolean; flash: number; stare: number }
export interface Mover {
  kind: MoverKind; holder: THREE.Group; wings: Wing[]; scale: number;
  /** the spirals (and the halo) that turn, their own glowing material, how far they have turned and how bright they are */
  spins: THREE.Mesh[]; glow: Lit | null; spin: number; glowK: number;
}
interface Spec { geo: THREE.BufferGeometry; pivot: V3 }

/** the hypnotic spiral: a glowing yellow disc with an orange spiral band, facing +z, radius 1 (shared by every eye that has one) */
let spiralShape: THREE.BufferGeometry | null = null;
export function spiralGeo() {
  if (spiralShape) return spiralShape;
  const b = new Builder();
  b.add(new THREE.CircleGeometry(1, 32), at(0, 0, 0), (p) => mixCol('#fffbd6', '#ffc414', Math.hypot(p.x, p.y) ** 1.4), 0.3, 1);
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const turns = 2.6, N = 84;
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = u * turns * TAU, rr = 0.1 + u * 0.8, w = 0.06 + u * 0.06, cs = Math.cos(a), sn = Math.sin(a);
    pos.push(cs * Math.max(0, rr - w), sn * Math.max(0, rr - w), 0, cs * (rr + w), sn * (rr + w), 0);
    nor.push(0, 0, 1, 0, 0, 1);
  }
  for (let i = 0; i < N; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  band.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  band.setIndex(idx);
  b.add(band, at(0, 0, 0.005), '#d4501a', 0.3, 0.7);
  b.add(new THREE.CircleGeometry(0.12, 12), at(0, 0, 0.008), '#a8300e', 0.3, 0.5);
  const g = b.build();
  // a slight dome, so the rim of the disc follows the curve of a head (x, y are scaled by the spiral's radius, z is not)
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.027 * (p.getX(i) ** 2 + p.getY(i) ** 2));
  return (spiralShape = g);
}
/** the halo of Hypnoblick: a thin glowing ring with six beads, radius 1, facing +z */
let haloShape: THREE.BufferGeometry | null = null;
function haloGeo() {
  if (haloShape) return haloShape;
  const b = new Builder();
  b.add(new THREE.TorusGeometry(1, 0.07, 5, 30), at(0, 0, 0), '#ffd23a', 0.3, 0.8);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.add(ball(8, 6), at(Math.cos(a), Math.sin(a), 0.03, 0, 0, 0, 0.15), i % 2 ? '#fff6b0' : '#ffb21a', 0.3, 1); }
  return (haloShape = b.build());
}
/** the material of things that glow on their own (the spirals): the same program as the body, its own glow */
export function glowMaterial() { const m = litMaterial(); m.uniforms.uSway.value = 0; return m; }

/** long thin arms with a two-fingered pincer (Zwicker-Hand): one shape for both arms, it shoots forward on the blow */
function zwickSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'zwickhand'), s = r.bs * 0.9, b = new Builder();
  for (const sx of [-1, 1]) {
    const S = v(sx * r.shoulder.x, r.shoulder.y, r.shoulder.z), W0 = v(sx * r.hand.x, r.hand.y, r.hand.z);
    const W = S.clone().lerp(W0, 1.5).add(v(sx * 0.04 * s, 0.06 * s, 0.1 * s));
    const M = S.clone().lerp(W, 0.5).add(v(sx * 0.1 * s, 0.12 * s, -0.02 * s));
    b.add(ball(10, 8), at(S.x, S.y, S.z, 0, 0, 0, 0.075 * s), t.deep, 0.6);
    b.add(tube([S, M, W], (u) => (0.046 - u * 0.012) * s, 16, 8), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp(p.distanceTo(S) / (0.5 * s))), 0.75);
    b.add(ball(8, 6), at(M.x, M.y, M.z, 0, 0, 0, 0.05 * s), t.base, 0.6);
    const a = W.clone().sub(M).setY(0).normalize(), e = new THREE.Vector3().crossVectors(AY, a).normalize();
    b.add(ball(12, 10), at(W.x + a.x * 0.03 * s, W.y, W.z + a.z * 0.03 * s, 0, 0, 0, 0.08 * s, 0.065 * s, 0.08 * s), (p) => mixCol(t.deep, t.light, p.y * 0.5 + 0.5), 0.75);
    // two curved fingers, mirrored about the arm, their pale claws pointing at each other (like the Nippelzwicker's)
    for (const which of [-1, 1]) {
      const P = [[0.05, 0, 0.03], [0.17, 0.01, 0.13], [0.3, 0.01, 0.15], [0.38, 0, 0.09]].map(([x, y, z]) => W.clone().addScaledVector(a, x * s).addScaledVector(e, which * z * s).add(v(0, y * s, 0)));
      b.add(tube(P, (u) => (0.046 - u * 0.018) * s, 12, 6), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp(p.distanceTo(W) / (0.4 * s))), 0.75);
      const dir = a.clone().multiplyScalar(-0.35).addScaledVector(e, -which).normalize();
      b.add(cone, along(P[3].clone().addScaledVector(dir, -0.01 * s), dir, 0.03 * s, 0.07 * s, 0.03 * s), (p) => mixCol('#e8c8a0', '#fff8ea', p.y), 0.95);
    }
  }
  return { geo: b.build(), pivot: v(0, r.shoulder.y, r.shoulder.z) };
}

/** eyes on long stalks, bobbing (they replace the beetle's own eyes, see `kit()` in beetles.ts) */
function augenSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'augen'), H = r.head, h = r.hs, b = new Builder();
  const y0 = H.c.y + H.r.y * 0.6, z0 = H.c.z + H.r.z * 0.05;
  for (const s of [-1, 1]) {
    const P = [v(s * 0.12 * h, y0, z0), v(s * 0.2 * h, y0 + 0.26 * h, z0 + 0.06 * h), v(s * 0.3 * h, y0 + 0.56 * h, z0 + 0.12 * h)];
    b.add(tube(P, (u) => (0.06 - u * 0.022) * h, 14, 8), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp((p.y - y0) / (0.5 * h))), 0.6);
    const E = P[2].clone().add(v(0, 0.1 * h, 0.03 * h)), R = 0.17 * h;
    b.add(ball(16, 12), at(E.x, E.y, E.z, 0, 0, 0, R), '#fff7ee', 0.9, 0.2);
    b.add(ball(12, 10), at(E.x, E.y + R * 0.03, E.z + R * 0.52, 0, 0, 0, R * 0.74, R * 0.8, R * 0.5), t.base, 0.8);
    b.add(ball(12, 10), at(E.x, E.y + R * 0.05, E.z + R * 0.76, 0, 0, 0, R * 0.44, R * 0.52, R * 0.3), '#2a1018', 1);
    b.add(ball(8, 6), at(E.x - s * R * 0.12, E.y + R * 0.34, E.z + R * 0.96, 0, 0, 0, R * 0.17), '#ffffff', 1, 1);
  }
  return { geo: b.build(), pivot: v(0, y0, z0) };
}

/** the upper jaws of the big pincers (the arms and lower jaws sit still in the body) */
function scherenSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'scheren'), b = new Builder();
  for (const sx of [-1, 1]) jaw(b, r, t, sx, 1, false, BIG);
  return { geo: b.build(), pivot: v(0, r.hand.y, r.hand.z + 0.08 * r.bs * BIG) };
}

/** long hind legs: a thick thigh, a coil spring for the shin, a broad foot. Scaled in height they crouch and stretch. */
function sprungSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'sprung'), s = r.bs, b = new Builder();
  const g = r.ground;
  for (const sx of [-1, 1]) {
    const Hh = v(sx * r.hip.x, r.hip.y, r.hip.z);
    const K = v(sx * (r.hip.x + 0.28 * s), r.hip.y + 0.46 * s, r.hip.z - 0.3 * s);
    const A = v(sx * (r.hip.x + 0.36 * s), g + 0.2 * s, r.hip.z - 0.8 * s);
    b.add(tube([Hh, Hh.clone().lerp(K, 0.5).add(v(sx * 0.05 * s, 0.04, -0.03)), K], (u) => (0.12 - u * 0.04) * s, 12, 9), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp((p.y - Hh.y) / (0.5 * s))), 0.6);
    b.add(ball(12, 9), at(K.x, K.y, K.z, 0, 0, 0, 0.1 * s), t.deep, 0.7);
    // the spring
    const dir = A.clone().sub(K), len = dir.length(); dir.normalize();
    const e1 = new THREE.Vector3().crossVectors(dir, v(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(dir, e1).normalize();
    const turns = 4, N = 40, helix: V3[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = u * turns * TAU, rad = 0.09 * s * Math.min(1, u * 8, (1 - u) * 8 + 0.2);
      helix.push(K.clone().addScaledVector(dir, len * u).addScaledVector(e1, Math.cos(a) * rad).addScaledVector(e2, Math.sin(a) * rad));
    }
    b.add(tube(helix, () => 0.034 * s, 80, 7), at(0, 0, 0), (p) => mixCol(t.base, t.light, clamp((p.y - A.y) / (K.y - A.y))), 0.9);
    b.add(ball(10, 8), at(A.x, A.y, A.z, 0, 0, 0, 0.07 * s), t.deep, 0.7);
    // foot
    b.add(ball(14, 10), at(A.x, g + 0.045, A.z + 0.07 * s, 0, 0, 0, 0.13 * s, 0.05 * s, 0.2 * s), (p) => mixCol(t.deep, t.base, p.y * 0.5 + 0.5), 0.6);
    for (const k of [-1, 0, 1]) b.add(ball(8, 6), at(A.x + k * 0.07 * s, g + 0.04, A.z + 0.26 * s, 0, 0, 0, 0.045 * s, 0.035 * s, 0.07 * s), t.light, 0.6);
  }
  return { geo: b.build(), pivot: v(0, g, 0) };
}

/** a horn to call for help: a flared trumpet on the head */
function horn(r: Rig) {
  const h = r.hs, B = r.crown.clone().add(v(0, -0.03 * h, 0));
  // up from the forehead, then bending to the side: seen from the game camera the bell is a trumpet in profile
  const P = [B.clone(), B.clone().add(v(0.01 * h, 0.16 * h, 0.02 * h)), B.clone().add(v(0.1 * h, 0.3 * h, 0.02 * h)), B.clone().add(v(0.24 * h, 0.38 * h, 0))];
  const dir = v(0.82, 0.5, 0).normalize(), mouth = P[3].clone().addScaledVector(dir, 0.2 * h);
  return { P, dir, mouth, h };
}
function ruftSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'ruft'), b = new Builder(), { P, dir, mouth, h } = horn(r);
  b.add(ball(12, 9), at(P[0].x, P[0].y - 0.01, P[0].z, 0, 0, 0, 0.1 * h, 0.08 * h, 0.1 * h), t.deep, 0.6);
  b.add(tube(P, (u) => (0.045 + u * u * 0.04) * h, 18, 9), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp((p.y - P[0].y) / (0.4 * h))), 0.85);
  b.add(cone, along(mouth, dir.clone().negate(), 0.2 * h, 0.3 * h, 0.2 * h), (p) => mixCol(t.base, t.light, p.y), 0.9);
  b.add(torus, alongZ(mouth, dir, 0.205 * h, 0.205 * h, 0.3 * h), t.light, 0.95);
  b.add(ball(12, 6), along(mouth.clone().addScaledVector(dir, -0.015 * h), dir, 0.17 * h, 0.05 * h, 0.17 * h), '#3a1a10', 0.4);
  const curve = new THREE.CatmullRomCurve3(P);
  for (const u of [0.35, 0.62]) {
    const q = curve.getPointAt(u), d = curve.getTangentAt(u), rad = (0.045 + u * u * 0.04) * h + 0.014;
    b.add(torus, alongZ(q, d, rad, rad, rad * 1.1), t.light, 0.8);
  }
  return { geo: b.build(), pivot: P[0].clone() };
}

/** Gespräch 5 – Kreischmaul (Kreesh): a gaping beak low on the face – two flat mandibles with pale teeth, a dark throat and a glowing
 * tongue. It opens wide and shakes when it shrieks (`call`) */
function kreischSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'kreisch'), H = r.head, h = r.hs, b = new Builder();
  const B = v(0, H.c.y - H.r.y * 0.3, H.c.z + H.r.z * 0.82);
  b.add(torus, alongZ(B, v(0, 0.05, 1), 0.12 * h, 0.1 * h, 0.16 * h), t.deep, 0.6);
  for (const up of [1, -1]) {
    b.add(cone, along(B.clone().add(v(0, up * 0.035 * h, 0)), v(0, up * 0.42, 1), 0.15 * h, 0.3 * h, 0.07 * h), (p) => mixCol(t.base, t.light, p.y), 0.85);
    for (const sx of [-1, 0, 1]) b.add(spike, along(B.clone().add(v(sx * 0.07 * h, up * 0.05 * h, 0.09 * h)), v(0, -up, 0.3), 0.018 * h, 0.05 * h, 0.018 * h), '#fff6ea', 0.9);
  }
  b.add(ball(10, 8), at(B.x, B.y, B.z + 0.02 * h, 0, 0, 0, 0.09 * h, 0.07 * h, 0.05 * h), '#3a0828', 0.3);
  b.add(ball(8, 6), at(B.x, B.y - 0.035 * h, B.z + 0.06 * h, 0, 0, 0, 0.05 * h, 0.02 * h, 0.06 * h), '#ffa8e0', 0.7, 0.6);
  return { geo: b.build(), pivot: B.clone() };
}
/** Gespräch 5 – Schwabbelleib on a beetle: the jelly wobbles (harder right after a blow) */
function schwabbelSpec(sp: Species): Spec {
  const r = RIGS[sp], b = new Builder();
  jelly(b, r, tone(sp, 'schwabbel'));
  return { geo: b.build(), pivot: backMid(r) };
}
/** Gespräch 5 – Stachelkamm on a beetle: half laid down, it stands up when the spikes fly (`call`) */
function kammSpec(sp: Species): Spec {
  const r = RIGS[sp], b = new Builder();
  crest(b, r, tone(sp, 'kamm'));
  return { geo: b.build(), pivot: backMid(r) };
}
/** Gespräch 5 – Schreckhaft (Eep): two thin feelers with fluffy pompoms on the forehead and a big sweat drop beside the eye; they tremble,
 * and shake hard when it gives a start (`call`) */
function schreckSpec(sp: Species): Spec {
  const r = RIGS[sp], t = tone(sp, 'schreck'), h = r.hs, C = r.crown, b = new Builder();
  for (const sx of [-1, 1]) {
    const P = [C.clone().add(v(sx * 0.07 * h, -0.02 * h, 0)), C.clone().add(v(sx * 0.15 * h, 0.16 * h, 0.03 * h)), C.clone().add(v(sx * 0.27 * h, 0.3 * h, 0))];
    b.add(tube(P, (u) => (0.022 - u * 0.008) * h, 10, 6), at(0, 0, 0), (p) => mixCol(t.deep, t.base, clamp((p.y - C.y) / (0.3 * h))), 0.6);
    const top = P[2].clone().add(v(0, 0.06 * h, 0));
    b.add(ball(12, 8), at(top.x, top.y, top.z, 0, 0, 0, 0.085 * h), (p) => mixCol(t.base, t.light, p.y * 0.5 + 0.5), 0.5, 0.3);
    b.add(ball(6, 5), at(top.x - 0.03 * h, top.y + 0.04 * h, top.z + 0.05 * h, 0, 0, 0, 0.025 * h), '#ffffff', 1, 0.6);
  }
  const e = r.eye, D = v(e.x + e.r * 1.5, e.y + e.r * 0.5, e.z - e.r * 0.2);
  b.add(ball(10, 8), at(D.x, D.y, D.z, 0, 0, 0, 0.05 * h, 0.065 * h, 0.04 * h), (p) => mixCol('#7ad0ff', '#eafaff', p.y * 0.5 + 0.5), 1, 0.4);
  b.add(spike, at(D.x, D.y + 0.08 * h, D.z, 0, 0, 0, 0.03 * h, 0.05 * h, 0.025 * h), '#bfeaff', 1, 0.4);
  return { geo: b.build(), pivot: C.clone() };
}

const specs = new Map<string, Spec>();
function specOf(sp: Species, id: ModId): Spec | null {
  const key = `${sp}|${id}`;
  let s = specs.get(key);
  if (!s) {
    s = id === 'augen' ? augenSpec(sp) : id === 'scheren' ? scherenSpec(sp) : id === 'sprung' ? sprungSpec(sp) : id === 'ruft' ? ruftSpec(sp) : id === 'zwickhand' ? zwickSpec(sp)
      : id === 'kreisch' ? kreischSpec(sp) : id === 'schwabbel' ? schwabbelSpec(sp) : id === 'kamm' ? kammSpec(sp) : id === 'schreck' ? schreckSpec(sp) : undefined;
    if (!s) return null;
    specs.set(key, s);
  }
  return s;
}

/** a mesh with its outline; the outline is marked so the beetle can change its colour (glass body) */
export function skin(geo: THREE.BufferGeometry, mat: Lit, edge: THREE.Material) {
  const m = outlined(geo, mat, edge);
  m.children[0].userData.edge = true;
  return m;
}

/** which moving parts a species really mounts: the Nippelzwicker has its own eyes, pincer and feet (nippel.ts builds the big pincer
 * and the spring legs into its arms and legs); its third eye only shows when the Hypnoaugen are off */
const mounts = (sp: Species, d: Dress, id: ModId) =>
  sp !== 'nippel' || (!['hypnoaugen', 'zwickhand', 'scheren', 'sprung', 'schwabbel', 'kamm'].includes(id) && (id !== 'hypnoblick' || !d.has('hypnoaugen')));
/** parts that sit on the head: on the Nippelzwicker they go into its turning head */
const ON_HEAD: readonly ModId[] = ['augen', 'ruft', 'hypnoblick', 'kreisch', 'schreck'];

/** put the moving parts of `d` onto `into` and hand back what is needed to animate them; `head` is a head that turns on its own
 * (the Nippelzwicker's, with its pivot): the head's parts go there */
export function mountMovers(sp: Species, d: Dress, mat: Lit, edge: THREE.Material, into: THREE.Object3D, head?: { into: THREE.Object3D; at: V3 }): Mover[] {
  const out: Mover[] = [];
  const mover = (kind: MoverKind, holder: THREE.Group, more: Partial<Mover> = {}): Mover => ({ kind, holder, wings: [], scale: 1, spins: [], glow: null, spin: Math.random() * TAU, glowK: 0, ...more });
  for (const id of d.ids) {
    if (!mounts(sp, d, id)) continue;
    const holder = new THREE.Group();
    const onHead = head && ON_HEAD.includes(id) ? head : null, target = onHead ? onHead.into : into, shift = onHead ? onHead.at : v(0, 0, 0);
    if (id === 'fluegelchen') {
      const r = RIGS[sp], t = tone(sp, id), k = 0.5 * r.bs;
      const wings = [-1, 1].map((side) => {
        const w = makeWing(side, false, '#ffffff', mixHex(t.base, '#b78cff', 0.4), mixHex(t.base, '#8a4ae0', 0.7));
        w.pivot.scale.setScalar(k);
        holder.add(w.pivot);
        return w;
      });
      target.add(holder);
      out.push(mover('fluegelchen', holder, { wings, scale: k }));
      continue;
    }
    if (id === 'hypnoaugen' || id === 'hypnoblick') {
      // spirals in their own glowing material (no outline): two in the eyes, or one with its halo on the forehead
      const glow = glowMaterial(), spins: THREE.Mesh[] = [];
      const put = (p: V3, n: V3, geo: THREE.BufferGeometry, size: number, parent: THREE.Object3D = holder) => {
        const g = new THREE.Group();
        g.position.copy(p).sub(shift);
        g.quaternion.copy(quatZ(n));
        const m = new THREE.Mesh(geo, glow);
        m.scale.set(size, size, 1);
        m.userData.size = size;
        g.add(m);
        parent.add(g);
        spins.push(m);
        return g;
      };
      if (id === 'hypnoaugen') for (const { E, n, R } of hypnoEyes(RIGS[sp])) put(E.clone().addScaledVector(n, R * 0.36), n, spiralGeo(), R * 0.66);
      else {
        const { p, n, k } = thirdEye(sp, d), g = put(p.clone().addScaledVector(n, 0.03 * k), n, spiralGeo(), 0.125 * k);
        const halo = new THREE.Mesh(haloGeo(), glow);
        halo.scale.set(0.2 * k, 0.2 * k, 0.3);
        halo.position.z = 0.008 * k;
        halo.userData.size = 0.2 * k;
        g.add(halo);
        spins.push(halo);
      }
      target.add(holder);
      out.push(mover(id, holder, { spins, glow }));
      continue;
    }
    const spec = specOf(sp, id);
    if (!spec) continue;
    holder.position.copy(spec.pivot).sub(shift);
    const mesh = skin(spec.geo, mat, edge);
    mesh.position.copy(spec.pivot).negate();
    holder.add(mesh);
    target.add(holder);
    out.push(mover(id as MoverKind, holder));
  }
  return out;
}
export function unmount(list: Mover[], _from?: THREE.Object3D) {
  for (const m of list) { m.holder.removeFromParent(); for (const w of m.wings) w.mat.dispose(); m.glow?.dispose(); }
  list.length = 0;
}

/** one picture of the motion of every moving part */
export function tick(list: Mover[], sp: Species, s: Live) {
  const r = RIGS[sp];
  for (const m of list) {
    const h = m.holder;
    if (m.kind === 'augen') {
      h.rotation.set(Math.sin(s.time * 4.2 + s.id) * 0.13 + (s.moving ? Math.sin(s.phase * 2) * 0.1 : 0) - s.wind * 0.14 + s.struck * 0.12, 0, Math.sin(s.time * 3.1 + s.id * 1.7) * 0.08);
    } else if (m.kind === 'scheren') {
      const jaw = s.wind ? 0.2 + s.wind * 0.75 : s.struck ? -0.08 : 0.2 + Math.sin(s.time * 3.4 + s.id * 2) * 0.14;
      h.rotation.x = -jaw * 0.8;
    } else if (m.kind === 'sprung') {
      const k = s.moving ? 0.5 + 0.5 * Math.sin(s.phase * 2) : 0.3 + 0.2 * Math.sin(s.time * 2.2 + s.id);
      h.scale.set(1 + 0.05 * k, 1 - 0.2 * k + s.struck * 0.14 - s.wind * 0.1, 1 + 0.05 * k);
    } else if (m.kind === 'zwickhand') {
      // the long arms are pulled back a little and lifted in the windup, then shoot forward on the blow
      h.scale.set(1, 1, 1 - 0.14 * s.wind + 0.55 * s.struck);
      h.rotation.set(-0.16 * s.wind + 0.06 * s.struck + Math.sin(s.time * 1.7 + s.id) * 0.04, 0, 0);
    } else if (m.kind === 'hypnoaugen' || m.kind === 'hypnoblick') {
      // the spirals turn (fast while it stares) and glow up; the halo turns the other way and swells
      m.glowK = damp(m.glowK, s.stare, 10, s.dt);
      m.spin += s.dt * (1.8 + m.glowK * 9);
      const swell = 1 + (m.kind === 'hypnoblick' ? 0.4 : 0.12) * m.glowK;
      m.spins.forEach((o, i) => { o.rotation.z = (i % 2 ? 1 : -1) * m.spin; const k = o.userData.size * swell; o.scale.set(k, k, o.scale.z); });
      m.glow!.uniforms.uGlow.value = (m.kind === 'hypnoblick' ? 0.9 : 1.1) + 0.25 * Math.sin(s.time * 4 + s.id) + m.glowK * 4.5;
    } else if (m.kind === 'kreisch') {
      // Gespräch 5: the beak trembles a little; on the shriek it gapes wide and shakes
      h.scale.set(1 + 0.25 * s.call, 1 + 0.75 * s.call + 0.05 * Math.sin(s.time * 6 + s.id), 1 + 0.15 * s.call);
      h.rotation.z = Math.sin(s.time * 55) * 0.12 * s.call;
    } else if (m.kind === 'schwabbel') {
      // the jelly wobbles, much more right after a blow
      const w = Math.sin(s.time * 7.5 + s.id) * (0.05 + 0.3 * s.flash) + (s.moving ? Math.sin(s.phase * 2) * 0.04 : 0);
      h.scale.set(1 - w * 0.5, 1 + w, 1 - w * 0.5);
    } else if (m.kind === 'kamm') {
      // half laid down; it rises a little on the windup and stands up straight when the spikes fly
      h.scale.set(1, 0.78 + 0.12 * s.wind + 0.5 * s.call + Math.sin(s.time * 24) * 0.03 * s.call, 1);
    } else if (m.kind === 'schreck') {
      // the feelers tremble all the time, hard when it gives a start
      const k = 1 + 4 * s.call;
      h.rotation.set(Math.sin(s.time * 31 + s.id) * 0.035 * k, 0, Math.sin(s.time * 37 + s.id * 2) * 0.05 * k);
    } else if (m.kind === 'ruft') {
      h.rotation.z = 0.38 * s.call + Math.sin(s.time * 2.3 + s.id) * 0.04;
      h.scale.setScalar(1 + 0.22 * s.call * Math.sin(s.time * 45));
    } else {
      // small wings: on the back while walking, near the tail while the beetle flies (the big wings stay clear)
      const home = s.flies ? r.wing.fly : r.wing.walk, k = m.scale * (s.flies ? 0.8 : 1);
      m.wings.forEach((w, i) => {
        const side = i ? 1 : -1, flap = Math.sin(s.time * (s.wind ? 44 : 28) + s.id + i * 0.5);
        w.pivot.position.set(side * home.x, home.y, home.z);
        w.pivot.scale.setScalar(k);
        w.pivot.rotation.set(0, side * (0.15 - flap * 0.5), side * (0.62 + flap * 0.32));
        w.mat.uniforms.uFlashK.value = s.flash;
      });
    }
  }
}

// ---------------------------------------------------------------- places for effects (in the beetle's space)
/** `blood`: the drop under the tip of the Blutzwicker's right outer jaw (null on the Nippelzwicker: its hand sits on a moving arm) */
export interface Anchors { crown: V3; drip: V3 | null; horn: V3 | null; fuse: V3 | null; blood: V3 | null }
export function anchorsOf(sp: Species, d: Dress): Anchors {
  const r = RIGS[sp], s = r.bs;
  const out: Anchors = { crown: r.crown.clone().add(v(0, 0.3, 0)), drip: null, horn: null, fuse: null, blood: null };
  if (d.has('gift')) out.drip = v(r.hand.x - 0.05 * s, r.hand.y - 0.18 * s, r.hand.z + 0.74 * s);
  if (d.has('blutzwicker') && sp !== 'nippel') out.blood = blutTip(r, 1, 1).add(v(0, -BLUT_HANG * s, 0));
  if (d.has('ruft')) out.horn = horn(r).mouth;
  if (d.has('explosion')) {
    // the Nippelzwicker carries its bomb on its back (built lying, then stood up)
    const b = bomb(sp === 'nippel' ? nipTorso(d.has('nippelbauch')) : r);
    if (b) out.fuse = sp === 'nippel' ? b.tip.clone().applyMatrix4(FRAME.back) : b.tip;
  }
  return out;
}

// ---------------------------------------------------------------- warm-up
/** One hidden mesh for every material variant the changes need that the plain game does not always have on screen at the start: the
 * see-through lit material (the glass body, like the ghosts of the encore) and the wing material of the small wings. The group goes
 * into the scene before the boot compile (`compileAsync` walks hidden objects too), so no program is built while playing. */
export function warmUp(): THREE.Group {
  const g = new THREE.Group();
  g.visible = false;
  const b = new Builder();
  b.add(ball(6, 4), at(0, 0, 0, 0, 0, 0, 0.01), '#ffffff', 0.5);
  const geo = b.build();
  g.add(new THREE.Mesh(geo, litMaterial({ transparent: true })));
  g.add(makeWing(1, false).pivot);
  return g;
}
