/** The Nippelzwicker (Lowkey's design, docs/aufgaben/kreaturen/nippelzwicker.jpg): a big round head with two holes on top, two huge
 * hollow eyes with a glowing hypnotic spiral, a ringed trunk on one side, two very long thin arms with a two-fingered pincer, a thin neck,
 * a pear belly with little nipples and tiny feet. Seen from the game camera (from above, at a slant) it reads as a big head with two
 * arms stretched wide.
 *
 * Built like the beetles (beetles.ts): soft rounded shapes with painted vertex colours merged into one geometry per look, shared by every
 * Nippelzwicker that wears it, each with the thin dark outline. Parts that move on their own are separate meshes: the head (it keeps its
 * gaze while the body wobbles), both arms, the snapping finger of each hand, both feet and the two spirals (no outline, a material of
 * their own so they can glow and go out). 18 draw calls with everything on.
 *
 * Its traits are its factory slots (src/game/aliens.ts): when one is taken off in the workshop the body shows a plain shape instead –
 * normal big eyes (no Hypnoaugen), a plain round belly (no Nippelbauch), shorter arms with a round hand (no Zwicker-Hand), short legs
 * with round feet (no Mini-Füße). The workshop's other parts sit on it too (modparts.ts builds them, this file puts them in place):
 * head parts in the turning head, body and back parts in the torso, a hand change on the end of each (shorter) arm with the big
 * pincers' upper jaw as the snapping finger, a foot change as its legs; stalk eyes take the place of its eyes, the call horn, the third
 * eye of Hypnoblick (only without Hypnoaugen) and the small wings are moving parts like on the beetles. */
import * as THREE from 'three';
import { clamp, damp, TAU } from '../core/math.ts';
import { at, along, ball, Builder, cone, mixCol, tube } from '../gfx/builder.ts';
import type { Lit } from '../gfx/materials.ts';
import { paintOf, type FarbeId, type PaintId, type VariantId } from '../game/aliens.ts';
import { framed, glowMaterial, nipFirst, nipFoot, nipHand, nipHeadParts, nipParts, nipSnap, nipTorsoParts, skin, spiralGeo, type Dress, type NipFoot } from './modparts.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** a coarse ring for the small rings (trunk grooves, the holes): it is small on the screen and drawn twice (the outline) */
const torus = new THREE.TorusGeometry(1, 0.28, 5, 12);
type V3 = THREE.Vector3;

// ---------------------------------------------------------------- colours (design: red-orange, glossy; step 3: the area colours and variants)
/** one paint of the body: skin and its shades, and the few small colours that go with it (the shine on the dome, the rims of the holes,
 * the trunk, the nipples, the walls and rim of the eye hollows). `pilz` is the design's red (the factory look, unchanged since step 1);
 * the others are the design's "Farbvarianten (Biom)" and the gold / lilac of the elite / hypnotic variant (the rule: aliens.ts `paintOf`). */
interface Paint { skin: string; light: string; deep: string; dark: string; shine: string; hole: string; trunk: string; nipHi: string; nipTip: string; eyeShade: string; wall0: string; wall1: string; rim: string }
export const PAINTS: Record<PaintId, Paint> = {
  pilz: { skin: '#e2543a', light: '#ff7c52', deep: '#a62c1a', dark: '#5e160e', shine: '#ffc9a8', hole: '#c8432a', trunk: '#c6452c', nipHi: '#ff9c7c', nipTip: '#d0482e', eyeShade: '#b06c52', wall0: '#5a120a', wall1: '#7e2214', rim: '#8e2a18' },
  sumpf: { skin: '#86a83a', light: '#b8d260', deep: '#4c6a1a', dark: '#26360c', shine: '#eef6c0', hole: '#6c8a28', trunk: '#76942c', nipHi: '#c8de80', nipTip: '#6c8c24', eyeShade: '#8a8c4c', wall0: '#1e2c08', wall1: '#344812', rim: '#465e18' },
  kristall: { skin: '#a46ad2', light: '#d0a0f4', deep: '#643494', dark: '#341650', shine: '#f2e0ff', hole: '#8250b4', trunk: '#8c56bc', nipHi: '#dcb4f6', nipTip: '#8248b2', eyeShade: '#9474aa', wall0: '#2a0e44', wall1: '#46206a', rim: '#58307e' },
  salz: { skin: '#e2cca8', light: '#faecd0', deep: '#ac9070', dark: '#6a5640', shine: '#ffffff', hole: '#c4aa88', trunk: '#d0b696', nipHi: '#f6e0cc', nipTip: '#cca486', eyeShade: '#b49c84', wall0: '#56422e', wall1: '#765e44', rim: '#927456' },
  thermal: { skin: '#f0901e', light: '#ffbe4a', deep: '#ae540c', dark: '#5c2806', shine: '#ffe8b4', hole: '#d06e18', trunk: '#da7818', nipHi: '#ffc484', nipTip: '#d26812', eyeShade: '#b07a4a', wall0: '#562006', wall1: '#7c3410', rim: '#924214' },
  hypnose: { skin: '#8a46d0', light: '#b47cf6', deep: '#4e2090', dark: '#280a52', shine: '#e8d0ff', hole: '#6c34b0', trunk: '#7a3cc0', nipHi: '#c89af6', nipTip: '#6c32b0', eyeShade: '#8056aa', wall0: '#200644', wall1: '#381270', rim: '#481c84' },
  gold: { skin: '#e0a428', light: '#ffd65c', deep: '#9a6012', dark: '#4e2e08', shine: '#fff6c8', hole: '#bc861c', trunk: '#c89022', nipHi: '#ffe08c', nipTip: '#bc841c', eyeShade: '#a8804a', wall0: '#462a06', wall1: '#664010', rim: '#805214' },
};
const CLAW = '#fff1d6', GLOSS = 0.72;
/** the paint that is being built now (`once` sets it; building a shape is synchronous) and whether the hands carry blood */
let C: Paint = PAINTS.pilz;
let BLOODY = false;
/** body paint on a unit ball: darker below, lighter on top */
const body = (lo?: string, hi?: string) => (p: V3) => mixCol(lo ?? C.deep, hi ?? C.light, p.y * 0.5 + 0.55);
/** a drop of blood hanging at `p` (the blood variant's hands): a glossy drop with its point up */
function blood(b: Builder, p: V3, k = 1) {
  b.add(ball(10, 8), at(p.x, p.y, p.z, 0, 0, 0, 0.046 * k, 0.056 * k, 0.046 * k), (q) => mixCol('#6a0010', '#ff3a52', q.y * 0.5 + 0.55), 0.98, 0.2);
  b.add(cone, at(p.x, p.y + 0.062 * k, p.z, 0, 0, 0, 0.03 * k, 0.06 * k, 0.03 * k), '#a00820', 0.98, 0.2);
}
/** a smear of blood on a claw or the skin (flat, dark red) */
function smear(b: Builder, p: V3, n: V3, r: number) {
  b.add(ball(10, 6), along(p, n, r, 0.012, r * 0.8), '#8a0618', 0.98, 0.1);
}

// ---------------------------------------------------------------- where things sit (the creature's own space, +z is the front)
/** the head turns about the top of the neck; the arms hang at the shoulders, the feet at the hips */
export const NIP = {
  neck: v(0, 0.95, 0.02),
  head: { c: v(0, 1.38, 0), r: v(0.46, 0.42, 0.42) },
  shoulder: v(0.15, 0.84, 0.02),
  hip: v(0.1, 0.22, 0.0),
  /** the eyes on the head (right eye; the left is mirrored) and their size: big tall almonds that fill most of the face */
  eye: { x: 0.226, y: 1.41, rx: 0.205, ry: 0.35, tilt: -0.32 },
  /** the spiral's radius, and where it sits in the almond (in eye radii, a little low like in the design) */
  spiral: 0.165, spiralAt: -0.16,
  /** height of the life label */
  top: 2.05,
} as const;

/** a point on the head ellipsoid in front of (x, y), with its normal */
function onHead(x: number, y: number): { p: V3; n: V3 } {
  const { c, r } = NIP.head;
  const k = 1 - (x / r.x) ** 2 - ((y - c.y) / r.y) ** 2;
  const z = c.z + r.z * Math.sqrt(Math.max(0, k));
  const n = v(x / (r.x * r.x), (y - c.y) / (r.y * r.y), (z - c.z) / (r.z * r.z)).normalize();
  return { p: v(x, y, z), n };
}

// ---------------------------------------------------------------- the look: which traits and parts are on
/** `eyes`: its hypnotic eyes, plain big eyes, or none (stalk eyes take their place); `hand`: '' for the plain round hand;
 * `torso` / `head`: the keys of the workshop parts built into them (modparts.ts); `paint`: its colours (area colour or variant, see
 * `paintOf`), `variant`: the elite wears a crown, the blood one drops of blood on its hands, the hypnotic one waves beside its head */
export interface NipLook { key: string; eyes: 'hypno' | 'plain' | 'none'; belly: boolean; claw: boolean; hand: string; foot: NipFoot; torso: string; head: string; d: Dress; paint: PaintId; variant: VariantId | null }
export function nipLook(d: Dress, variant: VariantId | null = null, farbe: FarbeId = 'pilz'): NipLook {
  const eyes = d.has('hypnoaugen') ? 'hypno' : d.has('augen') ? 'none' : 'plain', belly = d.has('nippelbauch'), parts = nipParts(d), paint = paintOf(variant, farbe);
  return { key: `${eyes}|${+belly}|${parts.hand}|${parts.foot}|${parts.torso}|${parts.head}|${paint}|${variant ?? ''}`, eyes, belly, claw: parts.hand === 'zwickhand', hand: parts.hand, foot: parts.foot, torso: parts.torso, head: parts.head, d, paint, variant };
}

// ---------------------------------------------------------------- shapes (one geometry per look, shared)
const geos = new Map<string, THREE.BufferGeometry>();
/** one shape per key and paint (and blood on the hands): every Nippelzwicker of the same look shares it */
const once = (key: string, look: Pick<NipLook, 'paint'>, make: () => THREE.BufferGeometry, bloody = false) => {
  const k = `${look.paint}${bloody ? '+' : ''}|${key}`;
  let g = geos.get(k);
  if (!g) { const old = C, oldB = BLOODY; C = PAINTS[look.paint]; BLOODY = bloody; try { g = make(); } finally { C = old; BLOODY = oldB; } geos.set(k, g); }
  return g;
};
const bloodyHands = (look: NipLook) => look.variant === 'blutung';

/** neck, pear belly (with the little nipples) and the workshop's body and back parts; the feet are their own meshes */
function torsoGeo(look: NipLook) {
  const belly = look.belly;
  return once(`torso|${+belly}|${look.torso}`, look, () => {
    const b = new Builder();
    nipFirst(look.d, belly, b);
    if (belly) {
      // the pear: a round bottom, a narrower top that runs into the neck
      b.add(ball(24, 18), at(0, 0.36, 0, 0, 0, 0, 0.31, 0.28, 0.28), body(), GLOSS);
      b.add(ball(20, 14), at(0, 0.6, 0.0, 0, 0, 0, 0.19, 0.22, 0.17), body(), GLOSS);
      // the little nipples: two hanging drops on the chest, skin-coloured with a shine
      for (const s of [-1, 1]) {
        b.add(ball(12, 8), at(s * 0.1, 0.575, 0.15, 0.3, 0, -s * 0.15, 0.045, 0.068, 0.042), (p) => mixCol(C.deep, C.nipHi, p.y * 0.4 + 0.45), 0.9);
        b.add(ball(8, 6), at(s * 0.108, 0.515, 0.17, 0, 0, 0, 0.026, 0.024, 0.024), C.nipTip, 0.9);
      }
    } else {
      // a plain oval belly, slimmer, no nipples
      b.add(ball(22, 16), at(0, 0.42, 0, 0, 0, 0, 0.24, 0.3, 0.22), body(), GLOSS);
    }
    // the thin neck up into the head
    b.add(tube([v(0, 0.66, 0), v(0, 0.82, 0.01), v(0, 1.0, 0.02)], (t) => 0.078 + t * 0.012, 8, 12), at(0, 0, 0), (p) => mixCol(C.deep, C.skin, (p.y - 0.66) * 3), GLOSS);
    nipTorsoParts(look.d, belly, b);
    return b.build();
  });
}

/** the head: the big bulb, its two holes on top, the eye sockets (hollow with a spiral, or plain big eyes) and the ringed trunk.
 * Built around the top of the neck (`NIP.neck`), so it can turn there. */
function headGeo(look: NipLook) {
  const eyes = look.eyes === 'hypno';
  return once(`head|${look.eyes}|${look.head}|${look.variant === 'elite' ? 'crown' : ''}`, look, () => {
    const b = new Builder(), O = NIP.neck, { c, r } = NIP.head;
    const A = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => at(x - O.x, y - O.y, z - O.z, rx, ry, rz, sx, sy, sz);
    const rel = (p: V3) => p.clone().sub(O);
    // the bulb: wide on top, running down into the neck
    b.add(ball(32, 24), A(c.x, c.y, c.z, 0, 0, 0, r.x, r.y, r.z), body(C.deep, C.light), GLOSS);
    b.add(ball(18, 12), A(0, 1.06, 0.03, 0, 0, 0, 0.2, 0.17, 0.19), body(C.deep, C.skin), GLOSS);
    // a shine on the dome
    b.add(ball(10, 8), A(-0.16, 1.69, 0.16, 0.5, 0, 0.4, 0.1, 0.03, 0.06), C.shine, 0.9, 0.35);
    // two little holes on top
    for (const s of [-1, 1]) {
      const p = onHeadTop(s * 0.095, 0.08);
      b.add(ball(10, 6), along(rel(p.p).addScaledVector(p.n, 0.002), p.n, 0.038, 0.012, 0.046), C.dark, 0.1);
      b.add(torus, alongZ(rel(p.p), p.n, 0.04, 0.048, 0.03), C.hole, 0.6);
    }
    // the eye sockets lie on the curve of the head: a pale hollow with a dark wall and rim and a brow over it; the spiral sits in
    // front (its own mesh). Without Hypnoaugen: plain big eyes, white with a dark pupil.
    for (const s of look.eyes === 'none' ? [] : [-1, 1]) {
      const f = eyeFrame(s);
      b.add(eyePatch(f, eyes), at(-O.x, -O.y, -O.z), paintList(eyePaint(eyes)), 0.6);
      const brow: V3[] = [];
      for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.12 + 0.76 * i / 10); brow.push(rel(f.surface(1.12 * Math.cos(a), 1.12 * Math.sin(a), 0.042))); }
      b.add(tube(brow, (t) => 0.014 + Math.sin(t * Math.PI) * 0.016, 12, 6), at(0, 0, 0), (q) => mixCol(C.deep, C.skin, 0.5 + q.y), GLOSS);
      if (!eyes) {
        const m = (u: number, w: number, d: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().compose(rel(f.surface(u, w, d)), f.q, v(sx, sy, sz));
        b.add(ball(16, 12), m(0.08 * s, -0.05, 0.02, NIP.eye.rx * 0.48, NIP.eye.ry * 0.5, 0.03), '#1e0a24', 1);
        b.add(ball(8, 6), m(0.25 * s, 0.25, 0.04, 0.032, 0.032, 0.012), '#ffffff', 1, 1);
      }
    }
    // the trunk: from the right cheek down the side, ringed, curling forward at the end with a dark opening
    const P = [v(-0.36, 1.2, 0.18), v(-0.47, 1.05, 0.26), v(-0.5, 0.88, 0.32), v(-0.47, 0.72, 0.37), v(-0.41, 0.63, 0.43), v(-0.34, 0.64, 0.5)].map(rel);
    const R = (t: number) => (0.085 - t * 0.022) * (1 + 0.16 * Math.abs(Math.sin(t * Math.PI * 7.5)));
    b.add(tube(P, R, 40, 9), at(0, 0, 0), C.trunk, GLOSS);
    // the rings: darker grooves between the bulges
    const curve = new THREE.CatmullRomCurve3(P);
    for (let i = 1; i < 8; i++) {
      const t = (i - 0.5) / 7.5, q = curve.getPointAt(Math.min(0.97, t)), d = curve.getTangentAt(Math.min(0.97, t)), rr = R(t) * 0.97;
      b.add(torus, alongZ(q, d, rr, rr, rr * 0.5), C.deep, 0.4);
    }
    const end = curve.getPointAt(1), dir = curve.getTangentAt(1);
    b.add(ball(10, 6), along(end.clone().addScaledVector(dir, 0.01), dir, 0.05, 0.02, 0.05), C.dark, 0.2);
    if (look.variant === 'elite') crown(b, O);
    nipHeadParts(look.d, b, O);
    return b.build();
  });
}
/** the elite's little crown on the dome (design: a gold band with prongs, a yellow ball on each), with a few darker gold speckles on the
 * head; built into the head around the neck `O` */
function crown(b: Builder, O: V3) {
  const { c, r } = NIP.head, R = 0.17, y = c.y + r.y * Math.sqrt(1 - (R / r.x) ** 2) - 0.02, z0 = -0.02;
  b.add(new THREE.TorusGeometry(1, 0.2, 6, 24), at(-O.x, y - O.y, z0 - O.z, Math.PI / 2 - 0.12, 0, 0, R, R, 0.16), (p) => mixCol('#b07410', '#ffe066', p.z * 0.5 + 0.5), 0.95, 0.12);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + Math.PI / 2, x = Math.cos(a) * R, z = z0 + Math.sin(a) * R * 1.0, tip = v(x * 1.18, y + 0.13 + (i === 0 ? 0.03 : 0), z + (z - z0) * 0.18);
    const base = v(x, y + 0.02, z), dir = tip.clone().sub(base), len = dir.length();
    b.add(cone, along(base.clone().sub(O), dir, 0.04, len, 0.04), (p) => mixCol('#c88a14', '#ffd84a', p.y), 0.95, 0.1);
    b.add(ball(10, 8), at(tip.x - O.x, tip.y - O.y, tip.z - O.z, 0, 0, 0, 0.042), (p) => mixCol('#ffd21a', '#fffbb0', p.y * 0.5 + 0.5), 0.95, 0.55);
  }
  // a gem in front
  b.add(ball(10, 8), at(-O.x, y + 0.035 - O.y, z0 + R + 0.012 - O.z, 0, 0, 0, 0.035, 0.035, 0.02), '#ff3a6a', 0.98, 0.4);
  // speckles like the design's elite
  for (const [x, yy, s] of [[0.28, 1.5, 0.05], [-0.3, 1.56, 0.04], [0.12, 1.66, 0.035], [-0.12, 1.28, 0.04], [0.36, 1.3, 0.035], [-0.38, 1.38, 0.03]]) {
    const q = onHead(x, yy);
    b.add(ball(8, 6), along(q.p.clone().sub(O).addScaledVector(q.n, -0.002), q.n, s, 0.008, s), C.deep, 0.5);
  }
}

/** an eye's place on the head: centre, normal, the tilted almond's two axes; `surface(u, w, lift)` is the point of the head under the
 * almond coordinates (u, w in eye radii) lifted off along the head's normal */
interface EyeFrame { p: V3; n: V3; q: THREE.Quaternion; surface(u: number, w: number, lift: number): V3; normal(at: V3): V3 }
function eyeFrame(s: number): EyeFrame {
  const { c, r } = NIP.head, E = NIP.eye;
  const { p, n } = onHead(s * E.x, E.y);
  const q = new THREE.Quaternion().setFromUnitVectors(AZ, n).multiply(new THREE.Quaternion().setFromAxisAngle(AZ, s * E.tilt));
  const tx = v(1, 0, 0).applyQuaternion(q), ty = v(0, 1, 0).applyQuaternion(q);
  const normal = (at: V3) => v((at.x - c.x) / (r.x * r.x), (at.y - c.y) / (r.y * r.y), (at.z - c.z) / (r.z * r.z)).normalize();
  const surface = (u: number, w: number, lift: number) => {
    const d = p.clone().addScaledVector(tx, u * E.rx).addScaledVector(ty, w * E.ry).sub(c);
    const k = 1 / Math.hypot(d.x / r.x, d.y / r.y, d.z / r.z);
    const at = c.clone().addScaledVector(d, k);
    return at.addScaledVector(normal(at), lift);
  };
  return { p, n, q, surface, normal };
}
/** rings of the eye patch (in eye radii): the hollow, its dark wall, the rim that runs out into the skin; and how far each ring stands
 * off the head – the rim is raised like a thick lid, so the pale inside and the spiral lie deep in it */
const EYE_RINGS = [0, 0.25, 0.5, 0.7, 0.84, 0.91, 0.97, 1.05, 1.16];
const EYE_LIFT = [0.004, 0.004, 0.004, 0.005, 0.008, 0.03, 0.045, 0.032, 0.003];
const EYE_SEGS = 32;
/** the almond: pointed at the top and the bottom (the design's eyes), a round middle */
const almond = (a: number) => 1 - 0.2 * Math.cos(a) ** 2 * (1 - Math.abs(Math.sin(a)) * 0.4);
/** the eye as a patch that hugs the head (so it is a hollow, not goggles) */
function eyePatch(f: EyeFrame, _hollow: boolean) {
  const pos: number[] = [], idx: number[] = [];
  EYE_RINGS.forEach((rr, i) => {
    for (let j = 0; j <= EYE_SEGS; j++) {
      const a = (j / EYE_SEGS) * TAU, w = Math.sin(a), u = Math.cos(a) * almond(a) * (1 - 0.18 * Math.max(0, -w));
      const at = f.surface(rr * u, rr * w, EYE_LIFT[i]);
      pos.push(at.x, at.y, at.z);
    }
  });
  const w = EYE_SEGS + 1;
  for (let i = 0; i < EYE_RINGS.length - 1; i++) for (let j = 0; j < EYE_SEGS; j++) {
    const a = i * w + j, b = a + w;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // shading from the real shape (the raised rim catches the light), the seam of each ring made whole again
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as THREE.BufferAttribute, m = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < EYE_RINGS.length; i++) {
    m.fromBufferAttribute(n, i * w); o.fromBufferAttribute(n, i * w + EYE_SEGS); m.add(o).normalize();
    n.setXYZ(i * w, m.x, m.y, m.z); n.setXYZ(i * w + EYE_SEGS, m.x, m.y, m.z);
  }
  return g;
}
/** the colours of the patch, vertex by vertex in the order `eyePatch` makes them */
function eyePaint(hollow: boolean) {
  const out: THREE.Color[] = [];
  for (const rr of EYE_RINGS) for (let j = 0; j <= EYE_SEGS; j++) {
    const up = Math.max(0, Math.sin((j / EYE_SEGS) * TAU));
    let c: THREE.Color;
    if (rr <= 0.84) {
      // the pale inside; shaded under the upper rim, as if it lay deeper
      const inner = hollow ? mixCol('#fff4dc', '#ecc29e', clamp(rr * 1.1)) : mixCol('#ffffff', '#f2e6dc', clamp(rr));
      c = inner.clone().lerp(new THREE.Color(hollow ? C.eyeShade : '#cdb4a8'), clamp((rr - 0.45) * 1.6) * up * 0.75);
    } else if (rr <= 0.97) c = mixCol(C.wall0, C.wall1, (rr - 0.84) / 0.13).clone();
    else c = mixCol(C.rim, C.skin, (rr - 0.97) / 0.19).clone();
    out.push(c);
  }
  return out;
}
/** a paint that hands out a list of colours one vertex after the other (Builder paints in vertex order) */
const paintList = (list: THREE.Color[]) => { let i = 0; return () => list[Math.min(i++, list.length - 1)]; };

/** a point on top of the head (seen from above at x, z) and its normal */
function onHeadTop(x: number, z: number) {
  const { c, r } = NIP.head;
  const y = c.y + r.y * Math.sqrt(Math.max(0, 1 - (x / r.x) ** 2 - ((z - c.z) / r.z) ** 2));
  return { p: v(x, y, z), n: v(x / (r.x * r.x), (y - c.y) / (r.y * r.y), (z - c.z) / (r.z * r.z)).normalize() };
}
const AZ = new THREE.Vector3(0, 0, 1);
/** between the eyes, in the head's space */
const GAZE = v(0, NIP.eye.y - NIP.neck.y, onHead(0, NIP.eye.y).p.z - NIP.neck.z + 0.05);
/** the local +z axis along `dir` (rings that face somewhere) */
function alongZ(from: V3, dir: V3, sx: number, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(from.clone(), new THREE.Quaternion().setFromUnitVectors(AZ, dir.clone().normalize()), v(sx, sy, sz));
}

/** one arm, built from its shoulder along +x (side = 1, right) or −x (side = −1): thin and long with the pincer's still finger,
 * or (no Zwicker-Hand) shorter with a round hand, or shorter with a workshop hand (`hand`). Returns the geometry; the wrist is
 * `wrist(long)`. */
export const wrist = (long: boolean, side: number) => (long ? v(side * 0.94, -0.12, 0.16) : v(side * 0.56, -0.12, 0.1));
function armGeo(look: NipLook, side: number) {
  const hand = look.hand, long = hand === 'zwickhand';
  return once(`arm|${hand}|${side}`, look, () => {
    const b = new Builder(), s = side, W = wrist(long, side);
    const k = long ? 1 : 0.6;
    const P = [v(0, 0, 0), v(s * 0.3 * k, 0.05, 0.0), v(s * 0.62 * k, -0.02, 0.05), W.clone().add(v(-s * 0.08, 0.01, -0.02)), W];
    b.add(ball(10, 8), at(0, 0, 0, 0, 0, 0, 0.07), C.deep, 0.6);
    b.add(tube(P, (t) => 0.05 - t * 0.012 + Math.max(0, t - 0.85) * 0.08, 18, 8), at(0, 0, 0), (p) => mixCol(C.deep, C.skin, clamp(p.y * 6 + 0.75)), GLOSS);
    // an elbow
    b.add(ball(8, 6), at(P[2].x, P[2].y, P[2].z, 0, 0, 0, 0.052), C.skin, 0.6);
    if (long) {
      // the palm and the still finger of the pincer (the back one); its claw tip curls inwards
      b.add(ball(12, 10), at(W.x + s * 0.04, W.y, W.z, 0, 0, 0, 0.085, 0.07, 0.085), body(C.deep, C.light), GLOSS);
      finger(b, W, s, -1);
      if (BLOODY) { blood(b, v(W.x + s * 0.06, W.y - 0.09, W.z + 0.02), 1); smear(b, v(W.x + s * 0.05, W.y + 0.06, W.z + 0.03), v(0, 1, 0.3), 0.05); }
    } else if (hand) {
      // a workshop hand on the wrist: a knob, then the hand pointing on along the arm
      b.add(ball(10, 8), at(W.x, W.y, W.z, 0, 0, 0, 0.065), body(C.deep, C.skin), GLOSS);
      nipHand(hand, side, framed(b, new THREE.Matrix4().makeTranslation(W.x, W.y, W.z)));
      if (BLOODY) blood(b, v(W.x + s * 0.02, W.y - 0.08, W.z + 0.02), 0.9);
    } else {
      // a round hand
      b.add(ball(12, 10), at(W.x + s * 0.05, W.y, W.z, 0, 0, 0, 0.1, 0.09, 0.1), body(C.deep, C.light), GLOSS);
      for (const [dz, dy] of [[0.05, 0.02], [-0.02, 0.05], [0.07, -0.04]]) b.add(ball(8, 6), at(W.x + s * 0.13, W.y + dy, W.z + dz, 0, 0, 0, 0.035), C.skin, 0.6);
      if (BLOODY) blood(b, v(W.x + s * 0.14, W.y - 0.1, W.z + 0.06), 0.9);
    }
    return b.build();
  }, bloodyHands(look));
}
/** a curved finger of the pincer from the palm at W: `which` −1 = the back (still) one, +1 = the front (snapping) one, mirrored in z */
function finger(b: Builder, W: V3, s: number, which: number) {
  const P = [v(0.05, 0, 0.03), v(0.17, 0.0, 0.13), v(0.3, 0.0, 0.15), v(0.38, 0.0, 0.09)].map((p) => v(W.x + s * p.x, W.y + p.y, W.z + which * p.z));
  b.add(tube(P, (t) => 0.048 - t * 0.02, 12, 6), at(0, 0, 0), (p) => mixCol(C.skin, C.light, 0.4 + 0.3 * Math.sin(p.x * 9)), GLOSS);
  const tip = P[3], dir = v(-s * 0.35, 0, -which * 1).normalize();
  b.add(cone, along(tip.clone().addScaledVector(dir, -0.01), dir, 0.032, 0.075, 0.032), (p) => BLOODY && p.y > 0.35 ? mixCol('#b00c24', '#ff4058', p.y) : mixCol('#e8c8a0', CLAW, p.y), 0.95);
  // the blood variant: the claws are red at the tip and a drop hangs under the finger
  if (BLOODY) { blood(b, P[2].clone().add(v(0, -0.075, 0)), which > 0 ? 1.1 : 0.85); smear(b, P[1].clone().add(v(0, 0.035, 0)), v(0, 1, 0), 0.04); }
}
/** the front finger of the pincer (or the upper jaw of the big pincers), built around the wrist so it can snap there; null when the
 * hand has nothing that snaps */
function fingerGeo(look: Pick<NipLook, 'hand' | 'paint' | 'variant'>, side: number): THREE.BufferGeometry | null {
  const hand = look.hand;
  if (hand !== 'zwickhand' && hand !== 'scheren') return null;
  return once(`finger|${hand}|${side}`, look, () => {
    const b = new Builder();
    if (hand === 'zwickhand') finger(b, v(0, 0, 0), side, 1);
    else nipSnap(hand, side, b);
    return b.build();
  }, look.variant === 'blutung');
}

/** one foot with its leg, built around the hip: tiny stubs (Mini-Füße), short legs with round feet, or a workshop foot (modparts.ts) */
function footGeo(look: NipLook, side: number) {
  const foot = look.foot;
  return once(`foot|${foot}|${side}`, look, () => {
    const b = new Builder(), s = side, H = NIP.hip;
    if (foot !== 'mini' && foot !== 'plain') nipFoot(foot, side, H.y, b);
    else if (foot === 'mini') {
      b.add(tube([v(0, 0, 0), v(s * 0.01, -0.09, 0.01), v(s * 0.015, -0.17, 0.02)], () => 0.032, 6, 8), at(0, 0, 0), C.deep, 0.6);
      b.add(ball(12, 8), at(s * 0.015, -H.y + 0.035, 0.05, 0, 0, 0, 0.055, 0.035, 0.075), body(C.dark, C.skin), GLOSS);
    } else {
      b.add(tube([v(0, 0, 0), v(s * 0.03, -0.1, 0.0), v(s * 0.05, -0.18, 0.02)], (t) => 0.07 - t * 0.012, 8, 10), at(0, 0, 0), (p) => mixCol(C.deep, C.skin, p.y + 0.5), 0.6);
      b.add(ball(16, 10), at(s * 0.05, -H.y + 0.05, 0.07, 0, 0, 0, 0.11, 0.06, 0.15), body(C.dark, C.skin), GLOSS);
      for (const dx of [-0.05, 0, 0.05]) b.add(ball(8, 6), at(s * 0.05 + dx, -H.y + 0.035, 0.2, 0, 0, 0, 0.028, 0.025, 0.03), CLAW, 0.7);
    }
    return b.build();
  });
}

// ---------------------------------------------------------------- the moving rig
/** what the animation needs to know this picture (from the beetle and the enemy) */
export interface NipLive {
  dt: number; time: number; id: number; phase: number; moving: boolean; flies: boolean;
  /** windup 0..1, the blow 1..0, hurt 1..0 (fades), the stare 0..1 (the warning of Hypnoblick), the size from the spawning */
  wind: number; struck: number; hit: number; stare: number; rise: number;
}

interface Arm { holder: THREE.Group; mesh: THREE.Mesh; finger: THREE.Group; fingerMesh: THREE.Mesh; side: number }
interface Foot { holder: THREE.Group; mesh: THREE.Mesh; side: number }

const SPIN_MAT = glowMaterial;

/** the hypnotic variant's waves: three arcs on each side of the head, like the design's ")))" (glowing, no outline, one shape for all) */
let waveShape: THREE.BufferGeometry | null = null;
function waveGeo() {
  if (waveShape) return waveShape;
  const b = new Builder();
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const R = 0.56 + i * 0.11, arc = 1.15 - i * 0.12;
    // an arc in the plane of the face, leaning back a little so the game camera (from above) sees it open
    b.add(new THREE.TorusGeometry(R, 0.024 - i * 0.003, 5, 20, arc), at(0, 0.02, -0.04, -0.35, s > 0 ? 0 : Math.PI, -arc / 2, 1, 1, 1), (p) => mixCol('#7a2cf0', '#c890ff', 0.4 + p.y * 0.3), 0.3, 0.45);
  }
  return (waveShape = b.build());
}

export class NipRig {
  readonly torso: THREE.Mesh;
  readonly head = new THREE.Group();
  private headMesh: THREE.Mesh;
  private arms: Arm[] = [];
  private feet: Foot[] = [];
  private eyes: THREE.Group[] = [];
  private spins: THREE.Mesh[] = [];
  /** the hypnotic variant's waves (made only when it is one, so the plain one stays as it was) */
  private waves: THREE.Mesh | null = null;
  /** the spirals' own material: they glow up when it stares and go out when it dies */
  readonly eyeMat: Lit;
  private look: NipLook;
  private spin = Math.random() * TAU;
  private glow = 0;
  /** which arm strikes next, and whether the windup has been seen */
  private striker = 1;
  private winding = false;

  private pose: THREE.Object3D;

  constructor(pose: THREE.Object3D, mat: Lit, edge: THREE.Material, look: NipLook) {
    this.pose = pose;
    this.look = look;
    this.eyeMat = SPIN_MAT();
    this.torso = skin(torsoGeo(look), mat, edge);
    this.torso.layers.enable(1);
    pose.add(this.torso);
    this.head.position.copy(NIP.neck);
    this.headMesh = skin(headGeo(look), mat, edge);
    this.headMesh.layers.enable(1);
    this.head.add(this.headMesh);
    pose.add(this.head);
    // the spirals sit in the hollows, facing out of the head
    for (const s of [-1, 1]) {
      const f = eyeFrame(s);
      const g = new THREE.Group();
      g.position.copy(f.surface(0, NIP.spiralAt, 0.016)).sub(NIP.neck);
      g.quaternion.setFromUnitVectors(AZ, f.n);
      const m = new THREE.Mesh(spiralGeo(), this.eyeMat);
      m.scale.set(NIP.spiral, NIP.spiral, 1);
      g.add(m);
      this.head.add(g);
      this.eyes.push(g); this.spins.push(m);
    }
    for (const side of [-1, 1]) {
      const holder = new THREE.Group();
      holder.position.set(side * NIP.shoulder.x, NIP.shoulder.y, NIP.shoulder.z);
      const mesh = skin(armGeo(look, side), mat, edge);
      holder.add(mesh);
      const finger = new THREE.Group();
      const fingerMesh = skin(fingerGeo(look, side) ?? fingerGeo({ ...look, hand: 'zwickhand' }, side)!, mat, edge);
      finger.add(fingerMesh);
      holder.add(finger);
      pose.add(holder);
      this.arms.push({ holder, mesh, finger, fingerMesh, side });
    }
    for (const side of [-1, 1]) {
      const holder = new THREE.Group();
      holder.position.set(side * NIP.hip.x, NIP.hip.y, NIP.hip.z);
      const mesh = skin(footGeo(look, side), mat, edge);
      holder.add(mesh);
      pose.add(holder);
      this.feet.push({ holder, mesh, side });
    }
    this.fit();
  }

  /** the traits changed in the workshop: swap the shared shapes, show or hide the spirals and the snapping fingers */
  refit(look: NipLook) {
    if (look.key === this.look.key) return;
    this.look = look;
    const put = (m: THREE.Mesh, g: THREE.BufferGeometry) => { m.geometry = g; (m.children[0] as THREE.Mesh).geometry = g; };
    put(this.torso, torsoGeo(look));
    put(this.headMesh, headGeo(look));
    for (const a of this.arms) {
      put(a.mesh, armGeo(look, a.side));
      const g = fingerGeo(look, a.side);
      if (g) put(a.fingerMesh, g);
    }
    for (const f of this.feet) put(f.mesh, footGeo(look, f.side));
    this.fit();
  }

  /** show the spirals only in its hypnotic eyes; the snapping finger sits on the wrist of the long arm or (big pincers) the short one */
  private fit() {
    for (const e of this.eyes) e.visible = this.look.eyes === 'hypno';
    // the hypnotic variant: bigger spirals and the waves beside the head
    const k = this.look.variant === 'hypnose' ? 1.14 : 1;
    for (const e of this.eyes) e.scale.set(k, k, 1);
    if (this.look.variant === 'hypnose' && !this.waves) {
      // the waves sit round the middle of the head (they swell from there)
      this.waves = new THREE.Mesh(waveGeo(), this.eyeMat);
      this.waves.position.copy(NIP.head.c).sub(NIP.neck);
      this.head.add(this.waves);
    }
    if (this.waves) this.waves.visible = this.look.variant === 'hypnose';
    for (const a of this.arms) {
      a.finger.visible = !!fingerGeo(this.look, a.side);
      a.finger.position.copy(wrist(this.look.claw, a.side));
      a.finger.rotation.set(0, 0, 0);
    }
  }

  /** the snapping finger: the pincer's finger opens to the front (about y), the big pincers' upper jaw opens upwards (about z) */
  private snap(a: Arm, open: number) {
    if (this.look.hand === 'scheren') a.finger.rotation.set(0, 0, a.side * (open * 0.7 - 0.08));
    else a.finger.rotation.set(0, -a.side * (open * 0.55 - 0.18), 0);
  }

  /** the tip of a hand, in the world (where the blood variant drips): the arm that struck last */
  hand(out: V3) {
    const a = this.arms.find((q) => q.side === this.striker) ?? this.arms[0];
    a.holder.updateWorldMatrix(true, false);
    return out.copy(wrist(this.look.claw, a.side)).add(v(a.side * 0.2, -0.04, 0.1)).applyMatrix4(a.holder.matrixWorld);
  }

  /** the middle between the eyes, in the world (for the glow and the rings of the stare) */
  gaze(out: V3) {
    this.head.updateWorldMatrix(true, false);
    return out.copy(GAZE).applyMatrix4(this.head.matrixWorld);
  }

  /** one picture of the living Nippelzwicker */
  animate(s: NipLive) {
    const P = this.pose, walk = s.moving && !s.flies ? 1 : 0, ph = s.phase;
    // limping: one long, one short step – the body rocks and bobs unevenly
    const rock = walk * (Math.sin(ph) * 0.13 + Math.sin(ph * 2 + 0.6) * 0.035);
    const bob = walk * Math.abs(Math.sin(ph)) * (Math.sin(ph) > 0 ? 0.07 : 0.03);
    const breathe = Math.sin(s.time * 2.2 + s.id) * 0.018;
    // the blow: the arm is pulled back and the fingers open, then it shoots forward and the fingers snap
    const pull = smooth(0, 0.7, s.wind) * (1 - smooth(0.78, 1, s.wind));
    const shoot = Math.max(smooth(0.78, 1, s.wind), Math.min(1, s.struck * 1.8));
    if (s.wind > 0 && !this.winding) this.striker = -this.striker;
    this.winding = s.wind > 0;
    // hurt: it reels, but the head stays on its prey
    const reel = s.hit * Math.sin((1 - s.hit) * 13) * 0.3;
    const lean = -0.1 * pull + 0.16 * shoot + 0.08 * s.stare - s.hit * 0.2;
    P.rotation.set(lean, -this.striker * 0.25 * shoot, rock + reel);
    P.position.set(Math.sin(ph) * walk * 0.03, bob + Math.sin(s.hit * Math.PI) * 0.06, -s.hit * 0.14 + shoot * 0.05);
    const sy = 1 + breathe - pull * 0.05;
    P.scale.set(s.rise * (1 - breathe * 0.5), s.rise * sy, s.rise * (1 - breathe * 0.5));
    // the head: a staring look that holds still while the body wobbles (it leans into the stare)
    this.head.rotation.set(-lean * 0.8 + Math.sin(s.time * 1.3 + s.id) * 0.025 - 0.1 * s.stare, this.striker * 0.25 * shoot * 0.9, -(rock + reel) * 0.9 + Math.sin(s.time * 0.9 + s.id) * 0.03);
    this.head.position.set(NIP.neck.x, NIP.neck.y, NIP.neck.z + 0.05 * s.stare);
    const hs = 1 + 0.04 * s.stare;
    this.head.scale.setScalar(hs);
    // the spirals turn (fast while it stares) and glow up
    this.glow = damp(this.glow, s.stare, 10, s.dt);
    this.spin += s.dt * (1.8 + this.glow * 9);
    this.spins.forEach((m, i) => { m.rotation.z = (i ? 1 : -1) * this.spin; m.scale.set(NIP.spiral * (1 + 0.12 * this.glow), NIP.spiral * (1 + 0.12 * this.glow), 1); });
    const u = this.eyeMat.uniforms, hyp = this.look.variant === 'hypnose';
    u.uGlow.value = (hyp ? 1.5 : 1.1) + 0.25 * Math.sin(s.time * 4 + s.id) + this.glow * (hyp ? 5.5 : 4.5);
    u.uTint.value.set(1, 1, 1);
    if (hyp && this.waves) {
      // the waves breathe out from the head, wider while it stares
      const w = 1 + 0.05 * Math.sin(s.time * 5 + s.id) + 0.18 * this.glow;
      this.waves.scale.set(w, w, 1);
    }
    // the arms: wide to the sides and a little forward, swaying; the striking one is pulled back, then shoots forward and stretches
    for (const a of this.arms) {
      const sd = a.side, striking = sd === this.striker;
      const sway = Math.sin(s.time * 1.7 + s.id + sd) * 0.06 + walk * Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * 0.14;
      // rest: right arm a bit up and forward (the design's raised arm), left arm lower and more to the side (clear of the trunk)
      let yaw = (sd > 0 ? 0.62 : 0.32) + sway, drop = sd > 0 ? 0.08 : 0.42, stretch = 1;
      if (striking) {
        yaw = lerp(yaw, -0.15, pull);
        drop = lerp(drop, -0.1, pull);
        yaw = lerp(yaw, 1.5, shoot); drop = lerp(drop, 0.12, shoot);
        stretch = 1 + 0.6 * shoot;
      } else if (shoot || pull) { yaw = lerp(yaw, 0.35, Math.max(shoot, pull)); drop = lerp(drop, 0.5, shoot); }
      if (s.stare) { yaw = lerp(yaw, 0.95, s.stare * 0.6); drop = lerp(drop, -0.05, s.stare * 0.6); }
      drop += -reel * sd * 0.8 + s.hit * 0.25;
      a.holder.rotation.set(0, -sd * yaw, -sd * drop);
      a.holder.scale.set(stretch, 1, 1);
      // the fingers: slowly open and close while idle, wide open in the windup, shut on the blow
      const open = striking ? Math.max(0.15 + 0.85 * pull, shoot ? 0.9 * (1 - Math.min(1, s.struck * 3)) : 0) : 0.25 + 0.15 * Math.sin(s.time * 3.1 + s.id * 2 + sd);
      this.snap(a, open);
    }
    // the tiny feet trip fast; flying they dangle
    for (const f of this.feet) {
      const k = walk ? Math.sin(ph * 2 + (f.side > 0 ? 0 : Math.PI)) : 0;
      f.holder.position.set(f.side * NIP.hip.x, NIP.hip.y + Math.max(0, k) * 0.05, NIP.hip.z + k * 0.03);
      f.holder.rotation.set(s.flies ? 0.5 : k * 0.35, 0, s.flies ? f.side * 0.2 : 0);
    }
  }

  /** dying: it goes limp and sags into a heap, the eyes go out, then it sinks away. `t` in seconds; false when it is gone. */
  die(t: number, dt: number) {
    const P = this.pose;
    const slump = smooth(0, 0.7, t), sink = smooth(1.25, 1.7, t);
    P.rotation.set(slump * 1.25, 0, Math.sin(t * 9) * 0.06 * (1 - slump));
    P.position.set(0, -slump * 0.12 - sink * 0.5, slump * 0.25);
    const k = 1 - sink * 0.6;
    P.scale.set(k * (1 + slump * 0.15), k * (1 - slump * 0.3), k);
    this.head.rotation.set(-slump * 0.55, 0, slump * 0.25);
    for (const a of this.arms) {
      a.holder.rotation.set(0, -a.side * lerp(0.62, 0.9, slump), -a.side * lerp(0.2, -0.9, slump));
      a.holder.scale.set(1, 1, 1);
      this.snap(a, 0.04);
    }
    for (const f of this.feet) f.holder.rotation.set(-slump * 1.1, 0, f.side * slump * 0.3);
    // the eyes go out
    this.glow = damp(this.glow, 0, 8, dt);
    this.spin += dt * 1.8 * (1 - slump);
    this.spins.forEach((m, i) => { m.rotation.z = (i ? 1 : -1) * this.spin; });
    const off = smooth(0.1, 0.6, t), u = this.eyeMat.uniforms;
    u.uGlow.value = 1.1 * (1 - off);
    u.uTint.value.set(1 - off * 0.72, 1 - off * 0.78, 1 - off * 0.8);
    return t < 1.7;
  }
}

const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
