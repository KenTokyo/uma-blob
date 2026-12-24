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
 * Gespräch 11 (the painted picture-book look, gemalt.ts): warm painted gradients, painted dabs of light on the dome, the belly, the
 * nipples and the palms (built into the shared shapes: no extra draw call; a few rings and the trunk got coarser so it costs no more
 * than before), dark accents in warm brown. Its moves run on curves over the time of the move and on springs (`Spring` steps in small
 * pieces), so they look the same at any frame rate: a limping gait with feet in step, a windup with a shiver, a pinch that shoots out,
 * clacks shut and springs back, a soft lean into the stare, a hit that pushes and squashes while the head stays on its prey, and a
 * death that starts from the pose it died in.
 *
 * Its traits are its factory slots (src/game/aliens.ts): when one is taken off in the workshop the body shows a plain shape instead –
 * normal big eyes (no Hypnoaugen), a plain round belly (no Nippelbauch), shorter arms with a round hand (no Zwicker-Hand), short legs
 * with round feet (no Mini-Füße). The workshop's other parts sit on it too (modparts.ts builds them, this file puts them in place):
 * head parts in the turning head, body and back parts in the torso, a hand change on the end of each (shorter) arm with the big
 * pincers' upper jaw as the snapping finger, a foot change as its legs; stalk eyes take the place of its eyes, the call horn, the third
 * eye of Hypnoblick (only without Hypnoaugen) and the small wings are moving parts like on the beetles. */
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, Spring, TAU } from '../core/math.ts';
import { at, along, ball, Builder, col, cone, grad3, mixCol, tube } from '../gfx/builder.ts';
import { ausholen, glanz, glanzAuf, LICHT_SEITE, zittern, zuschlag } from './gemalt.ts';
import type { Lit } from '../gfx/materials.ts';
import { paintOf, type FarbeId, type PaintId, type VariantId } from '../game/aliens.ts';
import { framed, glowMaterial, nipFirst, nipFoot, nipHand, nipHeadParts, nipParts, nipSnap, nipTorsoParts, skin, spiralGeo, type Dress, type NipFoot } from './modparts.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** a coarse ring for the small rings (trunk grooves, the holes): it is small on the screen and drawn twice (the outline) */
const torus = new THREE.TorusGeometry(1, 0.28, 4, 10);
type V3 = THREE.Vector3;

// ---------------------------------------------------------------- colours (design: red-orange; step 3: the area colours and variants; Gespräch 11: painted)
/** one paint of the body: skin and its shades, and the few small colours that go with it (the lit top of the dome, the rims of the holes,
 * the trunk, the nipples, the walls and rim of the eye hollows). `pilz` is the design's red (the factory look); the others are the design's
 * "Farbvarianten (Biom)" and the gold / lilac of the elite / hypnotic variant (the rule: aliens.ts `paintOf`). Painted like the picture book
 * (docs/entwuerfe/gesamtlook-figuren.jpg): warm, light on top, the dark accents a warm brown (plum-brown on the lilac ones) instead of
 * violet-black. */
interface Paint { skin: string; light: string; deep: string; dark: string; shine: string; hole: string; trunk: string; nipHi: string; nipTip: string; eyeShade: string; wall0: string; wall1: string; rim: string }
export const PAINTS: Record<PaintId, Paint> = {
  pilz: { skin: '#e4543a', light: '#ff8258', deep: '#ae3c28', dark: '#4e1e12', shine: '#ffc8a6', hole: '#c4442c', trunk: '#d04e36', nipHi: '#ffa286', nipTip: '#d04c34', eyeShade: '#c47a60', wall0: '#4a1c12', wall1: '#782a1c', rim: '#a23628' },
  sumpf: { skin: '#8cac42', light: '#c2d874', deep: '#5a7a28', dark: '#363416', shine: '#f2f6cc', hole: '#72902e', trunk: '#80a038', nipHi: '#d0e290', nipTip: '#72942e', eyeShade: '#9c946a', wall0: '#2e2a12', wall1: '#4a4e1e', rim: '#5a7226' },
  kristall: { skin: '#a870d4', light: '#d8acf6', deep: '#6e3e9c', dark: '#3a1c32', shine: '#f6e6ff', hole: '#8a58b8', trunk: '#965ec2', nipHi: '#e0bef6', nipTip: '#8a50b4', eyeShade: '#a07e98', wall0: '#341628', wall1: '#52284c', rim: '#68387e' },
  salz: { skin: '#e6d0ac', light: '#fcf0d8', deep: '#b29470', dark: '#5c4230', shine: '#fffaf0', hole: '#c8ac8a', trunk: '#d6bc98', nipHi: '#f8e4cc', nipTip: '#d0a888', eyeShade: '#b8a088', wall0: '#4e3624', wall1: '#72583e', rim: '#947456' },
  thermal: { skin: '#f0962a', light: '#ffc25a', deep: '#b65c16', dark: '#562a0e', shine: '#ffeec4', hole: '#d2741e', trunk: '#de8024', nipHi: '#ffca8a', nipTip: '#d4701a', eyeShade: '#bc8452', wall0: '#4c220c', wall1: '#783816', rim: '#984a1a' },
  hypnose: { skin: '#9052d2', light: '#bc8af6', deep: '#5a2c98', dark: '#361836', shine: '#eedaff', hole: '#7240b2', trunk: '#8048c2', nipHi: '#cea4f6', nipTip: '#7240b2', eyeShade: '#8a64a4', wall0: '#2e1430', wall1: '#48225a', rim: '#562c86' },
  gold: { skin: '#e6aa30', light: '#ffda6a', deep: '#a46a18', dark: '#50300c', shine: '#fff6d4', hole: '#c28c22', trunk: '#ce982a', nipHi: '#ffe498', nipTip: '#be8822', eyeShade: '#b08a52', wall0: '#482a0a', wall1: '#6a4214', rim: '#885818' },
};
/** the ivory of the claws, the gloss of the skin (lower than before: the soft painted sheen, the sharp light is a painted dab, `glanz`) */
const CLAW = '#fff1d6', GLOSS = 0.42;
/** the paint that is being built now (`once` sets it; building a shape is synchronous) and whether the hands carry blood */
let C: Paint = PAINTS.pilz;
let BLOODY = false;
/** body paint on a unit ball, painted: from the shade below through the skin to the light on top, leaning to the side the light comes
 * from (upper left, front), the very top warmed towards `shine` */
const body = (lo?: string, hi?: string, mid?: string) => (p: V3) => {
  const k = clamp(0.5 + p.y * 0.46 - p.x * 0.1 + p.z * 0.08);
  return grad3(lo ?? C.deep, mid ?? C.skin, hi ?? C.light, k).lerp(col(C.shine), clamp((k - 0.86) * 2.2) * 0.5);
};
/** painted light on a tube (arms, fingers, trunk, brows): by the way its surface faces the light */
const lit = (lo: string, mid: string, hi: string) => (_p: V3, n: V3) => grad3(lo, mid, hi, clamp(0.52 + 0.6 * n.dot(LICHT_SEITE)));
/** a drop of blood hanging at `p` (the blood variant's hands): a glossy drop with its point up */
function blood(b: Builder, p: V3, k = 1) {
  b.add(ball(10, 8), at(p.x, p.y, p.z, 0, 0, 0, 0.046 * k, 0.056 * k, 0.046 * k), (q) => mixCol('#6a0c10', '#ff4a52', q.y * 0.5 + 0.55), 0.98, 0.2);
  b.add(cone, at(p.x, p.y + 0.062 * k, p.z, 0, 0, 0, 0.03 * k, 0.06 * k, 0.03 * k), '#a8121e', 0.98, 0.2);
}
/** a smear of blood on a claw or the skin (flat, dark red) */
function smear(b: Builder, p: V3, n: V3, r: number) {
  b.add(ball(10, 6), along(p, n, r, 0.012, r * 0.8), '#8a1016', 0.98, 0.1);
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

/** where the painted lights sit: on the dome up and to the left (clear of the holes on top and the left brow), on the belly low on its lit
 * side (clear of the nipples) */
const HEAD_LIGHT = v(-0.35, 0.9, -0.3).normalize(), HEAD_LIGHT2 = v(-0.05, 0.9, -0.55).normalize();
const BELLY_LIGHT = v(-0.55, 0.45, 0.7).normalize();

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
      // a painted light on the round of the belly (low on its lit side, clear of the nipples)
      glanzAuf(b, v(0, 0.36, 0), v(0.31, 0.28, 0.28), 0.056, BELLY_LIGHT);
      // the little nipples: two hanging drops on the chest, skin-coloured, each with a dot of light
      for (const s of [-1, 1]) {
        b.add(ball(12, 8), at(s * 0.1, 0.575, 0.15, 0.3, 0, -s * 0.15, 0.045, 0.068, 0.042), (p) => grad3(C.deep, C.skin, C.nipHi, p.y * 0.45 + 0.55), 0.6);
        b.add(ball(8, 6), at(s * 0.108, 0.515, 0.17, 0, 0, 0, 0.026, 0.024, 0.024), C.nipTip, 0.6);
        glanz(b, v(s * 0.1 - 0.012, 0.6, 0.19), v(-0.2, 0.3, 1).normalize(), 0.016);
      }
    } else {
      // a plain oval belly, slimmer, no nipples
      b.add(ball(22, 16), at(0, 0.42, 0, 0, 0, 0, 0.24, 0.3, 0.22), body(), GLOSS);
      glanzAuf(b, v(0, 0.42, 0), v(0.24, 0.3, 0.22), 0.05, BELLY_LIGHT);
    }
    // the thin neck up into the head (in the shade of the head: darker at the bottom of the head)
    b.add(tube([v(0, 0.66, 0), v(0, 0.82, 0.01), v(0, 1.0, 0.02)], (t) => 0.078 + t * 0.012, 8, 12), at(0, 0, 0), (p) => mixCol(C.deep, C.skin, 0.9 - Math.abs(p.y - 0.78) * 4), GLOSS);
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
    b.add(ball(32, 24), A(c.x, c.y, c.z, 0, 0, 0, r.x, r.y, r.z), body(), GLOSS);
    b.add(ball(18, 12), A(0, 1.06, 0.03, 0, 0, 0, 0.2, 0.17, 0.19), body(C.deep, C.skin), GLOSS);
    // the painted lights on the dome: a big dab and a small one where the light falls (upper left, clear of the holes and the brow)
    glanzAuf(b, rel(c), r, 0.09, HEAD_LIGHT, false);
    glanzAuf(b, rel(c), r, 0.034, HEAD_LIGHT2, false);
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
      b.add(tube(brow, (t) => 0.014 + Math.sin(t * Math.PI) * 0.016, 12, 6), at(0, 0, 0), lit(C.deep, C.skin, C.light), GLOSS);
      if (!eyes) {
        // plain big eyes: a warm dark pupil with a brown-red floor and two dots of light (like the picture book's eyes)
        const m = (u: number, w: number, d: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().compose(rel(f.surface(u, w, d)), f.q, v(sx, sy, sz));
        b.add(ball(16, 12), m(0.08 * s, -0.05, 0.02, NIP.eye.rx * 0.48, NIP.eye.ry * 0.5, 0.03), (p) => mixCol('#2a120a', '#7a3a26', -p.y * 0.9 - 0.1), 1);
        b.add(ball(8, 6), m(0.25 * s, 0.25, 0.04, 0.032, 0.032, 0.012), '#fffdf4', 1, 1);
        b.add(ball(6, 4), m(-0.05 * s, -0.42, 0.04, 0.014, 0.014, 0.008), '#fff6ec', 1, 1);
      }
    }
    // the trunk: from the right cheek down the side, ringed, curling forward at the end with a dark opening
    const P = [v(-0.36, 1.2, 0.18), v(-0.47, 1.05, 0.26), v(-0.5, 0.88, 0.32), v(-0.47, 0.72, 0.37), v(-0.41, 0.63, 0.43), v(-0.34, 0.64, 0.5)].map(rel);
    const R = (t: number) => (0.085 - t * 0.022) * (1 + 0.16 * Math.abs(Math.sin(t * Math.PI * 7.5)));
    b.add(tube(P, R, 32, 8), at(0, 0, 0), lit(C.deep, C.trunk, C.light), GLOSS);
    // the rings: darker grooves between the bulges
    const curve = new THREE.CatmullRomCurve3(P);
    for (let i = 1; i < 8; i++) {
      const t = (i - 0.5) / 7.5, q = curve.getPointAt(Math.min(0.97, t)), d = curve.getTangentAt(Math.min(0.97, t)), rr = R(t) * 0.97;
      b.add(torus, alongZ(q, d, rr, rr, rr * 0.5), () => mixCol(C.deep, C.dark, 0.25), 0.3);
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
      const inner = hollow ? mixCol('#fff6e0', '#f0c8a0', clamp(rr * 1.1)) : mixCol('#fffaf2', '#f0e0d4', clamp(rr));
      c = inner.clone().lerp(new THREE.Color(hollow ? C.eyeShade : '#d2b4a4'), clamp((rr - 0.45) * 1.6) * up * 0.75);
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
/** the same, made once (for the moving rig: nothing new every picture) */
const WRISTS = { long: [wrist(true, -1), wrist(true, 1)], short: [wrist(false, -1), wrist(false, 1)] };
const wristOf = (long: boolean, side: number) => WRISTS[long ? 'long' : 'short'][side > 0 ? 1 : 0];
function armGeo(look: NipLook, side: number) {
  const hand = look.hand, long = hand === 'zwickhand';
  return once(`arm|${hand}|${side}`, look, () => {
    const b = new Builder(), s = side, W = wrist(long, side);
    const k = long ? 1 : 0.6;
    const P = [v(0, 0, 0), v(s * 0.3 * k, 0.05, 0.0), v(s * 0.62 * k, -0.02, 0.05), W.clone().add(v(-s * 0.08, 0.01, -0.02)), W];
    b.add(ball(10, 8), at(0, 0, 0, 0, 0, 0, 0.07), body(C.deep, C.skin), GLOSS);
    b.add(tube(P, (t) => 0.05 - t * 0.012 + Math.max(0, t - 0.85) * 0.08, 18, 8), at(0, 0, 0), lit(C.deep, C.skin, C.light), GLOSS);
    // an elbow
    b.add(ball(8, 6), at(P[2].x, P[2].y, P[2].z, 0, 0, 0, 0.052), body(), GLOSS);
    if (long) {
      // the palm (with a dab of light) and the still finger of the pincer (the back one); its claw tip curls inwards
      const palm = v(W.x + s * 0.04, W.y, W.z), pr = v(0.085, 0.07, 0.085);
      b.add(ball(12, 10), at(palm.x, palm.y, palm.z, 0, 0, 0, pr.x, pr.y, pr.z), body(), GLOSS);
      glanzAuf(b, palm, pr, 0.036, LICHT_SEITE, false);
      finger(b, W, s, -1);
      if (BLOODY) { blood(b, v(W.x + s * 0.06, W.y - 0.09, W.z + 0.02), 1); smear(b, v(W.x + s * 0.05, W.y + 0.06, W.z + 0.03), v(0, 1, 0.3), 0.05); }
    } else if (hand) {
      // a workshop hand on the wrist: a knob, then the hand pointing on along the arm
      b.add(ball(10, 8), at(W.x, W.y, W.z, 0, 0, 0, 0.065), body(C.deep, C.skin), GLOSS);
      nipHand(hand, side, framed(b, new THREE.Matrix4().makeTranslation(W.x, W.y, W.z)));
      if (BLOODY) blood(b, v(W.x + s * 0.02, W.y - 0.08, W.z + 0.02), 0.9);
    } else {
      // a round hand
      const palm = v(W.x + s * 0.05, W.y, W.z), pr = v(0.1, 0.09, 0.1);
      b.add(ball(12, 10), at(palm.x, palm.y, palm.z, 0, 0, 0, pr.x, pr.y, pr.z), body(), GLOSS);
      glanzAuf(b, palm, pr, 0.04, LICHT_SEITE, false);
      for (const [dz, dy] of [[0.05, 0.02], [-0.02, 0.05], [0.07, -0.04]]) b.add(ball(8, 6), at(W.x + s * 0.13, W.y + dy, W.z + dz, 0, 0, 0, 0.035), body(C.deep, C.light), GLOSS);
      if (BLOODY) blood(b, v(W.x + s * 0.14, W.y - 0.1, W.z + 0.06), 0.9);
    }
    return b.build();
  }, bloodyHands(look));
}
/** a curved finger of the pincer from the palm at W: `which` −1 = the back (still) one, +1 = the front (snapping) one, mirrored in z */
function finger(b: Builder, W: V3, s: number, which: number) {
  const P = [v(0.05, 0, 0.03), v(0.17, 0.0, 0.13), v(0.3, 0.0, 0.15), v(0.38, 0.0, 0.09)].map((p) => v(W.x + s * p.x, W.y + p.y, W.z + which * p.z));
  b.add(tube(P, (t) => 0.048 - t * 0.02, 12, 6), at(0, 0, 0), lit(C.deep, C.skin, C.light), GLOSS);
  const tip = P[3], dir = v(-s * 0.35, 0, -which * 1).normalize();
  b.add(cone, along(tip.clone().addScaledVector(dir, -0.01), dir, 0.032, 0.075, 0.032), (p) => BLOODY && p.y > 0.35 ? mixCol('#b0141e', '#ff4a52', p.y) : mixCol('#dcb48a', CLAW, p.y + 0.2), 0.8);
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
      b.add(tube([v(0, 0, 0), v(s * 0.01, -0.09, 0.01), v(s * 0.015, -0.17, 0.02)], () => 0.032, 6, 8), at(0, 0, 0), lit(C.dark, C.deep, C.skin), GLOSS);
      b.add(ball(12, 8), at(s * 0.015, -H.y + 0.035, 0.05, 0, 0, 0, 0.055, 0.035, 0.075), body(C.deep, C.light, C.skin), GLOSS);
    } else {
      b.add(tube([v(0, 0, 0), v(s * 0.03, -0.1, 0.0), v(s * 0.05, -0.18, 0.02)], (t) => 0.07 - t * 0.012, 8, 10), at(0, 0, 0), lit(C.dark, C.deep, C.skin), GLOSS);
      b.add(ball(16, 10), at(s * 0.05, -H.y + 0.05, 0.07, 0, 0, 0, 0.11, 0.06, 0.15), body(C.deep, C.light, C.skin), GLOSS);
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
    b.add(new THREE.TorusGeometry(R, 0.024 - i * 0.003, 5, 20, arc), at(0, 0.02, -0.04, -0.35, s > 0 ? 0 : Math.PI, -arc / 2, 1, 1, 1), (p) => mixCol('#8a3ce8', '#d4a2ff', 0.4 + p.y * 0.3), 0.3, 0.45);
  }
  return (waveShape = b.build());
}

// ---------------------------------------------------------------- the moves (Gespräch 11: smooth, springy, the same at any frame rate)
/** the pinch: the arm shoots out in PEAK s (`zuschlag`, gemalt.ts), holds the grip for HOLD s, then springs back with a little overshoot */
const PEAK = 0.075, HOLD = 0.08;
/** the fingers snap shut a little before the arm is fully out: the pinch lands with the arm */
const SNAP_AT = PEAK * 0.7;
/** the striking arm's reach over the time since the blow: 0 → 1 (a hair over), held, then back to 0 with a soft swing below */
function zwick(t: number) {
  if (t < PEAK) return zuschlag(t, PEAK);
  if (t < PEAK + HOLD) return 1 + 0.05 * Math.sin(((t - PEAK) / HOLD) * Math.PI);
  return zuschlag(t - HOLD, PEAK, 12, 6.5);
}
/** the arms at rest (index 0 the left, 1 the right): the right a bit up and forward (the design's raised arm), the left lower and more
 * to the side (clear of the trunk) */
const REST = { yaw: [0.32, 0.62], drop: [0.42, 0.08] };
/** how many numbers of the pose `die` keeps from the moment of death */
const KEPT = 32;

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

  // the motion's own state: blend weights that glide (no jumps between walking, standing, staring), the strike's own clock, and springs
  // for everything soft (Spring steps in small pieces, so it moves the same at any frame rate); nothing is made new per picture
  private walkK = 0;
  private flyK = 0;
  private stareK = 0;
  /** the windup's tension 0..1 (let go softly when a windup breaks off) */
  private pull = 0;
  /** the tension when the blow came, and the time since the blow in s (−1: none; runs on after `struck` has faded) */
  private pull0 = 0;
  private since = -1;
  /** the last hurt value (a jump up is a new hit) and the time since that hit */
  private lastHit = 0;
  private hitT = 9;
  /** a hit's push (leans it back, the arms fly up) and its squash; the head's roll trails the body's rocking */
  private readonly knock = new Spring(0, 170, 15);
  private readonly squash = new Spring(0, 300, 12);
  private readonly headRoll = new Spring(0, 110, 11);
  /** the long arms lag a little behind (floppy), the fingers snap with a clack */
  private readonly armYaw: Spring[] = [];
  private readonly armDrop: Spring[] = [];
  private readonly grip: Spring[] = [];
  /** the pose at the moment of death: dying starts from there */
  private readonly from = new Float32Array(KEPT);
  private fallen = false;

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
      const k = side > 0 ? 1 : 0;
      this.armYaw.push(new Spring(REST.yaw[k], 60, 9));
      this.armDrop.push(new Spring(REST.drop[k], 60, 9));
      this.grip.push(new Spring(0.25, 800, 26));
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
      a.finger.position.copy(wristOf(this.look.claw, a.side));
      a.finger.rotation.set(0, 0, 0);
    }
  }

  /** the snapping finger: the pincer's finger opens to the front (about y), the big pincers' upper jaw opens upwards (about z) */
  private snap(a: Arm, open: number) {
    open = Math.max(-0.3, open);
    if (this.look.hand === 'scheren') a.finger.rotation.set(0, 0, a.side * (open * 0.7 - 0.08));
    else a.finger.rotation.set(0, -a.side * (open * 0.55 - 0.18), 0);
  }

  /** the tip of a hand, in the world (where the blood variant drips): the arm that struck last */
  hand(out: V3) {
    const a = this.arms.find((q) => q.side === this.striker) ?? this.arms[0];
    a.holder.updateWorldMatrix(true, false);
    out.copy(wristOf(this.look.claw, a.side));
    out.x += a.side * 0.2; out.y -= 0.04; out.z += 0.1;
    return out.applyMatrix4(a.holder.matrixWorld);
  }

  /** the middle between the eyes, in the world (for the glow and the rings of the stare) */
  gaze(out: V3) {
    this.head.updateWorldMatrix(true, false);
    return out.copy(GAZE).applyMatrix4(this.head.matrixWorld);
  }

  /** one picture of the living Nippelzwicker */
  animate(s: NipLive) {
    const P = this.pose, dt = s.dt, t = s.time;
    // the blend weights glide: starting, stopping, taking off and the end of a stare never jump
    this.walkK = damp(this.walkK, s.moving && !s.flies ? 1 : 0, 6, dt);
    this.flyK = damp(this.flyK, s.flies ? 1 : 0, 5, dt);
    this.stareK = damp(this.stareK, s.stare, s.stare > this.stareK ? 9 : 4, dt);
    const walk = this.walkK, stare = smooth(0, 1, this.stareK);

    // ---- the blow, on curves over the time of the move: the windup builds the tension (`ausholen`), the blow runs on its own clock
    if (s.wind > 0) {
      if (!this.winding && this.pull < 0.2) this.striker = -this.striker;
      if (this.since > 0.35) this.since = -1;
      this.pull = ausholen(s.wind);
    } else if (s.struck > 0) {
      const tt = (1 - s.struck) * 0.28;
      if (this.since < 0 || tt < this.since - 0.03) { this.pull0 = this.pull; this.pull = 0; }
      this.since = tt;
    } else {
      this.pull = damp(this.pull, 0, 9, dt);
      if (this.since >= 0) { this.since += dt; if (this.since > 0.9) this.since = -1; }
    }
    this.winding = s.wind > 0;
    const st = this.since;
    // the striking arm's reach: −1 pulled back … 1 shot out (from wherever the windup held it, so the start is seamless)
    let reach = -this.pull;
    if (st >= 0) reach += zwick(st) - this.pull0 * Math.max(0, 1 - st / PEAK) ** 2;
    const out = Math.max(0, reach), back = Math.max(0, -reach);
    // the shiver just before it lets go, and the flash of the pinch
    const tremble = s.wind > 0 ? zittern(s.wind) * Math.sin(t * 62 + s.id) : 0;
    const pinch = st >= SNAP_AT ? Math.exp(-(st - SNAP_AT) * 9) : 0;

    // ---- hurt: a push back and a squash on springs, a short twitch; the head stays on its prey
    if (s.hit > this.lastHit + 0.1) { this.knock.kick(19); this.squash.kick(-17); this.hitT = 0; }
    this.lastHit = s.hit;
    this.hitT = Math.min(9, this.hitT + dt);
    const kn = this.knock.step(dt), sq = this.squash.step(dt);
    const twitch = this.hitT < 0.6 ? Math.exp(-this.hitT * 14) * Math.sin(this.hitT * 58) : 0;

    // ---- the limp: a quick short step on the right (its bad foot), a long one on the left; it rocks onto the standing foot and bobs
    const g = s.phase * 1.25, w = g + 0.4 * (1 - Math.cos(g)), sw = Math.sin(w), cw = Math.cos(w);
    const rock = walk * sw * (sw > 0 ? 0.09 : 0.13);
    const bob = walk * Math.abs(sw) ** 1.4 * (sw > 0 ? 0.045 : 0.075);
    const breathe = Math.sin(t * 2.2 + s.id) * 0.018 * (1 - 0.5 * walk);

    // ---- the body: anticipation (leans back and crouches), the lunge (forward, stretched, turned into the blow), the stare's lean
    const lean = 0.06 * walk + 0.17 * out - 0.12 * back + 0.1 * stare - 0.26 * kn;
    const twist = -this.striker * (0.28 * out - 0.12 * back) + walk * sw * 0.06 + tremble * 0.025;
    const roll = rock + twitch * 0.07;
    P.rotation.set(lean, twist, roll);
    P.position.set(walk * sw * 0.02, bob + kn * 0.03, -0.14 * kn + 0.07 * out - 0.03 * back);
    const sy = 1 + breathe - 0.07 * back + 0.05 * out + 0.03 * stare + 0.2 * sq;
    const sxz = 1 - breathe * 0.5 + 0.04 * back - 0.02 * out - 0.1 * sq;
    P.scale.set(s.rise * sxz, s.rise * sy, s.rise * sxz);

    // ---- the head: takes back most of the body's lean and twist, the roll follows a little late (springy); leans into the stare
    this.headRoll.target = -roll * 0.9;
    const hr = this.headRoll.step(dt);
    this.head.rotation.set(-lean * 0.85 + Math.sin(t * 1.3 + s.id) * 0.02 - 0.12 * stare + 0.05 * back, -twist * 0.9, hr + Math.sin(t * 0.9 + s.id) * 0.03);
    this.head.position.set(NIP.neck.x, NIP.neck.y + 0.02 * stare, NIP.neck.z + 0.06 * stare);
    this.head.scale.setScalar(1 + 0.04 * stare);

    // ---- the spirals turn (faster while it focuses), glow up in the stare and flash on the pinch
    this.glow = damp(this.glow, s.stare, 10, dt);
    this.spin += dt * (1.8 + this.glow * 9 + this.pull * 3);
    const ss = NIP.spiral * (1 + 0.12 * this.glow + 0.1 * pinch);
    this.spins.forEach((m, i) => { m.rotation.z = (i ? 1 : -1) * this.spin; m.scale.set(ss, ss, 1); });
    const u = this.eyeMat.uniforms, hyp = this.look.variant === 'hypnose';
    u.uGlow.value = (hyp ? 1.5 : 1.1) + 0.25 * Math.sin(t * 4 + s.id) + this.glow * (hyp ? 5.5 : 4.5) + pinch * 1.6;
    u.uTint.value.set(1, 1, 1);
    if (hyp && this.waves) {
      // the waves breathe out from the head, wider while it stares
      const wv = 1 + 0.05 * Math.sin(t * 5 + s.id) + 0.18 * this.glow;
      this.waves.scale.set(wv, wv, 1);
    }

    // ---- the arms: a soft part on springs (rest, sway, the walk's swing, the stare's reach, flung up by a hit), the blow rides on top
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i], sd = a.side, k = sd > 0 ? 1 : 0, striking = sd === this.striker;
      let ty = REST.yaw[k] + Math.sin(t * 1.7 + s.id + sd) * 0.05 + walk * (sd > 0 ? cw : -cw) * 0.16;
      let td = REST.drop[k] + Math.sin(t * 1.3 + s.id * 0.7 + sd * 2) * 0.03 - walk * 0.04;
      if (stare > 0) {
        // the stare: both arms reach forward, slowly weaving
        ty = lerp(ty, 0.95 + Math.sin(t * 2.2 + sd) * 0.07, stare * 0.65);
        td = lerp(td, -0.08 + Math.sin(t * 2.2 + sd + 1) * 0.05, stare * 0.65);
      }
      // the other arm swings back for balance on the blow and lifts a little in the windup
      if (!striking) { ty = lerp(ty, 0.25, out * 0.6); td = lerp(td, 0.55, out * 0.6) - back * 0.12; }
      ty -= kn * 0.15; td -= kn * 0.35;
      const ys = this.armYaw[i], ds = this.armDrop[i];
      ys.target = ty; ds.target = td;
      let yaw = ys.step(dt), drop = ds.step(dt), stretch = 1;
      if (striking) {
        // pulled back and up (bunched a little), then shot forward and stretched long
        if (back) { yaw = lerp(yaw, -0.18, back); drop = lerp(drop, -0.14, back); stretch = 1 - 0.1 * back; }
        if (out) { yaw = lerp(yaw, 1.5, out); drop = lerp(drop, 0.1, out); stretch = 1 + 0.62 * out; }
        yaw += tremble * 0.05;
      }
      drop += twitch * sd * 0.12;
      a.holder.rotation.set(0, -sd * yaw, -sd * drop);
      a.holder.scale.set(stretch, 1, 1);
      // the fingers (on a stiff spring: they clack): idle they open and close, now and then a quick double snap; wide open in the windup
      // and the shot, shut hard on the pinch; spread in the stare
      const c = (t * 0.27 + s.id * 0.31 + k * 0.5) % 1;
      let open = 0.28 + 0.1 * Math.sin(t * 3.1 + s.id * 2 + sd) - (c < 0.03 || (c > 0.06 && c < 0.09) ? 0.4 : 0);
      if (stare > 0) open = lerp(open, 0.85 + Math.sin(t * 3 + sd) * 0.08, stare);
      if (striking && s.wind > 0) open = 0.2 + 0.8 * this.pull + tremble * 0.08;
      else if (striking && st >= 0 && st < SNAP_AT) open = 1;
      else if (striking && st >= 0 && st < 0.5) open = -0.15;
      this.grip[i].target = open;
      this.snap(a, this.grip[i].step(dt));
    }

    // ---- the tiny feet: each lifts on its step and swings forward; the standing one stays down while the body bobs; flying they dangle
    for (const f of this.feet) {
      const right = f.side > 0, up = right ? Math.max(0, sw) : Math.max(0, -sw);
      const lift = walk * up * (right ? 0.045 : 0.06), stride = walk * (right ? -cw * 0.03 : cw * 0.045);
      f.holder.position.set(f.side * NIP.hip.x, NIP.hip.y + lift - bob * 0.7, NIP.hip.z + stride);
      f.holder.rotation.set(this.flyK * (0.5 + 0.12 * Math.sin(t * 5 + f.side)) - walk * up * 0.4, 0, this.flyK * f.side * 0.2);
    }
  }

  /** what `die` starts from: the pose of the moment it died */
  private keep() {
    const F = this.from, P = this.pose, H = this.head;
    F[0] = P.rotation.x; F[1] = P.rotation.y; F[2] = P.rotation.z;
    F[3] = P.position.x; F[4] = P.position.y; F[5] = P.position.z;
    F[6] = P.scale.x; F[7] = P.scale.y; F[8] = P.scale.z;
    F[9] = H.rotation.x; F[10] = H.rotation.y; F[11] = H.rotation.z;
    F[12] = H.position.y; F[13] = H.position.z; F[14] = H.scale.x;
    // the arms as yaw and drop (unsigned, as `animate` sets them)
    this.arms.forEach((a, i) => { F[15 + i * 3] = -a.side * a.holder.rotation.y; F[16 + i * 3] = -a.side * a.holder.rotation.z; F[17 + i * 3] = a.holder.scale.x; });
    this.feet.forEach((f, i) => { F[21 + i * 4] = f.holder.position.y; F[22 + i * 4] = f.holder.position.z; F[23 + i * 4] = f.holder.rotation.x; F[24 + i * 4] = f.holder.rotation.z; });
  }

  /** dying: it stiffens for a moment, the tiny legs give way, it tips forward ever faster, lands with a soft bounce and lies limp (the
   * arms flop down a little after the body), the eyes go out, then it sinks away. Starts from the pose it died in. `t` in seconds;
   * false when it is gone. */
  die(t: number, dt: number) {
    const P = this.pose, F = this.from;
    if (!this.fallen) { this.fallen = true; this.keep(); }
    const e = smooth(0, 0.2, t), L = (i: number, x: number) => lerp(F[i], x, e);
    const jolt = Math.sin(clamp(t / 0.16) * Math.PI);
    const f = clamp((t - 0.08) / 0.5), fall = f * f;
    const land = t - 0.58, bounce = land > 0 ? Math.exp(-land * 7) * Math.sin(land * 16) : 0;
    const sink = smooth(1.25, 1.7, t), k = 1 - 0.6 * sink;
    P.rotation.set(L(0, 1.28 * fall - 0.1 * bounce), L(1, 0), L(2, 0.22 * smooth(0.1, 0.7, t) + Math.sin(t * 9) * 0.04 * (1 - smooth(0, 0.5, t))));
    P.position.set(L(3, 0), L(4, -0.12 * fall - 0.5 * sink + 0.03 * jolt), L(5, 0.26 * fall));
    P.scale.set(L(6, k * (1 + 0.12 * fall + 0.1 * bounce)), L(7, k * (1 - 0.28 * fall + 0.04 * jolt - 0.12 * bounce)), L(8, k * (1 + 0.05 * fall)));
    // the head lolls, nodding once more a moment after the landing
    const hl = land - 0.06, hb = hl > 0 ? Math.exp(-hl * 6) * Math.sin(hl * 14) : 0;
    this.head.rotation.set(L(9, -0.55 * fall + 0.14 * hb), L(10, 0), L(11, 0.25 * smooth(0.15, 0.8, t)));
    this.head.position.set(NIP.neck.x, L(12, NIP.neck.y), L(13, NIP.neck.z));
    this.head.scale.setScalar(L(14, 1));
    // the arms flinch up, then flop to the ground behind the body and bounce once; the fingers fall open
    const af = smooth(0.15, 0.64, t), al = t - 0.64, ab = al > 0 ? Math.exp(-al * 8) * Math.sin(al * 18) : 0;
    this.arms.forEach((a, i) => {
      const j = a.side > 0 ? 1 : 0;
      a.holder.rotation.set(0, -a.side * L(15 + i * 3, lerp(REST.yaw[j], 0.5, af)), -a.side * L(16 + i * 3, lerp(REST.drop[j], -0.3, af) - 0.2 * jolt + 0.15 * ab));
      a.holder.scale.set(L(17 + i * 3, 1), 1, 1);
      this.grip[i].target = 0.45;
      this.snap(a, this.grip[i].step(dt));
    });
    this.feet.forEach((ft, i) => {
      ft.holder.position.set(ft.side * NIP.hip.x, L(21 + i * 4, NIP.hip.y), L(22 + i * 4, NIP.hip.z));
      ft.holder.rotation.set(L(23 + i * 4, -1.1 * fall), 0, L(24 + i * 4, ft.side * 0.3 * fall));
    });
    // the eyes go out: the spirals slow down, shrink a little and fade to a dull ember
    this.glow = damp(this.glow, 0, 8, dt);
    const off = smooth(0.1, 0.6, t), u = this.eyeMat.uniforms;
    this.spin += dt * 1.8 * (1 - off);
    const ss = NIP.spiral * (1 - 0.15 * off);
    this.spins.forEach((m, i) => { m.rotation.z = (i ? 1 : -1) * this.spin; m.scale.set(ss, ss, 1); });
    u.uGlow.value = 1.1 * (1 - off) + 0.8 * jolt;
    u.uTint.value.set(1 - off * 0.72, 1 - off * 0.78, 1 - off * 0.8);
    return t < 1.7;
  }
}
