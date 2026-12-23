// Little lights for the moments that matter (a wish leaves, a wish is done). One canvas over the stage that
// only works while something flies; colours come from the game's variables.

interface Bit { x: number; y: number; vx: number; vy: number; life: number; age: number; size: number; colour: string; to?: [number, number]; from?: [number, number]; bend?: number }

export class Sparks {
  readonly canvas = document.createElement('canvas');
  private bits: Bit[] = [];
  private raf = 0;
  private last = 0;

  constructor(private root: HTMLElement) {
    this.canvas.className = 'sk-sparks';
    this.canvas.setAttribute('aria-hidden', 'true');
  }

  private colours() {
    const css = getComputedStyle(this.root);
    return ['--sk-accent', '--sk-spark', '--sk-ink'].map((v) => css.getPropertyValue(v).trim()).filter(Boolean);
  }

  /** a bloom of light at a point of the window */
  burst(x: number, y: number, n = 26, force = 190) {
    const colours = this.colours();
    for (let i = 0; i < n && this.bits.length < 260; i++) {
      const a = Math.random() * Math.PI * 2, v = force * (0.35 + Math.random() * 0.75);
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.55 + Math.random() * 0.45, age: 0, size: 2 + Math.random() * 3.5, colour: colours[i % colours.length] });
    }
    this.run();
  }

  /** a few lights carry something from here to there */
  fly(from: [number, number], to: [number, number], n = 16) {
    const colours = this.colours();
    for (let i = 0; i < n && this.bits.length < 260; i++)
      this.bits.push({ x: from[0], y: from[1], vx: 0, vy: 0, life: 0.5 + Math.random() * 0.28, age: -i * 0.014, size: 2.5 + Math.random() * 3, colour: colours[i % colours.length], from, to, bend: (Math.random() - 0.5) * 220 });
    this.run();
  }

  private run() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.step);
  }

  private step = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    const box = this.root.getBoundingClientRect();
    const W = Math.round(box.width * dpr), H = Math.round(box.height * dpr);
    if (c.width !== W || c.height !== H) (c.width = W), (c.height = H);
    const pen = c.getContext('2d')!;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, W, H);
    pen.setTransform(dpr, 0, 0, dpr, -box.left * dpr, -box.top * dpr);
    pen.globalCompositeOperation = 'lighter';
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    for (const b of this.bits) {
      if (b.age < 0) continue;
      const k = b.age / b.life;
      if (b.to && b.from) {
        const e = k * k * (3 - 2 * k), side = Math.sin(k * Math.PI) * b.bend!;
        b.x = b.from[0] + (b.to[0] - b.from[0]) * e + side;
        b.y = b.from[1] + (b.to[1] - b.from[1]) * e - Math.abs(side) * 0.3;
      } else {
        b.vx *= 1 - 3 * dt;
        b.vy = b.vy * (1 - 3 * dt) + 190 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
      const r = b.size * (b.to ? 0.6 + Math.sin(k * Math.PI) * 0.7 : 1 - k * 0.7);
      pen.globalAlpha = 1 - k * k;
      pen.fillStyle = b.colour;
      pen.beginPath();
      pen.arc(b.x, b.y, r, 0, Math.PI * 2);
      pen.fill();
      pen.globalAlpha *= 0.3;
      pen.beginPath();
      pen.arc(b.x, b.y, r * 2.4, 0, Math.PI * 2);
      pen.fill();
    }
    this.raf = this.bits.length ? requestAnimationFrame(this.step) : 0;
    if (!this.raf) pen.clearRect(box.left, box.top, box.width, box.height);
  };

  dispose() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }
}
