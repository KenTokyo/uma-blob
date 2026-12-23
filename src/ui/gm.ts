/** The game master's area: where Lowkey edits and balances the game before a run. Players never see a way in.
 *
 * The way in is hidden in the lobby (src/ui/lobby.ts): holding the brand for about 1.2 s, or Ctrl/Cmd+Shift+G on a desk. The HUD (`Hud.gm`) then opens
 *   - the code sheet (`mountGmCode`): a small glass sheet with one number field. The code is never kept as itself, only as its SHA-256 (`crypto.subtle`,
 *     or the small SHA-256 below where the browser has none, e.g. a page opened over plain http in the home network). A wrong code shakes the field and
 *     knocks dully; after five wrong codes the field waits 30 s,
 *   - the area itself (`mountGmArea`), straight away when this device is unlocked already: the "Monster-Regler" (the alien workshop, `Hud.workshop`,
 *     whose "Zurück" comes back here), "Begegnungen" (stages, guardians, encounters: src/ui/gmbegegnungen.ts, `Hud.gmEncounters`), a dimmed place for the balance controls that come later, "Code ändern" and "Abmelden".
 * What is saved, in `localStorage` under `ab.gm.v1`: whether this device is unlocked, the hash of a changed code, and the count of wrong codes / the end of
 * the wait. Honest about it: without a server this holds on this one device only. It keeps players out of the controls, it is no real lock — anyone who
 * knows the browser's tools can open it. A real guard for every player needs accounts and a server (the owner's decision).
 * Look: src/ui/gm.css (the room of the lobby: dimmed world, glass, terminal lines). */
import type { Audio } from '../audio/audio.ts';
import type { UiFx } from './uivfx/fx.ts';
import { ICON } from './icons.ts';
import { chevron, lock } from './lobbyicons.ts';
import './gm.css';

export const GM_KEY = 'ab.gm.v1';
/** SHA-256 of the code every device starts with (2580) */
export const GM_DEFAULT_HASH = 'ed946f65d2c785d90e827c5ffd879ce3b49c68d4c88013074176a7e73bc58bcf';
/** wrong codes in a row before the field waits */
export const GM_MAX_FAILS = 5;
/** how long it waits then */
export const GM_LOCK_MS = 30_000;
/** what a code is: four to eight digits */
export const GM_CODE = /^\d{4,8}$/;

// ---------------------------------------------------------------- the hash: the browser's SHA-256, or this small one where it has none
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
const PRIMES = (() => { const out: number[] = []; for (let n = 2; out.length < 64; n++) if (out.every((p) => n % p)) out.push(n); return out; })();
/** the round constants: the first 32 bits of the fractional parts of the cube roots of the first 64 primes */
const K = Uint32Array.from(PRIMES, (p) => Math.floor((Math.cbrt(p) % 1) * 2 ** 32));
const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

/** SHA-256 in plain JavaScript (the same result as `crypto.subtle`; tools/gm-run.mts compares them) */
export function sha256Small(msg: Uint8Array): Uint8Array {
  const len = msg.length, n = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(n);
  buf.set(msg);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(n - 8, Math.floor(len / 0x20000000));
  dv.setUint32(n - 4, (len * 8) >>> 0);
  const h = Uint32Array.from(H0), w = new Uint32Array(64);
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = w[i - 16] + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + w[i - 7] + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10));
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  h.forEach((v, i) => ov.setUint32(i * 4, v));
  return out;
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** SHA-256 of a text as 64 hex digits */
export async function sha256Hex(text: string, useBrowser = true): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const subtle = useBrowser ? globalThis.crypto?.subtle : undefined;
  if (subtle) {
    try { return hex(new Uint8Array(await subtle.digest('SHA-256', bytes))); } catch { /* no secure page: the small one below */ }
  }
  return hex(sha256Small(bytes));
}

// ---------------------------------------------------------------- what this device remembers
interface GmStore { v: 1; hash?: string; open?: boolean; fails?: number; until?: number }
/** the last state written, for a browser that refuses storage (it then holds for this visit only) */
let memory: GmStore = { v: 1 };
let now = () => Date.now();
/** the tools turn the clock by hand */
export function gmClock(fn: () => number) { now = fn; }

function load(): GmStore {
  let raw: string | null = null;
  try { raw = localStorage.getItem(GM_KEY); } catch { return { ...memory }; }
  if (!raw) return { v: 1 };
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== 'object') return { v: 1 };
    return {
      v: 1,
      hash: typeof o.hash === 'string' && /^[0-9a-f]{64}$/.test(o.hash) ? o.hash : undefined,
      open: o.open === true,
      fails: typeof o.fails === 'number' && Number.isInteger(o.fails) && o.fails > 0 ? Math.min(o.fails, GM_MAX_FAILS) : 0,
      until: typeof o.until === 'number' && Number.isFinite(o.until) && o.until > 0 ? o.until : 0,
    };
  } catch { return { v: 1 }; }
}
function save(s: GmStore) {
  memory = { ...s };
  const tidy: GmStore = { v: 1 };
  if (s.hash) tidy.hash = s.hash;
  if (s.open) tidy.open = true;
  if (s.fails) tidy.fails = s.fails;
  if (s.until) tidy.until = s.until;
  try { localStorage.setItem(GM_KEY, JSON.stringify(tidy)); } catch { /* kept in `memory` */ }
}
const codeHash = (s: GmStore) => s.hash ?? GM_DEFAULT_HASH;

/** this device is unlocked (until "Abmelden") */
export const gmUnlocked = () => load().open === true;
/** milliseconds the code field still waits after five wrong codes (0: it does not) */
export const gmWait = () => Math.max(0, (load().until ?? 0) - now());
/** wrong codes left before the wait */
export const gmTriesLeft = () => GM_MAX_FAILS - (load().fails ?? 0);

/** checks a code: `ok` unlocks this device; the fifth wrong one in a row starts the wait (`locked`) */
export async function gmTry(code: string): Promise<'ok' | 'wrong' | 'locked'> {
  if (gmWait() > 0) return 'locked';
  const hash = GM_CODE.test(code) ? await sha256Hex(code) : '';
  const s = load();
  if (hash && hash === codeHash(s)) { save({ ...s, open: true, fails: 0, until: 0 }); return 'ok'; }
  const fails = (s.fails ?? 0) + 1;
  if (fails >= GM_MAX_FAILS) { save({ ...s, fails: 0, until: now() + GM_LOCK_MS }); return 'locked'; }
  save({ ...s, fails, until: 0 });
  return 'wrong';
}

/** "Code ändern": the old code, the new one twice (four to eight digits); only the hash of the new one is kept */
export async function gmChangeCode(old: string, next: string, again: string): Promise<'ok' | 'old' | 'format' | 'mismatch'> {
  const oldHash = GM_CODE.test(old) ? await sha256Hex(old) : '';
  if (!oldHash || oldHash !== codeHash(load())) return 'old';
  if (!GM_CODE.test(next)) return 'format';
  if (next !== again) return 'mismatch';
  const hash = await sha256Hex(next);
  save({ ...load(), hash });
  return 'ok';
}

/** "Abmelden": the next way in asks for the code again (a changed code stays) */
export function gmLogout() { save({ ...load(), open: false }); }

// ---------------------------------------------------------------- the two sheets
export interface GmDeps {
  audio: Audio;
  fx: UiFx;
  /** the way back: the HUD closes the sheet and the lobby comes up again */
  back(): void;
}
export interface GmCodeDeps extends GmDeps {
  /** the right code: the HUD swaps the sheet for the area */
  open(): void;
}
export interface GmAreaDeps extends GmDeps {
  /** "Monster-Regler": the alien workshop (its "Zurück" comes back to the area) */
  monster(): void;
  /** "Begegnungen": stages, guardians, random encounters and their mutations (src/ui/gmbegegnungen.ts; its "Zurück" comes back to the area) */
  encounters(): void;
  /** "Abmelden": lock this device again and go back to the lobby */
  logout(): void;
}

export const MINT = '#7affd8';
export const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
export const consoleLine = (line: string) => `<div class="gm-console"><span class="gm-leds" aria-hidden="true"><i></i><i></i><i></i></span><p class="gm-type" aria-hidden="true"><b>&gt;</b> ${line}<i class="gm-caret"></i></p></div>`;
const codeField = (attrs: string, label: string) => `<input class="gm-code" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="8" aria-label="${label}" ${attrs}>`;
const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));
const tries = (n: number) => (n === 1 ? 'noch 1 Versuch' : `noch ${n} Versuche`);

/** a little shake (the class comes off and on again) */
export function nope(el: Element) {
  el.classList.remove('nope');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('nope');
}

/** What both sheets share: Esc and a tap beside the sheet go back (only for a tap that also began there: the finger that held the brand lifts over the
 * new sheet), timers that end with the sheet, the way back that runs once. Also the frame of the GM page "Begegnungen" (src/ui/gmbegegnungen.ts). */
export function frame(root: HTMLElement, d: GmDeps) {
  const timers = new Set<number>();
  const later = (ms: number, fn: () => void) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const every = (ms: number, fn: () => void) => { const t = window.setInterval(fn, ms); timers.add(t); return () => { window.clearInterval(t); timers.delete(t); }; };
  let leaving = false, downBeside = false;
  const leave = (el: Element | null) => {
    if (leaving) return;
    leaving = true;
    d.audio.play('tap', 0.8);
    if (el) { const [x, y] = centre(el); d.fx.flash(x, y, 46, 40, MINT, 0.7, 0.4); }
    d.back();
  };
  const beside = (t: Element) => t === root || t.hasAttribute('data-body') || t.classList.contains('gm-bg');
  const onDown = (ev: Event) => { downBeside = beside(ev.target as Element); };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    const t = ev.target as Node;
    if (t !== document.body && !root.contains(t)) return;
    leave(root.querySelector('[data-back]'));
  };
  root.addEventListener('pointerdown', onDown);
  window.addEventListener('keydown', onKey);
  return {
    later, every,
    get leaving() { return leaving; },
    leave,
    /** a click beside the sheet: back, if the press began there too */
    besideClick(t: Element) { if (!beside(t)) return false; if (downBeside) leave(null); downBeside = false; return true; },
    stop() {
      root.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      for (const t of timers) { window.clearTimeout(t); window.clearInterval(t); }
      timers.clear();
    },
  };
}

/** the code sheet as markup */
export function gmCodeHtml(): string {
  return `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-room" data-body>
      <section class="gm-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-code-title">
        ${consoleLine('Zugang Game Master')}
        <span class="gm-symbol" aria-hidden="true">${lock()}</span>
        <h2 id="gm-code-title">Game Master</h2>
        <p class="gm-lead">Nur für die Spielleitung. Gib deinen Code ein.</p>
        ${codeField('data-code', 'Code')}
        <p class="gm-msg" role="status" data-msg></p>
        <div class="gm-actions"><button class="gm-soft" type="button" data-back>Abbrechen</button><button class="gm-go" type="button" data-ok>Öffnen</button></div>
      </section>
    </div>`;
}

/** Builds the code sheet into `root` (the overlay the HUD opened) and returns the function that stops what it started. */
export function mountGmCode(root: HTMLElement, d: GmCodeDeps): () => void {
  const { audio, fx } = d;
  root.innerHTML = gmCodeHtml();
  const f = frame(root, d);
  const input = root.querySelector<HTMLInputElement>('[data-code]')!;
  const msg = root.querySelector<HTMLElement>('[data-msg]')!;
  const okBtn = root.querySelector<HTMLButtonElement>('[data-ok]')!;
  let busy = false, stopped = false;
  let stopCount: (() => void) | null = null;
  const say = (text: string, tone: '' | 'bad' | 'good' = '') => { msg.textContent = text; msg.dataset.tone = tone; };

  /** five wrong codes: the field waits and counts down */
  const waiting = () => {
    const left = gmWait();
    input.disabled = okBtn.disabled = left > 0;
    root.querySelector('.gm-sheet')!.classList.toggle('waiting', left > 0);
    if (left <= 0) {
      stopCount?.(); stopCount = null;
      say('Du kannst es wieder versuchen.');
      input.focus?.({ preventScroll: true });
      return false;
    }
    say(`Zu viele falsche Codes. Warte noch ${seconds(left)} s.`, 'bad');
    return true;
  };
  const startWait = () => { if (waiting() && !stopCount) stopCount = f.every(1000, waiting); };

  const submit = async () => {
    if (busy || f.leaving || stopped) return;
    if (gmWait() > 0) { nope(input); audio.play('crack', 0.4, 0.62); startWait(); return; }
    const code = input.value;
    if (!code) { nope(input); audio.play('tap', 0.35, 0.62); say('Bitte den Code eingeben.'); return; }
    busy = true;
    const r = await gmTry(code);
    busy = false;
    if (stopped || f.leaving) return;
    if (r === 'ok') {
      say('Code richtig.', 'good');
      audio.play('reveal', 0.6, 1.1);
      const [x, y] = centre(input);
      fx.burst(x, y, MINT, 28, 320);
      fx.flash(x, y, 160, 60, MINT, 0.9, 0.5);
      d.open();
      return;
    }
    input.value = '';
    nope(input);
    // the dull knock of a locked planet's "Starten" (an existing sound, lower)
    audio.play('crack', 0.5, 0.62);
    const [x, y] = centre(input);
    fx.burst(x, y, '#ff7a9a', 12, 220);
    if (r === 'locked') startWait();
    else say(`Falscher Code – ${tries(gmTriesLeft())}.`, 'bad');
  };

  const onClick = (ev: Event) => {
    const t = ev.target as Element;
    if (f.besideClick(t)) return;
    if (t.closest('[data-back]')) { f.leave(t.closest('[data-back]')); return; }
    if (t.closest('[data-ok]')) { void submit(); return; }
  };
  // only digits go in; Enter sends
  const onInput = () => { const v = input.value.replace(/\D/g, '').slice(0, 8); if (v !== input.value) input.value = v; if (msg.dataset.tone === 'bad' && gmWait() <= 0) say(''); };
  const onEnter = (ev: Event) => { if ((ev as KeyboardEvent).key === 'Enter') { ev.preventDefault(); void submit(); } };
  root.addEventListener('click', onClick);
  input.addEventListener('input', onInput);
  input.addEventListener('keydown', onEnter);

  audio.play('reveal', 0.22, 0.9);
  f.later(300, () => { const s = root.querySelector('.gm-sheet'); if (s) fx.trace(s, MINT, 0.8, 0.5, 0, 'overlay'); });
  if (gmWait() > 0) startWait();
  else input.focus?.({ preventScroll: true });

  return () => {
    stopped = true;
    f.stop();
    stopCount = null;
    root.removeEventListener('click', onClick);
    input.removeEventListener('input', onInput);
    input.removeEventListener('keydown', onEnter);
  };
}

/** the area as markup */
export function gmAreaHtml(): string {
  const back = (cls: string) => `<button class="${cls}" type="button" data-back aria-label="Zurück in die Lobby"><span class="gm-back-ico">${chevron('left')}</span><span class="gm-back-txt">Zurück in die Lobby</span><kbd class="gm-key" aria-hidden="true">Esc</kbd></button>`;
  const field = (id: string, label: string) => `<label class="gm-field"><span>${label}</span>${codeField(`data-f="${id}"`, label)}</label>`;
  return `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-body" data-body role="main" aria-labelledby="gm-title">
      <div class="gm-top">${back('gm-back')}</div>
      <div class="gm-col">
        <section class="gm-card">
          ${consoleLine('Game Master · entsperrt')}
          <header class="gm-head">
            <span class="gm-symbol" aria-hidden="true">${ICON.gear()}</span>
            <div class="gm-title"><h1 id="gm-title">Game Master</h1><p>Hier stellst du das Spiel ein und balancierst es, bevor jemand spielt. Spieler sehen diesen Bereich nicht.</p></div>
          </header>
        </section>
        <div class="gm-tiles">
          <button class="gm-tile" type="button" data-gm="werkstatt" data-werk style="--c:#46e0ff">
            <span class="gm-ico">${ICON.dna()}</span><span class="gm-txt"><b>Monster-Regler</b><small>Leben, Schaden, Tempo, Plätze und Varianten je Monster</small></span><span class="gm-chev">${chevron('right')}</span>
          </button>
          <button class="gm-tile" type="button" data-gm="begegnungen" style="--c:#ff9ac0">
            <span class="gm-ico">${ICON.target()}</span><span class="gm-txt"><b>Begegnungen</b><small>Stufen, Wächter, Zufalls-Begegnungen und Mutationen</small></span><span class="gm-chev">${chevron('right')}</span>
          </button>
          <div class="gm-tile gm-later" role="note" style="--c:#ffd35a">
            <span class="gm-ico">${ICON.kraft()}</span><span class="gm-txt"><b>Weitere Balance-Regler</b><small>kommen bald</small></span>
          </div>
        </div>
        <section class="gm-panel" aria-label="Code ändern">
          <button class="gm-row" type="button" data-gm="code" aria-expanded="false"><span class="gm-ico">${lock()}</span><span class="gm-txt"><b>Code ändern</b><small>Neuer Code mit 4 bis 8 Ziffern</small></span><span class="gm-chev">${chevron('right')}</span></button>
          <div class="gm-form" data-form hidden>
            ${field('old', 'Alter Code')}${field('next', 'Neuer Code')}${field('again', 'Neuer Code noch einmal')}
            <p class="gm-msg" role="status" data-cmsg></p>
            <button class="gm-go" type="button" data-gm="save">Code speichern</button>
          </div>
        </section>
        <button class="gm-logout" type="button" data-gm="logout"><span class="gm-ico">${lock()}</span>Abmelden</button>
        <p class="gm-note"><span class="gm-note-dot" aria-hidden="true"></span>Ohne Server gilt alles nur auf diesem Gerät: deine Einstellungen, der Code und die Freischaltung. Andere Geräte spielen mit ihren eigenen Werten.</p>
        ${back('gm-down')}
      </div>
    </div>`;
}

/** Builds the area into `root` (the overlay the HUD opened) and returns the function that stops what it started. */
export function mountGmArea(root: HTMLElement, d: GmAreaDeps): () => void {
  const { audio, fx } = d;
  root.innerHTML = gmAreaHtml();
  const f = frame(root, d);
  const form = root.querySelector<HTMLElement>('[data-form]')!;
  const row = root.querySelector<HTMLElement>('[data-gm="code"]')!;
  const cmsg = root.querySelector<HTMLElement>('[data-cmsg]')!;
  const inputs = () => [...root.querySelectorAll<HTMLInputElement>('[data-f]')];
  const val = (id: string) => root.querySelector<HTMLInputElement>(`[data-f="${id}"]`)!.value;
  let busy = false, stopped = false;
  const say = (text: string, tone: '' | 'bad' | 'good' = '') => { cmsg.textContent = text; cmsg.dataset.tone = tone; };

  const closed = () => form.hasAttribute('hidden');
  const toggleForm = (open: boolean) => {
    form.toggleAttribute('hidden', !open);
    row.setAttribute('aria-expanded', String(open));
    row.closest('.gm-panel')!.classList.toggle('open', open);
    if (open) inputs()[0].focus?.({ preventScroll: true });
  };
  const saveCode = async () => {
    if (busy || stopped) return;
    busy = true;
    const r = await gmChangeCode(val('old'), val('next'), val('again'));
    busy = false;
    if (stopped) return;
    const box = form;
    if (r === 'ok') {
      for (const i of inputs()) i.value = '';
      say('Neuer Code gespeichert. Ab jetzt gilt nur noch er.', 'good');
      audio.play('reveal', 0.5, 1.2);
      const [x, y] = centre(box);
      fx.burst(x, y, MINT, 22, 300);
      return;
    }
    nope(box);
    audio.play('crack', 0.5, 0.62);
    say(r === 'old' ? 'Der alte Code stimmt nicht.' : r === 'format' ? 'Der neue Code braucht 4 bis 8 Ziffern.' : 'Die beiden neuen Codes sind verschieden.', 'bad');
  };

  const onClick = (ev: Event) => {
    const t = ev.target as Element;
    if (f.besideClick(t)) return;
    const b = t.closest<HTMLElement>('[data-back]');
    if (b) { f.leave(b); return; }
    const g = t.closest<HTMLElement>('[data-gm]');
    if (!g || f.leaving) return;
    const [x, y] = centre(g);
    switch (g.dataset.gm) {
      case 'werkstatt':
        audio.play('tap', 0.8, 1.1);
        fx.flash(x, y, 60, 50, '#46e0ff', 0.8, 0.4);
        d.monster();
        break;
      case 'begegnungen':
        audio.play('tap', 0.8, 1.1);
        fx.flash(x, y, 60, 50, '#ff9ac0', 0.8, 0.4);
        d.encounters();
        break;
      case 'code':
        audio.play('tap', 0.7, closed() ? 1.1 : 0.9);
        toggleForm(closed());
        break;
      case 'save':
        audio.play('tap', 0.6);
        void saveCode();
        break;
      case 'logout':
        audio.play('tap', 0.8, 0.8);
        fx.flash(x, y, 60, 50, '#ff9ac0', 0.7, 0.4);
        d.logout();
        break;
    }
  };
  const onInput = (ev: Event) => {
    const i = ev.target as HTMLInputElement;
    if (!i.matches?.('[data-f]')) return;
    const v = i.value.replace(/\D/g, '').slice(0, 8);
    if (v !== i.value) i.value = v;
    if (cmsg.dataset.tone) say('');
  };
  const onEnter = (ev: Event) => {
    if ((ev as KeyboardEvent).key !== 'Enter' || !(ev.target as Element).matches?.('[data-f]')) return;
    ev.preventDefault();
    void saveCode();
  };
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onEnter);

  audio.play('reveal', 0.22, 1.05);
  f.later(380, () => {
    const card = root.querySelector('.gm-card'), sym = root.querySelector('.gm-head .gm-symbol');
    if (card) fx.trace(card, MINT, 0.8, 0.5, 0, 'overlay');
    if (sym) { const [x, y] = centre(sym); fx.flare(x, y, 120, MINT, 0.6, 'overlay'); }
  });
  (root.querySelector('.gm-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    stopped = true;
    f.stop();
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('keydown', onEnter);
  };
}
