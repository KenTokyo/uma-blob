/** Six kinds of prey, each with its own body and way of moving. What they wear is what the blob can steal.
 * The Nippelzwicker has its own body and moves in nippel.ts; this class drives it like the beetles (life, size, flight, death). */
import * as THREE from 'three';
import { clamp, damp, easeBack, easeOut, TAU } from '../core/math.ts';
import { at, along, ball, Builder, cap, cone, mixCol, torus, tube } from '../gfx/builder.ts';
import { litMaterial, outlineMaterial, type Lit } from '../gfx/materials.ts';
import { groundHeight } from '../game/layout.ts';
import { BASE_SPECIES, type Species } from '../game/data.ts';
import { farbeFor, hasFarben } from '../game/aliens.ts';
import type { Enemy } from '../game/sim.ts';
import { makeClaw, makeWing, type Claw, type Wing } from './parts.ts';
import { addFirst, addFixed, anchorsOf, bodyKey, dressOf, miniFoot, mountMovers, NONE, pad, rigOf, skin, streaks, tick, tone, unmount, type Anchors, type Dress, type FootStyle, type Mover } from './modparts.ts';
import { NIP, nipLook, NipRig } from './nippel.ts';
import { HYPNO } from '../game/sim.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const line = outlineMaterial(0.03, '#26082e');
const ghostLine = outlineMaterial(0.035, '#e9ffff');
/** the pale outline of the glass body */
const glassLine = outlineMaterial(0.032, '#c8f6ff');

interface Kit { body: THREE.BufferGeometry; legs?: [THREE.BufferGeometry, THREE.BufferGeometry] }
/** the bodies (with every part that sits still built in) and the legs, one geometry per look, shared by all beetles that wear it */
const bodies = new Map<string, THREE.BufferGeometry>();
const legSets = new Map<string, [THREE.BufferGeometry, THREE.BufferGeometry]>();
/** colour and tip colour of the legs of the species that have legs (the width is the rig's `legW` in modparts.ts) */
const LEG_LOOK: Partial<Record<Species, [string, string]>> = { zwick: ['#7a5320', '#24140a'], panzer: ['#7cc25a', '#1e4a34'], spucker: ['#7aa822', '#2a400a'] };

function eyes(b: Builder, x: number, y: number, z: number, r: number, white = '#fff7ee') {
  for (const s of [-1, 1]) {
    b.add(ball(16, 12), at(s * x, y, z, 0, 0, 0, r), white, 0.9, 0.2);
    b.add(ball(12, 10), at(s * x * 0.97, y + r * 0.05, z + r * 0.72, 0, 0, 0, r * 0.55, r * 0.65, r * 0.4), '#200a2c', 1);
    b.add(ball(8, 6), at(s * x * 0.9, y + r * 0.35, z + r * 1.02, 0, 0, 0, r * 0.18), '#ffffff', 1, 1);
    // an angry brow
    b.add(ball(10, 6), at(s * x * 1.02, y + r * 0.95, z + r * 0.35, 0.25, 0, s * 0.38, r * 1.1, r * 0.3, r * 0.6), '#40102f', 0.5);
  }
}

/** three legs on one side; `style` is the workshop's feet change: suction pads at the tips, slim striped legs with speed fins, or
 * tiny stubby legs with round little feet (Mini-Füße, they take the place of the long legs) */
function legs(side: number, width: number, colour: string, tip: string, style: FootStyle = 'plain', sp: Species = 'zwick') {
  const b = new Builder();
  const tn = style === 'pads' ? tone(sp, 'saugfuesse') : style === 'slim' ? tone(sp, 'flink') : style === 'mini' ? tone(sp, 'minifuesse') : null;
  for (let i = 0; i < 3; i++) {
    const z = 0.26 - i * 0.27;
    const knee = v(side * (width + 0.2), 0.3, z * 1.35), foot = v(side * (width + 0.28), 0.015, z * 1.7);
    if (tn && style === 'mini') {
      miniFoot(b, v(side * width * 0.78, 0.2, z * 1.1), v(side * (width + 0.12), 0.0, z * 1.3), 1, side, tn);
    } else if (tn && style === 'slim') {
      const hip = v(side * width * 0.6, 0.24, z);
      b.add(tube([hip, knee, foot], (t) => 0.046 - t * 0.022, 16, 7), at(0, 0, 0), (p) => mixCol(tn.base, '#eef4ff', Math.floor(p.y * 22) % 2), 0.7);
      b.add(ball(8, 6), at(knee.x, knee.y, knee.z, 0, 0, 0, 0.052), tn.base, 0.7);
      streaks(b, foot, 1, side, tn);
    } else {
      b.add(tube([v(side * width * 0.6, 0.24, z), knee, foot], (t) => 0.07 - t * 0.03, 10, 7), at(0, 0, 0), (p) => mixCol(tip, colour, p.y * 4), 0.6);
      b.add(ball(8, 6), at(knee.x, knee.y, knee.z, 0, 0, 0, 0.066), colour, 0.7);
    }
    if (tn && style === 'pads') pad(b, v(foot.x, 0, foot.z), 0.12, tn);
  }
  return b.build();
}

function legKit(sp: Species, style: FootStyle) {
  const w = rigOf(sp).legW, look = LEG_LOOK[sp];
  if (w === null || !look) return undefined;
  const key = `${sp}|${style}`;
  let l = legSets.get(key);
  if (!l) { l = [legs(-1, w, look[0], look[1], style, sp), legs(1, w, look[0], look[1], style, sp)]; legSets.set(key, l); }
  return l;
}

/** the body of a species with every workshop part that sits still built in (see modparts.ts); the eyes give way to stalk eyes */
function bodyKit(sp: Species, d: Dress): THREE.BufferGeometry {
  const key = `${sp}|${bodyKey(sp, d)}`;
  let g = bodies.get(key);
  if (g) return g;
  const b = new Builder();
  addFirst(sp, d, b);
  const look = (x: number, y: number, z: number, r: number) => { if (d.ownEyes) eyes(b, x, y, z, r); };
  if (sp === 'zwick') {
    b.add(ball(32, 22), at(0, 0.45, -0.06, 0, 0, 0, 0.56, 0.36, 0.5), (p) => mixCol('#33200f', '#9a6c24', p.y * 0.8 + 0.35), 0.5);
    b.add(cap(1.25, 30, 9), at(0, 0.46, -0.1, -0.12, 0, 0, 0.6, 0.42, 0.54), (p) => mixCol(Math.abs(p.x) < 0.035 ? '#1c1006' : '#6c4716', '#d8a93e', p.y * 2.4 - 1.5), 0.62);
    for (const [x, z, r] of [[-0.28, -0.12, 0.11], [0.3, -0.28, 0.09], [0.22, 0.08, 0.07], [-0.2, -0.36, 0.06]]) b.add(ball(10, 8), at(x, 0.8 - x * x * 0.5, z - 0.02, 0, 0, 0, r, r * 0.4, r), '#241404', 0.6);
    b.add(ball(20, 14), at(0, 0.36, 0.38, 0, 0, 0, 0.32, 0.24, 0.24), '#c4924a', 0.4);
    if (!d.stalkEyes) for (const s of [-1, 1]) b.add(tube([v(s * 0.13, 0.52, 0.42), v(s * 0.18, 0.72, 0.52)], () => 0.045, 4, 7), at(0, 0, 0), '#9a6c24', 0.45);
    look(0.18, 0.76, 0.52, 0.115);
  } else if (sp === 'falter') {
    b.add(ball(24, 16), at(0, 0.42, 0.1, 0, 0, 0, 0.3, 0.3, 0.34), (p) => mixCol('#8a2b8e', '#ff7cc4', p.y * 0.7 + 0.4), 0.6);
    for (let i = 0; i < 4; i++) {
      const s = 0.26 - i * 0.045;
      b.add(ball(18, 12), at(0, 0.38 - i * 0.04, -0.2 - i * 0.19, 0, 0, 0, s, s * 0.9, s * 0.8), (p) => mixCol(i % 2 ? '#ffcf6a' : '#7a2688', i % 2 ? '#fff0b0' : '#d45ab4', p.y * 0.5 + 0.5), 0.55);
    }
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, h = 1 - i / 26 * 1.6;
      const r = Math.sqrt(Math.max(0, 1 - h * h));
      b.add(cone, along(v(Math.cos(a) * r * 0.26, 0.42 + h * 0.26, 0.1 + Math.sin(a) * r * 0.28), v(Math.cos(a) * r, h, Math.sin(a) * r), 0.045, 0.12, 0.045), '#ffd3ec', 0.3);
    }
    look(0.15, 0.55, 0.36, 0.11);
    for (const s of [-1, 1]) {
      b.add(tube([v(s * 0.1, 0.66, 0.2), v(s * 0.2, 0.98, 0.32), v(s * 0.36, 1.06, 0.5)], (t) => 0.025 - t * 0.012, 12, 6), at(0, 0, 0), '#7a2688', 0.5);
      b.add(ball(10, 8), at(s * 0.36, 1.06, 0.5, 0, 0, 0, 0.065), '#ffd86a', 0.9, 0.7);
    }
    b.add(tube([v(0, 0.34, -0.82), v(0, 0.36, -0.98), v(0, 0.42, -1.1)], (t) => 0.06 * (1 - t) + 0.004, 8, 7), at(0, 0, 0), '#ffe27a', 0.9, 0.4);
  } else if (sp === 'panzer') {
    b.add(ball(30, 18), at(0, 0.4, 0, 0, 0, 0, 0.74, 0.3, 0.76), (p) => mixCol('#1c5b52', '#c8e6a0', -p.y * 0.8 + 0.2), 0.5);
    b.add(cap(1.42, 36, 12), at(0, 0.38, -0.06, -0.08, 0, 0, 0.8, 0.66, 0.82), (p) => mixCol('#12524f', '#35b99a', p.y * 1.4 - 0.2), 0.8);
    const plates: [number, number][] = [[0, 0], [0.62, 0], [0.62, 1.05], [0.62, 2.09], [0.62, 3.14], [0.62, 4.19], [0.62, 5.24]];
    for (const [th, ph] of plates) {
      const d = v(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      const p = v(d.x * 0.76, 0.38 + d.y * 0.63, -0.06 + d.z * 0.78);
      b.add(cap(1.2, 6, 4), along(p.clone().addScaledVector(d, -0.07), d, 0.21, 0.14, 0.21), (q) => mixCol('#4fd0a8', '#d6ffb8', q.y * 2 - 1), 0.95);
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      b.add(ball(10, 8), at(Math.cos(a) * 0.79, 0.43, Math.sin(a) * 0.8 - 0.05, 0, 0, 0, 0.09, 0.07, 0.09), i % 2 ? '#ffd97a' : '#0e4642', 0.8, i % 2 ? 0.15 : 0);
    }
    b.add(ball(20, 14), at(0, 0.36, 0.76, 0, 0, 0, 0.27, 0.23, 0.25), '#a8d86a', 0.5);
    look(0.13, 0.48, 0.94, 0.095);
    b.add(cone, at(0, 0.54, 0.86, 0.75, 0, 0, 0.09, 0.34, 0.09), (p) => mixCol('#5a8a3a', '#fff4c8', p.y), 0.9);
  } else if (sp === 'spucker') {
    b.add(ball(26, 18), at(0, 0.36, 0.08, 0, 0, 0, 0.4, 0.28, 0.46), (p) => mixCol('#3c6a14', '#9ad02a', p.y * 0.8 + 0.4), 0.55);
    b.add(ball(32, 22), at(0, 0.66, -0.28, -0.3, 0, 0, 0.44, 0.42, 0.46), (p) => mixCol('#7fb80e', '#efff6a', p.y * 0.7 + 0.35), 0.98, (p) => 0.18 + Math.max(0, p.y) * 0.34);
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, h = 0.9 - i * 0.1, r = Math.sqrt(1 - h * h);
      b.add(ball(9, 7), at(Math.cos(a) * r * 0.42, 0.66 + h * 0.41, -0.28 + Math.sin(a) * r * 0.44, 0, 0, 0, 0.05 + (i % 3) * 0.018), '#fbffc0', 0.9, 0.8);
    }
    b.add(ball(18, 14), at(0, 0.45, 0.44, 0, 0, 0, 0.25, 0.22, 0.22), '#86c423', 0.5);
    b.add(tube([v(0, 0.4, 0.6), v(0, 0.42, 0.8), v(0, 0.5, 0.94)], (t) => 0.1 - t * 0.02, 8, 10), at(0, 0, 0), '#5a8c12', 0.6);
    b.add(torus, at(0, 0.5, 0.95, -0.4, 0, 0, 0.095), '#ffb12e', 0.8, 0.5);
    look(0.17, 0.66, 0.52, 0.1);
  } else {
    for (let i = 0; i < 4; i++) {
      const s = 0.34 - i * 0.055;
      b.add(ball(22, 16), at(0, 0.34 - i * 0.035, 0.14 - i * 0.29, 0, 0, 0, s, s * 0.95, s * 0.86), (p) => mixCol('#2a8fd0', '#d8fbff', p.y * 0.6 + 0.42), 0.95, 0.22);
      b.add(torus, at(0, 0.34 - i * 0.035, 0.14 - i * 0.29 - s * 0.42, 0, 0, 0, s * 0.86, s * 0.82, 0.1), '#6fffd0', 0.8, 0.85);
    }
    b.add(ball(24, 18), at(0, 0.52, 0.36, 0, 0, 0, 0.3), (p) => mixCol('#4ab4e8', '#effdff', p.y * 0.6 + 0.45), 0.95, 0.2);
    look(0.13, 0.57, 0.62, 0.095);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      b.add(ball(14, 8), at(Math.cos(a) * 0.28, 0.54 + Math.sin(a) * 0.28, 0.24, 0.2, 0, a, 0.2, 0.075, 0.05), (p) => mixCol('#ff9ad0', '#fff0fa', p.x), 0.7, 0.45);
    }
    b.add(ball(10, 8), at(0, 0.9, 0.34, 0, 0, 0, 0.09, 0.03, 0.03), '#5dff9a', 0.8, 1);
    b.add(ball(10, 8), at(0, 0.9, 0.34, 0, 0, 0, 0.03, 0.09, 0.03), '#5dff9a', 0.8, 1);
  }
  addFixed(sp, d, b);
  g = b.build();
  bodies.set(key, g);
  return g;
}

const kit = (sp: Species, d: Dress = NONE): Kit => ({ body: bodyKit(sp, d), legs: legKit(sp, d.foot) });

/** a little helper born from "Teilen" keeps the seam of its parent, nothing else */
const MINI = dressOf(['teilen'], true);
/** what an enemy wears: its workshop changes; ghosts stay plain, helpers have none of their own (a little Nippelzwicker still has
 * its factory traits: they are its body) */
const NIP_OWN = BASE_SPECIES.nippel.mods ?? [];
const NIP_MINI = { teilen: dressOf([...NIP_OWN, 'teilen'], true), ruft: dressOf(NIP_OWN, true) };
/** the Nippelzwicker's variant and colour (step 3), as one key: a change of either swaps its shapes */
const styleOf = (e: Enemy) => (e.sp === 'nippel' && !e.dummy ? { variant: e.variant ?? null, farbe: farbeFor(hasFarben(e.sp) ? e.def.farbe : undefined) } : { variant: null, farbe: 'pilz' as const });
const styleKey = (e: Enemy) => { const s = styleOf(e); return `${s.variant ?? ''}|${s.farbe}`; };
const wear = (e: Enemy): Dress => (e.dummy ? NONE : e.mini ? (e.sp === 'nippel' ? NIP_MINI[e.via === 'teilen' ? 'teilen' : 'ruft'] : e.via === 'teilen' ? MINI : NONE) : dressOf(e.def.mods));

export class Beetle {
  readonly group = new THREE.Group();
  readonly turn = new THREE.Group();
  private pose = new THREE.Group();
  readonly mat: Lit;
  private bodyMesh: THREE.Mesh;
  private legs: THREE.Object3D[] = [];
  private claws: Claw[] = [];
  /** the workshop's moving parts, what the beetle wears now (key and list it came from), where effects start, the outline in use */
  private movers: Mover[] = [];
  private dress: Dress = NONE;
  private look = '';
  private modsRef: readonly string[] | undefined;
  private style = '';
  private anchors: Anchors | null = null;
  private edge: THREE.Material = line;
  private glass = false;
  /** 1 right after the call for help, then fades */
  private callK = 0;
  private wings: Wing[] = [];
  /** the Nippelzwicker's own body and motion (nippel.ts); null for the beetles */
  private nip: NipRig | null = null;
  private phase = Math.random() * 6;
  private hitK = 0;
  private flash = 0;
  /** 0..1: glows red while the workshop's "Wut" is on */
  private rageK = 0;
  private dentY = 0;
  private born = 0;
  private dying = -1;
  private knock = v(0, 0, 0);
  y = 0;
  readonly sp: Species;
  readonly dummy: boolean;
  /** height of the health label above the ground; follows the size */
  head: number;
  /** body size from the level; the workshop's "Größe" (enemy radius against the factory radius) multiplies it */
  private readonly size: number;
  private readonly headBase: number;

  constructor(e: Enemy) {
    this.sp = e.sp; this.dummy = e.dummy;
    this.mat = litMaterial({ transparent: e.dummy });
    this.mat.uniforms.uSway.value = 0;
    if (e.dummy) { this.mat.uniforms.uTint.value.set(0.5, 0.95, 1.15); this.mat.uniforms.uAlpha.value = 0.58; }
    const d = wear(e);
    this.dress = d; this.look = d.key; this.modsRef = e.def.mods; this.style = styleKey(e);
    this.edge = e.dummy ? ghostLine : d.glass ? glassLine : line;
    if (e.sp === 'nippel') {
      // its own body: its traits show as its own shapes, the workshop's other parts are built into it (nippel.ts, modparts.ts);
      // its variant and colour paint it (and give the elite its crown, the blood one its drops, the hypnotic one its waves)
      const st = styleOf(e);
      this.nip = new NipRig(this.pose, this.mat, this.edge, nipLook(d, st.variant, st.farbe));
      this.bodyMesh = this.nip.torso;
    } else {
      const k = kit(e.sp, d);
      // the little ones of a split carry the seam: build their shape now, not in the middle of the fight
      if (d.has('teilen') && !d.mini) kit(e.sp, MINI);
      this.bodyMesh = skin(k.body, this.mat, this.edge);
      this.bodyMesh.layers.enable(1);
      this.pose.add(this.bodyMesh);
      if (k.legs) for (const g of k.legs) { const m = skin(g, this.mat, this.edge); this.legs.push(m); this.pose.add(m); }
    }
    if (e.sp === 'zwick') {
      this.claws = [-1, 1].map((s) => {
        const c = makeClaw(this.mat, s, '#3a2408', '#b07c1c', '#ffe08a');
        c.root.position.set(s * 0.4, 0.36, 0.28); c.root.scale.setScalar(0.88);
        c.root.visible = !d.hands;
        this.pose.add(c.root);
        return c;
      });
    }
    if (e.sp === 'falter' || e.def.flies) this.addWings(e.sp);
    this.turn.add(this.pose);
    this.group.add(this.turn);
    this.size = 1.04 + (e.level - 1) * 0.07;
    this.headBase = e.sp === 'nippel' ? NIP.top : e.sp === 'panzer' ? 1.45 : e.sp === 'falter' ? 1.9 : 1.35;
    const grow = e.r / BASE_SPECIES[e.sp].r * this.stately(e);
    this.turn.scale.setScalar(this.size * grow);
    this.head = this.headBase * this.size * grow;
    this.group.position.set(e.x, groundHeight(e.x, e.z), e.z);
    this.setGlass(d.glass);
    this.movers = this.mount(d);
    this.anchors = anchorsOf(e.sp, d);
  }

  /** the elite stands a little taller (only the picture; its place in the fight is the same) */
  private stately(e: Enemy) { return e.sp === 'nippel' && e.variant === 'elite' && !e.dummy ? 1.08 : 1; }

  /** where blood drips (Blutzwicker, the blood variant): the Nippelzwicker's striking hand, a beetle's pincer tip; false if it has none */
  blood(out: THREE.Vector3) {
    if (this.nip) { this.nip.hand(out); return true; }
    return this.anchor('blood', out);
  }

  /** the workshop's moving parts; on the Nippelzwicker the head's parts go into its turning head */
  private mount(d: Dress) {
    return mountMovers(this.sp, d, this.mat, this.edge, this.pose, this.nip ? { into: this.nip.head, at: NIP.neck } : undefined);
  }

  /** the workshop changed what this species wears: swap the shared geometry, the moving parts and the glass */
  private refit(e: Enemy) {
    const d = wear(e), style = styleKey(e);
    if (d.key === this.look && style === this.style) return;
    this.look = d.key; this.dress = d; this.style = style;
    if (this.nip) {
      const st = styleOf(e);
      this.nip.refit(nipLook(d, st.variant, st.farbe));
      this.setGlass(d.glass);
      unmount(this.movers, this.pose);
      this.movers = this.mount(d);
      this.anchors = anchorsOf(this.sp, d);
      this.mat.uniforms.uGlow.value = 1;
      return;
    }
    const k = kit(this.sp, d);
    if (d.has('teilen') && !d.mini) kit(this.sp, MINI);
    const put = (m: THREE.Object3D, g: THREE.BufferGeometry) => { (m as THREE.Mesh).geometry = g; (m.children[0] as THREE.Mesh).geometry = g; };
    put(this.bodyMesh, k.body);
    if (k.legs) this.legs.forEach((m, i) => put(m, k.legs![i]));
    for (const c of this.claws) c.root.visible = !d.hands;
    this.setGlass(d.glass);
    unmount(this.movers, this.pose);
    this.movers = mountMovers(this.sp, d, this.mat, this.edge, this.pose);
    this.anchors = anchorsOf(this.sp, d);
    this.mat.uniforms.uGlow.value = 1;
  }

  /** the glass body: see-through, tinted, with a pale outline (the ghosts of the encore keep their own look) */
  private setGlass(on: boolean) {
    if (this.dummy || this.glass === on) return;
    this.glass = on;
    this.mat.transparent = on;
    this.mat.needsUpdate = true;
    if (!on) { this.mat.uniforms.uAlpha.value = 1; this.mat.uniforms.uTint.value.set(1, 1, 1); }
    this.edge = on ? glassLine : line;
    this.pose.traverse((o) => { if (o.userData.edge) (o as THREE.Mesh).material = this.edge; });
  }

  /** the pulsing glow of the body, the flicker of the bomb, the shimmer of the glass */
  private shimmer(time: number, id: number, d: Dress) {
    const u = this.mat.uniforms;
    if (d.has('leucht') || d.has('explosion')) {
      const pulse = d.has('leucht') ? 1.3 + 1.1 * Math.sin(time * 3.1 + id) : 1;
      const flick = d.has('explosion') ? 1 + 1.3 * (0.5 + 0.5 * Math.sin(time * 23 + id) * Math.sin(time * 9.7 + id)) : 1;
      u.uGlow.value = Math.max(pulse, flick);
    }
    if (d.glass) { u.uAlpha.value = 0.74 + 0.06 * Math.sin(time * 2.6 + id); u.uTint.value.set(0.88 + 0.1 * Math.sin(time * 1.9 + id), 1.02, 1.12); }
  }

  /** between the eyes, in the world: where a stare starts (the Nippelzwicker's spirals; a beetle's face) */
  gaze(out: THREE.Vector3) {
    if (this.nip) return this.nip.gaze(out);
    const h = rigOf(this.sp).head;
    this.pose.updateWorldMatrix(true, false);
    return out.set(h.c.x, h.c.y + h.r.y * 0.3, h.c.z + h.r.z).applyMatrix4(this.pose.matrixWorld);
  }

  /** a place on the beetle in the world (the tip of a stinger, the mouth of the call horn, the end of the fuse, the top of the head); false if it has none */
  anchor(name: keyof Anchors, out: THREE.Vector3) {
    const p = this.anchors?.[name];
    if (!p) return false;
    this.pose.updateWorldMatrix(true, false);
    out.copy(p).applyMatrix4(this.pose.matrixWorld);
    return true;
  }

  /** the beetle calls for help (Ruft Hilfe): the horn flares for a moment */
  call() { this.callK = 1; }

  /** four wings; the falter has its own, any other species that the workshop lets fly gets lighter ones in its colour */
  private addWings(sp: Species) {
    const own = sp === 'falter';
    const c = BASE_SPECIES[sp].colour;
    const [bx, by] = sp === 'nippel' ? [0.16, 0.92] : sp === 'panzer' ? [0.34, 1.0] : sp === 'zwick' ? [0.22, 0.8] : sp === 'spucker' ? [0.2, 0.82] : sp === 'heiler' ? [0.14, 0.8] : [0.14, 0.55];
    this.wings = own
      ? [makeWing(-1, false, '#ffe6a8', '#ff5aa8', '#5ae8ff'), makeWing(1, false, '#ffe6a8', '#ff5aa8', '#5ae8ff'), makeWing(-1, true, '#ffd0f0', '#9a4ae0', '#ffb03a'), makeWing(1, true, '#ffd0f0', '#9a4ae0', '#ffb03a')]
      : [makeWing(-1, false, '#f4ffff', c, '#ffffff'), makeWing(1, false, '#f4ffff', c, '#ffffff'), makeWing(-1, true, '#e8ffff', c, '#ffffff'), makeWing(1, true, '#e8ffff', c, '#ffffff')];
    const k = own ? 1 : 0.9;
    this.wings.forEach((w, i) => { w.pivot.position.set((i % 2 ? 1 : -1) * bx, by, i > 1 ? -0.16 : 0.02); w.pivot.scale.setScalar((i > 1 ? 0.72 : 0.84) * k); this.pose.add(w.pivot); });
  }

  private flap(time: number, id: number, wind: number, glow: number) {
    this.wings.forEach((w, i) => {
      const side = i % 2 ? 1 : -1;
      const flap = Math.sin(time * (wind ? 30 : 16) + id - (i > 1 ? 0.6 : 0));
      w.pivot.rotation.set(0, side * (0.1 - flap * 0.7), side * flap * 0.3);
      w.mat.uniforms.uFlashK.value = glow;
    });
  }

  hurt(dx: number, dz: number, crit: boolean) {
    this.hitK = 1; this.flash = crit ? 0.65 : 0.42;
    this.knock.set(dx, 0, dz);
    this.dentY = crit ? 1.4 : 1;
  }

  die(dx: number, dz: number) { this.dying = 0; this.flash = 0.7; this.knock.set(dx, 0, dz); }

  /** returns false once the body has burst and can go */
  update(dt: number, e: Enemy | null, time: number) {
    this.born += dt;
    this.flash = damp(this.flash, 0, 11, dt);
    this.hitK = damp(this.hitK, 0, 8, dt);
    this.dentY = damp(this.dentY, 0, 6, dt);
    this.callK = damp(this.callK, 0, 3.2, dt);
    this.rageK = damp(this.rageK, e?.rage ? 1 : 0, 6, dt);
    const glow = Math.max(this.flash, this.rageK * (0.34 + Math.sin(time * 9) * 0.1));
    this.mat.uniforms.uFlash.value.set(1, (this.dying >= 0 ? 0.85 : 0.97) * (1 - this.rageK * 0.72), (this.dying >= 0 ? 0.7 : 0.94) * (1 - this.rageK * 0.78), glow);
    if (this.dying >= 0) {
      this.dying += dt;
      if (this.nip) {
        // it does not burst: it goes limp and sags, the eyes go out (nippel.ts)
        const slide = Math.exp(-this.dying * 4);
        this.group.position.x += this.knock.x * dt * 2 * slide;
        this.group.position.z += this.knock.z * dt * 2 * slide;
        return this.nip.die(this.dying, dt);
      }
      const k = this.dying / 0.2;
      this.group.position.x += this.knock.x * dt * 5;
      this.group.position.z += this.knock.z * dt * 5;
      this.group.position.y += dt * 3 * (1 - k);
      const s = 1 + easeOut(k) * 0.45;
      this.pose.scale.set(s, s * (1 - k * 0.35), s);
      return k < 1;
    }
    if (!e) return false;
    if (e.def.mods !== this.modsRef || (this.nip && styleKey(e) !== this.style)) { this.modsRef = e.def.mods; this.refit(e); }
    // the workshop can let any species fly (or ground the falter): wings, hover height and size follow the live values
    const flies = !!e.def.flies, floats = this.sp === 'heiler' && !flies;
    if (flies && !this.wings.length) this.addWings(this.sp);
    for (const w of this.wings) w.pivot.visible = flies;
    const grow = e.r / BASE_SPECIES[this.sp].r * this.stately(e);
    this.turn.scale.setScalar(this.size * grow);
    this.head = this.headBase * this.size * grow;
    this.phase += dt * (3 + e.speedNow * 4.2);
    const moving = e.speedNow > 0.1;
    this.y = groundHeight(e.x, e.z) + (flies ? 0.55 + Math.sin(time * 4 + e.id) * 0.14 : floats ? 0.2 + Math.sin(time * 2.6 + e.id) * 0.12 : 0);
    const rise = this.born < 0.7 ? easeBack(this.born / 0.7) : 1;
    this.group.position.set(e.x, this.y - (1 - rise) * 0.9, e.z);
    this.turn.rotation.y = e.yaw;
    let sy = 1 + Math.sin(time * 3 + e.id) * 0.03, pz = 0, rx = 0, ry = 0;
    const wind = e.state === 'windup' ? clamp(e.t / 0.5) : 0;
    const struck = e.state === 'recover' ? clamp(1 - e.t / 0.28) : 0;
    const stare = e.stare > 0 ? clamp(1 - e.stare / HYPNO.warn) : 0;
    const live = { dt, time, id: e.id, phase: this.phase, moving, wind, struck, call: this.callK, flies, flash: glow, stare };
    if (this.nip) {
      this.nip.animate({ dt, time, id: e.id, phase: this.phase, moving, flies, wind, struck, hit: this.hitK, stare, rise: clamp(rise, 0, 1.2) });
      this.flap(time, e.id, wind, glow);
      if (this.dress.ids.length) this.shimmer(time, e.id, this.dress);
      if (this.movers.length) tick(this.movers, this.sp, live);
      return true;
    }
    if (wind) { sy -= 0.16 * wind; pz = -0.2 * wind; rx = -0.22 * wind; ry = Math.sin(time * 55) * 0.04 * wind; }
    if (struck) { pz = 0.38 * struck; sy += 0.12 * struck; rx = 0.24 * struck; }
    if (moving && !flies && !floats) { sy += Math.abs(Math.sin(this.phase)) * 0.07; ry += Math.sin(this.phase) * 0.09; }
    sy -= this.dentY * 0.3 * Math.cos(this.hitK * 7);
    const s = clamp(rise, 0, 1.2);
    this.pose.scale.set(s * (1 + (1 - sy) * 0.6), s * sy, s * (1 + (1 - sy) * 0.6));
    this.pose.position.set(0, Math.sin(this.hitK * Math.PI) * 0.22 * this.dentY, pz - this.hitK * 0.18);
    this.pose.rotation.set(rx - this.hitK * 0.32, ry, floats ? Math.sin(time * 2 + e.id) * 0.1 : 0);
    this.legs.forEach((l, i) => {
      const k = moving ? Math.sin(this.phase * 2 + i * Math.PI) : Math.sin(time * 2 + i) * 0.1;
      l.position.set(0, Math.max(0, k) * 0.09, k * 0.075);
      l.rotation.y = k * 0.09;
    });
    this.claws.forEach((c, i) => {
      const jaw = wind ? 0.2 + wind * 0.75 : struck ? -0.08 : 0.2 + Math.sin(time * 3.4 + i * 2 + e.id) * 0.14;
      c.upper.rotation.x = -jaw * 0.8; c.lower.rotation.x = jaw * 0.55;
      c.root.rotation.x = -wind * 0.6 + struck * 0.2;
    });
    this.flap(time, e.id, wind, glow);
    if (this.dress.ids.length) this.shimmer(time, e.id, this.dress);
    if (this.movers.length) tick(this.movers, this.sp, live);
    return true;
  }
}
