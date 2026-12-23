/** A very small stand-in for the browser's DOM, just enough to run the lobby and the HUD's sheets in Node (tools/lobby-run.mts):
 * elements with attributes, classes, data-*, inline style, innerHTML (parsed), simple selectors, events that bubble, and a clock the test turns by hand.
 * It does not lay anything out: sizes are fixed numbers. What it checks is the logic, never the look. */

const VOID = new Set(['img', 'br', 'input', 'hr', 'meta', 'link']);
const decode = (s: string) => s.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const camel = (k: string) => k.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

type Listener = (ev: FakeEvent) => void;
export class FakeEvent {
  type: string;
  init: Record<string, unknown>;
  target: FakeEl | null = null;
  currentTarget: FakeEl | null = null;
  stopped = false;
  constructor(type: string, init: Record<string, unknown> = {}) { this.type = type; this.init = init; for (const [k, v] of Object.entries(init)) if (k !== 'bubbles') (this as unknown as Record<string, unknown>)[k] = v; }
  get bubbles() { return this.init.bubbles !== false; }
  stopPropagation() { this.stopped = true; }
  preventDefault() {}
}

// ---------------------------------------------------------------- selectors: tag, .class, #id, [attr], [attr="v"], compounds, descendants (space or >), lists
interface Compound { tag?: string; classes: string[]; attrs: [string, string | null][] }
function compound(src: string): Compound {
  const c: Compound = { classes: [], attrs: [] };
  const re = /^([\w-]+)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/;
  let rest = src;
  while (rest) {
    const m = re.exec(rest);
    if (!m) throw new Error(`minidom: cannot read selector "${src}" at "${rest}"`);
    if (m[1]) c.tag = m[1]; else if (m[2]) c.classes.push(m[2]); else if (m[3]) c.attrs.push(['id', m[3]]);
    else c.attrs.push([m[4], m[5] ?? m[6] ?? m[7] ?? null]);
    rest = rest.slice(m[0].length);
  }
  return c;
}
function parseSelector(sel: string): { chain: Compound[]; direct: boolean[] }[] {
  return sel.split(/,(?![^\[]*\])/).map((part) => {
    const tokens = part.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
    const chain: Compound[] = [], direct: boolean[] = [];
    let next = false;
    for (const t of tokens) { if (t === '>') { next = true; continue; } chain.push(compound(t)); direct.push(next); next = false; }
    return { chain, direct };
  });
}
function matchOne(el: FakeEl, c: Compound) {
  if (el.isText) return false;
  if (c.tag && el.tag !== c.tag) return false;
  for (const k of c.classes) if (!el.classList.contains(k)) return false;
  for (const [a, v] of c.attrs) { if (!el.hasAttribute(a)) return false; if (v !== null && el.getAttribute(a) !== v) return false; }
  return true;
}
function matchChain(el: FakeEl, sel: { chain: Compound[]; direct: boolean[] }, at = sel.chain.length - 1): boolean {
  if (!matchOne(el, sel.chain[at])) return false;
  if (at === 0) return true;
  if (sel.direct[at]) return !!el.parent && matchChain(el.parent, sel, at - 1);
  for (let p = el.parent; p; p = p.parent) if (matchChain(p, sel, at - 1)) return true;
  return false;
}

// ---------------------------------------------------------------- the element
export class FakeEl {
  tag: string;
  attrs = new Map<string, string>();
  kids: FakeEl[] = [];
  parent: FakeEl | null = null;
  data = '';
  content: FakeEl | null = null;
  scrollTop = 0;
  disabled = false;
  value = '';
  checked = false;
  private on = new Map<string, Listener[]>();
  private css = new Map<string, string>();
  constructor(tag: string) { this.tag = tag; if (tag === 'template') this.content = new FakeEl('#fragment'); }

  get isText() { return this.tag === '#text'; }
  get parentElement() { return this.parent; }
  get firstChild() { return this.kids[0] ?? null; }
  get lastChild() { return this.kids[this.kids.length - 1] ?? null; }
  get children() { return this.kids.filter((k) => !k.isText); }
  /** the numbers layout would give (nothing is laid out here): a test sets them where the code reads them */
  box: { cw: number; ch: number; ol: number; ot: number; ow: number; oh: number } = { cw: 337, ch: 250, ol: 0, ot: 0, ow: 100, oh: 40 };
  get offsetWidth() { return this.box.ow; }
  get offsetHeight() { return this.box.oh; }
  get clientWidth() { return this.box.cw; }
  get clientHeight() { return this.box.ch; }
  get offsetLeft() { return this.box.ol; }
  get offsetTop() { return this.box.ot; }
  getBoundingClientRect() { return { left: 10, top: 10, width: 100, height: 40, right: 110, bottom: 50, x: 10, y: 10 }; }

  setAttribute(k: string, v: unknown) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  toggleAttribute(k: string, force?: boolean) { const on = force ?? !this.attrs.has(k); if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
  get id() { return this.attrs.get('id') ?? ''; }
  set id(v: string) { this.attrs.set('id', v); }
  get className() { return this.attrs.get('class') ?? ''; }
  set className(v: string) { this.attrs.set('class', v); }

  classList = {
    list: () => this.className.split(/\s+/).filter(Boolean),
    contains: (c: string) => this.classList.list().includes(c),
    add: (...cs: string[]) => { const l = this.classList.list(); for (const c of cs) if (!l.includes(c)) l.push(c); this.className = l.join(' '); },
    remove: (...cs: string[]) => { this.className = this.classList.list().filter((c) => !cs.includes(c)).join(' '); },
    toggle: (c: string, force?: boolean) => { const on = force ?? !this.classList.contains(c); if (on) this.classList.add(c); else this.classList.remove(c); return on; },
  };
  dataset: Record<string, string | undefined> = new Proxy({}, {
    get: (_t, k: string) => this.attrs.get(`data-${kebab(k)}`),
    set: (_t, k: string, v) => { this.attrs.set(`data-${kebab(k)}`, String(v)); return true; },
    has: (_t, k: string) => this.attrs.has(`data-${kebab(k)}`),
    deleteProperty: (_t, k: string) => { this.attrs.delete(`data-${kebab(k)}`); return true; },
  });
  style = {
    setProperty: (k: string, v: string) => { this.css.set(k, v); },
    removeProperty: (k: string) => { this.css.delete(k); },
    getPropertyValue: (k: string) => this.css.get(k) ?? '',
  };

  // tree
  appendChild(n: FakeEl) { n.remove(); n.parent = this; this.kids.push(n); return n; }
  insertBefore(n: FakeEl, ref: FakeEl | null) {
    n.remove();
    n.parent = this;
    const at = ref ? this.kids.indexOf(ref) : -1;
    if (at < 0) this.kids.push(n); else this.kids.splice(at, 0, n);
    return n;
  }
  remove() { if (this.parent) { this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; } }
  contains(n: FakeEl | null): boolean { for (let p = n; p; p = p.parent) if (p === this) return true; return false; }
  get textContent(): string { return this.isText ? this.data : this.kids.map((k) => k.textContent).join(''); }
  set textContent(v: string) { if (this.isText) { this.data = String(v); return; } for (const k of this.kids) k.parent = null; this.kids = []; if (v) { const t = new FakeEl('#text'); t.data = String(v); t.parent = this; this.kids.push(t); } }
  get innerHTML(): string { return this.kids.map((k) => k.isText ? k.data : `<${k.tag}${[...k.attrs].map(([a, v]) => ` ${a}="${v}"`).join('')}>${k.innerHTML}</${k.tag}>`).join(''); }
  set innerHTML(html: string) {
    const target = this.tag === 'template' ? this.content! : this;
    for (const k of target.kids) k.parent = null;
    target.kids = [];
    for (const k of parse(html)) { k.parent = target; target.kids.push(k); }
  }
  set outerHTML(html: string) {
    const p = this.parent;
    if (!p) return;
    const at = p.kids.indexOf(this);
    const made = parse(html);
    for (const k of made) k.parent = p;
    p.kids.splice(at, 1, ...made);
    this.parent = null;
  }

  // queries
  private walk(fn: (e: FakeEl) => boolean | void): FakeEl | null {
    for (const k of this.kids) { if (fn(k) === true) return k; const f = k.walk(fn); if (f) return f; }
    return null;
  }
  matches(sel: string) { const s = parseSelector(sel); return s.some((x) => matchChain(this, x)); }
  closest(sel: string) { const s = parseSelector(sel); for (let e: FakeEl | null = this; e; e = e.parent) if (s.some((x) => matchChain(e!, x))) return e; return null; }
  querySelector(sel: string) { const s = parseSelector(sel); return this.walk((e) => !e.isText && s.some((x) => matchChain(e, x))); }
  querySelectorAll(sel: string) { const s = parseSelector(sel), out: FakeEl[] = []; this.walk((e) => { if (!e.isText && s.some((x) => matchChain(e, x))) out.push(e); }); return out; }

  // events
  addEventListener(type: string, fn: Listener) { const l = this.on.get(type) ?? []; l.push(fn); this.on.set(type, l); }
  removeEventListener(type: string, fn: Listener) { this.on.set(type, (this.on.get(type) ?? []).filter((f) => f !== fn)); }
  dispatchEvent(ev: FakeEvent) {
    ev.target = this;
    for (let n: FakeEl | null = this; n; n = n.parent) {
      ev.currentTarget = n;
      for (const f of [...(n.on.get(ev.type) ?? [])]) f(ev);
      if (!ev.bubbles || ev.stopped) break;
    }
    return true;
  }
  click() { return this.dispatchEvent(new FakeEvent('click', { detail: 1 })); }
  listenerCount(type: string) { return (this.on.get(type) ?? []).length; }
  focus() {}
  blur() {}
  captured: number[] = [];
  setPointerCapture(id: number) { this.captured.push(id); }
}

// ---------------------------------------------------------------- the parser for the little HTML the game writes
function parse(html: string): FakeEl[] {
  const root = new FakeEl('#fragment');
  const stack: FakeEl[] = [root];
  const re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
  for (let m: RegExpExecArray | null; (m = re.exec(html)); ) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) { const t = new FakeEl('#text'); t.data = decode(m[5]); t.parent = top; top.kids.push(t); continue; }
    if (m[1]) { // a closing tag closes the nearest open tag of that name
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === m[1]) { stack.length = i; break; }
      continue;
    }
    if (!m[2]) continue; // a comment
    const el = new FakeEl(m[2]);
    for (const a of m[3].matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const v = decode(a[2] ?? a[3] ?? a[4] ?? '');
      el.attrs.set(a[1], v);
      if (a[1] === 'style') for (const d of v.split(';')) { const [k, ...rest] = d.split(':'); if (k.trim()) el.style.setProperty(k.trim(), rest.join(':').trim()); }
    }
    el.parent = top; top.kids.push(el);
    if (!m[4] && !VOID.has(m[2])) stack.push(el);
  }
  return root.kids;
}

// ---------------------------------------------------------------- a clock the test turns by hand
export class FakeClock {
  now = 0;
  private next = 1;
  private jobs = new Map<number, { at: number; fn: () => void; every: number }>();
  setTimeout = (fn: () => void, ms = 0) => { const id = this.next++; this.jobs.set(id, { at: this.now + ms, fn, every: 0 }); return id; };
  setInterval = (fn: () => void, ms = 0) => { const id = this.next++; this.jobs.set(id, { at: this.now + ms, fn, every: Math.max(1, ms) }); return id; };
  clearTimeout = (id?: number) => { if (id !== undefined) this.jobs.delete(id); };
  clearInterval = (id?: number) => { if (id !== undefined) this.jobs.delete(id); };
  /** how many timers and intervals are still waiting */
  get pending() { return this.jobs.size; }
  tick(ms: number) {
    const end = this.now + ms;
    for (;;) {
      let first: [number, { at: number; fn: () => void; every: number }] | null = null;
      for (const j of this.jobs) if (j[1].at <= end && (!first || j[1].at < first[1].at)) first = j;
      if (!first) break;
      const [id, job] = first;
      this.now = Math.max(this.now, job.at);
      if (job.every) job.at += job.every; else this.jobs.delete(id);
      job.fn();
    }
    this.now = end;
  }
}

/** puts the stand-ins where the code looks for them (window, document, timers, storage, matchMedia).
 * `storage`: a real little storage that keeps what is written (`store`); without it every read finds nothing, as before. */
export function installDom(opts: { fine?: boolean; storage?: boolean } = {}) {
  const clock = new FakeClock();
  const store = new Map<string, string>();
  const body = new FakeEl('body');
  const winListeners = new Map<string, Listener[]>();
  const win: Record<string, unknown> = {
    innerWidth: 375, innerHeight: 750, devicePixelRatio: 2,
    setTimeout: clock.setTimeout, setInterval: clock.setInterval, clearTimeout: clock.clearTimeout, clearInterval: clock.clearInterval,
    addEventListener: (t: string, f: Listener) => { winListeners.set(t, [...(winListeners.get(t) ?? []), f]); },
    removeEventListener: (t: string, f: Listener) => { winListeners.set(t, (winListeners.get(t) ?? []).filter((x) => x !== f)); },
  };
  const doc = {
    body, activeElement: null as FakeEl | null,
    createElement: (tag: string) => new FakeEl(tag),
    getElementById: () => null,
  };
  const g = globalThis as Record<string, unknown>;
  Object.assign(g, {
    window: win, document: doc,
    setTimeout: clock.setTimeout, setInterval: clock.setInterval, clearTimeout: clock.clearTimeout, clearInterval: clock.clearInterval,
    requestAnimationFrame: (fn: (t: number) => void) => clock.setTimeout(() => fn(clock.now), 16),
    cancelAnimationFrame: clock.clearTimeout,
    matchMedia: () => ({ matches: !!opts.fine }),
    localStorage: opts.storage
      ? { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } }
      : { getItem: () => null, setItem: () => {} },
  });
  return {
    clock, body, doc, store,
    /** how many handlers the code left on the window for this event */
    windowListeners: (t: string) => (winListeners.get(t) ?? []).length,
    /** a key press the way the window gets it */
    press: (key: string, target: FakeEl = body, mods: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } = {}) => { for (const f of [...(winListeners.get('keydown') ?? [])]) f(new FakeEvent('keydown', { key, target, ...mods }) as never); },
  };
}
