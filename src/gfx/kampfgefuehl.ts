/** Gespräch 10, Runde 3, Schritt 2: das Kampfgefühl – weich und wuchtig. Nur Darstellung: hängt an den Ereignissen und dem Zustand der Sim,
 * ändert keinen Schaden, keinen Zeitpunkt, keine Position in der Sim.
 *
 * Eine Schicht über den Figuren: Die Gegner (src/creatures/beetles.ts) und die Helden (src/creatures/blob.ts) animieren sich selbst wie
 * bisher (Ausholen, Zuschlag, Gang, Hüpfen); hier kommen darüber
 * - **Federn** je Gegner auf seiner äußersten Gruppe (`Beetle.group`: Lage, Größe, Neigung – die Figur selbst setzt dort nur die Lage):
 *   weggedrückt werden und zurückfedern, Quetschen und Dehnen, Kippen. Jede Feder ist gedämpft (Dämpfungsgrad 0,45 – 0,65: federt einmal
 *   nach, zittert nicht) und begrenzt, mehrere Treffer kurz nacheinander klappen nichts um.
 * - **Losrennen / Anhalten / Landen**: dehnt sich beim Loslaufen, quetscht beim Anhalten und beim Landen nach dem Auftauchen oder einem Satz
 *   (Sprungbeine). Helden: dasselbe über `BlobView.bounce`.
 * - **Ausholen der Gegner**: solange die Sim sie im Zustand `windup` hält, lehnen sie sich vom Ziel weg und ein Warnring schließt sich unter
 *   ihnen; beim Ereignis `strike` (genau da trifft der Nahkampf in der Sim) schnellen sie vor, Fernkämpfer zucken mit Rückstoß zurück.
 * - **Trefferreaktion je Art** (`ART`): Zwickkäfer zuckt, Falter taumelt, Panzerkäfer klirrt und wackelt kaum, Spucker blubbert,
 *   Heilmade schwabbelt, Nippelzwicker wippt – je ein paar kleine Teilchen (Chips, Schuppen, Funken, Blasen, Tropfen, Sporen).
 * - **Tod je Art**: eine eigene kurze Bewegung, bevor der Plopp der Figur kommt (`sterben`: die Figur steht dabei still, dt 0):
 *   Zwickkäfer kippt auf den Rücken, Falter trudelt ab, Panzerkäfer zerbricht in Platten, Spucker bläht sich und zerplatzt,
 *   Heilmade zerfließt, Nippelzwicker verpufft in Sporen (sein eigenes Zusammensacken aus nippel.ts bleibt).
 * - **Krit**: die Reaktion des Getroffenen 1,6-fach. **Heilung**: Heilmade → Blasen fliegen zum Ziel, das Ziel leuchtet grün auf und
 *   federt; Helden-Heilung (Heilen, Geheimnis „Heilung“): Blasen steigen, Quetschen und Aufploppen. **Schild** (BORK): erst zusammenziehen,
 *   dann mit der Hülle aufploppen; Treffer, Bruch und Ende federn.
 *
 * Handy: wenige Teilchen (je Ereignis 1 – 12, mit `Fx.density` ausgedünnt), keine eigenen Meshes, alles in den Pools aus fx.ts. */
import * as THREE from 'three';
import { clamp, easeIn, easeOut, Spring, TAU } from '../core/math.ts';
import { groundHeight } from '../game/layout.ts';
import { SPECIES, type Species } from '../game/data.ts';
import { COMBAT } from '../game/helden.ts';
import type { Enemy, Ev, Fighter, Sim } from '../game/sim.ts';
import type { Beetle } from '../creatures/beetles.ts';
import type { BlobView } from '../creatures/blob.ts';
import type { Sfx } from '../audio/audio.ts';
import { K, type Fx } from './fx.ts';

export interface GefuehlHost {
  readonly fx: Fx;
  readonly audio: { play(name: Sfx, gain?: number, rate?: number, pan?: number): void };
  sim(): Sim;
  /** der lebende Gegner mit dieser id (die Sterbenden kommen über `sterben`) */
  gegner(id: number): Beetle | undefined;
  held(id: number): BlobView | undefined;
  pan(x: number): number;
}

/** wie eine Art nachfedert */
export type Wackel = 'zuck' | 'taumel' | 'klirr' | 'blubb' | 'schwabbel' | 'wippe';
/** wie eine Art stirbt */
export type TodArt = 'umkippen' | 'trudeln' | 'platten' | 'zerplatzen' | 'zerfliessen' | 'verpuffen';
export interface ArtGefuehl {
  /** Treffer: wie weit er optisch weggedrückt wird (m), wie stark er gestaucht wird (1 = Zwickkäfer), wie weit er kippt (rad) */
  stoss: number; quetsch: number; kipp: number;
  /** das Nachzittern: Form, Stärke, Kreisfrequenz (rad/s), Abklingen (1/s) */
  wackel: Wackel; wackelK: number; wackelF: number; wackelAb: number;
  /** die Federn: Härte k, Dämpfung d (Dämpfungsgrad d / (2·√k) zwischen 0,45 und 0,65) */
  hart: number; daempf: number;
  /** der Tod: seine Art und wie lange die eigene Bewegung vor dem Plopp der Figur dauert (s) */
  tod: TodArt; todVor: number;
  /** Farben der Teilchen (Glibber, Spritzer) */
  goo: string; goo2: string;
}

/** die Arten – alle Zahlen hier, leicht änderbar */
export const ART = {
  zwick: { stoss: 0.32, quetsch: 1, kipp: 0.3, wackel: 'zuck', wackelK: 0.16, wackelF: 30, wackelAb: 9, hart: 260, daempf: 15, tod: 'umkippen', todVor: 0.38, goo: '#ffb060', goo2: '#fff0c2' },
  falter: { stoss: 0.5, quetsch: 0.6, kipp: 0.48, wackel: 'taumel', wackelK: 0.42, wackelF: 9, wackelAb: 3.2, hart: 120, daempf: 11.5, tod: 'trudeln', todVor: 0.7, goo: '#ff9ad0', goo2: '#fff2a0' },
  panzer: { stoss: 0.1, quetsch: 0.35, kipp: 0.07, wackel: 'klirr', wackelK: 0.05, wackelF: 60, wackelAb: 14, hart: 420, daempf: 26, tod: 'platten', todVor: 0.34, goo: '#5ad0ae', goo2: '#e6ffd0' },
  spucker: { stoss: 0.34, quetsch: 1.2, kipp: 0.22, wackel: 'blubb', wackelK: 0.16, wackelF: 18, wackelAb: 5, hart: 200, daempf: 14.5, tod: 'zerplatzen', todVor: 0.3, goo: '#b4e048', goo2: '#fbfde6' },
  heiler: { stoss: 0.3, quetsch: 1.1, kipp: 0.25, wackel: 'schwabbel', wackelK: 0.15, wackelF: 12, wackelAb: 4, hart: 150, daempf: 12.5, tod: 'zerfliessen', todVor: 0.55, goo: '#8affd8', goo2: '#f4fdff' },
  nippel: { stoss: 0.28, quetsch: 0.8, kipp: 0.28, wackel: 'wippe', wackelK: 0.12, wackelF: 14, wackelAb: 6, hart: 220, daempf: 14, tod: 'verpuffen', todVor: 0.12, goo: '#c8a0ff', goo2: '#ffe6f4' },
} as Record<Species, ArtGefuehl>;
/** die Helden federn mit einem eigenen Satz (nur die Lage: ihr Körper quetscht sich selbst in blob.ts) */
ART.schimmerfalter = { ...ART.falter, goo: '#ffb4f0', goo2: '#fff2fc' };
ART.schimmerlaeufer = { ...ART.zwick, goo: '#9fffe0', goo2: '#f4fffc' };
ART.schimmerkriecher = { ...ART.spucker, goo: '#d8ff8a', goo2: '#fbffe6' };
const HELD: ArtGefuehl = { ...ART.zwick, hart: 240, daempf: 18, wackelK: 0 };
/** Krit: die Reaktion des Getroffenen so viel stärker */
export const KRIT_K = 1.6;
/** Grenzen der Federn (nie umklappen, nie verschwinden) */
const SQ_MIN = 0.62, SQ_MAX = 1.38, LEAN_MAX = 0.5, PUSH_MAX = 0.6;
/** das Nachzittern höchstens so viel mal die Stärke der Art (viele Treffer hintereinander schaukeln es nicht auf) */
const WOB_MAX = 1.8;
/** Ausholen der Gegner in der Sim (sim.ts: Nahkampf 0,5 s, Fernkampf 0,55 s) – nur für den Warnring */
const WIND_MELEE = 0.5, WIND_RANGED = 0.55;
/** Lauf: ab diesem Tempo (m/s) läuft er, darunter steht er (Hysterese, damit es nicht flackert) */
const RUN_ON = 0.9, RUN_OFF = 0.3;
const GREEN = new THREE.Color('#5aff9a');

/** die Federn eines Körpers (Gegner oder Held): Lage (Welt x/z), Höhe (1 = rund), Neigung (Welt x/z), Nachzittern */
export class Koerper {
  readonly px: Spring; readonly pz: Spring; readonly sq: Spring; readonly lx: Spring; readonly lz: Spring;
  wob = 0; ph = 0; age = 0; landed = false; running = false; wind = false; glow = 0;
  /** zuletzt in diese Richtung getroffen (der Tod rutscht ein Stück weiter) */
  hdx = 0; hdz = 0;
  /** Held: die Nahkampf-Bewegung, deren Satz schon gezeichnet ist */
  snapOf: object | null = null;
  /** Bilder, seit die Figur zuletzt gezeichnet wurde (nach ein paar fällt der Körper weg) */
  miss = 0;
  readonly art: ArtGefuehl;
  constructor(art: ArtGefuehl) {
    this.art = art;
    const k = art.hart, d = art.daempf;
    this.px = new Spring(0, k, d); this.pz = new Spring(0, k, d); this.sq = new Spring(1, k, d);
    this.lx = new Spring(0, k * 0.8, d * 0.9); this.lz = new Spring(0, k * 0.8, d * 0.9);
  }
  get omega() { return Math.sqrt(this.art.hart); }
  /** ein Stoß: weg in Richtung (dx, dz) um etwa `m` Meter, gestaucht um `q`, gekippt um `tilt` rad (Spitzen, die Federn schwingen zurück) */
  shove(dx: number, dz: number, m: number, q: number, tilt: number) {
    const w = this.omega * 1.7;
    this.px.kick(dx * m * w); this.pz.kick(dz * m * w);
    this.sq.kick(-q * w);
    this.lx.kick(dx * tilt * w); this.lz.kick(dz * tilt * w);
  }
  step(dt: number) {
    if (dt <= 0) return;
    this.px.step(dt); this.pz.step(dt); this.sq.step(dt); this.lx.step(dt); this.lz.step(dt);
    this.wob *= Math.exp(-this.art.wackelAb * dt);
    if (this.wob < 1e-4) this.wob = 0;
    this.ph += dt * this.art.wackelF;
    this.glow = Math.max(0, this.glow - dt * 1.6);
    this.age += dt;
  }
  /** wie weit die Federn noch ausschlagen (0 = in Ruhe) – für die Prüfung */
  get swing() {
    return Math.abs(this.px.x) + Math.abs(this.pz.x) + Math.abs(this.sq.x - this.sq.target) + Math.abs(this.lx.x - this.lx.target) + Math.abs(this.lz.x - this.lz.target) + this.wob
      + (Math.abs(this.px.v) + Math.abs(this.pz.v) + Math.abs(this.sq.v) + Math.abs(this.lx.v) + Math.abs(this.lz.v)) * 0.02;
  }
  push(out: { x: number; z: number }) {
    let x = this.px.x, z = this.pz.x;
    const l = Math.hypot(x, z);
    if (l > PUSH_MAX) { x *= PUSH_MAX / l; z *= PUSH_MAX / l; }
    out.x = x; out.z = z;
    return out;
  }
}

/** ein sterbender Gegner: seine eigene Bewegung vor dem Plopp */
interface Tod {
  sp: Species; art: ArtGefuehl; t: number; vor: number; x: number; y: number; z: number; g: number; dx: number; dz: number;
  side: number; size: number; yaw: number; flies: boolean; burst: boolean; landed: boolean; trail: number; dummy: boolean;
  /** Bilder ohne `sterben` (die Figur wurde anders entfernt, z. B. die Geister der Zugabe): fällt nach ein paar weg */
  miss: number;
}

const P = { x: 0, z: 0 };

export class KampfGefuehl {
  private host: GefuehlHost;
  private koerper = new Map<number, Koerper>();
  private helden = new Map<number, Koerper>();
  private tode = new Map<Beetle, Tod>();
  private timers: { t: number; fn: () => void }[] = [];
  /** für die Prüfung: wie viele Tode je Art begonnen / ganz durchgelaufen sind, wie viele Ausholen-Ringe, Vorschnellen, Landungen */
  readonly zaehler = { tod: {} as Record<string, number>, todFertig: {} as Record<string, number>, ausholen: 0, zuschlag: 0, landung: 0, losrennen: 0, heilung: 0, schild: 0 };

  constructor(host: GefuehlHost) { this.host = host; }

  reset() { this.koerper.clear(); this.helden.clear(); this.tode.clear(); this.timers = []; }

  private body(e: Enemy) {
    let k = this.koerper.get(e.id);
    if (!k) { k = new Koerper(ART[e.sp] ?? ART.zwick); this.koerper.set(e.id, k); }
    return k;
  }
  private heroBody(id: number) {
    let k = this.helden.get(id);
    if (!k) { k = new Koerper(HELD); this.helden.set(id, k); }
    return k;
  }
  private later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  private n(x: number) { return Math.max(1, Math.round(x * this.host.fx.density)); }

  /** die Beute, auf die ein Gegner geht (wie die Sim: der nächste lebende Blob) */
  private prey(e: { x: number; z: number }): Fighter | null {
    const S = this.host.sim();
    let best: Fighter | null = null, bd = Infinity;
    for (const b of S.blobs) { if (!b.alive) continue; const d = Math.hypot(b.x - e.x, b.z - e.z); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  /** jedes Ereignis der Sim (vor allen anderen; ändert nichts daran, was die anderen tun) */
  event(ev: Ev) {
    const h = this.host, S = h.sim(), fx = h.fx;
    switch (ev.e) {
      case 'hit': {
        const e = S.enemies.find((q) => q.id === ev.id);
        if (!e || e.boss) return;
        const k = this.body(e), a = k.art;
        // je größer der Treffer im Verhältnis zum Leben, desto mehr Wucht; Krit 1,6-fach
        const m = (0.7 + clamp((ev.amount / Math.max(1, e.max)) * 3, 0, 0.7)) * (ev.crit ? KRIT_K : 1);
        k.shove(ev.dx, ev.dz, a.stoss * m, a.quetsch * 0.16 * m, a.kipp * m);
        k.wob = Math.min(a.wackelK * WOB_MAX, Math.max(k.wob, a.wackelK * m)); k.ph = 0;
        k.hdx = ev.dx; k.hdz = ev.dz;
        if (!ev.dummy) this.trefferTeilchen(e, ev.dx, ev.dz, ev.crit);
        return;
      }
      case 'strike': {
        // genau jetzt trifft der Nahkampf in der Sim (der Fernkampf spuckt jetzt): vorschnellen bzw. Rückstoß
        const e = S.enemies.find((q) => q.id === ev.id);
        if (!e || e.boss) return;
        const k = this.body(e), p = this.prey(e);
        k.wind = false;
        k.lx.target = 0; k.lz.target = 0;
        if (!p) return;
        const d = Math.hypot(p.x - e.x, p.z - e.z) || 1, dx = (p.x - e.x) / d, dz = (p.z - e.z) / d;
        this.zaehler.zuschlag++;
        if (e.def.ranged) {
          k.shove(-dx, -dz, 0.16, -0.12, 0.18);
          const y = groundHeight(e.x, e.z) + 0.6;
          fx.burst(e.x + dx * e.r, y, e.z + dz * e.r, { n: 2, kind: K.bubble, add: false, colour: k.art.goo, speed: 1.2, up: 0.6, size: 0.07, grow: 0.08, life: 0.4, dx: dx * 0.6, dz: dz * 0.6, drag: 2.5 });
        } else {
          // vor, lang gestreckt, in den Schlag gelehnt (die Feder holt ihn zurück)
          k.shove(dx, dz, 0.26, -0.14, 0.26);
          fx.piece(K.wind, e.x - dx * 0.3, groundHeight(e.x, e.z) + 0.45, e.z - dz * 0.3, dx * 6, 0, dz * 6, { size: 0.26, life: 0.22, colour: '#fff4e0', drag: 4 });
        }
        return;
      }
      case 'mod': {
        if (ev.mod !== 'sprung') return;
        const e = S.enemies.find((q) => q.id === ev.id);
        if (!e) return;
        const k = this.body(e);
        k.sq.kick(0.22 * k.omega * 1.7);
        this.later(0.36, () => this.land(ev.id, 1));
        return;
      }
      case 'mend': {
        // die Heilmade heilt: sie pulsiert, Blasen fliegen zum Ziel, das Ziel leuchtet grün auf und federt
        const a = S.enemies.find((q) => q.id === ev.from), b = S.enemies.find((q) => q.id === ev.to);
        if (!a || !b) return;
        this.zaehler.heilung++;
        const ka = this.body(a);
        ka.sq.kick(0.18 * ka.omega * 1.7);
        const ya = groundHeight(a.x, a.z) + 0.75, yb = groundHeight(b.x, b.z) + 0.6, T = 0.42;
        const n = this.n(5);
        for (let i = 0; i < n; i++) {
          const j = (Math.random() - 0.5) * 0.3;
          fx.piece(K.bubble, a.x + j, ya, a.z - j, (b.x - a.x) / T, (yb - ya) / T + 0.6, (b.z - a.z) / T, { size: 0.08 + Math.random() * 0.05, grow: 0.1, life: T, colour: '#8affd8', drag: 0, delay: i * 0.05 });
        }
        if (b.boss) return;
        this.later(T, () => {
          const kb = this.koerper.get(ev.to);
          if (!kb) return;
          kb.glow = 1;
          kb.sq.kick(0.2 * kb.omega * 1.7);
          const e2 = S.enemies.find((q) => q.id === ev.to && q.alive);
          if (e2) fx.burst(e2.x, groundHeight(e2.x, e2.z) + 0.5, e2.z, { n: 3, kind: K.star, colour: '#8affb8', colour2: '#ffffff', speed: 0.6, up: 1.8, size: 0.1, life: 0.6, spread: e2.r * 0.8 });
        });
        return;
      }
      case 'heal': return this.heldHeilt(ev.who);
      case 'secret': { if (ev.belohnung === 'heilung' && ev.menge > 0) this.heldHeilt(ev.who); return; }
      case 'hurt': {
        // der Held wird weggedrückt und federt zurück (die Sim schiebt ihn ohnehin ein Stück; das hier ist nur der Ruck)
        const b = S.blobs.find((q) => q.id === ev.who);
        if (!b) return;
        const k = this.heroBody(ev.who), m = clamp(0.5 + (ev.amount + (ev.shield ?? 0)) / 30, 0.5, 1.2) * (S.held.def.id === 'bork' ? 0.6 : 1);
        k.shove(ev.dx, ev.dz, 0.16 * m, 0, 0);
        return;
      }
      case 'special': {
        if (ev.kind !== 'fortress' || ev.phase !== 'start') return;
        // Cellular Fortress: erst zieht BORK sich zusammen (die Zellen sammeln sich), dann ploppt er mit der Hülle auf
        this.zaehler.schild++;
        const v = h.held(ev.who);
        v?.bounce(-3.4);
        this.later(0.24, () => {
          const v2 = h.held(ev.who), b = S.blobs.find((q) => q.id === ev.who);
          v2?.bounce(4.6);
          if (b) fx.ground(b.x, b.z, b.r * 0.9, b.r * 2, 0.3, '#fff6d0', K.ring, 0.7, 0.12);
        });
        return;
      }
      case 'shield': {
        const v = h.held(ev.who);
        if (ev.state === 'treffer') v?.bounce(-1.2);
        else if (ev.state === 'zerbrochen') { v?.bounce(-2.8); this.later(0.12, () => h.held(ev.who)?.bounce(2.2)); }
        else if (ev.state === 'aus') v?.bounce(1.4);
        return;
      }
      case 'kill': {
        if (ev.boss) return;
        const v = h.gegner(ev.id), e = S.enemies.find((q) => q.id === ev.id);
        if (!v) return;
        const k = this.koerper.get(ev.id), a = ART[ev.sp] ?? ART.zwick;
        const g = groundHeight(ev.x, ev.z), p = v.group.position;
        const d: Tod = {
          sp: ev.sp, art: a, t: 0, vor: v.dummy ? 0 : a.todVor, x: p.x, y: p.y, z: p.z, g, dx: k?.hdx ?? 0, dz: k?.hdz ?? 0,
          side: Math.random() < 0.5 ? -1 : 1, size: v.head / 1.35, yaw: 0, flies: !!e?.def.flies, burst: false, landed: false, trail: 0, dummy: v.dummy, miss: 0,
        };
        this.tode.set(v, d);
        this.koerper.delete(ev.id);
        this.zaehler.tod[ev.sp] = (this.zaehler.tod[ev.sp] ?? 0) + 1;
        if (!v.dummy) this.todBeginn(d);
        return;
      }
      default: return;
    }
  }

  /** der Held wird geheilt: Blasen steigen, er quetscht sich kurz und ploppt auf, ein grüner Schimmer */
  private heldHeilt(id: number) {
    const h = this.host, S = h.sim(), b = S.blobs.find((q) => q.id === id && q.alive);
    if (!b) return;
    this.zaehler.heilung++;
    const v = h.held(id), y = groundHeight(b.x, b.z);
    v?.bounce(-2.2);
    this.later(0.16, () => { const v2 = h.held(id); v2?.bounce(3.4); v2?.flash('#8affa8', 0.35); });
    const n = this.n(6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, r = b.r * 0.8;
      h.fx.piece(K.bubble, b.x + Math.cos(a) * r, y + 0.3, b.z + Math.sin(a) * r, Math.cos(a) * 0.3, 1.6 + Math.random() * 0.8, Math.sin(a) * 0.3, { size: 0.08 + Math.random() * 0.05, grow: 0.12, life: 0.7 + Math.random() * 0.3, colour: i % 2 ? '#8affd8' : '#c8ffb0', drag: 1.5, delay: 0.1 + Math.random() * 0.15 });
    }
  }

  /** die kleinen Teilchen eines Treffers, je Art */
  private trefferTeilchen(e: Enemy, dx: number, dz: number, crit: boolean) {
    const h = this.host, fx = h.fx, a = ART[e.sp] ?? ART.zwick, y = groundHeight(e.x, e.z) + 0.5 + e.r * 0.3;
    const x = e.x - dx * e.r * 0.6, z = e.z - dz * e.r * 0.6, c = crit ? 2 : 1;
    switch (e.sp) {
      case 'zwick': fx.burst(x, y, z, { n: c, kind: K.chunk, add: false, colour: '#d9782c', colour2: '#f7b35e', speed: 2.4, up: 1.2, size: 0.06, grow: 0.05, life: 0.5, grav: 12, floor: true, dx, dz, spin: 10 }); break;
      case 'falter': fx.burst(x, y + 0.2, z, { n: 2 * c, kind: K.star, colour: '#ffc6e2', colour2: '#fff2a0', speed: 1, up: 0.4, size: 0.07, life: 0.7, grav: 1.5, drag: 2.5, dx: dx * 0.6, dz: dz * 0.6 }); break;
      case 'panzer': {
        // es klirrt: helle Funken am Panzer, ein heller kurzer Klang
        fx.burst(x, y + 0.15, z, { n: 3 * c, kind: K.spark, colour: '#e6ffd0', colour2: '#ffffff', speed: 4.5, up: 0.9, size: 0.05, life: 0.18, drag: 5, dx: -dx * 0.4, dz: -dz * 0.4 });
        h.audio.play('snap', 0.25, 1.9, h.pan(e.x));
        break;
      }
      case 'spucker': fx.burst(x, y, z, { n: 2 * c, kind: K.bubble, add: false, colour: a.goo, colour2: a.goo2, speed: 1.2, up: 1, size: 0.07, grow: 0.08, life: 0.5, drag: 2.2 }); break;
      case 'heiler': fx.burst(x, y, z, { n: 2 * c, kind: K.drop, add: false, colour: a.goo, colour2: a.goo2, speed: 2, up: 1, size: 0.06, life: 0.55, grav: 11, floor: true, splat: true, dx, dz }); break;
      case 'nippel': fx.burst(x, y + 0.2, z, { n: 2 * c, kind: K.dust, add: false, colour: a.goo, colour2: a.goo2, speed: 0.8, up: 0.8, size: 0.08, grow: 0.16, life: 0.55, alpha: 0.8, drag: 2 }); break;
    }
  }

  /** ein Gegner landet (nach dem Auftauchen, nach einem Satz): quetscht sich und federt, ein wenig Staub */
  private land(id: number, k: number) {
    const b = this.koerper.get(id), e = this.host.sim().enemies.find((q) => q.id === id && q.alive);
    if (!b || !e) return;
    this.zaehler.landung++;
    b.sq.kick(-0.24 * k * b.omega * 1.7);
    this.host.fx.burst(e.x, groundHeight(e.x, e.z) + 0.1, e.z, { n: this.n(3), kind: K.dust, add: false, colour: '#e2cfb2', colour2: '#f2e4cc', speed: 1.3, up: 0.25, size: 0.15, grow: 0.38, life: 0.4, alpha: 0.7, spread: e.r * 0.7 });
  }

  /** jedes Bild, nach `Beetle.update` des lebenden Gegners: seine Federn auf seine äußere Gruppe */
  gegner(v: Beetle, e: Enemy, world: number) {
    if (e.boss) return;
    const k = this.body(e), fx = this.host.fx;
    k.miss = 0;
    // aufgetaucht: landet, sobald er aus dem Boden ist (die Figur hebt sich 0,7 s mit Überschwingen)
    if (!k.landed && k.age >= 0.62) { k.landed = true; if (!e.def.flies) this.land(e.id, 1); }
    // Losrennen / Anhalten
    const sp = e.speedNow;
    if (!k.running && sp > RUN_ON) {
      k.running = true; this.zaehler.losrennen++;
      const fx2 = Math.sin(e.yaw), fz = Math.cos(e.yaw);
      k.sq.kick(0.14 * k.omega * 1.7); k.lx.kick(-fx2 * 0.12 * k.omega); k.lz.kick(-fz * 0.12 * k.omega);
    } else if (k.running && sp < RUN_OFF) {
      k.running = false;
      const fx2 = Math.sin(e.yaw), fz = Math.cos(e.yaw);
      k.sq.kick(-0.1 * k.omega * 1.7); k.lx.kick(fx2 * 0.1 * k.omega); k.lz.kick(fz * 0.1 * k.omega);
    }
    // Ausholen (die Sim hält ihn im Zustand 'windup'): lehnt sich vom Ziel weg, ein Warnring schließt sich unter ihm
    const winding = e.state === 'windup' && e.aggro && !e.dummy;
    if (winding && !k.wind) {
      k.wind = true; this.zaehler.ausholen++;
      const dur = e.def.ranged ? WIND_RANGED : WIND_MELEE;
      fx.ground(e.x, e.z, e.r * 2.3, e.r * 1.05, dur, e.def.ranged ? '#ff9ad8' : '#ff7a4a', K.ring, 0.5, 0.1);
    } else if (!winding && k.wind) { k.wind = false; k.lx.target = 0; k.lz.target = 0; }
    if (winding) {
      const p = this.prey(e);
      if (p) {
        const d = Math.hypot(p.x - e.x, p.z - e.z) || 1, w = clamp(e.t / (e.def.ranged ? WIND_RANGED : WIND_MELEE));
        const lean = -0.16 * easeOut(w) * (e.sp === 'panzer' ? 0.5 : 1);
        k.lx.target = ((p.x - e.x) / d) * lean; k.lz.target = ((p.z - e.z) / d) * lean;
      }
    }
    k.step(world);
    this.apply(v, k, world);
  }

  /** die Federn und das Nachzittern auf die Gruppe des Gegners (Lage dazu, Größe und Neigung ganz – die Figur setzt dort nur die Lage) */
  private apply(v: Beetle, k: Koerper, _world: number) {
    const g = v.group, a = k.art, w = k.wob, s = Math.sin(k.ph);
    let sy = clamp(k.sq.x, SQ_MIN, SQ_MAX), rx = clamp(k.lz.x, -LEAN_MAX, LEAN_MAX), rz = -clamp(k.lx.x, -LEAN_MAX, LEAN_MAX), ry = 0, dy = 0, wide = 1;
    switch (a.wackel) {
      case 'zuck': ry += s * w * 0.8; break;
      case 'taumel': rz += s * w; rx += Math.cos(k.ph * 0.7) * w * 0.6; dy -= w * 0.25 * Math.abs(s); break;
      case 'klirr': rz += s * w; break;
      case 'blubb': sy *= 1 + s * w; wide = 1 - s * w * 0.5; break;
      case 'schwabbel': sy *= 1 - s * w; wide = 1 + s * w * 0.8; break;
      case 'wippe': rx += s * w; break;
    }
    // Quetschen hält das Volumen ungefähr (breiter, wenn flacher); alles zusammen nie flacher als 0,55, nie höher als 1,45
    sy = clamp(sy, 0.55, 1.45);
    const xz = wide / Math.sqrt(sy);
    g.scale.set(xz, sy, xz);
    g.rotation.set(rx, ry, rz);
    k.push(P);
    g.position.x += P.x; g.position.z += P.z; g.position.y += dy;
    // grün aufleuchten, wenn geheilt (über dem Aufblitzen der Figur)
    if (k.glow > 0) {
      const u = v.mat.uniforms.uFlash.value as THREE.Vector4, f = k.glow * k.glow * 0.7;
      if (f > u.w) u.set(GREEN.r, GREEN.g, GREEN.b, f);
    }
  }

  /** jedes Bild, nach `BlobView.update` eines Helden: Losrennen/Anhalten, der Satz seines Nahkampfs, der Ruck beim Getroffenwerden */
  held(v: BlobView, b: Fighter, world: number) {
    const k = this.heroBody(b.id), fx = this.host.fx;
    k.miss = 0;
    const sp = Math.hypot(b.vx, b.vz);
    if (!b.body && !k.running && sp > RUN_ON + 0.3) { k.running = true; this.zaehler.losrennen++; v.bounce(1.8); }
    else if (k.running && sp < RUN_OFF) { k.running = false; v.bounce(-1.5); }
    // der Satz des Nahkampfs (UMA, BORK): Fahrtstreifen hinter ihm und ein Staubstoß an den Füßen, genau wenn er losschnellt
    const a = b.body;
    if (a?.part === 'tackle' && !a.done && a !== k.snapOf) {
      const W = Math.max(0.08, a.dur - COMBAT.recover);
      if (a.t >= W * COMBAT.lungeAt) {
        k.snapOf = a;
        const d = Math.hypot(a.tx - b.x, a.tz - b.z) || 1, dx = (a.tx - b.x) / d, dz = (a.tz - b.z) / d, y = groundHeight(b.x, b.z);
        for (let i = 0; i < 2; i++) {
          const s = (i - 0.5) * 0.5;
          fx.piece(K.wind, b.x - dx * 0.5 - dz * s, y + 0.5 + i * 0.25, b.z - dz * 0.5 + dx * s, -dx * 5, 0, -dz * 5, { size: 0.3, life: 0.24, colour: '#fff6e8', drag: 5, delay: i * 0.02 });
        }
        fx.burst(b.x - dx * b.r * 0.6, y + 0.1, b.z - dz * b.r * 0.6, { n: 2, kind: K.dust, add: false, colour: '#e2cfb2', speed: 1.6, up: 0.3, size: 0.16, grow: 0.4, life: 0.36, alpha: 0.7, dx: -dx, dz: -dz });
      }
    }
    k.step(world);
    k.push(P);
    v.group.position.x += P.x; v.group.position.z += P.z;
  }

  /** jedes Bild (Zeit des Kampfs): verspätete Teile, aufräumen, wer nicht mehr da ist */
  frame(world: number) {
    if (world > 0 && this.timers.length) {
      const due: (() => void)[] = [];
      this.timers = this.timers.filter((q) => { q.t -= world; if (q.t <= 0) { due.push(q.fn); return false; } return true; });
      for (const fn of due) fn();
    }
    for (const m of [this.koerper, this.helden]) for (const [id, k] of m) if (++k.miss > 3) m.delete(id);
    for (const [v, d] of this.tode) if (++d.miss > 3) this.tode.delete(v);
  }

  /** ein Bild eines sterbenden Gegners (statt `Beetle.update(world, null, time)`): erst seine eigene Bewegung (die Figur steht dabei),
   * dann der Plopp der Figur. false = fertig, er kann weg */
  sterben(v: Beetle, world: number, time: number): boolean {
    const d = this.tode.get(v);
    if (!d) return v.update(world, null, time);
    d.miss = 0;
    const pre = d.t < d.vor;
    const keep = v.update(pre ? 0 : world, null, time);
    d.t += world;
    if (!d.dummy) this.todPose(v, d, world);
    if (pre) (v.mat.uniforms.uFlash.value as THREE.Vector4).w = 0.6 * Math.exp(-d.t * 6);
    if (!keep) {
      this.tode.delete(v);
      this.zaehler.todFertig[d.sp] = (this.zaehler.todFertig[d.sp] ?? 0) + 1;
    }
    return keep;
  }

  /** gerade sterbend (für die Prüfung) */
  get sterbende() { return this.tode.size; }

  /** der Augenblick des Todes: die ersten Teilchen und Klänge je Art */
  private todBeginn(d: Tod) {
    const h = this.host, fx = h.fx, a = d.art, y = d.g + 0.5 * d.size, p = h.pan(d.x);
    switch (a.tod) {
      case 'umkippen':
        fx.burst(d.x, y, d.z, { n: this.n(3), kind: K.chunk, add: false, colour: '#d9782c', colour2: '#fff0c2', speed: 2.6, up: 1.6, size: 0.07, grow: 0.05, life: 0.6, grav: 13, floor: true, spin: 10 });
        h.audio.play('snap', 0.35, 0.8, p);
        break;
      case 'trudeln': h.audio.play('pop', 0.35, 1.5, p); break;
      case 'platten': h.audio.play('snap', 0.3, 1.6, p); break;
      case 'zerplatzen': h.audio.play('spit', 0.3, 0.7, p); break;
      case 'zerfliessen':
        fx.burst(d.x, y, d.z, { n: this.n(4), kind: K.drop, add: false, colour: a.goo, colour2: a.goo2, speed: 2, up: 0.6, size: 0.08, life: 0.6, grav: 10, floor: true, splat: true });
        h.audio.play('merge', 0.4, 1.3, p);
        break;
      case 'verpuffen': {
        const n = this.n(5);
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * TAU + Math.random() * 0.4;
          fx.piece(K.dust, d.x + Math.cos(ang) * 0.3, y + 0.3, d.z + Math.sin(ang) * 0.3, Math.cos(ang) * 0.9, 0.9 + Math.random() * 0.6, Math.sin(ang) * 0.9, { size: 0.12, grow: 0.3, life: 0.9, colour: Math.random() < 0.5 ? a.goo : a.goo2, drag: 2, alpha: 0.85 });
        }
        fx.burst(d.x, y + 0.5, d.z, { n: 3, kind: K.star, colour: a.goo2, colour2: '#ffffff', speed: 0.6, up: 1.4, size: 0.08, life: 0.7, spread: 0.4 });
        break;
      }
    }
  }

  /** die eigene Todesbewegung je Art auf die äußere Gruppe (die Figur darunter steht still bzw. ploppt danach) */
  private todPose(v: Beetle, d: Tod, world: number) {
    const g = v.group, a = d.art, fx = this.host.fx, t = d.t, k = d.vor > 0 ? clamp(t / d.vor) : 1, H = 0.42 * d.size;
    // es rutscht noch ein Stück in Richtung des letzten Treffers
    const slide = 0.35 * (1 - Math.exp(-t * 6));
    let x = d.x + d.dx * slide, z = d.z + d.dz * slide, y = d.y, sx = 1, sy = 1, rx = 0, ry = 0, rz = 0;
    switch (a.tod) {
      case 'umkippen': {
        // hüpft hoch und fällt auf den Rücken (um den Fußpunkt gedreht, darum angehoben, damit er nicht im Boden steckt)
        const th = 2.5 * easeOut(k) * d.side;
        rz = th;
        y = d.g + Math.sin(k * Math.PI) * 0.32 + H * (1 - Math.cos(th));
        if (k >= 1 && !d.landed) { d.landed = true; fx.burst(x, d.g + 0.1, z, { n: this.n(3), kind: K.dust, add: false, colour: '#e2cfb2', speed: 1.4, up: 0.3, size: 0.16, grow: 0.4, life: 0.4, alpha: 0.7 }); }
        break;
      }
      case 'trudeln': {
        // trudelt dreht sich und fällt in Spiralen herab, verliert Schuppen; unten ein Staubwölkchen
        const tt = Math.min(t, d.vor);
        ry = tt * 8; rz = Math.sin(tt * 7) * 0.7 * (1 - k * 0.3); rx = 0.5 * k;
        y = d.g + (d.y - d.g) * (1 - easeIn(k)) + Math.sin(tt * 11) * 0.05 * (1 - k);
        x += Math.cos(tt * 8) * 0.25 * (1 - k); z += Math.sin(tt * 8) * 0.25 * (1 - k);
        d.trail -= world;
        if (k < 1 && d.trail <= 0 && world > 0) {
          d.trail = 0.07 / Math.max(0.4, fx.density);
          fx.burst(x, y + 0.4, z, { n: 1, kind: K.star, colour: a.goo, colour2: a.goo2, speed: 0.3, up: 0.1, size: 0.07, life: 0.55, grav: 1.2, drag: 2 });
        }
        if (k >= 1 && !d.landed) { d.landed = true; fx.burst(x, d.g + 0.1, z, { n: this.n(3), kind: K.dust, add: false, colour: '#f6d8ea', speed: 1.2, up: 0.3, size: 0.15, grow: 0.36, life: 0.4, alpha: 0.7 }); }
        break;
      }
      case 'platten': {
        // rüttelt (immer stärker), dann springt der Panzer in Platten auseinander
        rz = Math.sin(t * 55) * 0.07 * k * (k < 1 ? 1 : 0); y = d.y + Math.abs(Math.sin(t * 40)) * 0.03 * k * (k < 1 ? 1 : 0);
        if (k >= 1 && !d.burst) {
          d.burst = true;
          const n = this.n(7), c = d.g + 0.6 * d.size;
          for (let i = 0; i < n; i++) {
            const ang = (i / n) * TAU + Math.random() * 0.5, sp = 2.4 + Math.random() * 1.6;
            fx.piece(K.chunk, x + Math.cos(ang) * 0.3, c, z + Math.sin(ang) * 0.3, Math.cos(ang) * sp, 2.6 + Math.random() * 1.6, Math.sin(ang) * sp, { size: 0.12 + Math.random() * 0.06, life: 0.9 + Math.random() * 0.3, colour: i % 3 === 2 ? a.goo2 : a.goo, grav: 14, drag: 0.5, floor: true, spin: 9 });
          }
          fx.burst(x, c, z, { n: 3, kind: K.chunk, add: false, colour: '#ffd27a', speed: 2.2, up: 1.8, size: 0.06, grow: 0.04, life: 0.7, grav: 13, floor: true, spin: 12 });
          fx.ground(x, z, 0.3, 1.4, 0.3, a.goo2, K.ring, 0.7, 0.12);
          this.host.audio.play('crack', 0.6, 1.25, this.host.pan(x));
        }
        break;
      }
      case 'zerplatzen': {
        // bläht sich auf (blubbert), dann platzt er: Glibber, Blasen, ein grüner Fleck – und was übrig ist, ploppt klein weg
        const bloat = k < 1 ? 1 + 0.38 * easeIn(k) + Math.sin(t * 40) * 0.05 * k : 0.55;
        sx = bloat; sy = k < 1 ? bloat * (1 + 0.05 * Math.sin(t * 40 + 1)) : 0.55;
        if (k >= 1 && !d.burst) {
          d.burst = true;
          const c = d.g + 0.55 * d.size;
          fx.burst(x, c, z, { n: this.n(9), kind: K.drop, add: false, colour: a.goo, colour2: a.goo2, speed: 4, up: 1.3, size: 0.1, life: 0.8, grav: 13, drag: 0.5, floor: true, splat: true });
          fx.burst(x, c, z, { n: this.n(4), kind: K.bubble, add: false, colour: a.goo, speed: 1.4, up: 1.2, size: 0.08, grow: 0.12, life: 0.6, drag: 2 });
          fx.burst(x, c, z, { n: 1, kind: K.star, colour: '#ffffff', speed: 0, up: 0, size: 0.7, grow: 0.2, life: 0.12 });
          fx.splat(x, z, 0.8 * d.size, new THREE.Color(a.goo).multiplyScalar(0.85), 6);
          this.host.audio.play('splash', 0.55, 1.2, this.host.pan(x));
        }
        break;
      }
      case 'zerfliessen': {
        // sackt in sich zusammen, wird flach und breit, sinkt zu Boden; Blasen steigen, eine Pfütze bleibt
        const f = easeOut(k);
        sy = 1 - 0.68 * f; sx = 1 + 0.6 * f;
        y = d.y + (d.g - 0.04 - d.y) * f;
        d.trail -= world;
        if (k < 1 && d.trail <= 0 && world > 0) {
          d.trail = 0.12 / Math.max(0.4, fx.density);
          fx.piece(K.bubble, x + (Math.random() - 0.5) * 0.6, y + 0.2, z + (Math.random() - 0.5) * 0.6, 0, 1 + Math.random() * 0.6, 0, { size: 0.06 + Math.random() * 0.04, grow: 0.08, life: 0.6, colour: a.goo, drag: 1.5 });
        }
        if (k >= 1 && !d.burst) { d.burst = true; fx.splat(x, z, 1.0 * d.size, new THREE.Color(a.goo).multiplyScalar(0.8), 6); }
        break;
      }
      case 'verpuffen': {
        // ein kurzes Zucken nach oben; sein Zusammensacken macht die Figur selbst (nippel.ts)
        sy = 1 + 0.12 * Math.sin(k * Math.PI);
        break;
      }
    }
    g.scale.set(sx, sy, sx);
    g.rotation.set(rx, ry, rz);
    g.position.set(x, y, z);
  }
}
