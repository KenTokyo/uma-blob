/** The floating effects of the interface: sparks with weight, soft flashes, drawn lines. One layer, nothing drawn when nothing shows. */
import { Layer, Light, LIGHT_FLOATS, MAX_LIGHTS } from './layer.ts';
import { SparkPool, type RGB } from './sparks.ts';

export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type Timed = { t: number; dur: number; tag: string; draw: (k: number, t: number) => void };

export class UiFx {
  private layer: Layer;
  private sparks = new SparkPool();
  private lights = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
  private n = 0;
  private timed: Timed[] = [];
  private time = 0;
  private idle = true;

  constructor(parent: HTMLElement) {
    this.layer = new Layer(parent);
    this.sparks.scale = 1;
  }

  private light(kind: number, x: number, y: number, a: number, b: number, s0: number, colour: RGB, s1 = 0, w = 0, param = 0) {
    if (this.n >= MAX_LIGHTS) return;
    const o = this.n++ * LIGHT_FLOATS, d = this.lights;
    d[o] = x; d[o + 1] = y; d[o + 2] = a; d[o + 3] = b;
    d[o + 4] = kind; d[o + 5] = s0; d[o + 6] = s1; d[o + 7] = w;
    d[o + 8] = colour[0]; d[o + 9] = colour[1]; d[o + 10] = colour[2]; d[o + 11] = param;
  }

  private add(dur: number, tag: string, draw: Timed['draw'], delay = 0) {
    this.timed.push({ t: -delay, dur, tag, draw });
  }

  burst(x: number, y: number, colour: string, n = 24, speed = 340, tag = '', delay = 0) {
    const c = rgb(colour);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = speed * rnd(0.25, 1);
      this.sparks.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25, life: rnd(0.45, 1.05), r: rnd(1.1, 2.6), colour: c, sink: rnd(60, 240), drag: rnd(2.6, 4.6), wait: delay, tag });
    }
  }

  /** a shower along the edge of an element */
  rim(el: Element, colour: string, n = 40, tag = '') {
    const r = el.getBoundingClientRect(), c = rgb(colour);
    for (let i = 0; i < n; i++) {
      const side = Math.random();
      const x = side < 0.5 ? rnd(r.left, r.right) : side < 0.75 ? r.left : r.right;
      const y = side < 0.5 ? (side < 0.25 ? r.top : r.bottom) : rnd(r.top, r.bottom);
      const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2), l = Math.hypot(dx, dy) || 1;
      this.sparks.emit({ x, y, vx: (dx / l) * rnd(40, 220), vy: (dy / l) * rnd(40, 220), life: rnd(0.4, 1.1), r: rnd(1, 2.4), colour: c, sink: rnd(-40, 80), tag, wait: Math.random() * 0.12 });
    }
  }

  fly(from: [number, number], to: () => [number, number], colour: string, n = 14, tag = '', life = 0.7) {
    const c = rgb(colour);
    for (let i = 0; i < n; i++) this.sparks.send({ from: [from[0] + rnd(-14, 14), from[1] + rnd(-14, 14)], to, bow: rnd(-110, 110), lift: rnd(20, 100) }, life * rnd(0.8, 1.2), rnd(1.4, 2.8), c, i * 0.015, tag);
  }

  flash(x: number, y: number, rx: number, ry: number, colour: string, strength = 1, dur = 0.5, tag = '', delay = 0) {
    const c = rgb(colour);
    this.add(dur, tag, (k) => this.light(Light.Glow, x, y, rx * (0.7 + k * 0.5), ry * (0.7 + k * 0.5), strength * (1 - k) ** 2 * Math.min(1, k * 14), c), delay);
  }

  flare(x: number, y: number, size: number, colour: string, dur = 0.55, tag = '', delay = 0) {
    const c = rgb(colour);
    this.add(dur, tag, (k) => this.light(Light.Flare, x, y, size * (0.5 + k * 0.8), size * 0.55 * (0.5 + k), (1 - k) ** 1.5 * Math.min(1, k * 10), c), delay);
  }

  /** a breathing light behind an element while it stands */
  halo(el: HTMLElement, colour: string, strength: number, tag: string, delay = 0) {
    const c = rgb(colour);
    const ph = Math.random() * 6;
    this.add(1e9, tag, (_k, t) => {
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const s = strength * Math.min(1, t * 2) * (0.82 + 0.18 * Math.sin(t * 2.4 + ph));
      this.light(Light.Glow, r.left + r.width / 2, r.top + r.height / 2, r.width * 0.5, r.height * 0.42, s, c);
      if (Math.random() < strength * 0.12) this.sparks.emit({ x: rnd(r.left + 8, r.right - 8), y: r.bottom - rnd(0, 20), vx: rnd(-12, 12), vy: rnd(-70, -30), life: rnd(0.8, 1.6), r: rnd(0.9, 1.9), colour: c, sink: -30, drag: 0.8, tag });
    }, delay);
  }

  /** a bright head runs round the element's frame and leaves a fine line */
  trace(el: Element, colour: string, dur = 0.7, hold = 0.5, delay = 0, tag = '') {
    const c = rgb(colour);
    this.add(dur + hold + 0.35, tag, (_k, t) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, rad = Math.min(18, r.height / 3);
      const head = Math.min(1, t / dur), out = 1 - Math.max(0, (t - dur - hold) / 0.35);
      for (const side of [-1, 1]) {
        const x = (d: number) => cx + side * d;
        const w = r.width / 2;
        const pts: [number, number][] = [[cx, r.top], [x(w - rad), r.top], [x(w - rad * 0.3), r.top + rad * 0.3], [x(w), r.top + rad], [x(w), r.bottom - rad], [x(w - rad * 0.3), r.bottom - rad * 0.3], [x(w - rad), r.bottom], [cx, r.bottom]];
        let total = 0;
        const len: number[] = [];
        for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); len.push(l); total += l; }
        const upto = (1 - (1 - head) ** 3) * total;
        let run = 0;
        for (let i = 0; i < len.length && run < upto; i++) {
          const a = pts[i], b = pts[i + 1], k = Math.min(1, (upto - run) / (len[i] || 1));
          const s0 = (0.25 + 0.9 * Math.max(0, 1 - (upto - run) / 120)) * out;
          const s1 = (0.25 + 0.9 * Math.max(0, 1 - (upto - run - len[i] * k) / 120)) * out;
          this.light(Light.Line, a[0], a[1], a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, s0, c, s1, 1.3);
          run += len[i];
        }
      }
    }, delay);
  }

  get busy() { return this.timed.length > 0 || this.sparks.alive > 0; }

  forget(tag: string) {
    this.timed = this.timed.filter((t) => t.tag !== tag);
    this.sparks.clear(tag);
  }

  step(dt: number) {
    if (!this.layer.ok) return;
    if (!this.timed.length && !this.sparks.alive) {
      if (!this.idle) { this.layer.hide(); this.idle = true; }
      return;
    }
    this.idle = false;
    this.time += dt;
    this.n = 0;
    const live: Timed[] = [];
    for (const f of this.timed) {
      f.t += dt;
      if (f.t >= f.dur) continue;
      live.push(f);
      if (f.t > 0) f.draw(f.t / f.dur, f.t);
    }
    this.timed = live;
    this.sparks.step(dt);
    this.layer.draw(this.time, this.sparks.data, this.sparks.count, this.lights, this.n);
  }
}
