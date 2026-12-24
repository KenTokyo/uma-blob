/** A small interpreter for the GLSL ES 3.00 the planets use: it turns a shader's source (the real text the game sends to the graphics chip, with its
 * `#define`s) into a JavaScript function and runs it on the processor, one vertex or one pixel at a time. That is how tools/vorschau-planet.mts can draw
 * the planets without a browser and without a graphics card: the very same shader code produces the picture, only slowly.
 *
 * What it knows (and nothing more – an unknown thing stops with a clear message):
 *   - the preprocessor: `#define NAME value`, `#if / #elif / #else / #endif`, `#ifdef`, `defined()`
 *   - types float, int, bool, vec2/3/4, mat3/4; constants, uniforms, varyings and globals; functions with in-parameters
 *   - `if / else`, `for`, `return`, `break`, `continue`, `discard`; every operator; swizzles (also assigned); constructors
 *   - the built-ins the planet shaders use (and their near relatives); `fwidth` is answered from the neighbouring pixels (two-pass, see `Frame`)
 * Values are plain: a number, a boolean, an array for vectors, `Mat` for matrices (column-major, like the chip). Nothing is changed in place, so sharing is safe.
 * It checks the logic and shows the look; it is not a GPU: no texture units, no precision rules, no derivatives except `fwidth`/`dFdx`/`dFdy`. */

// ================================================================ values
export class Mat {
  n: number;
  e: number[];
  constructor(n: number, e: number[]) { this.n = n; this.e = e; }
}
export type Val = number | boolean | number[] | Mat;

type F2 = (x: number, y: number) => number;
type F1 = (x: number) => number;
type F3 = (x: number, y: number, z: number) => number;

/** componentwise f over scalars and vectors; a scalar is spread over the vector */
function bin(f: F2, a: any, b: any): any {
  if (typeof a === 'number') {
    if (typeof b === 'number') return f(a, b);
    switch (b.length) {
      case 3: return [f(a, b[0]), f(a, b[1]), f(a, b[2])];
      case 2: return [f(a, b[0]), f(a, b[1])];
      case 4: return [f(a, b[0]), f(a, b[1]), f(a, b[2]), f(a, b[3])];
      default: return b.map((y: number) => f(a, y));
    }
  }
  if (typeof b === 'number') {
    switch (a.length) {
      case 3: return [f(a[0], b), f(a[1], b), f(a[2], b)];
      case 2: return [f(a[0], b), f(a[1], b)];
      case 4: return [f(a[0], b), f(a[1], b), f(a[2], b), f(a[3], b)];
      default: return a.map((x: number) => f(x, b));
    }
  }
  switch (a.length) {
    case 3: return [f(a[0], b[0]), f(a[1], b[1]), f(a[2], b[2])];
    case 2: return [f(a[0], b[0]), f(a[1], b[1])];
    case 4: return [f(a[0], b[0]), f(a[1], b[1]), f(a[2], b[2]), f(a[3], b[3])];
    default: return a.map((x: number, i: number) => f(x, b[i]));
  }
}
function un(f: F1, a: any): any {
  if (typeof a === 'number') return f(a);
  switch (a.length) {
    case 3: return [f(a[0]), f(a[1]), f(a[2])];
    case 2: return [f(a[0]), f(a[1])];
    case 4: return [f(a[0]), f(a[1]), f(a[2]), f(a[3])];
    default: return a.map(f);
  }
}
function tri(f: F3, a: any, b: any, c: any): any {
  if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number') return f(a, b, c);
  const n = [a, b, c].find((v) => typeof v !== 'number')!.length;
  const at = (v: any, i: number) => (typeof v === 'number' ? v : v[i]);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) out[i] = f(at(a, i), at(b, i), at(c, i));
  return out;
}

const ADD: F2 = (x, y) => x + y, SUB: F2 = (x, y) => x - y, MUL: F2 = (x, y) => x * y, DIV: F2 = (x, y) => x / y;
const num = (a: any) => (typeof a === 'boolean' ? (a ? 1 : 0) : a);

function matVec(m: Mat, v: number[]): number[] {
  const n = m.n, out = new Array<number>(n).fill(0);
  for (let c = 0; c < n; c++) for (let r = 0; r < n; r++) out[r] += m.e[c * n + r] * v[c];
  return out;
}
function matMul(a: Mat, b: Mat): Mat {
  const n = a.n, e = new Array<number>(n * n).fill(0);
  for (let c = 0; c < n; c++) for (let r = 0; r < n; r++) { let s = 0; for (let k = 0; k < n; k++) s += a.e[k * n + r] * b.e[c * n + k]; e[c * n + r] = s; }
  return new Mat(n, e);
}

export const ops = {
  add: (a: any, b: any) => (typeof a === 'number' && typeof b === 'number' ? a + b : bin(ADD, a, b)),
  sub: (a: any, b: any) => (typeof a === 'number' && typeof b === 'number' ? a - b : bin(SUB, a, b)),
  mul: (a: any, b: any): any => {
    if (typeof a === 'number' && typeof b === 'number') return a * b;
    if (a instanceof Mat) return b instanceof Mat ? matMul(a, b) : matVec(a, b);
    return bin(MUL, a, b);
  },
  div: (a: any, b: any) => (typeof a === 'number' && typeof b === 'number' ? a / b : bin(DIV, a, b)),
  neg: (a: any) => (typeof a === 'number' ? -a : un((x) => -x, a)),
  eq: (a: any, b: any): boolean => (typeof a === 'object' ? a.length === b.length && a.every((x: number, i: number) => x === b[i]) : a === b),
};

/** build a vector or matrix from the pieces GLSL allows */
function flat(args: any[]): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (typeof a === 'number') out.push(a);
    else if (typeof a === 'boolean') out.push(a ? 1 : 0);
    else if (a instanceof Mat) out.push(...a.e);
    else out.push(...a);
  }
  return out;
}
const vecN = (n: number) => (...args: any[]): number[] => {
  if (args.length === 1 && typeof args[0] === 'number') return new Array<number>(n).fill(args[0]);
  const f = flat(args);
  if (f.length < n) throw new Error(`vec${n}: too few components (${f.length})`);
  return f.length === n ? f : f.slice(0, n);
};
function matN(n: number) {
  return (...args: any[]): Mat => {
    if (args.length === 1 && args[0] instanceof Mat) {
      const m = args[0] as Mat, e: number[] = [];
      for (let c = 0; c < n; c++) for (let r = 0; r < n; r++) e.push(c < m.n && r < m.n ? m.e[c * m.n + r] : c === r ? 1 : 0);
      return new Mat(n, e);
    }
    if (args.length === 1 && typeof args[0] === 'number') { const e = new Array<number>(n * n).fill(0); for (let i = 0; i < n; i++) e[i * n + i] = args[0]; return new Mat(n, e); }
    const f = flat(args);
    if (f.length !== n * n) throw new Error(`mat${n}: expected ${n * n} numbers, got ${f.length}`);
    return new Mat(n, f);
  };
}

export const ctor = {
  float: (a: any) => num(a),
  int: (a: any) => Math.trunc(num(a)),
  bool: (a: any) => (typeof a === 'boolean' ? a : a !== 0),
  vec2: vecN(2), vec3: vecN(3), vec4: vecN(4), mat3: matN(3), mat4: matN(4),
};

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const builtin = {
  abs: (a: any) => un(Math.abs, a),
  sign: (a: any) => un(Math.sign, a),
  floor: (a: any) => un(Math.floor, a),
  ceil: (a: any) => un(Math.ceil, a),
  round: (a: any) => un((x) => Math.round(x), a),
  trunc: (a: any) => un(Math.trunc, a),
  fract: (a: any) => un((x) => x - Math.floor(x), a),
  sqrt: (a: any) => un(Math.sqrt, a),
  inversesqrt: (a: any) => un((x) => 1 / Math.sqrt(x), a),
  exp: (a: any) => un(Math.exp, a),
  exp2: (a: any) => un((x) => Math.pow(2, x), a),
  log: (a: any) => un(Math.log, a),
  log2: (a: any) => un(Math.log2, a),
  sin: (a: any) => un(Math.sin, a),
  cos: (a: any) => un(Math.cos, a),
  tan: (a: any) => un(Math.tan, a),
  asin: (a: any) => un(Math.asin, a),
  acos: (a: any) => un(Math.acos, a),
  atan: (a: any, b?: any) => (b === undefined ? un(Math.atan, a) : bin(Math.atan2, a, b)),
  radians: (a: any) => un((x) => (x * Math.PI) / 180, a),
  pow: (a: any, b: any) => bin(Math.pow, a, b),
  min: (a: any, b: any) => bin(Math.min, a, b),
  max: (a: any, b: any) => bin(Math.max, a, b),
  mod: (a: any, b: any) => bin((x, y) => x - y * Math.floor(x / y), a, b),
  step: (e: any, x: any) => bin((ee, xx) => (xx < ee ? 0 : 1), e, x),
  clamp: (x: any, lo: any, hi: any) => tri((a, b, c) => Math.min(Math.max(a, b), c), x, lo, hi),
  mix: (a: any, b: any, t: any) => tri((x, y, k) => x + (y - x) * k, a, b, t),
  smoothstep: (e0: any, e1: any, x: any) => tri((a, b, c) => { const t = sat((c - a) / (b - a)); return t * t * (3 - 2 * t); }, e0, e1, x),
  length: (a: any) => (typeof a === 'number' ? Math.abs(a) : Math.sqrt(a.reduce((s: number, x: number) => s + x * x, 0))),
  distance: (a: any, b: any) => builtin.length(ops.sub(a, b)),
  dot: (a: any, b: any) => (typeof a === 'number' ? a * b : a.reduce((s: number, x: number, i: number) => s + x * b[i], 0)),
  cross: (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  normalize: (a: any) => { const l = builtin.length(a); return l === 0 ? a : un((x) => x / l, a); },
  reflect: (i: any, n: any) => ops.sub(i, ops.mul(2 * builtin.dot(n, i), n)),
  transpose: (m: Mat) => { const e: number[] = []; for (let c = 0; c < m.n; c++) for (let r = 0; r < m.n; r++) e.push(m.e[r * m.n + c]); return new Mat(m.n, e); },
};
/** A texture for `texture2D`: whatever is set into a `sampler2D` uniform – any object with `sample(u, v)` giving the four channels (filtering,
 * wrapping and where the texels come from are the caller's business; tools/vorschau-welt.mts bakes the ground's picture this way). */
export interface Sampler { sample(u: number, v: number): number[] }
(builtin as Record<string, unknown>).texture2D = (s: Sampler, uv: number[]) => {
  if (!s || typeof s.sample !== 'function') throw new Error('glsl: texture2D on a sampler that was never set');
  return s.sample(uv[0], uv[1]);
};

const sw = {
  s2: (a: number[], i: number, j: number) => [a[i], a[j]],
  s3: (a: number[], i: number, j: number, k: number) => [a[i], a[j], a[k]],
  s4: (a: number[], i: number, j: number, k: number, l: number) => [a[i], a[j], a[k], a[l]],
  /** `a.xy = v` without touching a: a changed copy */
  set: (a: number[], idx: number[], v: any) => { const r = a.slice(); for (let i = 0; i < idx.length; i++) r[idx[i]] = typeof v === 'number' ? v : v[i]; return r; },
  at: (a: any, i: number) => (a instanceof Mat ? a.e.slice(i * a.n, i * a.n + a.n) : a[i]),
  setAt: (a: any, i: number, v: any) => { const r = a.slice(); r[i] = v; return r; },
};

// ================================================================ the preprocessor
function stripComments(src: string) {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
}

function preprocess(src: string, preset: Record<string, string | number | boolean>): string {
  const defs = new Map<string, string>();
  for (const [k, v] of Object.entries(preset)) defs.set(k, String(v));
  const expand = (line: string) => {
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      line = line.replace(/\b[A-Za-z_]\w*\b/g, (w) => { if (defs.has(w)) { changed = true; return defs.get(w)!; } return w; });
      if (!changed) break;
    }
    return line;
  };
  const evaluate = (expr: string) => {
    let e = expr.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_m, a, b) => (defs.has(a ?? b) ? '1' : '0'));
    e = e.replace(/\b[A-Za-z_]\w*\b/g, (w) => (defs.has(w) ? defs.get(w)! : '0'));
    return !!Function(`return (${e});`)();
  };
  const out: string[] = [];
  const stack: { on: boolean; taken: boolean; parent: boolean }[] = [];
  let on = true;
  for (const line of stripComments(src).split('\n')) {
    const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(line);
    if (!m) { out.push(on ? expand(line) : ''); continue; }
    const [, dir, rest] = m;
    if (dir === 'if' || dir === 'ifdef' || dir === 'ifndef') {
      const cond = on && (dir === 'if' ? evaluate(rest) : dir === 'ifdef' ? defs.has(rest.trim()) : !defs.has(rest.trim()));
      stack.push({ on: cond, taken: cond, parent: on });
      on = cond;
    } else if (dir === 'elif') {
      const top = stack[stack.length - 1];
      const cond = top.parent && !top.taken && evaluate(rest);
      top.on = cond; top.taken = top.taken || cond; on = cond;
    } else if (dir === 'else') {
      const top = stack[stack.length - 1];
      top.on = top.parent && !top.taken; top.taken = true; on = top.on;
    } else if (dir === 'endif') {
      const top = stack.pop()!;
      on = top.parent;
    } else if (dir === 'define') {
      if (on) { const d = /^(\w+)(?:\s+(.*))?$/.exec(rest.trim()); if (d) defs.set(d[1], expand(d[2] ?? '')); }
    } else if (dir === 'undef') {
      if (on) defs.delete(rest.trim());
    }
    out.push('');
  }
  if (stack.length) throw new Error('glsl: #if without #endif');
  return out.join('\n');
}

// ================================================================ the tokenizer
interface Tok { t: 'id' | 'num' | 'op' | 'eof'; s: string }
function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  const re = /\s*(?:([A-Za-z_]\w*)|(\d+\.\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+|\d+)|(<=|>=|==|!=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|[-+*\/%<>=!?:;,.(){}\[\]&|^~])|(\s*$))/y;
  let i = 0;
  while (i < src.length) {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`glsl: cannot read "${src.slice(i, i + 24)}"`);
    i = re.lastIndex;
    if (m[1] !== undefined) toks.push({ t: 'id', s: m[1] });
    else if (m[2] !== undefined) toks.push({ t: 'num', s: m[2] });
    else if (m[3] !== undefined) toks.push({ t: 'op', s: m[3] });
    else break;
  }
  toks.push({ t: 'eof', s: '' });
  return toks;
}

// ================================================================ the translator: GLSL → JavaScript text
type Type = 'float' | 'int' | 'bool' | 'vec2' | 'vec3' | 'vec4' | 'mat3' | 'mat4' | 'void';
const TYPES = new Set<string>(['float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'mat3', 'mat4', 'void']);
const SKIP_QUAL = new Set(['highp', 'mediump', 'lowp', 'precise', 'smooth', 'flat']);
const isVec = (t: Type) => t === 'vec2' || t === 'vec3' || t === 'vec4';
const isScalar = (t: Type) => t === 'float' || t === 'int' || t === 'bool';
const SW_SETS = ['xyzw', 'rgba', 'stpq'];
const BUILTIN_TYPE: Record<string, (args: Type[]) => Type> = {
  length: () => 'float', distance: () => 'float', dot: () => 'float', fwidth: (a) => a[0], dFdx: (a) => a[0], dFdy: (a) => a[0],
  cross: () => 'vec3', transpose: (a) => a[0],
};
// textures: a `sampler2D` uniform or parameter holds a `Sampler` (see above), `texture2D` gives a vec4
TYPES.add('sampler2D');
BUILTIN_TYPE.texture2D = () => 'vec4';
const PREDECLARED: Record<string, Type> = {
  modelMatrix: 'mat4', viewMatrix: 'mat4', modelViewMatrix: 'mat4', projectionMatrix: 'mat4', normalMatrix: 'mat3', cameraPosition: 'vec3',
  position: 'vec3', normal: 'vec3', uv: 'vec2', gl_Position: 'vec4', gl_FragColor: 'vec4', gl_FragCoord: 'vec4', gl_FrontFacing: 'bool',
};

interface Ex { c: string; t: Type; lv?: LV }
type LV = { k: 'id'; name: string } | { k: 'sw'; base: LV; idx: number[] } | { k: 'ix'; base: LV; i: string };

export interface Program {
  /** every uniform, varying, attribute and output the program declares, with its type */
  vars: Map<string, { kind: 'uniform' | 'in' | 'out' | 'global'; type: Type }>;
  set(name: string, v: Val): void;
  get(name: string): Val;
  main(): void;
  usesFwidth: boolean;
  /** `fwidth` answers: see Frame */
  fw: { mode: 0 | 1 | 2; slot: number; rec: Map<number, number[][]> };
}

const DISCARD = Symbol('discard');
export { DISCARD };

export function compile(source: string, defines: Record<string, string | number | boolean> = {}, stage: 'vertex' | 'fragment' = 'fragment'): Program {
  const toks = tokenize(preprocess(source, defines));
  let p = 0;
  const peek = (o = 0) => toks[p + o];
  const next = () => toks[p++];
  const fail = (m: string): never => { throw new Error(`glsl: ${m} (near "${toks.slice(Math.max(0, p - 4), p + 3).map((t) => t.s).join(' ')}")`); };
  const isOp = (s: string) => peek().t === 'op' && peek().s === s;
  const eat = (s: string) => { if (isOp(s)) { p++; return true; } return false; };
  const need = (s: string) => { if (!eat(s)) fail(`expected "${s}"`); };
  const ident = () => { const t = next(); if (t.t !== 'id') fail('expected a name'); return t.s; };

  const vars = new Map<string, { kind: 'uniform' | 'in' | 'out' | 'global'; type: Type }>();
  const funcs = new Map<string, Type>();
  const scopes: Map<string, Type>[] = [new Map()];
  const lookup = (n: string): Type | undefined => { for (let i = scopes.length - 1; i >= 0; i--) { const t = scopes[i].get(n); if (t) return t; } return undefined; };
  const declare = (n: string, t: Type) => scopes[scopes.length - 1].set(n, t);
  for (const [n, t] of Object.entries(PREDECLARED)) {
    if (stage === 'fragment' && (n === 'position' || n === 'normal' || n === 'uv' || n === 'gl_Position')) continue;
    if (stage === 'vertex' && (n === 'gl_FragColor' || n === 'gl_FragCoord' || n === 'gl_FrontFacing')) continue;
    scopes[0].set(n, t);
    const kind = n.startsWith('gl_') ? (n === 'gl_FragCoord' || n === 'gl_FrontFacing' ? 'in' : 'out') : n === 'position' || n === 'normal' || n === 'uv' ? 'in' : 'uniform';
    vars.set(n, { kind, type: t });
  }

  let fwCount = 0;
  let out = '';
  const fwSites: number[] = [];

  const zero = (t: Type) => (t === 'float' || t === 'int' ? '0' : t === 'bool' ? 'false' : t === 'vec2' ? '[0,0]' : t === 'vec3' ? '[0,0,0]' : t === 'vec4' ? '[0,0,0,0]' : t === 'mat3' ? 'new Mat(3,[1,0,0,0,1,0,0,0,1])' : 'new Mat(4,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])');
  const readType = (): Type | null => {
    let q = 0;
    while (peek().t === 'id' && SKIP_QUAL.has(peek().s)) { p++; q++; }
    const t = peek();
    if (t.t === 'id' && TYPES.has(t.s)) { p++; return t.s as Type; }
    p -= q;
    return null;
  };

  // ---------------------------------------------------------------- expressions
  const binType = (op: string, a: Type, b: Type): Type => {
    if (['<', '>', '<=', '>=', '==', '!=', '&&', '||'].includes(op)) return 'bool';
    if (a.startsWith('mat')) return b.startsWith('mat') || isScalar(b) ? a : b;
    if (b.startsWith('mat')) return isScalar(a) ? b : a;
    if (isVec(a)) return a;
    if (isVec(b)) return b;
    return a === 'int' && b === 'int' ? 'int' : 'float';
  };
  const arith = (op: string, a: Ex, b: Ex): Ex => {
    const t = binType(op, a.t, b.t);
    if (isScalar(a.t) && isScalar(b.t)) {
      if (op === '/' && t === 'int') return { c: `Math.trunc(${a.c} / ${b.c})`, t };
      if (op === '%') return { c: `(${a.c} % ${b.c})`, t };
      return { c: `(${a.c} ${op} ${b.c})`, t };
    }
    const f = op === '+' ? 'add' : op === '-' ? 'sub' : op === '*' ? 'mul' : op === '/' ? 'div' : fail(`operator ${op} on vectors`);
    return { c: `${f}(${a.c}, ${b.c})`, t };
  };
  const swizzle = (base: Ex, name: string): Ex => {
    if (!isVec(base.t)) fail(`"${name}" on a ${base.t}`);
    const set = SW_SETS.find((s) => [...name].every((ch) => s.includes(ch)));
    if (!set) fail(`bad swizzle ".${name}"`);
    const idx = [...name].map((ch) => set!.indexOf(ch));
    const dim = Number(base.t.slice(3));
    if (idx.some((i) => i >= dim)) fail(`swizzle ".${name}" is too long for ${base.t}`);
    const lv: LV | undefined = base.lv ? { k: 'sw', base: base.lv, idx } : undefined;
    if (idx.length === 1) return { c: `${base.c}[${idx[0]}]`, t: 'float', lv };
    return { c: `S${idx.length}(${base.c}, ${idx.join(', ')})`, t: (`vec${idx.length}`) as Type, lv };
  };
  const primary = (): Ex => {
    const t = next();
    if (t.t === 'num') {
      const isInt = /^\d+$/.test(t.s);
      return { c: isInt ? t.s : String(Number(t.s)), t: isInt ? 'int' : 'float' };
    }
    if (t.t === 'op' && t.s === '(') { const e = expr(); need(')'); return { c: `(${e.c})`, t: e.t }; }
    if (t.t !== 'id') { p--; return fail('unexpected token'); }
    const name = t.s;
    if (name === 'true' || name === 'false') return { c: name, t: 'bool' };
    // constructors
    if (TYPES.has(name) && isOp('(')) {
      p++;
      const args: Ex[] = [];
      if (!isOp(')')) do args.push(assign()); while (eat(','));
      need(')');
      const joined = args.map((a) => a.c).join(', ');
      if (name === 'float' && args.length === 1 && (args[0].t === 'float' || args[0].t === 'int')) return { c: args[0].c, t: 'float' };
      return { c: `K.${name}(${joined})`, t: name as Type };
    }
    if (isOp('(')) {
      p++;
      const args: Ex[] = [];
      if (!isOp(')')) do args.push(assign()); while (eat(','));
      need(')');
      const joined = args.map((a) => a.c).join(', ');
      if (name === 'fwidth' || name === 'dFdx' || name === 'dFdy') {
        const id = fwCount++;
        fwSites.push(id);
        return { c: `FW(${id}, ${name === 'dFdx' ? 1 : name === 'dFdy' ? 2 : 0}, ${joined})`, t: args[0].t };
      }
      if (name in builtin) {
        const rt = BUILTIN_TYPE[name] ? BUILTIN_TYPE[name](args.map((a) => a.t)) : args.find((a) => a.t !== 'float' && a.t !== 'int')?.t ?? 'float';
        return { c: `B.${name}(${joined})`, t: rt };
      }
      if (funcs.has(name)) return { c: `$${name}(${joined})`, t: funcs.get(name)! };
      return fail(`unknown function ${name}`);
    }
    const ty = lookup(name);
    if (!ty) fail(`unknown name ${name}`);
    return { c: `$${name}`, t: ty!, lv: { k: 'id', name } };
  };
  const postfix = (): Ex => {
    let e = primary();
    for (;;) {
      if (isOp('.')) { p++; e = swizzle(e, ident()); continue; }
      if (isOp('[')) {
        p++;
        const i = expr();
        need(']');
        const et: Type = isVec(e.t) ? 'float' : e.t === 'mat3' ? 'vec3' : e.t === 'mat4' ? 'vec4' : fail('indexing a ' + e.t);
        e = { c: `X(${e.c}, ${i.c})`, t: et, lv: e.lv ? { k: 'ix', base: e.lv, i: i.c } : undefined };
        continue;
      }
      if ((isOp('++') || isOp('--')) && e.lv && e.lv.k === 'id') {
        const op = next().s;
        e = { c: `${e.c}${op}`, t: e.t };
        continue;
      }
      return e;
    }
  };
  const unary = (): Ex => {
    if (isOp('-')) { p++; const e = unary(); return isScalar(e.t) ? { c: `(-${e.c})`, t: e.t } : { c: `neg(${e.c})`, t: e.t }; }
    if (isOp('+')) { p++; return unary(); }
    if (isOp('!')) { p++; const e = unary(); return { c: `(!${e.c})`, t: 'bool' }; }
    if (isOp('++') || isOp('--')) { const op = next().s; const e = unary(); return { c: `${op}${e.c}`, t: e.t }; }
    return postfix();
  };
  const level = (ops: string[], sub: () => Ex, make: (op: string, a: Ex, b: Ex) => Ex) => (): Ex => {
    let a = sub();
    while (peek().t === 'op' && ops.includes(peek().s)) { const op = next().s; a = make(op, a, sub()); }
    return a;
  };
  const mulDiv = level(['*', '/', '%'], unary, arith);
  const addSub = level(['+', '-'], mulDiv, arith);
  const rel = level(['<', '>', '<=', '>='], addSub, (op, a, b) => ({ c: `(${a.c} ${op} ${b.c})`, t: 'bool' }));
  const equal = level(['==', '!='], rel, (op, a, b) => (isScalar(a.t) && isScalar(b.t) ? { c: `(${a.c} ${op === '==' ? '===' : '!=='} ${b.c})`, t: 'bool' } : { c: `${op === '!=' ? '!' : ''}eq(${a.c}, ${b.c})`, t: 'bool' }));
  const land = level(['&&'], equal, (_op, a, b) => ({ c: `(${a.c} && ${b.c})`, t: 'bool' }));
  const lor = level(['||'], land, (_op, a, b) => ({ c: `(${a.c} || ${b.c})`, t: 'bool' }));
  const ternary = (): Ex => {
    const c = lor();
    if (!eat('?')) return c;
    const a = assign();
    need(':');
    const b = assign();
    return { c: `(${c.c} ? ${a.c} : ${b.c})`, t: a.t };
  };
  /** the code that stores `value` in the place `lv` names (a changed copy for swizzles and indexes) */
  const store = (lv: LV, value: string): string => {
    if (lv.k === 'id') return `$${lv.name} = ${value}`;
    if (lv.k === 'sw') { const root = rootOf(lv); return `${root} = ${rebuild(lv, value)}`; }
    const root = rootOf(lv);
    return `${root} = ${rebuild(lv, value)}`;
  };
  const rootOf = (lv: LV): string => (lv.k === 'id' ? `$${lv.name}` : rootOf(lv.base));
  const readLV = (lv: LV): string => (lv.k === 'id' ? `$${lv.name}` : lv.k === 'sw' ? (lv.idx.length === 1 ? `${readLV(lv.base)}[${lv.idx[0]}]` : `S${lv.idx.length}(${readLV(lv.base)}, ${lv.idx.join(', ')})`) : `X(${readLV(lv.base)}, ${lv.i})`);
  const rebuild = (lv: LV, value: string): string => {
    if (lv.k === 'id') return value;
    const inner = rebuild(lv.base, lv.k === 'sw' ? `W(${readLV(lv.base)}, [${lv.idx.join(', ')}], ${value})` : `WI(${readLV(lv.base)}, ${lv.i}, ${value})`);
    return inner;
  };
  const assign = (): Ex => {
    const left = ternary();
    const op = peek();
    if (op.t === 'op' && ['=', '+=', '-=', '*=', '/='].includes(op.s)) {
      p++;
      if (!left.lv) fail('cannot assign to this');
      const right = assign();
      const value = op.s === '=' ? right.c : arith(op.s[0], { c: readLV(left.lv!), t: left.t }, right).c;
      return { c: `(${store(left.lv!, value)})`, t: left.t };
    }
    return left;
  };
  const expr = (): Ex => assign();

  // ---------------------------------------------------------------- statements
  const decl = (qualConst: boolean, ty: Type, forInit = false): string => {
    const parts: string[] = [];
    do {
      const name = ident();
      let init = zero(ty);
      if (eat('=')) init = assign().c;
      declare(name, ty);
      parts.push(`$${name} = ${init}`);
    } while (eat(','));
    void qualConst;
    return `${forInit ? 'let' : 'let'} ${parts.join(', ')}`;
  };
  const block = (): string => {
    need('{');
    scopes.push(new Map());
    let s = '';
    while (!isOp('}')) s += stmt() + '\n';
    p++;
    scopes.pop();
    return `{\n${s}}`;
  };
  const body = (): string => {
    if (isOp('{')) return block();
    scopes.push(new Map());
    const s = stmt();
    scopes.pop();
    return `{ ${s} }`;
  };
  const stmt = (): string => {
    if (isOp('{')) return block();
    if (isOp(';')) { p++; return ''; }
    const t = peek();
    if (t.t === 'id') {
      if (t.s === 'if') {
        p++; need('(');
        const c = expr(); need(')');
        const a = body();
        let s = `if (${c.c}) ${a}`;
        if (peek().t === 'id' && peek().s === 'else') { p++; s += ` else ${body()}`; }
        return s;
      }
      if (t.s === 'for') {
        p++; need('(');
        scopes.push(new Map());
        let init = '';
        if (!isOp(';')) {
          let q = false;
          if (peek().s === 'const') { p++; q = true; }
          const ty = readType();
          init = ty ? decl(q, ty, true) : expr().c;
        }
        need(';');
        const cond = isOp(';') ? 'true' : expr().c;
        need(';');
        const step = isOp(')') ? '' : expr().c;
        need(')');
        const b = body();
        scopes.pop();
        return `for (${init}; ${cond}; ${step}) ${b}`;
      }
      if (t.s === 'while') { p++; need('('); const c = expr(); need(')'); return `while (${c.c}) ${body()}`; }
      if (t.s === 'return') { p++; if (eat(';')) return 'return;'; const e = expr(); need(';'); return `return ${e.c};`; }
      if (t.s === 'break') { p++; need(';'); return 'break;'; }
      if (t.s === 'continue') { p++; need(';'); return 'continue;'; }
      if (t.s === 'discard') { p++; need(';'); return 'throw DISCARD;'; }
      let q = false;
      if (t.s === 'const') { p++; q = true; }
      const ty = readType();
      if (ty) { const s = decl(q, ty); need(';'); return `${s};`; }
    }
    const e = expr();
    need(';');
    return `${e.c};`;
  };

  // ---------------------------------------------------------------- the top level
  const decls: string[] = [...vars.entries()].map(([n, v]) => `let $${n} = ${zero(v.type)};`);
  const fns: string[] = [];
  while (peek().t !== 'eof') {
    if (peek().s === 'precision') { while (!isOp(';')) p++; p++; continue; }
    let kind: 'uniform' | 'in' | 'out' | 'global' = 'global';
    let isConst = false;
    for (;;) {
      const s = peek().s;
      if (peek().t === 'id' && (SKIP_QUAL.has(s))) { p++; continue; }
      if (s === 'uniform') { kind = 'uniform'; p++; continue; }
      if (s === 'varying') { kind = stage === 'vertex' ? 'out' : 'in'; p++; continue; }
      if (s === 'in' && peek().t === 'id') { kind = 'in'; p++; continue; }
      if (s === 'out' && peek().t === 'id') { kind = 'out'; p++; continue; }
      if (s === 'const') { isConst = true; p++; continue; }
      break;
    }
    const ty = readType();
    if (!ty) return fail('expected a type');
    const name = ident();
    if (isOp('(')) {
      // a function
      p++;
      const params: string[] = [];
      scopes.push(new Map());
      if (!isOp(')')) {
        do {
          if (peek().s === 'void' && peek(1).s === ')') { p++; break; }
          while (peek().t === 'id' && (peek().s === 'in' || SKIP_QUAL.has(peek().s) || peek().s === 'const')) p++;
          if (peek().s === 'out' || peek().s === 'inout') fail('out/inout parameters are not supported');
          const pt = readType();
          if (!pt) fail('expected a parameter type');
          const pn = ident();
          declare(pn, pt!);
          params.push(`$${pn}`);
        } while (eat(','));
      }
      need(')');
      funcs.set(name, ty);
      if (isOp(';')) { p++; scopes.pop(); continue; }
      const b = block();
      scopes.pop();
      fns.push(`function $${name}(${params.join(', ')}) ${b}`);
      continue;
    }
    // a variable (or several)
    let first = true;
    do {
      const n = first ? name : ident();
      first = false;
      let init: string | null = null;
      if (eat('=')) init = assign().c;
      scopes[0].set(n, ty);
      vars.set(n, { kind, type: ty });
      decls.push(`let $${n} = ${init ?? zero(ty)};`);
    } while (eat(','));
    void isConst;
    need(';');
  }
  if (!funcs.has('main')) fail('no main()');

  // ---------------------------------------------------------------- the factory
  const names = [...vars.keys()];
  const code = `
"use strict";
const { add, sub, mul, div, neg, eq } = O; const { S2, S3, S4, W, X, WI } = Z;
${decls.join('\n')}
${fns.join('\n')}
return {
  set(n, v) { switch (n) { ${names.map((n) => `case '${n}': $${n} = v; break;`).join(' ')} default: throw new Error('no variable ' + n); } },
  get(n) { switch (n) { ${names.map((n) => `case '${n}': return $${n};`).join(' ')} default: throw new Error('no variable ' + n); } },
  main: $main,
};`;
  void out;
  const fw = { mode: 0 as 0 | 1 | 2, slot: 0, rec: new Map<number, number[][]>() };
  const FW = (id: number, which: number, v: any) => {
    // mode 1 (recording): remember the value of this call at this pixel and answer 0; mode 2: the difference to the neighbours
    if (fw.mode === 1) {
      let r = fw.rec.get(id);
      if (!r) { r = [[], [], []]; fw.rec.set(id, r); }
      r[fw.slot] = typeof v === 'number' ? [v] : v.slice();
      return typeof v === 'number' ? 0 : v.map(() => 0);
    }
    if (fw.mode === 2) {
      const r = fw.rec.get(id)!;
      const a = r[0], dx = r[1], dy = r[2];
      const comp = (i: number) => (which === 1 ? dx[i] - a[i] : which === 2 ? dy[i] - a[i] : Math.abs(dx[i] - a[i]) + Math.abs(dy[i] - a[i]));
      return typeof v === 'number' ? comp(0) : v.map((_: number, i: number) => comp(i));
    }
    return typeof v === 'number' ? 0 : v.map(() => 0);
  };
  const K = ctor, B = builtin;
  let inst: { set(n: string, v: Val): void; get(n: string): Val; main(): void };
  try {
    inst = new Function('O', 'Z', 'K', 'B', 'FW', 'Mat', 'DISCARD', code)(ops, { S2: sw.s2, S3: sw.s3, S4: sw.s4, W: sw.set, X: sw.at, WI: sw.setAt }, K, B, FW, Mat, DISCARD);
  } catch (e) {
    throw new Error(`glsl: the translated code does not run: ${(e as Error).message}\n${code.split('\n').slice(0, 12).join('\n')}`);
  }
  return { vars, set: inst.set, get: inst.get, main: inst.main, usesFwidth: fwSites.length > 0, fw };
}
