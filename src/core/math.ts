export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
/** frame-rate independent approach */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const dampAngle = (a: number, b: number, rate: number, dt: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return a + d * (1 - Math.exp(-rate * dt));
};
export const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
export const easeIn = (k: number) => clamp(k) ** 3;
export const easeBack = (k: number) => { const c = 1.9, x = clamp(k) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
export const easeElastic = (k: number) => { const x = clamp(k); return x === 0 || x === 1 ? x : 2 ** (-9 * x) * Math.sin((x * 9 - 0.75) * (TAU / 3)) + 1; };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** critically-bouncy spring for jelly values */
export class Spring {
  v = 0;
  x: number;
  target: number;
  k: number;
  d: number;
  constructor(x = 0, k = 180, d = 12) { this.x = x; this.target = x; this.k = k; this.d = d; }
  step(dt: number) {
    const n = Math.ceil(dt / 0.008) || 1, h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((this.target - this.x) * this.k - this.v * this.d) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v: number) { this.v += v; }
}

const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise2(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), ux), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), ux), uy);
}
export function noise3(x: number, y: number, z: number) {
  return (noise2(x + z * 0.71, y - z * 0.37) + noise2(y + 5.2, z + x * 0.53)) * 0.5;
}
