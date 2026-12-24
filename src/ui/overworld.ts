/** What floats over the fight and must never lie on top of itself: one message at a time, and damage numbers that make room. */
import { clamp } from '../core/math.ts';

export interface Box { l: number; t: number; r: number; b: number }
const hits = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

interface Message { el: HTMLElement; seconds: number; rank: number; patience: number; shown?: () => void }

/** a single place under the header; the bigger news goes first, small hints give up if they wait too long */
export class Herald {
  private queue: (Message & { waited: number })[] = [];
  private now: (Message & { left: number }) | null = null;
  private host: HTMLElement;

  constructor(host: HTMLElement) { this.host = host; }

  say(m: Message) {
    // newer news of the same weight replaces what is still waiting
    this.queue = this.queue.filter((q) => q.rank !== m.rank);
    this.queue.push({ ...m, waited: 0 });
    this.queue.sort((a, b) => b.rank - a.rank);
    if (this.now && this.now.rank < m.rank) this.drop();
  }

  step(dt: number, hold: boolean) {
    if (this.now) {
      this.now.left -= dt;
      if (this.now.left <= 0 || hold) this.drop();
    }
    for (const q of this.queue) q.waited += dt;
    this.queue = this.queue.filter((q) => q.waited <= q.patience);
    if (hold || this.now) return;
    const next = this.queue.shift();
    if (!next) return;
    this.now = { ...next, left: next.seconds };
    next.el.style.setProperty('--dur', `${next.seconds}s`);
    this.host.appendChild(next.el);
    next.shown?.();
  }

  private drop() { this.now?.el.remove(); this.now = null; }
  clear() { this.drop(); this.queue = []; }
  box(): Box | null {
    if (!this.now) return null;
    const r = this.now.el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }
}

interface Num { el: HTMLElement; t: number; x: number; y: number; z: number; drift: number; lift: number; value: number; sign: string; crit: boolean; kind: string; cls: string; /** Auftrag 003: words instead of a number (cls 'wort') */ word?: string }

const LIFE = 0.85;
/** words (a value level-up's gain) stay longer – they have to be read */
const WORD_LIFE = 1.7;
const lifeOf = (n: Num) => (n.word ? WORD_LIFE : LIFE);

/** numbers hop up, hang and fade; hits on the same spot add up instead of stacking */
export class Floaters {
  private list: Num[] = [];
  private pool: HTMLElement[] = [];
  private host: HTMLElement;

  constructor(host: HTMLElement) { this.host = host; }

  /** `colour`: only for words (cls 'wort', Auftrag 003): any text, in this colour, never summed up with others */
  add(x: number, y: number, z: number, text: string, cls: string, colour?: string) {
    const m = /^([+-]?)(\d+)(!?)$/.exec(text);
    if (!m && /\bwort\b/.test(cls)) { this.addWord(x, y, z, text, cls, colour); return; }
    if (!m) return;
    const sign = m[1], value = Number(m[2]), crit = m[3] === '!';
    const kind = sign === '-' ? 'taken' : sign === '+' ? 'mend' : 'dealt';
    const same = this.list.find((n) => n.kind === kind && n.t < 0.4 && Math.hypot(n.x - x, n.z - z) < 1.2);
    if (same) {
      same.value += value;
      same.t = 0.08;
      if (crit) { same.crit = true; same.cls = cls; }
      this.write(same);
      return;
    }
    if (this.list.length >= 6) this.free(this.list.findIndex((n) => !n.crit) >= 0 ? this.list.findIndex((n) => !n.crit) : 0);
    let el = this.pool.pop();
    if (!el) {
      el = document.createElement('div');
      el.appendChild(document.createElement('span'));
      this.host.appendChild(el);
    }
    el.style.display = 'block';
    el.style.opacity = '0';
    const n: Num = { el, t: 0, x, y, z, drift: (Math.random() - 0.5) * 16, lift: 0, value, sign, crit, kind, cls };
    this.write(n);
    this.list.push(n);
  }

  private addWord(x: number, y: number, z: number, word: string, cls: string, colour?: string) {
    if (this.list.length >= 6) this.free(this.list.findIndex((n) => !n.crit && !n.word) >= 0 ? this.list.findIndex((n) => !n.crit && !n.word) : 0);
    let el = this.pool.pop();
    if (!el) {
      el = document.createElement('div');
      el.appendChild(document.createElement('span'));
      this.host.appendChild(el);
    }
    el.style.display = 'block';
    el.style.opacity = '0';
    el.style.setProperty('--c', colour ?? '#ffffff');
    const n: Num = { el, t: 0, x, y, z, drift: 0, lift: 0, value: 0, sign: '', crit: false, kind: 'wort', cls, word };
    this.write(n);
    this.list.push(n);
  }

  private write(n: Num) {
    n.el.className = `num ${n.cls}`;
    n.el.firstElementChild!.textContent = n.word ?? `${n.sign}${n.value}${n.crit ? '!' : ''}`;
  }

  private free(i: number) {
    const [n] = this.list.splice(i, 1);
    if (!n) return;
    n.el.style.display = 'none';
    this.pool.push(n.el);
  }

  clear() { while (this.list.length) this.free(0); }

  /** `taken` are places that are already used: health tags, the message, panels */
  step(dt: number, project: (x: number, y: number, z: number) => [number, number], taken: Box[]) {
    const used = [...taken];
    for (const n of this.list) {
      n.t += dt;
      const [px, py] = project(n.x, n.y, n.z);
      const up = n.t < 0.22 ? 34 * (1 - (1 - n.t / 0.22) ** 3) : 34 + (n.t - 0.22) * 14;
      const pop = n.t < 0.1 ? 0.5 + (n.t / 0.1) * 0.75 : n.t < 0.22 ? 1.25 - ((n.t - 0.1) / 0.12) * 0.25 : 1;
      const size = n.word ? 22 : n.crit ? 27 : n.cls.includes('huge') ? 28 : n.kind === 'dealt' ? 19 : 17;
      const w = n.el.firstElementChild!.textContent!.length * size * 0.56 + 6, h = size * 1.05;
      const x = px + n.drift * n.t;
      const box = (): Box => ({ l: x - w / 2, t: py - up - n.lift - h / 2, r: x + w / 2, b: py - up - n.lift + h / 2 });
      for (let i = 0; i < 5 && used.some((u) => hits(box(), u)); i++) n.lift += h * 0.8;
      // better gone than on top of something or half off the screen
      const crowded = box().t < 6 || used.some((u) => hits(box(), u));
      if (!crowded) used.push(box());
      n.el.style.transform = `translate3d(${x.toFixed(1)}px, ${(py - up - n.lift).toFixed(1)}px, 0) translate(-50%, -50%) scale(${pop.toFixed(2)})`;
      // words are never hidden for crowding (they are rare and must be read); they only climb over what is there
      n.el.style.opacity = crowded && !n.word ? '0' : String(clamp((lifeOf(n) - n.t) / 0.22));
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].t > lifeOf(this.list[i])) this.free(i);
  }
}
