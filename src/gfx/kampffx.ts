/** Gespräch 10, Schritt 3: how the heroes' fight looks and feels. Hangs only on the sim's events and state (src/game/heldenkampf.ts) – it
 * never changes damage or timing.
 *
 * - **Ausholen / Aufprall**: the body anim is in src/creatures/blob.ts (gather → snap → `impact` exactly when the sim lands the blow); here a
 *   ring that closes in under the blob while it winds up, a hero-coloured shock on the ground at the impact, a short freeze.
 * - **Geschosse** (PIP's Bio Shot, Organic Barrage): a goo ball with glow and a streak, a short trail, flying out of the tube's tip and
 *   down to the target's body; a splash of goo where it hits, a puff where it fizzles. Drawn as one-picture particles in the shared pools
 *   of src/gfx/fx.ts: no mesh, no extra draw call per shot.
 * - **Krit**: a golden star flash and ring, a crit sound; the number is big and yellow (hud `crit`). The screen shakes only for crits, for
 *   blows that take a quarter of the target's life, and for the Body Slam / a broken shield.
 * - **Body Slam**: ring at the landing spot while UMA flies (`BlobView.air`), then the shock wave, a ring of dust, flying earth, a squash.
 * - **Organic Barrage**: a ring under PIP, each shot with recoil and a rising pitch.
 * - **Cellular Fortress**: cells gather into the shell, the shell flashes where a blow lands on it (`shieldHit`), flickers in its last
 *   second, shatters when used up; a blow it took whole shows a golden number instead of a red one.
 * - **Mana voll**: a blue ring and rising sparks at the blob once the special is ready, then a soft ring every 1.3 s while it waits.
 *
 * Phone first: every burst is small and thinned by `Fx.density`; everything goes through the pools that already exist.
 *
 * Gespräch 11, Schritt 9 – painted: the shapes themselves are drawn in src/gfx/fx.ts (clouds with a line, brushed rings, a brush sweep for
 * the scissors, a drawn zigzag for the feelers). Here come the painted extras for every attack (`paint`, it never takes an event away from
 * the director): drawn dust clouds at a Tackle, chips at a cut, wind strokes for the wing dive and past its target, chunks of earth and
 * clouds round the shell's quake, soap bubbles round every spit and spore that pop where they land, leaves and light at a heal, a
 * ring of little clouds when a beetle goes plop, twinkles and startled strokes for a crit, a level-up and a Nippelzwicker's stare. */
import * as THREE from 'three';
import { clamp, TAU } from '../core/math.ts';
import { groundHeight } from '../game/layout.ts';
import { HEROES } from '../game/helden.ts';
import { SPECIES } from '../game/data.ts';
import { SHARED } from './shared.ts';
import type { Ev, Fighter, Shot, Sim } from '../game/sim.ts';
import type { BlobView } from '../creatures/blob.ts';
import type { Audio } from '../audio/audio.ts';
import type { Rig } from '../game/camera.ts';
import { Fx, K } from './fx.ts';
import '../ui/kampffx.css';

export interface KampfHost {
  readonly fx: Fx;
  readonly rig: Rig;
  readonly audio: Audio;
  sim(): Sim;
  view(id: number): BlobView | undefined;
  /** a short freeze of the fight (hit stop), at least `s` seconds */
  stop(s: number): void;
  /** a white flash of the whole picture */
  flash(k: number): void;
  pan(x: number): number;
  number(x: number, y: number, z: number, text: string, cls: string): void;
}

type HitEv = Extract<Ev, { e: 'hit' }>;
type HurtEv = Extract<Ev, { e: 'hurt' }>;

const MANA = '#6ad8ff';
const GOLD = '#ffe23a';
const C_GOLD = new THREE.Color(GOLD);
const C_WHITE = new THREE.Color('#ffffff');
const C_SPIT = new THREE.Color('#ffb0e0');
const C_SPORE = new THREE.Color('#e0ff9a');

interface Flying { shot: Shot; from: THREE.Vector3; sx: number; sz: number; ty: number; dist: number; born: number; crit: boolean; big: boolean; trail: number }

const V = new THREE.Vector3();
const C = new THREE.Color();
/** the paint box of the extras: dry earth for the clouds, darker earth for the chunks */
const DUST = '#e2cfb2';
const EARTH = '#8a6a50';
const EARTH2 = '#b08a62';
const LEAF = '#7ccf52';
const LEAF2 = '#c2ee7a';

export class KampfFx {
  private host: KampfHost;
  private flying = new Map<number, Flying>();
  private clock = 0;
  private readyT = 0;
  /** the hero's colours now (skin, heart, deep) */
  private col = { skin: new THREE.Color(), heart: new THREE.Color(), deep: new THREE.Color(), skinHex: '#ffffff', heartHex: '#ffffff', deepHex: '#ffffff' };
  private colFor = '';
  /** spit and spores in flight (not the hero's own shots): when they left, to put a soap bubble round them like the director draws them */
  private bubbles = new Map<number, number>();
  /** where a wing dive goes (from its 'attack', for the strokes at its 'dive') */
  private diveTo = new Map<number, { x: number; z: number }>();

  constructor(host: KampfHost) { this.host = host; }

  reset() { this.flying.clear(); this.readyT = 0; this.colFor = ''; this.bubbles.clear(); this.diveTo.clear(); }

  private colours() {
    const id = this.host.sim().held.def.id;
    if (id !== this.colFor) {
      this.colFor = id;
      const l = HEROES[id].look;
      this.col.skin.set(l.skin); this.col.heart.set(l.heart); this.col.deep.set(l.deep);
      this.col.skinHex = l.skin; this.col.heartHex = l.heart; this.col.deepHex = l.deep;
    }
    return this.col;
  }

  private blobAt(x: number, z: number): Fighter {
    const S = this.host.sim();
    let best = S.main, bd = Infinity;
    for (const b of S.blobs) { if (!b.alive) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  private feet(b: { x: number; z: number }) { return groundHeight(b.x, b.z); }

  /** the hero's own events; true = handled here, the director skips its own handling */
  event(ev: Ev): boolean {
    const h = this.host, fx = h.fx, S = h.sim();
    this.paint(ev);
    switch (ev.e) {
      case 'windup': {
        if (ev.kind !== 'melee') return true; // PIP's aim: the tube swells by itself (BlobView reads `Fighter.aim`), the glow comes in `frame`
        const b = S.blobs.find((q) => q.id === ev.who);
        if (!b) return true;
        const c = this.colours(), heavy = S.held.def.id === 'bork';
        // the ring closes in while it gathers itself: the blow is coming
        fx.ground(b.x, b.z, b.r * 2.4, b.r * 1.15, ev.dur, c.heartHex, K.ring, 0.55, 0.1);
        // it digs in: little drawn clouds at its feet (more for the heavy one)
        fx.burst(b.x, this.feet(b) + 0.12, b.z, { n: heavy ? 4 : 2, kind: K.dust, add: false, colour: DUST, colour2: '#f2e4cc', speed: 1.4, up: 0.3, size: 0.18, grow: 0.42, life: 0.42, alpha: 0.75 });
        return true;
      }
      case 'abort': {
        const b = S.blobs.find((q) => q.id === ev.who);
        if (b) fx.burst(b.x, this.feet(b) + 0.4, b.z, { n: 3, kind: K.dust, add: false, colour: DUST, speed: 1, up: 0.6, size: 0.16, grow: 0.4, life: 0.35, alpha: 0.6 });
        return true;
      }
      case 'shot': {
        if (ev.foe || !ev.hero) return false;
        this.fired(ev.shot, ev.hero === 'barrage', !!ev.crit);
        return true;
      }
      case 'fizzle': {
        const f = this.flying.get(ev.shot);
        this.flying.delete(ev.shot);
        const c = this.colours(), y = groundHeight(ev.x, ev.z) + (f ? f.ty : 0.6);
        fx.burst(ev.x, y, ev.z, { n: 1, kind: K.dust, add: false, colour: c.skinHex, speed: 0.5, up: 0.4, size: 0.16, grow: 0.36, life: 0.38, alpha: 0.8 });
        fx.burst(ev.x, y, ev.z, { n: 2, colour: c.skinHex, colour2: '#ffffff', speed: 1.2, up: 0.4, size: 0.14, life: 0.22 });
        fx.burst(ev.x, y, ev.z, { n: 2, kind: K.drop, add: false, colour: c.skinHex, speed: 1.4, up: 0.6, size: 0.06, life: 0.5, grav: 12, floor: true });
        return true;
      }
      case 'burst': {
        // the burst of a hero's shot when it lands: goo in the hero's colours instead of the generic one (a splash at Tackle level 3 keeps it)
        if (ev.foe) return false;
        for (const [id, f] of this.flying) {
          if (f.shot.life > 0 || Math.hypot(f.shot.x - ev.x, f.shot.z - ev.z) > 0.01) continue;
          this.flying.delete(id);
          this.splash(ev.x, groundHeight(ev.x, ev.z) + f.ty, ev.z, f);
          return ev.r <= 1;
        }
        return false;
      }
      case 'special': return this.special(ev), true;
      case 'shield': return this.shield(ev), true;
      case 'mana': {
        if (!ev.ready) return true;
        const b = S.main;
        if (!b?.alive) return true;
        const v = h.view(b.id), y = this.feet(b);
        fx.ground(b.x, b.z, b.r * 0.8, b.r * 2.6, 0.55, MANA, K.ring, 0.9, 0.12);
        fx.burst(b.x, y + 0.6, b.z, { n: 10, kind: K.star, colour: MANA, colour2: '#ffffff', speed: 1.4, up: 2.4, size: 0.12, life: 0.75, drag: 2, spread: 0.6 });
        v?.surge();
        h.audio.play('xp', 0.5, 1.6);
        this.readyT = 1.3;
        return true;
      }
      default: return false;
    }
  }

  /** Gespräch 11: the painted extras of the parts' attacks, the heals, the plops and the level-up. Only adds to what the director draws */
  private paint(ev: Ev) {
    const h = this.host, S = h.sim(), fx = h.fx;
    switch (ev.e) {
      case 'hit': {
        if (ev.dummy) return;
        const e = S.enemies.find((q) => q.id === ev.id), g = groundHeight(ev.x, ev.z);
        // a crit: the startled strokes over the target's head
        if (ev.crit) fx.bang(ev.x, g + (e ? 0.9 + e.r * 1.3 : 1.5), ev.z, 0.42, GOLD, 0.55);
        if (ev.source === 'sprungfuesse') {
          // the gust of the leap rushes on past the target
          for (let i = 0; i < 3; i++) {
            const s = (i - 1) * 0.4, sp = 7 + Math.random() * 2;
            fx.piece(K.wind, ev.x - ev.dz * s - ev.dx * 0.6, g + 0.45 + i * 0.2, ev.z + ev.dx * s - ev.dz * 0.6, ev.dx * sp, 0, ev.dz * sp, { size: 0.32, life: 0.34, colour: '#ffe0a8', drag: 3, delay: i * 0.03 });
          }
        } else if (ev.source === 'rammfaust') {
          // the heavy punch throws lumps of earth and sparks sideways
          fx.burst(ev.x, g + 0.45, ev.z, { n: 4, kind: K.chunk, colour: e ? SPECIES[e.sp].colour : '#c8902c', speed: 3.8, up: 1.4, size: 0.08, grow: 0.06, life: 0.55, grav: 12, floor: true, dx: ev.dx, dz: ev.dz, spin: 10 });
        } else if (ev.source === 'dornenpanzer') {
          // the rose thorns answer the blow
          fx.ground(ev.x, ev.z, 0.12, 0.5, 0.24, '#ff8a9e', K.ring, 0.5);
        } else if (ev.source === 'spiegelhaut') {
          fx.burst(ev.x, g + 0.55, ev.z, { n: 3, kind: K.spark, colour: '#d8f4ff', colour2: '#ffffff', speed: 3.2, up: 1.1, size: 0.06, life: 0.3, drag: 2.4 });
        } else if (ev.source === 'schere') {
          // chips of shell fly off the cut
          fx.burst(ev.x, g + 0.55, ev.z, { n: 2, kind: K.chunk, colour: e ? SPECIES[e.sp].colour : '#c8902c', speed: 3, up: 1.2, size: 0.07, grow: 0.06, life: 0.55, grav: 12, floor: true, dx: ev.dx, dz: ev.dz, spin: 10 });
        }
        return;
      }
      case 'attack': {
        if (ev.part === 'sprungfuesse') this.diveTo.set(ev.who, { x: ev.tx, z: ev.tz });
        return;
      }
      case 'dive': {
        // the wing dive: wind strokes stream past the blob the way it flies
        const b = S.blobs.find((q) => q.id === ev.who), to = this.diveTo.get(ev.who);
        if (!b) return;
        let dx = to ? to.x - b.x : 0, dz = to ? to.z - b.z : 1;
        const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const y = this.feet(b);
        for (let i = 0; i < 4; i++) {
          const s = (i - 1.5) * 0.45, sp = 8 + Math.random() * 2;
          fx.piece(K.wind, b.x - dz * s - dx * 0.4, y + 0.35 + Math.random() * 0.7, b.z + dx * s - dz * 0.4, dx * sp, 0, dz * sp, { size: 0.36, life: 0.38, colour: '#ffe6b8', drag: 2.5, delay: i * 0.025 });
        }
        return;
      }
      case 'slam': {
        // the shell's quake: lumps of earth jump up all round (the director rolls the ring of clouds)
        this.chunks(ev.x, ev.z, ev.r * 0.55, Math.max(6, Math.round(12 * fx.density)), 1);
        return;
      }
      case 'shot': {
        if (!ev.hero) this.bubbles.set(ev.shot, SHARED.uTime.value);
        return;
      }
      case 'burst': {
        // a spit or a spore lands: its bubble pops into little ones (a hero's own shot is splashed in `splash`)
        for (const f of this.flying.values()) if (f.shot.life <= 0 && Math.hypot(f.shot.x - ev.x, f.shot.z - ev.z) <= 0.01) return;
        const y = groundHeight(ev.x, ev.z) + 0.6, c = ev.foe ? '#ff9ad8' : ev.r > 1.9 ? '#ff9a4a' : '#d8ff7a';
        if (ev.r > 1.9) {
          for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; fx.piece(K.dust, ev.x, y - 0.2, ev.z, Math.cos(a) * 2.4, 0.6, Math.sin(a) * 2.4, { size: 0.3, grow: 0.8, life: 0.6, colour: '#f0c8a0', drag: 3.5, alpha: 0.9 }); }
          return;
        }
        fx.piece(K.bubble, ev.x, y, ev.z, 0, 0, 0, { size: 0.3 + ev.r * 0.2, grow: 0.45 + ev.r * 0.35, life: 0.2, colour: c });
        const n = ev.r > 1 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU, sp = 1.4 + Math.random() * 1.6;
          fx.piece(K.bubble, ev.x, y, ev.z, Math.cos(a) * sp, 0.8 + Math.random(), Math.sin(a) * sp, { size: 0.07 + Math.random() * 0.06, grow: 0.12, life: 0.45 + Math.random() * 0.35, colour: c, drag: 2.2 });
        }
        return;
      }
      case 'zap': {
        // where the feelers' bolt strikes: a twinkle
        for (const [x, z] of ev.pts.slice(1)) fx.burst(x, groundHeight(x, z) + 0.75, z, { n: 1, kind: K.star, colour: '#c8f6ff', speed: 0, up: 0, size: 0.55, grow: 0.15, life: 0.22 });
        return;
      }
      case 'heal': {
        // leaves and soft lights rise round the blob and drift away
        const b = S.blobs.find((q) => q.id === ev.who);
        if (!b) return;
        const y = this.feet(b), n = Math.max(5, Math.round(9 * fx.density));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + Math.random() * 0.5, d = b.r * (0.8 + Math.random() * 0.5);
          fx.piece(K.leaf, b.x + Math.cos(a) * d, y + 0.2 + Math.random() * 0.5, b.z + Math.sin(a) * d, Math.cos(a) * 0.9, 1.6 + Math.random() * 1.2, Math.sin(a) * 0.9, { size: 0.15 + Math.random() * 0.06, life: 1.1 + Math.random() * 0.4, colour: Math.random() < 0.5 ? LEAF : LEAF2, drag: 1.8, spin: 5, delay: 0.25 + Math.random() * 0.2 });
        }
        fx.burst(b.x, y + 0.6, b.z, { n: 8, colour: '#fff4c0', colour2: '#c8ffb0', speed: 0.8, up: 1.8, size: 0.12, grow: 0.05, life: 1, spread: b.r * 0.8, drag: 1.5, delay: 0.3 });
        return;
      }
      case 'mend': {
        const e = S.enemies.find((q) => q.id === ev.to);
        if (!e) return;
        const y = groundHeight(e.x, e.z) + 0.6;
        for (let i = 0; i < 3; i++) fx.piece(K.leaf, e.x, y, e.z, (Math.random() - 0.5) * 1.6, 1.4 + Math.random(), (Math.random() - 0.5) * 1.6, { size: 0.13, life: 0.9, colour: i % 2 ? LEAF : LEAF2, drag: 2, spin: 5 });
        return;
      }
      case 'kill': {
        if (ev.boss) return;
        // plop: a ring of little drawn clouds in the beetle's colour, one bigger puff in the middle
        const c = SPECIES[ev.sp]?.colour ?? '#ffffff', y = groundHeight(ev.x, ev.z) + 0.45, n = Math.max(4, Math.round(6 * fx.density));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + Math.random() * 0.4, sp = 2.4 + Math.random() * 0.8;
          fx.piece(K.dust, ev.x, y, ev.z, Math.cos(a) * sp, 0.6 + Math.random() * 0.6, Math.sin(a) * sp, { size: 0.2, grow: 0.46, life: 0.5 + Math.random() * 0.15, colour: c, drag: 4.5, alpha: 0.95 });
        }
        fx.piece(K.dust, ev.x, y + 0.2, ev.z, 0, 0.8, 0, { size: 0.32, grow: 0.7, life: 0.45, colour: c, drag: 3 });
        return;
      }
      case 'die': {
        const b = S.blobs.find((q) => q.id === ev.id), x = b?.x ?? 0, z = b?.z ?? 0;
        if (!b) return;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; fx.piece(K.dust, x, groundHeight(x, z) + 0.4, z, Math.cos(a) * 2.6, 0.7, Math.sin(a) * 2.6, { size: 0.26, grow: 0.6, life: 0.6, colour: '#ffb0b8', drag: 4, alpha: 0.95 }); }
        return;
      }
      case 'levelup': {
        // the glow of a level-up: twinkles rise round the blob, strokes of joy over it
        const m = S.main;
        if (!m?.alive) return;
        const v = h.view(m.id), y = this.feet(m), top = y + (v ? v.radius * 1.7 : 1.6) + 0.35;
        fx.burst(m.x, y + 0.5, m.z, { n: 10, kind: K.star, colour: '#ffe27a', colour2: '#fff8e0', speed: 1, up: 2.6, size: 0.22, life: 0.95, spread: m.r * 0.9, drag: 1.6, delay: 0.15 });
        fx.bang(m.x, top, m.z, 0.5, GOLD, 0.7, 0.05);
        return;
      }
      case 'stare': {
        // a Nippelzwicker starts to stare: the startled strokes over its head are the warning
        const e = S.enemies.find((q) => q.id === ev.id);
        if (e) fx.bang(e.x, groundHeight(e.x, e.z) + 1.1 + e.r * 1.4, e.z, 0.45, '#ffe04a', 0.6);
        return;
      }
      default: return;
    }
  }

  /** lumps of earth jump up from a ring and tumble back down */
  private chunks(x: number, z: number, r: number, n: number, k: number) {
    const fx = this.host.fx;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.5, d = r * (0.6 + Math.random() * 0.6), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, sp = (2.2 + Math.random() * 1.8) * k;
      fx.piece(K.chunk, px, groundHeight(px, pz) + 0.15, pz, Math.cos(a) * sp, (4 + Math.random() * 2.5) * k, Math.sin(a) * sp, { size: 0.1 + Math.random() * 0.08, life: 0.9 + Math.random() * 0.3, colour: Math.random() < 0.5 ? EARTH : EARTH2, grav: 15, drag: 0.6, floor: true, spin: 8 });
    }
  }

  /** a hero's shot leaves: recoil, muzzle flash, sound; the shot is drawn in `frame` until it lands or fizzles */
  private fired(id: number, barrage: boolean, crit: boolean) {
    const h = this.host, S = h.sim(), fx = h.fx;
    const s = S.shots.find((q) => q.id === id);
    if (!s) return;
    const b = this.blobAt(s.x, s.z), v = h.view(b.id), c = this.colours();
    const from = v ? v.muzzle(new THREE.Vector3()) : new THREE.Vector3(s.x, this.feet(s) + 0.9, s.z);
    const t = S.enemies.find((e) => e.id === s.target) ?? S.meteors.find((m) => m.id === s.target);
    const ty = t ? 0.42 + t.r * 0.3 : 0.6;
    const dist = t ? Math.hypot(t.x - s.x, t.z - s.z) : 4;
    this.flying.set(id, { shot: s, from, sx: s.x, sz: s.z, ty, dist, born: this.clock, crit, big: !barrage, trail: 0 });
    v?.shoot(barrage ? 0.55 : 1);
    const sp = Math.hypot(s.vx, s.vz) || 1, dx = s.vx / sp, dz = s.vz / sp;
    fx.burst(from.x, from.y, from.z, { n: barrage ? 3 : 5, colour: crit ? GOLD : c.heartHex, colour2: '#ffffff', speed: 2.2, up: 0.3, size: 0.13, life: 0.2, dx: dx * 0.7, dz: dz * 0.7, drag: 4 });
    fx.burst(from.x, from.y, from.z, { n: 1, kind: K.star, colour: crit ? GOLD : c.heartHex, speed: 0, up: 0, size: barrage ? 0.3 : 0.42, grow: 0.1, life: 0.09 });
    const n = barrage ? (S.held.barrage?.fired ?? 1) : 0;
    h.audio.play('spit', barrage ? 0.5 : 0.7, barrage ? 1.1 + n * 0.06 : 1, h.pan(s.x));
  }

  /** a hero's shot lands: goo flies off, a little ring, a white flash */
  private splash(x: number, y: number, z: number, f: Flying) {
    const fx = this.host.fx, c = this.colours(), k = f.big ? 1 : 0.7;
    const sp = Math.hypot(f.shot.vx, f.shot.vz) || 1, dx = f.shot.vx / sp, dz = f.shot.vz / sp;
    fx.burst(x, y, z, { n: Math.round((f.crit ? 9 : 5) * k), kind: K.drop, add: false, colour: c.skinHex, colour2: c.heartHex, speed: 3, up: 1, size: 0.08, life: 0.6, grav: 13, drag: 0.6, floor: true, splat: true, dx: dx * 0.8, dz: dz * 0.8 });
    fx.burst(x, y, z, { n: 1, kind: K.star, colour: f.crit ? GOLD : '#ffffff', speed: 0, up: 0, size: (f.crit ? 0.75 : 0.45) * k, grow: 0.1, life: 0.11 });
    fx.ground(x, z, 0.2, 0.9 * k, 0.24, c.heartHex, K.ring, 0.7, 0.12);
    // a couple of little goo bubbles float off and pop
    for (let i = 0; i < (f.big ? 2 : 1); i++) fx.piece(K.bubble, x, y, z, (Math.random() - 0.5) * 1.6, 0.9 + Math.random() * 0.6, (Math.random() - 0.5) * 1.6, { size: 0.08 + Math.random() * 0.05, grow: 0.12, life: 0.45 + Math.random() * 0.25, colour: c.skinHex, drag: 2.5 });
  }

  /** a hero's blow / shot / slam lands on an enemy (the director already drew the sparks and the number). `x, y, z`: the spot of the hit */
  hit(ev: HitEv, x: number, y: number, z: number) {
    const h = this.host, S = h.sim(), fx = h.fx, c = this.colours(), p = h.pan(ev.x);
    const e = S.enemies.find((q) => q.id === ev.id);
    // a blow that takes a quarter of the target's life (or more) is a big one
    const big = !!e && ev.amount >= e.max * 0.25;
    if (!ev.hero) {
      // the melee primary (Tackle / Heavy Tackle)
      const heavy = S.held.def.id === 'bork';
      h.audio.play('tackle', 0.9, heavy ? 0.85 : 1, p);
      fx.ground(ev.x, ev.z, 0.3, heavy ? 1.7 : 1.35, 0.26, c.heartHex, K.shock, 0.6);
      fx.burst(x, y, z, { n: 1, kind: K.ring, colour: c.heartHex, speed: 0, up: 0, size: 0.2, grow: heavy ? 1.1 : 0.85, life: 0.2 });
      // drawn dust clouds burst out sideways from the blow and one rolls on ahead
      const g = groundHeight(ev.x, ev.z) + 0.22, n = heavy ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const side = i === n - 1 ? 0 : i % 2 ? 1 : -1, sp = (heavy ? 2.8 : 2.3) * (0.8 + Math.random() * 0.4);
        const vx = ev.dx * (side ? 0.5 : 1.2) - ev.dz * side, vz = ev.dz * (side ? 0.5 : 1.2) + ev.dx * side;
        fx.piece(K.dust, ev.x - ev.dx * 0.25, g + Math.random() * 0.1, ev.z - ev.dz * 0.25, vx * sp, 0.5 + Math.random() * 0.5, vz * sp, { size: heavy ? 0.24 : 0.2, grow: heavy ? 0.6 : 0.5, life: 0.5 + Math.random() * 0.15, colour: DUST, drag: 4.5, alpha: 0.9 });
      }
      h.stop(heavy ? 0.05 : 0.04);
    } else if (ev.hero === 'slam') {
      fx.burst(ev.x, groundHeight(ev.x, ev.z) + 0.15, ev.z, { n: 3, kind: K.dust, add: false, colour: '#b48ab8', speed: 2, up: 0.8, size: 0.22, grow: 0.6, life: 0.45, alpha: 0.55, dx: ev.dx, dz: ev.dz });
    } else {
      h.audio.play('hit', ev.hero === 'barrage' ? 0.4 : 0.55, ev.hero === 'barrage' ? 1.3 : 1.15, p);
      if (ev.hero === 'bioshot') h.stop(0.02);
    }
    if (ev.crit) {
      fx.burst(x, y + 0.1, z, { n: 1, kind: K.star, colour: GOLD, speed: 0, up: 0, size: 1.05, grow: 0.2, life: 0.18 });
      fx.burst(x, y, z, { n: 8, kind: K.spark, colour: GOLD, colour2: '#ffffff', speed: 6, up: 0.9, size: 0.09, life: 0.26, drag: 4 });
      fx.ground(ev.x, ev.z, 0.3, 1.8, 0.32, GOLD, K.ring, 0.9, 0.16);
      h.audio.play('crit', 0.7, 1, p);
      h.stop(0.07);
    }
    if (ev.crit || (big && ev.hero !== 'slam')) h.rig.shake(ev.crit && big ? 0.24 : 0.16);
  }

  /** a blow on the hero: the shield shows where it landed; a blow it took whole gets a golden number and no red flash (true = done here) */
  hurt(ev: HurtEv): boolean {
    if (!ev.shield) return false;
    const h = this.host, v = h.view(ev.who);
    v?.shieldHit(-ev.dx, -ev.dz, clamp(0.55 + ev.shield / 12));
    if (ev.amount > 0 || !v) return false;
    v.poke(-ev.dx, 0.2, -ev.dz, 0.12);
    v.flash('#fff0b0', 0.22);
    const p = v.group.position;
    h.number(p.x, p.y + v.radius * 0.75 + 0.8, p.z, `-${ev.shield}`, 'taken shielded');
    return true;
  }

  private special(ev: Extract<Ev, { e: 'special' }>) {
    const h = this.host, S = h.sim(), fx = h.fx, c = this.colours();
    const v = h.view(ev.who), b = S.blobs.find((q) => q.id === ev.who);
    if (ev.kind === 'slam') {
      if (ev.phase === 'start') {
        // where it will land: a ring that closes onto the spot while UMA flies, a soft pool inside
        fx.ground(ev.x, ev.z, ev.r * 1.15, ev.r, ev.dur, c.heartHex, K.ring, 0.85, 0.12);
        fx.ground(ev.x, ev.z, ev.r * 0.9, ev.r * 0.95, ev.dur + 0.05, c.skinHex, K.pool, 0.35, 0.1);
        if (b) fx.burst(b.x, this.feet(b) + 0.15, b.z, { n: 8, kind: K.dust, add: false, colour: '#b48ab8', colour2: '#e0c8e8', speed: 2.2, up: 0.5, size: 0.24, grow: 0.7, life: 0.5, alpha: 0.6 });
        v?.bounce(-3);
        h.audio.play('dive', 0.8, 0.9);
      } else if (ev.phase === 'land') {
        const y = groundHeight(ev.x, ev.z), r = ev.r;
        v?.impact(2.2);
        fx.ground(ev.x, ev.z, 0.5, r * 1.25, 0.5, c.heartHex, K.shock, 1);
        fx.ground(ev.x, ev.z, 0.3, r * 1.05, 0.6, '#ffffff', K.ring, 0.8, 0.14, 0.05);
        fx.ground(ev.x, ev.z, 0.4, r * 0.8, 0.55, c.skinHex, K.shock, 0.7, 0.12, 0.1);
        const N = Math.max(8, Math.round(16 * fx.density));
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU, rx = ev.x + Math.cos(a) * r * 0.45, rz = ev.z + Math.sin(a) * r * 0.45;
          fx.burst(rx, groundHeight(rx, rz) + 0.15, rz, { n: 1, kind: K.dust, add: false, colour: '#a87ab0', colour2: '#d8b0d0', speed: 4.2, up: 0.5, size: 0.32, grow: 0.95, life: 0.6, alpha: 0.7, dx: Math.cos(a), dz: Math.sin(a), drag: 3 });
        }
        fx.burst(ev.x, y + 0.3, ev.z, { n: 6, kind: K.drop, add: false, colour: c.deepHex, colour2: c.skinHex, speed: 4.6, up: 1.5, size: 0.1, life: 0.9, grav: 15, floor: true });
        this.chunks(ev.x, ev.z, r * 0.5, Math.max(6, Math.round(10 * fx.density)), 1.15);
        fx.burst(ev.x, y + 0.5, ev.z, { n: 1, kind: K.star, colour: '#ffffff', speed: 0, up: 0, size: 1.4, grow: 0.3, life: 0.16 });
        fx.splat(ev.x, ev.z, r * 0.55, c.deep.clone().multiplyScalar(0.9), 6);
        h.rig.shake((ev.n ?? 0) >= 3 ? 0.8 : 0.62);
        h.stop(0.09);
        h.flash(0.06);
        h.audio.play('slam', 1);
      }
    } else if (ev.kind === 'barrage') {
      if (ev.phase === 'start' && b) {
        fx.ground(b.x, b.z, b.r * 0.6, b.r * 2.2, 0.35, c.heartHex, K.ring, 0.8, 0.12);
        v?.surge();
      }
    } else if (ev.phase === 'start' && b) {
      // Cellular Fortress: cells come together into the shell
      const y = this.feet(b) + (v ? v.radius * 0.75 : 0.8);
      const home = new THREE.Vector3(b.x, y, b.z);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        fx.gather(b.x + Math.cos(a) * 2.2, y + 0.2, b.z + Math.sin(a) * 2.2, home, 2, c.heartHex, 0.18, 0.5);
      }
      fx.ground(b.x, b.z, b.r * 2.8, b.r * 1.4, 0.4, c.heartHex, K.ring, 0.9, 0.12);
      fx.ground(b.x, b.z, 0.4, b.r * 2.2, 0.45, '#fff6d0', K.shock, 0.6, 0.12, 0.32);
      v?.shield(1);
      v?.bounce(2.5);
      h.audio.play('heal', 0.7, 0.8);
    }
  }

  private shield(ev: Extract<Ev, { e: 'shield' }>) {
    const h = this.host, S = h.sim(), fx = h.fx, c = this.colours();
    const b = S.blobs.find((q) => q.id === ev.who), v = h.view(ev.who);
    if (!b || ev.state === 'an') return;
    const y = this.feet(b) + (v ? v.radius * 0.75 : 0.8);
    if (ev.state === 'treffer') {
      h.audio.play('snap', 0.35, 1.7);
    } else if (ev.state === 'zerbrochen') {
      v?.shield(0);
      fx.burst(b.x, y, b.z, { n: 14, kind: K.spark, colour: c.heartHex, colour2: '#ffffff', speed: 5, up: 0.8, size: 0.09, life: 0.35, drag: 3, spread: 0.6 });
      fx.burst(b.x, y, b.z, { n: 4, kind: K.star, colour: c.heartHex, colour2: '#fff6d0', speed: 3, up: 1.4, size: 0.14, life: 0.55, grav: 6, spread: 0.6 });
      // shards of the shell fly and tumble down
      fx.burst(b.x, y, b.z, { n: 7, kind: K.chunk, colour: c.heartHex, colour2: '#fff6d0', speed: 3.6, up: 1.3, size: 0.09, grow: 0.07, life: 0.7, grav: 12, floor: true, spread: 0.5, spin: 9 });
      fx.ground(b.x, b.z, b.r, b.r * 2.6, 0.35, c.heartHex, K.ring, 0.9, 0.12);
      h.audio.play('crack', 0.7, 1.2);
      h.rig.shake(0.22);
    } else {
      // the time is up: the shell dissolves into rising motes
      v?.shield(0);
      fx.burst(b.x, y, b.z, { n: 10, colour: c.heartHex, colour2: '#ffffff', speed: 1.1, up: 1.8, size: 0.13, life: 0.75, drag: 1.5, spread: 0.7 });
      h.audio.play('pop', 0.4, 1.4);
    }
  }

  /** every picture: aim glow, the slam's flight, the shield, the waiting special, the shots in flight. `world` = the fight's time this picture */
  frame(world: number, fighting: boolean) {
    const h = this.host, S = h.sim(), fx = h.fx, held = S.held, c = this.colours();
    this.clock += world;
    for (const b of S.blobs) {
      if (!b.alive) continue;
      const v = h.view(b.id);
      if (!v) continue;
      // PIP aims: the tube's tip glows up until the shot leaves
      if (b.aim) {
        const k = clamp(b.aim.t / Math.max(0.01, b.aim.dur));
        v.muzzle(V);
        fx.dot(V.x, V.y, V.z, 0.2 + k * 0.35, c.heart, K.glow, 0.5 + k * 0.5);
      }
      if (held.leap?.who === b.id) {
        v.air(held.leap.t / Math.max(0.01, held.leap.dur));
        if (world > 0 && Math.random() < world * 30) fx.burst(v.group.position.x, v.group.position.y + v.radius * 0.6, v.group.position.z, { n: 1, colour: c.heartHex, speed: 0.4, up: 0, size: 0.18, life: 0.25, spread: 0.4 });
      }
    }
    // the shield follows the sim: on while it holds, flickering in its last 1.2 s
    const m = S.main, mv = m?.alive ? h.view(m.id) : undefined;
    if (mv) {
      mv.shield(held.shield > 0 ? 1 : 0);
      if (held.shield > 0) mv.shieldFading(held.shieldT < 1.2 ? 1 - held.shieldT / 1.2 : 0);
    }
    // the special waits: a soft blue ring under the blob now and then
    if (fighting && held.ready && mv && world > 0) {
      this.readyT -= world;
      if (this.readyT <= 0) {
        this.readyT = 1.3;
        fx.ground(m.x, m.z, m.r * 1.2, m.r * 2.1, 0.8, MANA, K.ring, 0.55, 0.1);
        fx.burst(m.x, this.feet(m) + 0.3, m.z, { n: 2, kind: K.star, colour: MANA, colour2: '#ffffff', speed: 0.4, up: 2, size: 0.1, life: 0.7, spread: 0.7 });
      }
    } else if (!held.ready) this.readyT = 0.6;
    // spit and spores in flight wear a soap bubble (where the director draws them: its height, its little hop)
    for (const [id, born] of this.bubbles) {
      const s = S.shots.find((q) => q.id === id);
      if (!s || s.life <= 0) { this.bubbles.delete(id); continue; }
      const age = SHARED.uTime.value - born;
      const y = groundHeight(s.x, s.z) + (s.foe ? 0.65 : 0.9) + Math.sin(Math.min(1, age * 2.4) * Math.PI) * 0.4;
      fx.dot(s.x, y, s.z, (s.foe ? 0.34 : 0.39) * (1 + Math.sin(age * 9) * 0.05), s.foe ? C_SPIT : C_SPORE, K.bubble, 0.95);
    }
    // the shots in flight
    for (const [id, f] of this.flying) {
      const s = f.shot;
      if (s.life <= 0 || !S.shots.includes(s)) { this.flying.delete(id); continue; }
      const sp = Math.hypot(s.vx, s.vz) || 1;
      const k = clamp(Math.hypot(s.x - f.sx, s.z - f.sz) / Math.max(0.5, f.dist));
      // out of the tube's tip, then along the sim's path, down to the target's body in a flat arc
      const off = 1 - clamp((this.clock - f.born) / 0.1);
      const g = groundHeight(s.x, s.z), y0 = f.from.y - groundHeight(f.from.x, f.from.z);
      const x = s.x + (f.from.x - f.sx) * off, z = s.z + (f.from.z - f.sz) * off;
      const y = g + y0 + (f.ty - y0) * k + Math.sin(k * Math.PI) * (f.big ? 0.3 : 0.18);
      const size = (f.big ? 0.2 : 0.15) * (f.crit ? 1.3 : 1);
      const glow = f.crit ? C_GOLD : c.heart;
      fx.dot(x, y, z, size * 3, glow, K.glow, f.crit ? 0.9 : 0.7);
      // the streak (a spark stretched along the flight, ~5.5× its size each way): its front ends at the ball
      fx.dot(x - (s.vx / sp) * size * 2.6, y, z - (s.vz / sp) * size * 2.6, size * 0.5, f.crit ? C_GOLD : c.skin, K.spark, 0.9, s.vx, 0, s.vz);
      fx.dot(x, y, z, size, C.copy(c.skin).lerp(C_WHITE, 0.15), K.drop, 1, 0, 0, 0, this.clock * 9);
      // a short trail of glowing goo, a drip now and then
      f.trail -= world;
      if (f.trail <= 0 && world > 0) {
        f.trail = 0.03 / Math.max(0.4, fx.density);
        fx.burst(x, y, z, { n: 1, colour: f.crit ? GOLD : c.skinHex, colour2: c.heartHex, speed: 0.25, up: 0, size: size * 1.3, grow: 0.02, life: 0.22, spread: 0.03 });
        if (Math.random() < 0.12) fx.burst(x, y - 0.05, z, { n: 1, kind: K.drop, add: false, colour: c.skinHex, speed: 0.3, up: 0, size: 0.05, life: 0.6, grav: 10, floor: true, splat: true });
      }
    }
  }
}

