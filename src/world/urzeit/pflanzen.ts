/** Urzeit-Flora (Gespräch 6, Lowkey: „eine etwas authentischere Umwelt … nicht übertrieben, angepasst an den neuen Stil“) – the MODELS and the
 * planet STYLES of the prehistoric layer that lies over every planet theme (src/world/urzeit/index.ts says where they stand).
 *
 * - Schachtelhalm (horsetail): jointed stems with dark rings at the nodes and fine ribs, whorls of thin needles (narrow bent strips), most with a
 *   scaled cone ear on top; clumps of mixed height.
 * - Farn: fronds of pinnae (two triangles each, a light midrib from the rachis to the tip), some still rolled up into a crozier (Bischofsstab).
 * - Zapfenpflanze (cycad): a short trunk of leaf scars, a crown of stiff fronds, a big scaled cone in the middle (it may glow).
 * - Schuppenbaum (Lepidodendron): a trunk of diamond leaf cushions (raised centres, dark grooves – geometry and vertex colour), buttress roots,
 *   a forked crown with tufts of long grass leaves and hanging cones.
 * Everything goes into one of four Builders (src/gfx/builder.ts) – the four quarters of the world, so the layer costs four draw calls however
 * big the field is – with the lit material's vertex colours, gloss, glow and sway.
 *
 * Every planet has its `UrzeitStil` (colours, gloss, glow, frost) with a `dichte` 0–1 (0 = the plants stay off on that planet), so a theme that
 * grows its own prehistoric plants (Gespräch 11) can turn this layer down. An unknown planet plays in Moosmond's style.
 * Same picture every time: every random number comes from the `q` handed in (the layer's `streuen` sequence). */
import * as THREE from 'three';
import { clamp, noise3, TAU } from '../../core/math.ts';
import { Builder, col } from '../../gfx/builder.ts';
import { groundHeight } from '../../game/layout.ts';
import type { Glow } from '../props.ts';

type Hex = string;

/** how one planet's prehistoric plants look */
export interface UrzeitStil {
  /** 0–1: how many of them grow (0 = none on this planet) */
  dichte: number;
  /** horsetail stems: low and high colour, the dark ring at the nodes */
  stamm: [Hex, Hex]; knoten: Hex;
  /** the needles of the whorls (base, tip) */
  nadel: [Hex, Hex];
  /** 0–1: hoar frost on tips and stems */
  reif: number;
  /** the scaled cones: groove, scale; `zapfenGlut` 0–1 how much they glow */
  zapfen: [Hex, Hex]; zapfenGlut: number;
  /** fern pinnae (dark, light), the midrib / rachis colour and its glow */
  farn: [Hex, Hex]; ader: Hex; aderGlut: number;
  /** bark of cycads and scale trees (dark, light), the grooves between the diamonds; `narbe` the colour the leaf scars (the diamonds'
   * centres) glow in, here and there, `narbeGlut` 0–1 how much (0 = they don't) */
  rinde: [Hex, Hex]; raute: Hex; narbe: Hex; narbeGlut: number;
  /** the grass leaves of the scale trees' crowns */
  blatt: [Hex, Hex];
  /** gloss of leaves and cones (0.2 matt – 0.75 pearly) */
  glanz: number;
  /** the colour of the standing lights over glowing cones (null = no lights) */
  licht: Hex | null;
}

/** the styles per planet (src/game/planetprofile.ts ids) */
export const URZEIT_STILE: Readonly<Record<string, UrzeitStil>> = {
  // Planet 1: saturated green, brown-yellow cone ears, a bark of green-brown diamonds
  moosmond: {
    dichte: 1,
    stamm: ['#4c7a26', '#a8cc58'], knoten: '#27261a',
    nadel: ['#4a7c26', '#b4d862'], reif: 0,
    zapfen: ['#5a4620', '#d0b45a'], zapfenGlut: 0,
    farn: ['#2c5a1a', '#8cc444'], ader: '#c4e070', aderGlut: 0,
    rinde: ['#3c4a20', '#86964a'], raute: '#1e2414', narbe: '#86964a', narbeGlut: 0,
    blatt: ['#3a6c20', '#a2cc4c'],
    glanz: 0.3, licht: null,
  },
  // frosted white-green, pink cones
  zuckerfrost: {
    dichte: 1,
    stamm: ['#86b07c', '#dcecc6'], knoten: '#7a6450',
    nadel: ['#b8d4b8', '#ffffff'], reif: 0.75,
    zapfen: ['#a23c6c', '#ffb4d4'], zapfenGlut: 0.12,
    farn: ['#3e6272', '#c4e0e8'], ader: '#f4ffff', aderGlut: 0,
    rinde: ['#7c9c90', '#e0f0ea'], raute: '#4e6660', narbe: '#e0f0ea', narbeGlut: 0,
    blatt: ['#9cc4bc', '#f2fffc'],
    glanz: 0.55, licht: '#ffc4dc',
  },
  // dark brown-black, glowing orange cones and veins
  glutklumpen: {
    dichte: 1,
    stamm: ['#24160f', '#5c3a26'], knoten: '#0e0806',
    nadel: ['#2e1e14', '#e08a34'], reif: 0,
    zapfen: ['#b8360a', '#ffc644'], zapfenGlut: 0.85,
    farn: ['#1a1210', '#4e3424'], ader: '#ff9a30', aderGlut: 0.7,
    rinde: ['#22140f', '#56382a'], raute: '#0c0605', narbe: '#ff8a2a', narbeGlut: 0.8,
    blatt: ['#2a1c14', '#a0602a'],
    glanz: 0.25, licht: '#ff9a3a',
  },
  // pink mother-of-pearl ferns, green-scaled stems
  kristallgarten: {
    dichte: 1,
    stamm: ['#3c7a38', '#bcdc6c'], knoten: '#1e3c20',
    nadel: ['#5e9a44', '#dcf08c'], reif: 0,
    zapfen: ['#3e7c34', '#cce46c'], zapfenGlut: 0.06,
    farn: ['#a66cae', '#ffdcf2'], ader: '#fff2ff', aderGlut: 0.15,
    rinde: ['#2c6430', '#a8d460'], raute: '#163418', narbe: '#a8d460', narbeGlut: 0,
    blatt: ['#c08ac8', '#ffe6f6'],
    glanz: 0.72, licht: '#f0bcff',
  },
  // ochre-yellow, golden sheen
  sturmriese: {
    dichte: 1,
    stamm: ['#86762e', '#dccc6a'], knoten: '#46321a',
    nadel: ['#a4862a', '#f4d660'], reif: 0,
    zapfen: ['#7e5016', '#e6a844'], zapfenGlut: 0,
    farn: ['#94701a', '#f6d452'], ader: '#fff2a4', aderGlut: 0,
    rinde: ['#46301e', '#9c6c42'], raute: '#24180e', narbe: '#9c6c42', narbeGlut: 0,
    blatt: ['#b88a1e', '#ffe46e'],
    glanz: 0.45, licht: null,
  },
};

/** a planet's style (unknown planet: Moosmond's) */
export const urzeitStil = (planet: string | null | undefined): UrzeitStil => (planet && URZEIT_STILE[planet]) || URZEIT_STILE.moosmond;

// ================================================================ the mesh pieces
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0), XA = new V3(1, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);
const C = new THREE.Color();
/** blend of two hex colours (a shared colour: use it at once) */
const mix = (a: Hex, b: Hex, k: number) => C.copy(col(a)).lerp(col(b), clamp(k));
const IDENT = new THREE.Matrix4();

/** a free-form piece of mesh (corners with their own colour, glow and sway); `tri` turns each triangle toward its corners' normals */
class Netz {
  pos: number[] = []; nor: number[] = []; rgb: number[] = []; glow: number[] = []; sway: number[] = []; idx: number[] = [];
  v(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, glow = 0, sway = 0) {
    const i = this.pos.length / 3;
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.rgb.push(c.r, c.g, c.b); this.glow.push(glow); this.sway.push(sway);
    return i;
  }
  tri(a: number, b: number, c: number) {
    const P = this.pos, N = this.nor;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
    const gx = uy * wz - uz * wy, gy = uz * wx - ux * wz, gz = ux * wy - uy * wx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (gx * nx + gy * ny + gz * nz < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }
  /** into a Builder (one gloss for the whole piece); the piece is empty afterwards */
  into(b: Builder, gloss: number) {
    if (!this.idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setIndex(this.idx);
    // Builder.add asks paint, glow and sway once per corner, in order
    let i = 0, j = 0, k = 0;
    const rgb = this.rgb, glow = this.glow, sway = this.sway, out = new THREE.Color();
    b.add(g, IDENT, () => { const o = i++ * 3; return out.setRGB(rgb[o], rgb[o + 1], rgb[o + 2]); }, gloss, () => glow[j++], () => sway[k++]);
    g.dispose();
    this.pos = []; this.nor = []; this.rgb = []; this.glow = []; this.sway = []; this.idx = [];
  }
}

/** the four quarters of the world, each a Builder (one draw call), the pieces kept by gloss until `meshes()` */
export class Lager {
  private teile = new Map<number, Map<number, Netz>>();
  /** the piece for gloss `gloss` in the quarter of x, z */
  netz(x: number, z: number, gloss: number): Netz {
    const q = (x < 0 ? 0 : 1) + (z < 0 ? 0 : 2), g = Math.round(gloss * 100);
    let m = this.teile.get(q);
    if (!m) { m = new Map(); this.teile.set(q, m); }
    let n = m.get(g);
    if (!n) { n = new Netz(); m.set(g, n); }
    return n;
  }
  /** one mesh per quarter that has something (layer 2: the static shadow sees it) */
  meshes(material: THREE.Material): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [q, m] of [...this.teile].sort((a, b) => a[0] - b[0])) {
      const b = new Builder();
      for (const [g, n] of [...m].sort((a, b2) => a[0] - b2[0])) n.into(b, g / 100);
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), material);
      mesh.name = `urzeit-${q}`;
      mesh.matrixAutoUpdate = false;
      mesh.layers.enable(2);
      out.push(mesh);
    }
    this.teile.clear();
    return out;
  }
}

/** what a look callback fills for one corner */
const L = { r: 0, c: new THREE.Color(), glow: 0, sway: 0 };
const setL = (r: number, c: THREE.Color, glow: number, sway: number) => { L.r = r; L.c.copy(c); L.glow = glow; L.sway = sway; };

/** frames along points: tangent, normal, binormal (parallel transport, no twist) */
function frames(pts: THREE.Vector3[]) {
  const T: THREE.Vector3[] = [], N: THREE.Vector3[] = [], B: THREE.Vector3[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const t = new V3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    const nn = i === 0 ? new V3().crossVectors(t, Math.abs(t.y) < 0.9 ? UP : XA).normalize() : N[i - 1].clone().addScaledVector(t, -N[i - 1].dot(t)).normalize();
    T.push(t); N.push(nn); B.push(new V3().crossVectors(t, nn));
  }
  return { T, N, B };
}

/** a round tube along `pts` with `round` corners; `look(i, t, j)` sets radius, colour, glow and sway of each corner (`L`); `deckel`: a pointed end */
function rohr(n: Netz, pts: THREE.Vector3[], round: number, look: (i: number, t: number, j: number) => void, deckel = false) {
  const R = pts.length, { T, N, B } = frames(pts), first = n.pos.length / 3, d = new V3(), p = new V3();
  for (let i = 0; i < R; i++) for (let j = 0; j < round; j++) {
    const a = (j / round) * TAU;
    look(i, i / (R - 1), j);
    d.copy(N[i]).multiplyScalar(Math.cos(a)).addScaledVector(B[i], Math.sin(a));
    n.v(p.copy(pts[i]).addScaledVector(d, L.r), d, L.c, L.glow, L.sway);
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < round; j++) {
    const a = first + i * round + j, b = first + i * round + ((j + 1) % round), c = a + round, e = b + round;
    n.tri(a, b, e); n.tri(a, e, c);
  }
  if (deckel) {
    look(R - 1, 1, 0);
    const tip = n.v(p.copy(pts[R - 1]).addScaledVector(T[R - 1], L.r * 1.6 + 0.004), T[R - 1], L.c, L.glow, L.sway);
    for (let j = 0; j < round; j++) n.tri(first + (R - 1) * round + j, first + (R - 1) * round + ((j + 1) % round), tip);
  }
}

/** a tube of diamonds (leaf cushions, cone scales): `rings` + 1 staggered rings of `round` groove corners along `pts`, and in every diamond a
 * raised centre; `look(t, mitte, a)` sets radius, colour, glow, sway (`mitte` = a diamond's centre); `deckel`: a pointed end */
function rauten(n: Netz, pts: THREE.Vector3[], round: number, look: (t: number, mitte: boolean, a: number) => void, deckel = false) {
  const R = pts.length - 1, { T, N, B } = frames(pts), d = new V3(), p = new V3();
  const ang = (i: number, j: number) => ((j + 0.5 * (i % 2)) / round) * TAU;
  const corner = (i: number, a: number, mitte: boolean) => {
    look(i / R, mitte, a);
    d.copy(N[i]).multiplyScalar(Math.cos(a)).addScaledVector(B[i], Math.sin(a));
    return n.v(p.copy(pts[i]).addScaledVector(d, L.r), d, L.c, L.glow, L.sway);
  };
  const id: number[][] = [];
  for (let i = 0; i <= R; i++) { id.push([]); for (let j = 0; j < round; j++) id[i].push(corner(i, ang(i, j), false)); }
  const at = (i: number, j: number) => id[i][((j % round) + round) % round];
  for (let i = 0; i <= R - 2; i++) for (let j = 0; j < round; j++) {
    const bot = at(i, j), top = at(i + 2, j);
    const left = i % 2 === 0 ? at(i + 1, j - 1) : at(i + 1, j), right = i % 2 === 0 ? at(i + 1, j) : at(i + 1, j + 1);
    const mid = corner(i + 1, ang(i, j), true);
    n.tri(bot, right, mid); n.tri(right, top, mid); n.tri(top, left, mid); n.tri(left, bot, mid);
  }
  // the half diamonds at both ends
  for (let j = 0; j < round; j++) {
    n.tri(at(0, j), at(0, j + 1), at(1, j));
    n.tri(at(R, j), at(R, j + 1), R % 2 === 0 ? at(R - 1, j) : at(R - 1, j + 1));
  }
  if (deckel) {
    look(1, true, 0);
    const tip = n.v(p.copy(pts[R]).addScaledVector(T[R], L.r * 0.9 + 0.004), T[R], L.c, L.glow, L.sway);
    for (let j = 0; j < round; j++) n.tri(at(R, j), at(R, j + 1), tip);
  }
}

/** points along a straight-ish axis from `a` with height `h`, leaning by `lean` (x, z per metre of height, growing with the square) */
const achse = (a: THREE.Vector3, h: number, lean: THREE.Vector3, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return a.clone().addScaledVector(UP, t * h).addScaledVector(lean, t * t * h); });

// ================================================================ the plants
/** the prehistoric plants of one build: models into the four quarters (`lager`), standing lights into `glows` (at most `MAX_LICHTER`) */
export class Flora {
  readonly lager = new Lager();
  /** what stands where (for looking at it: tools/vorschau-urzeit.mts) */
  readonly orte: { art: 'schachtelhalm' | 'farn' | 'zapfenpflanze' | 'schuppenbaum'; x: number; z: number; groesse: number }[] = [];
  private lichter = 0;
  static readonly MAX_LICHTER = 16;
  readonly stil: UrzeitStil;
  readonly glows: Glow[];
  private readonly q: () => number;
  constructor(stil: UrzeitStil, glows: Glow[], q: () => number) { this.stil = stil; this.glows = glows; this.q = q; }

  private between(a: number, b: number) { return a + this.q() * (b - a); }
  private frost(c: THREE.Color, p: THREE.Vector3, k: number) {
    const f = this.stil.reif * k * (0.55 + noise3(p.x * 9, p.y * 9, p.z * 9) * 0.9);
    return f > 0 ? c.lerp(WHITE, clamp(f)) : c;
  }
  private licht(x: number, y: number, z: number, r: number, pool: number) {
    const st = this.stil;
    if (!st.licht || st.zapfenGlut < 0.1 || this.lichter >= Flora.MAX_LICHTER) return;
    this.lichter++;
    this.glows.push({ x, y, z, r, colour: col(st.licht).clone().multiplyScalar(0.35 + st.zapfenGlut * 0.65), pool });
  }

  /** the bark of a diamond (`mitte` = its centre, a leaf scar; else the groove round it) at height t and angle a of a trunk at x, z: sets the
   * colour into `L.c` and gives back the glow – where the planet glows, here and there a scar glows like an ember */
  private rinde(x: number, z: number, t: number, a: number, mitte: boolean, licht: number, h: number) {
    const st = this.stil;
    if (!mitte) { L.c.copy(mix(st.raute, st.rinde[0], 0.3)); return 0; }
    L.c.copy(mix(st.rinde[0], st.rinde[1], licht + (noise3(x + a * 3, t * 20, z) - 0.5) * 0.4));
    if (st.narbeGlut <= 0) return 0;
    const k = clamp((noise3(x * 3 + Math.cos(a) * 1.7, t * h * 1.4, z * 3 + Math.sin(a) * 1.7) - 0.46) / 0.16);
    L.c.lerp(col(st.narbe), k);
    return st.narbeGlut * k;
  }

  // ---------------------------------------------------------------- the scaled cone
  /** a scaled cone from `base` along `dir`, `h` long, `rad` thick; `sway` at its foot; gives back its middle */
  private zapfen(x: number, z: number, base: THREE.Vector3, dir: THREE.Vector3, h: number, rad: number, sway: number, fein = false) {
    const st = this.stil, n = this.lager.netz(x, z, st.glanz * 0.8 + 0.15);
    const rings = fein ? 10 : 7, round = fein ? 9 : 7;
    const pts = Array.from({ length: rings + 1 }, (_, i) => base.clone().addScaledVector(dir, (i / rings) * h));
    rauten(n, pts, round, (t, mitte) => {
      const prof = rad * (0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.9)) ** 0.7) * (1 - 0.3 * t * t);
      const c = mitte ? mix(st.zapfen[0], st.zapfen[1], 0.6 + t * 0.35) : mix(st.zapfen[0], st.zapfen[1], 0.08 + t * 0.15).multiplyScalar(0.7);
      if (mitte) this.frost(c, base, 0.25);
      setL(prof * (mitte ? 1.22 : 0.96), c, st.zapfenGlut * (mitte ? 1 : 0.5), sway * (1 + t * 0.3));
    }, true);
    return base.clone().addScaledVector(dir, h * 0.5);
  }

  // ---------------------------------------------------------------- horsetails
  /** one jointed stem from `base`, `h` tall, `r0` thick; `zapfen`: a cone ear on top; `dicht` 0–1 how full its whorls are */
  private halm(x: number, z: number, base: THREE.Vector3, h: number, r0: number, lean: THREE.Vector3, zapfen: boolean, dicht: number, licht: boolean) {
    const st = this.stil, q = this.q;
    const stem = this.lager.netz(x, z, 0.32), leaf = this.lager.netz(x, z, st.glanz);
    const segs = Math.max(2, Math.min(7, Math.round(h / (0.17 + r0 * 2.2))));
    const sw = (y: number) => Math.min(1.7, Math.max(0, y) * 0.75);
    // the axis: three rings per joint – the node (dark sheath), just above it, the light middle
    const fs = [0, 0.13, 0.82];
    const ts: number[] = [];
    for (let k = 0; k < segs; k++) for (const f of fs) ts.push((k + f) / segs);
    ts.push(1);
    const axis = (t: number) => base.clone().addScaledVector(UP, t * h).addScaledVector(lean, t * t * h);
    const pts = ts.map(axis);
    rohr(stem, pts, 7, (i, _t, j) => {
      const t = ts[i], f = i === ts.length - 1 ? 0.5 : fs[i % 3], r = r0 * (1 - 0.32 * t);
      const rib = j % 2 === 0 ? 1.07 : 0.9;
      const c = f === 0 ? mix(st.knoten, st.stamm[0], 0.15) : f < 0.5 ? mix(st.knoten, st.stamm[0], 0.75) : mix(st.stamm[0], st.stamm[1], 0.45 + t * 0.5);
      c.multiplyScalar(rib);
      if (f !== 0) this.frost(c, pts[i], 0.45 + t * 0.3);
      setL(r * (f === 0 ? 1.14 : f < 0.5 ? 1.04 : 0.97), c, 0, sw(t * h));
    }, !zapfen);
    // whorls of needles at the nodes (not the lowest), longest low down
    const needles = Math.round(8 + dicht * 5);
    const P = new V3(), rad = new V3(), side = new V3(), dir = new V3(), nrm = new V3(), tmp = new V3();
    // (short shoots have none)
    for (let k = 1; k < (h < 0.35 ? 0 : segs); k++) {
      const t = k / segs, node = axis(t), r = r0 * (1 - 0.32 * t) * 1.1;
      const len = h * (0.26 - 0.14 * t) * (0.75 + dicht * 0.35) + r0 * 2.5, turn = q() * TAU, swayNode = sw(t * h);
      for (let m = 0; m < needles; m++) {
        const a = turn + (m / needles) * TAU;
        rad.set(Math.cos(a), 0, Math.sin(a));
        side.set(-rad.z, 0, rad.x);
        const rise = 0.35 + q() * 0.25, wdt = Math.max(0.014, len * 0.05);
        const at2 = (u: number, up: number) => tmp.copy(node).addScaledVector(rad, r + u * len).addScaledVector(UP, up * len);
        nrm.copy(UP).addScaledVector(rad, -0.35).normalize();
        // (mix() hands back one shared colour: each corner takes its own right away)
        P.copy(at2(0, 0));
        const b1 = leaf.v(dir.copy(P).addScaledVector(side, wdt), nrm, mix(st.nadel[0], st.nadel[1], 0.1), 0, swayNode);
        const b2 = leaf.v(dir.copy(P).addScaledVector(side, -wdt), nrm, mix(st.nadel[0], st.nadel[1], 0.1), 0, swayNode);
        P.copy(at2(0.5, rise * 0.45));
        const m1 = leaf.v(dir.copy(P).addScaledVector(side, wdt * 0.75), nrm, this.frost(mix(st.nadel[0], st.nadel[1], 0.55), P, 0.6), 0, swayNode + 0.25);
        const m2 = leaf.v(dir.copy(P).addScaledVector(side, -wdt * 0.75), nrm, this.frost(mix(st.nadel[0], st.nadel[1], 0.55), P, 0.6), 0, swayNode + 0.25);
        P.copy(at2(1, rise * 0.25 - 0.18));
        const tip = leaf.v(P, nrm, this.frost(mix(st.nadel[0], st.nadel[1], 1), P, 1.3), st.zapfenGlut * 0.25, swayNode + 0.5);
        leaf.tri(b1, b2, m2); leaf.tri(b1, m2, m1); leaf.tri(m1, m2, tip);
      }
    }
    if (!zapfen) return;
    const top = axis(1), d = new V3().subVectors(top, axis(0.97)).normalize();
    const ch = Math.max(0.08, h * 0.12), mid = this.zapfen(x, z, top.addScaledVector(d, -r0 * 0.4), d, ch, r0 * 1.55, sw(h), h > 1.4);
    if (licht) this.licht(mid.x, mid.y, mid.z, ch * 2.2, ch * 1.6);
  }

  /** a clump of horsetails round x, z: `n` stems up to `h` tall, a few short shoots at their feet; `licht`: the tallest cone may glow */
  schachtelhalme(x: number, z: number, h: number, n: number, licht = false) {
    this.orte.push({ art: 'schachtelhalm', x, z, groesse: h });
    const q = this.q, y = groundHeight(x, z) - 0.04, turn = q() * TAU;
    const r0 = 0.035 + h * 0.036;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.8, d = i === 0 ? 0 : (0.12 + q() * 0.22) * Math.sqrt(n) * (0.5 + h * 0.25);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const hh = h * (i === 0 ? 1 : 0.5 + q() * 0.45), lean = new V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.03 + q() * 0.08);
      this.halm(px, pz, new V3(px, Math.min(y, groundHeight(px, pz) - 0.04), pz), hh, r0 * (0.8 + q() * 0.35), lean, i === 0 || q() < 0.6, 0.4 + q() * 0.6, licht && i === 0);
    }
    // short shoots without whorls
    const shoots = Math.floor(q() * 3);
    for (let i = 0; i < shoots; i++) {
      const a = q() * TAU, d = 0.15 + q() * 0.3 * Math.sqrt(n), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const hh = 0.12 + q() * Math.min(0.3, h * 0.2);
      this.halm(px, pz, new V3(px, groundHeight(px, pz) - 0.03, pz), hh, r0 * 0.7, new V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.15), q() < 0.5, 0, false);
    }
  }

  // ---------------------------------------------------------------- ferns
  /** one frond from `base` toward `ang`, `len` long; `lift` how high it arches (share of its length); `krumm`: still rolled up into a
   * crozier; `steif`: stiff pinnae (cycads) */
  private wedel(x: number, z: number, base: THREE.Vector3, ang: number, len: number, lift: number, krumm: boolean, sway: number, steif = false) {
    const st = this.stil, rib = this.lager.netz(x, z, 0.3), leaf = this.lager.netz(x, z, st.glanz);
    const fwd = new V3(Math.cos(ang), 0, Math.sin(ang)), side = new V3(-fwd.z, 0, fwd.x);
    const P = (u: number, w: number) => base.clone().addScaledVector(fwd, u * len).addScaledVector(UP, w * len);
    let ctrl: THREE.Vector3[], centre: THREE.Vector3 | null = null;
    const R0 = 0.15;
    if (krumm) {
      ctrl = [P(0, 0), P(0.04, 0.3), P(0.12, 0.52), P(0.25, 0.68)];
      const cu = 0.25, cv = 0.68 - R0;
      centre = P(cu, cv);
      for (let i = 1; i <= 16; i++) {
        const th = Math.PI / 2 - (i / 16) * 1.6 * TAU, rr = R0 * Math.exp(-0.2 * (Math.PI / 2 - th));
        ctrl.push(P(cu + Math.cos(th) * rr, cv + Math.sin(th) * rr));
      }
    } else ctrl = [P(0, 0), P(0.12, 0.55 * lift), P(0.4, 0.95 * lift), P(0.72, 0.88 * lift), P(1, 0.5 * lift)];
    const curve = new THREE.CatmullRomCurve3(ctrl);
    const M = krumm ? 30 : steif ? 16 : 22;
    const pts = curve.getSpacedPoints(M);
    const swAt = (t: number) => sway * (0.15 + t * 0.85);
    // the rachis: a thin three-sided tube through every second point; a crozier's is thicker and round through every point (the coil reads)
    const rp = krumm ? pts : pts.filter((_, i) => i % 2 === 0 || i === M);
    rohr(rib, rp, krumm ? 5 : 3, (_i, t) => {
      const c = mix(st.farn[0], st.ader, krumm ? 0.25 + t * 0.5 : 0.45 + t * 0.2);
      setL(krumm ? len * 0.046 * (1 - 0.6 * t) + 0.007 : len * 0.016 * (1 - 0.75 * t) + 0.004, c, st.aderGlut * (krumm ? 0.5 + t * 0.5 : 0.7), swAt(t));
    }, krumm);
    // the pinnae: two triangles each (base on the rachis, the midrib to the tip light, the edges darker)
    const T = new V3(), dir = new V3(), wv = new V3(), nrm = new V3(), p = new V3();
    for (let i = 1; i < M; i++) {
      const t = i / M;
      T.subVectors(pts[i + 1], pts[i - 1]).normalize();
      let shape = clamp((t - 0.05) / 0.16) * (1 - t * (krumm ? 0.3 : 0.72));
      if (centre) shape *= clamp(pts[i].distanceTo(centre) / (R0 * len), 0.3, 1) ** 1.3;
      const lp = len * (steif ? 0.3 : krumm ? 0.15 : 0.26) * shape;
      if (lp < len * 0.015) continue;
      for (const sg of [-1, 1]) {
        dir.copy(side).multiplyScalar(sg * 0.9).addScaledVector(T, steif ? 0.25 : 0.42).addScaledVector(UP, steif ? 0.05 : -0.12).normalize();
        wv.copy(T).addScaledVector(dir, -T.dot(dir)).normalize();
        nrm.crossVectors(dir, wv).normalize();
        if (nrm.y < 0) nrm.negate();
        const droop = steif ? 0.04 : 0.14, s0 = swAt(t), s1 = swAt(t) + 0.2;
        // the pinna's foot: light where the veins are light; where they glow only the rachis glows, the blades stay dark silhouettes
        const cB = mix(st.ader, st.farn[1], 0.3 + st.aderGlut * 0.5);
        const B = leaf.v(p.copy(pts[i]).addScaledVector(dir, lp * 0.04), nrm, cB, st.aderGlut * 0.3, s0);
        const cF = mix(st.farn[0], st.farn[1], 0.3 + t * 0.4);
        const m1 = leaf.v(p.copy(pts[i]).addScaledVector(dir, lp * 0.4).addScaledVector(wv, lp * (steif ? 0.14 : 0.24)), nrm, this.frost(cF, p, 0.4), st.aderGlut * 0.12, s1);
        const cK = mix(st.farn[0], st.farn[1], 0.05 + t * 0.25);
        const m2 = leaf.v(p.copy(pts[i]).addScaledVector(dir, lp * 0.36).addScaledVector(wv, -lp * (steif ? 0.12 : 0.2)), nrm, this.frost(cK, p, 0.4), st.aderGlut * 0.12, s1);
        // where the veins glow the blade stays dark to its tip (only the midrib's foot glows)
        const cT = mix(st.farn[1], st.ader, 0.3 * (1 - st.aderGlut));
        const tip = leaf.v(p.copy(pts[i]).addScaledVector(dir, lp).addScaledVector(UP, -lp * droop), nrm, this.frost(cT, p, 1.1), st.aderGlut * 0.2, s1 + 0.1);
        leaf.tri(B, m1, tip); leaf.tri(B, tip, m2);
      }
    }
  }

  /** a fern round x, z, fronds `len` long; `krumm` 0–1: how many are still rolled up; `flach`: low and spread (the near edge, at stones) */
  farn(x: number, z: number, len: number, krumm: number, flach = false) {
    this.orte.push({ art: 'farn', x, z, groesse: len });
    const q = this.q, y = groundHeight(x, z) - 0.02, n = (flach ? 4 : 5) + Math.floor(q() * 3), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.5;
      const base = new V3(x + Math.cos(a) * 0.05, y, z + Math.sin(a) * 0.05);
      this.wedel(x, z, base, a, len * (0.75 + q() * 0.4), flach ? 0.28 + q() * 0.15 : 0.45 + q() * 0.3, false, 0.9);
    }
    // the young ones at the clump's rim, still rolled up; the coil rolls toward ±x, so the game's eye (from +z) sees it face-on
    const young = Math.max(1, Math.round(krumm * (1 + q() * 2)));
    for (let i = 0; i < young; i++) {
      const a = turn + (i + 0.5) * (TAU / n) + (q() - 0.5) * 0.4, k = len * (0.14 + q() * 0.08);
      const bx = x + Math.cos(a) * k, bz = z + Math.sin(a) * k;
      this.wedel(x, z, new V3(bx, groundHeight(bx, bz) - 0.02, bz), (Math.cos(a) < 0 ? Math.PI : 0) + (q() - 0.5) * 0.6, len * (flach ? 0.6 : 0.8) * (0.85 + q() * 0.3), 1, true, 0.4);
    }
  }

  // ---------------------------------------------------------------- cycads
  /** a cycad at x, z: a short scarred trunk, a crown of stiff fronds, one big scaled cone (it glows where the planet glows) */
  zapfenpflanze(x: number, z: number, sc: number, licht = true) {
    this.orte.push({ art: 'zapfenpflanze', x, z, groesse: sc });
    const st = this.stil, q = this.q, y = groundHeight(x, z) - 0.05;
    const h = sc * (0.3 + q() * 0.25), r = sc * 0.15, base = new V3(x, y, z);
    const pts = achse(base, h, new V3((q() - 0.5) * 0.2, 0, (q() - 0.5) * 0.2), 5);
    rauten(this.lager.netz(x, z, 0.22), pts, 7, (t, mitte, a) => {
      const g = this.rinde(x, z, t, a, mitte, 0.55 + t * 0.3, h);
      setL(r * (1.15 - 0.3 * t) * (mitte ? 1.12 : 0.95), L.c, g, 0);
    });
    const top = pts[pts.length - 1];
    const fronds = 8 + Math.floor(q() * 3), turn = q() * TAU;
    for (let i = 0; i < fronds; i++) {
      const a = turn + (i / fronds) * TAU + (q() - 0.5) * 0.3;
      this.wedel(x, z, top.clone().addScaledVector(new V3(Math.cos(a), 0, Math.sin(a)), r * 0.5), a, sc * (0.75 + q() * 0.3), 0.5 + q() * 0.25, false, 0.55, true);
    }
    const ch = sc * (0.44 + q() * 0.14), mid = this.zapfen(x, z, top.clone().addScaledVector(UP, -0.02), new V3(0, 1, 0), ch, sc * 0.16, 0.05, true);
    if (licht) this.licht(mid.x, mid.y + ch * 0.1, mid.z, ch * 1.9, ch * 2.2);
  }

  // ---------------------------------------------------------------- scale trees
  /** a Lepidodendron at x, z, `sc` ≈ 1 (about 5 m): a diamond-cushioned trunk, buttress roots, a forked crown of grass-leaf tufts and
   * hanging cones; `face` the angle it leans toward a little */
  schuppenbaum(x: number, z: number, sc: number, face: number) {
    this.orte.push({ art: 'schuppenbaum', x, z, groesse: sc });
    const st = this.stil, q = this.q, y = groundHeight(x, z) - 0.1;
    const h = sc * (3.6 + q() * 1.2), R = sc * 0.42, base = new V3(x, y, z);
    const lean = new V3(Math.cos(face), 0, Math.sin(face)).multiplyScalar(0.06 + q() * 0.05);
    const pts = achse(base, h, lean, 22);
    const bark = this.lager.netz(x, z, 0.2);
    rauten(bark, pts, 10, (t, mitte, a) => {
      const flare = 1 + 0.9 * Math.exp(-t * 16);
      const g = this.rinde(x, z, t, a, mitte, 0.5 + Math.cos(a - 0.8) * 0.12 + t * 0.25, h);
      setL(R * (1 - 0.38 * t) * flare * (mitte ? 1.09 : 0.97), L.c, g, t > 0.6 ? (t - 0.6) * 0.5 : 0);
    });
    // buttress roots: out and down into the ground
    const roots = 5 + Math.floor(q() * 2), turn = q() * TAU;
    for (let i = 0; i < roots; i++) {
      const a = turn + (i / roots) * TAU + (q() - 0.5) * 0.4, d = new V3(Math.cos(a), 0, Math.sin(a));
      const out = sc * (1.3 + q() * 0.9), ex = x + d.x * out, ez = z + d.z * out;
      const rp = [
        base.clone().addScaledVector(UP, sc * 1.4).addScaledVector(d, R * 0.35),
        base.clone().addScaledVector(UP, sc * 0.6).addScaledVector(d, R * 1.5),
        new V3(x + d.x * out * 0.45, groundHeight(x + d.x * out * 0.45, z + d.z * out * 0.45) + sc * 0.12, z + d.z * out * 0.45),
        new V3(ex, groundHeight(ex, ez) - 0.06, ez),
      ];
      const curve = new THREE.CatmullRomCurve3(rp);
      rohr(bark, curve.getSpacedPoints(7), 5, (_i, t) => {
        const c = mix(st.rinde[0], st.rinde[1], 0.35 + (1 - t) * 0.25);
        setL(R * 0.62 * (1 - 0.6 * t) + 0.05, c, 0, 0);
      });
    }
    // the crown: two (sometimes three) forked branches, each ending in a tuft of long leaves, a cone hanging under some
    const top = pts[pts.length - 1], arms = q() < 0.3 ? 3 : 2, armTurn = q() * TAU;
    const leaf = this.lager.netz(x, z, st.glanz * 0.8);
    for (let k = 0; k < arms; k++) {
      const a = armTurn + (k / arms) * TAU, d = new V3(Math.cos(a), 0, Math.sin(a));
      const len = sc * (0.9 + q() * 0.6);
      const ap = [top.clone().addScaledVector(UP, -0.1), top.clone().addScaledVector(d, len * 0.35).addScaledVector(UP, len * 0.45), top.clone().addScaledVector(d, len).addScaledVector(UP, len * 0.7)];
      const arm = new THREE.CatmullRomCurve3(ap).getSpacedPoints(5);
      rauten(bark, arm, 6, (t, mitte, a2) => {
        const g = this.rinde(x + k, z, t, a2, mitte, 0.6, len);
        setL(R * 0.62 * (1 - 0.45 * t) * (mitte ? 1.1 : 0.96), L.c, g, 0.25 + t * 0.35);
      });
      // each arm forks once more (Lepidodendron branches in twos), every twig ends in a tuft
      const tipP = arm[arm.length - 1];
      for (const sg of [-1, 1]) {
        const e = d.clone().applyAxisAngle(UP, sg * (0.55 + q() * 0.3)), tl = len * (0.45 + q() * 0.2);
        const tw = new THREE.CatmullRomCurve3([tipP.clone().addScaledVector(d, -0.05), tipP.clone().addScaledVector(e, tl * 0.5).addScaledVector(UP, tl * 0.35), tipP.clone().addScaledVector(e, tl).addScaledVector(UP, tl * 0.45)]).getSpacedPoints(3);
        rohr(bark, tw, 5, (_i, t) => setL(R * 0.34 * (1 - 0.4 * t), mix(st.rinde[0], st.rinde[1], 0.5), 0, 0.5 + t * 0.4), true);
        this.buschel(leaf, tw[tw.length - 1], sc * 0.85, 0.8);
      }
      if (q() < 0.7) {
        const hang = tipP.clone().addScaledVector(UP, -R * 0.15);
        this.zapfen(x, z, hang, new V3(d.x * 0.2, -1, d.z * 0.2).normalize(), sc * 0.42, sc * 0.11, 0.7);
      }
    }
  }

  /** a tuft of long grass leaves round `at` (a scale tree's crown) */
  private buschel(n: Netz, at: THREE.Vector3, sc: number, sway: number) {
    const st = this.stil, q = this.q, leaves = 16, turn = q() * TAU;
    const p = new V3(), side = new V3(), nrm = new V3(), d = new V3();
    for (let i = 0; i < leaves; i++) {
      const a = turn + (i / leaves) * TAU * 1.618 * 3, el = -0.25 + q() * 1.2, len = sc * (1.0 + q() * 0.7), w = sc * 0.07;
      d.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      side.set(-Math.sin(a), 0, Math.cos(a));
      // four joints: out, then bending down under its weight
      const ids: number[] = [];
      for (let k = 0; k <= 4; k++) {
        const u = k / 4;
        p.copy(at).addScaledVector(d, len * u).addScaledVector(UP, -len * u * u * 0.55);
        nrm.copy(UP).addScaledVector(d, -0.3).normalize();
        const c = mix(st.blatt[0], st.blatt[1], 0.2 + u * 0.7);
        this.frost(c, p, u);
        const ww = w * (k === 4 ? 0.1 : 1 - u * 0.5);
        ids.push(n.v(p.clone().addScaledVector(side, ww), nrm, c, 0, sway + u * 0.6), n.v(p.clone().addScaledVector(side, -ww), nrm, c, 0, sway + u * 0.6));
      }
      for (let k = 0; k < 4; k++) { const [a1, a2, b1, b2] = [ids[k * 2], ids[k * 2 + 1], ids[k * 2 + 2], ids[k * 2 + 3]]; n.tri(a1, a2, b2); n.tri(a1, b2, b1); }
    }
  }
}
