/**
 * The sparks of the interface: one capped pool. Every spark is decided once at birth and its place is worked out from
 * its age alone (drag, lift or fall, a slow wobble), drawn as a short streak from where it just was: white hot when
 * young, then its own colour, cooling into a dull red before it goes dark. Some fly a bowed path from one place to
 * another instead (a piece going onto the hunter). Places are CSS pixels of the window. No GPU in here.
 */
export type RGB = readonly [number, number, number];

export const MAX_SPARKS = 520;
/** numbers a spark takes in the buffer: from (2), to (2), radius, strength, spare (2), colour (3), spare */
export const SPARK_FLOATS = 12;
/** the orange of iron fresh from the forge */
export const FORGE: RGB = [1, 0.55, 0.16];

export interface Birth {
  x: number; y: number; vx: number; vy: number;
  life: number; r: number; colour: RGB;
  /** how fast the air stops it */
  drag?: number;
  /** where it drifts to in the end: negative rises, positive falls (px per second) */
  sink?: number;
  wob?: number;
  bright?: number;
  /** waits this long before it is born */
  wait?: number;
  /** whose it is, so that one owner can take theirs away again */
  tag?: string;
}

export interface Flight {
  from: [number, number];
  /** asked each picture: the eye may be moving */
  to: () => [number, number];
  /** how far the path bows out sideways, and lifts (px) */
  bow: number; lift: number;
}

interface Spark {
  x: number; y: number; vx: number; vy: number; t: number; life: number; r: number; k: number; sink: number; wob: number; f: number; ph: number;
  c: RGB; bright: number; flare: number; live: boolean; tag: string; way: Flight | null;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export class SparkPool {
  readonly data = new Float32Array(MAX_SPARKS * SPARK_FLOATS);
  /** how many of `data` are to be drawn */
  count = 0;
  /** how many are born or waiting */
  alive = 0;
  /** sparks grow with the window: sizes and speeds are given for a window 760 high */
  scale = 1;
  private pool: Spark[] = [];
  private next = 0;

  constructor() {
    for (let i = 0; i < MAX_SPARKS; i++) this.pool.push({ x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0, r: 1, k: 1, sink: 0, wob: 0, f: 1, ph: 0, c: FORGE, bright: 1, flare: -1, live: false, tag: '', way: null });
  }

  private take() {
    // the next free place; when all are taken the oldest in turn is given up
    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = this.pool[(this.next + i) % MAX_SPARKS];
      if (!p.live) { this.next = (this.next + i + 1) % MAX_SPARKS; this.alive++; return p; }
    }
    const p = this.pool[this.next];
    this.next = (this.next + 1) % MAX_SPARKS;
    return p;
  }

  emit(b: Birth) {
    const p = this.take(), s = this.scale;
    p.x = b.x; p.y = b.y; p.vx = b.vx * s; p.vy = b.vy * s; p.t = -(b.wait ?? 0); p.life = b.life; p.r = b.r * s;
    p.k = b.drag ?? 2.4; p.sink = (b.sink ?? -34) * s; p.wob = (b.wob ?? 5) * s; p.f = rnd(0.7, 2.6); p.ph = Math.random() * 6.28;
    p.c = b.colour; p.bright = b.bright ?? rnd(0.75, 1.2); p.flare = Math.random() < 0.07 ? rnd(0.12, 0.5) : -1;
    p.live = true; p.tag = b.tag ?? ''; p.way = null;
  }

  /** one that flies from a place to another along a bow */
  send(way: Flight, life: number, r: number, colour: RGB, wait = 0, tag = '') {
    this.emit({ x: way.from[0], y: way.from[1], vx: 0, vy: 0, life, r, colour, wait, tag, wob: rnd(1, 5), bright: rnd(0.9, 1.35) });
    const p = this.pool[(this.next + MAX_SPARKS - 1) % MAX_SPARKS];
    p.way = way; p.flare = -1;
  }

  clear(tag?: string) {
    for (const p of this.pool) if (p.live && (tag === undefined || p.tag === tag)) { p.live = false; this.alive--; }
    if (!this.alive) this.count = 0;
  }

  private at(p: Spark, t: number, to: [number, number] | null, out: Float32Array, o: number) {
    const wx = p.wob * (Math.sin(p.f * t * 6.28 + p.ph) - Math.sin(p.ph)), wy = p.wob * 0.6 * (Math.cos(p.f * t * 4.4 + p.ph * 2) - Math.cos(p.ph * 2));
    if (p.way && to) {
      const u = Math.min(1, t / p.life), s = u * u * (3 - 2 * u) * 0.55 + u * u * u * 0.45, a = p.way.from;
      const dx = to[0] - a[0], dy = to[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const cx = a[0] + dx * 0.4 - (dy / len) * p.way.bow, cy = a[1] + dy * 0.4 + (dx / len) * p.way.bow - p.way.lift;
      const q = 1 - s, calm = Math.sin(Math.PI * u);
      out[o] = q * q * a[0] + 2 * q * s * cx + s * s * to[0] + wx * calm;
      out[o + 1] = q * q * a[1] + 2 * q * s * cy + s * s * to[1] + wy * calm;
      return;
    }
    const e = (1 - Math.exp(-p.k * t)) / p.k, ey = p.sink / p.k;
    out[o] = p.x + p.vx * e + wx;
    out[o + 1] = p.y + (p.vy - ey) * e + p.sink * t / p.k + wy;
  }

  /** ages everything and writes what can be seen into `data` */
  step(dt: number) {
    const d = this.data;
    let n = 0;
    if (!this.alive) { this.count = 0; return; }
    for (const p of this.pool) {
      if (!p.live) continue;
      p.t += dt;
      if (p.t >= p.life) { p.live = false; this.alive--; continue; }
      if (p.t <= 0) continue;
      const u = p.t / p.life, o = n * SPARK_FLOATS, to = p.way ? p.way.to() : null;
      let a = p.bright * smooth(0, 0.06, u) * (p.way ? 1 - smooth(0.86, 1, u) : 1 - smooth(0.55, 1, u));
      a *= 0.76 + 0.24 * Math.sin(p.t * 37 + p.ph) * Math.sin(p.t * 23 + p.ph * 2);
      let r = p.r;
      if (p.flare >= 0) { const b = Math.exp(-(((p.t - p.flare) / 0.045) ** 2)); a *= 1 + 2.4 * b; r *= 1 + 0.9 * b; }
      this.at(p, p.t, to, d, o + 2);
      this.at(p, Math.max(0, p.t - (p.way ? 0.048 : 0.05)), to, d, o);
      const young = p.way ? 0.35 : 1 - smooth(0, 0.38, u), old = p.way ? 0 : smooth(0.5, 1, u), c = p.c;
      d[o + 4] = r * (1 - 0.42 * u);
      d[o + 5] = a;
      d[o + 8] = c[0] + (1 - c[0]) * young * 0.85;
      d[o + 9] = (c[1] + (0.93 - c[1]) * young * 0.8) * (1 - old * 0.72);
      d[o + 10] = (c[2] + (0.74 - c[2]) * young * 0.65) * (1 - old * 0.8);
      n++;
    }
    this.count = n;
  }
}
