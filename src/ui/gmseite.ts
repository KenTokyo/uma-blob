/** Der gemeinsame Baukasten der GM-Seiten „Planeten“, „Artefakte“, „Testprofile & Seed“ und „Freischaltungen“ (Gespräch 1, Welle 2).
 * Aufbau, Look und Bedienung wie „Begegnungen“ (src/ui/gmbegegnungen.ts): derselbe Rahmen (`frame` aus gm.ts: Esc, Tipp daneben, „Zurück“),
 * dieselben Bauteile aus gmbegegnungen.css (gb-…), Stepper statt kleiner Zahlenfelder (Gedrückthalten wiederholt: nach 420 ms alle 90 ms;
 * nur die Zahl ändert sich, solange der Finger liegt, die Seite folgt beim Loslassen), Schalter, Häkchen, Rückfragen in der Seite, eine Meldung unten.
 *
 * Eine Seite gibt `seite(root, d, opts)` nur, was sie selbst kann: `draw()` (das Innere als Text), `act(name, el, ev)` für Tipps auf
 * `[data-act]`, `step(key, dir)` und `stepShow(key)` für ihre Stepper, `answer(key, el)` für ein „Ja“ auf eine Rückfrage, `input`/`change`
 * für ihre Felder, `escape()` für Esc, solange etwas offen ist. Der Baukasten hält Scrollstand und Fokus über ein neues Zeichnen hinweg.
 *
 * Regler und Auswahllisten (src/ui/gmregler.ts, Kopfkommentar dort): `regler(key, w, { label, sub, extra })` schreibt einen Regler; die Seite
 * gibt dazu `wert(key)` (der ReglerWert jetzt) und `setze(key, v)` (schreiben, ohne zu zeichnen) – der Baukasten zeichnet nach dem Loslassen,
 * Enter, einer Taste oder dem Doppeltipp neu und meldet Grenzen unten. `liste(act, t, now, eintraege, label)` ist die Auswahlliste statt
 * `choice`: die Wahl kommt wie ein Tipp auf `[data-act]` in `act(act, el)` an (el.dataset.t / el.dataset.v). Die alten Stepper
 * (`stepper` + `step`/`stepShow`) gehen weiter. */
import type { Audio } from '../audio/audio.ts';
import type { UiFx } from './uivfx/fx.ts';
import { chevron } from './lobbyicons.ts';
import { centre, consoleLine, frame, nope, type GmDeps } from './gm.ts';
import { auswahl, auswahlSteuerung, regler, reglerSteuerung, type AuswahlEintrag, type ReglerWert } from './gmregler.ts';
import './gmbegegnungen.css';
import './gmseite.css';

export type Tone = '' | 'good' | 'bad' | 'warn';

// ---------------------------------------------------------------- kleine Helfer (auch für die Seiten)
export const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const de = (n: number, digits = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });
export const pct = (k: number) => { const p = k * 100; return p > 0 && p < 1 ? '< 1 %' : `${de(Math.round(p * 10) / 10, 1)} %`; };
export const clampN = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const round2 = (n: number) => Math.round(n * 100) / 100;
/** ein Schritt auf dem Raster `s` (Kommafehler weg), in den Grenzen */
export const snap = (cur: number, dir: number, s: number, lo: number, hi: number) => clampN(round2(Math.round((cur + dir * s) / s) * s), lo, hi);
export const chev = () => `<span class="gb-chev" aria-hidden="true">${chevron('right')}</span>`;

// ---------------------------------------------------------------- Bausteine (Markup)
export const stepper = (key: string, value: string, label: string, atMin: boolean, atMax: boolean) =>
  `<div class="gb-step" role="group" aria-label="${esc(label)}"><button type="button" class="gb-pm" data-step="${esc(key)}" data-d="-1" aria-label="${esc(label)} weniger"${atMin ? ' disabled' : ''}>−</button><output class="gb-val">${value}</output><button type="button" class="gb-pm" data-step="${esc(key)}" data-d="1" aria-label="${esc(label)} mehr"${atMax ? ' disabled' : ''}>+</button></div>`;
/** eine Zeile: Beschriftung über dem Stepper (`sub`: klein dahinter) */
export const numRow = (label: string, inner: string, sub = '', extra = '') => `<div class="gb-num"><span>${label}${sub ? ` <small>${sub}</small>` : ''}</span>${inner}${extra}</div>`;
export const sw = (on: boolean, act: string, t: string, label: string, sub = '') =>
  `<button type="button" class="gb-switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-act="${act}" data-t="${esc(t)}"><i aria-hidden="true"></i><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
export const check = (on: boolean, act: string, t: string, label: string, sub = '', em = '', style = '') =>
  `<button type="button" class="gb-check${on ? ' sel' : ''}" data-act="${act}" data-t="${esc(t)}" aria-pressed="${on}"${style ? ` style="${style}"` : ''}><i class="gb-box" aria-hidden="true"></i><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>${em ? `<em>${em}</em>` : ''}</button>`;
/** eine Auswahl aus wenigen Möglichkeiten (`opts`: Wert, Beschriftung) */
export const choice = (act: string, t: string, now: string, opts: readonly (readonly [string, string])[], label: string, cls = '') =>
  `<div class="gb-seg gs-seg${cls ? ` ${cls}` : ''}" role="group" aria-label="${esc(label)}">${opts.map(([v, l]) => `<button type="button" class="gb-opt${v === now ? ' sel' : ''}" data-act="${act}" data-t="${esc(t)}" data-v="${esc(v)}" aria-pressed="${v === now}">${l}</button>`).join('')}</div>`;
export const textField = (key: string, value: string, label: string, max: number, ph = '', mode = 'text') =>
  `<label class="gb-field"><span>${label}</span><input class="gb-input" type="text" ${mode === 'numeric' ? 'inputmode="numeric" pattern="[0-9]*" ' : ''}maxlength="${max}" autocomplete="off" spellcheck="false" data-text="${esc(key)}" value="${esc(value)}" placeholder="${esc(ph)}"></label>`;
/** eine Auswahlliste statt `choice`: die Wahl landet in `act(act, el)` mit el.dataset.t = t, el.dataset.v = Wert */
export const liste = (act: string, t: string, now: string, eintraege: readonly AuswahlEintrag[], label: string, cls = '', leer?: string) =>
  auswahl(`${act}|${t}`, now, eintraege, { label, act, t, cls, leer });
export { regler, type AuswahlEintrag, type ReglerWert };
export const state = (fac: boolean, changed = 'Geändert – gilt ab dem nächsten Lauf') =>
  `<p class="gb-state${fac ? '' : ' changed'}" data-state><i aria-hidden="true"></i>${fac ? 'Werkseinstellung' : changed}</p>`;

export interface SeiteOpts {
  /** Akzentfarbe der Seite */
  colour: string;
  icon: string;
  title: string;
  lead: string;
  /** die Terminalzeile oben */
  line: string;
  /** Reiter (leer: keine) */
  tabs?: readonly (readonly [string, string])[];
  tab?: string;
}
export interface SeiteHooks {
  /** das Innere der Seite für den gewählten Reiter */
  draw(tab: string): string;
  /** unten: Speichern / Zurücksetzen / Text (leer: kein Kasten) */
  tools?(): string;
  act(a: string, el: HTMLElement, ev: Event): void;
  /** ein Schritt; false, wenn sich nichts bewegt (Grenze) */
  step?(key: string, dir: number): boolean;
  /** was ein Stepper gerade zeigt (für das Halten) */
  stepShow?(key: string): { text: string; atMin: boolean; atMax: boolean } | null;
  /** ein Regler: sein Wert jetzt (null: unbekannt) */
  wert?(key: string): ReglerWert | null;
  /** ein Regler schreibt `v` (schon auf Raster und in Grenzen); nicht neu zeichnen. false: nichts geändert */
  setze?(key: string, v: number): boolean;
  /** „Ja“ auf eine Rückfrage `key` */
  answer?(key: string, el: Element): void;
  input?(el: HTMLInputElement | HTMLTextAreaElement): void;
  change?(el: HTMLInputElement | HTMLTextAreaElement): void;
  /** ein Tipp auf eine Karte (`[data-map]`) mit Bildschirm-Punkt */
  map?(el: SVGElement, x: number, y: number): void;
  /** Esc: true, wenn etwas zugeklappt wurde (dann bleibt die Seite) */
  escape?(): boolean;
  /** der Reiter wechselte */
  tabbed?(tab: string): void;
  /** beim Schließen (z. B. getippten Text noch speichern) */
  closing?(): void;
}

export interface Seite {
  audio: Audio; fx: UiFx;
  root: HTMLElement;
  body: HTMLElement;
  tab: string;
  /** eine Rückfrage, die auf Antwort wartet */
  confirm: string | null;
  render(): void;
  say(text: string, tone?: Tone): void;
  refuse(text: string, el?: Element | null): void;
  ask(key: string, question: string, yes: string): string;
  later(ms: number, fn: () => void): void;
  /** Funken an einem Element */
  spark(el: Element, colour?: string): void;
  readonly stopped: boolean;
  /** die Seite verlassen (wie „Zurück“), z. B. für einen Testlauf */
  leave(): void;
  stop(): void;
}

/** baut den Rahmen in `root`; `hooks` füllt ihn. Gibt die Seite zurück (`stop` beendet alles, was sie begonnen hat). */
export function seite(root: HTMLElement, d: GmDeps, o: SeiteOpts, hooks: SeiteHooks): Seite {
  const { audio, fx } = d;
  const back = (cls: string) => `<button class="${cls}" type="button" data-back aria-label="Zurück zum Game Master"><span class="gm-back-ico">${chevron('left')}</span><span class="gm-back-txt">Zurück zum Game Master</span><kbd class="gm-key" aria-hidden="true">Esc</kbd></button>`;
  const tabs = o.tabs ?? [];
  root.style.setProperty('--c', o.colour);
  root.innerHTML = `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-body gb-body" data-body role="main" aria-labelledby="gs-title">
      <div class="gm-top">${back('gm-back')}</div>
      <div class="gm-col gb-col gs-col first">
        <section class="gm-card">
          ${consoleLine(esc(o.line))}
          <header class="gm-head">
            <span class="gm-symbol" aria-hidden="true">${o.icon}</span>
            <div class="gm-title"><h1 id="gs-title">${esc(o.title)}</h1><p>${o.lead}</p></div>
          </header>
        </section>
        ${tabs.length ? `<div class="gb-tabs gs-tabs" role="tablist" aria-label="Bereich" style="--n:${tabs.length}">${tabs.map(([v, l]) => `<button type="button" class="gb-tab" role="tab" data-act="tab" data-v="${esc(v)}">${l}</button>`).join('')}</div>` : ''}
        <div class="gb-pane" role="${tabs.length ? 'tabpanel' : 'region'}" data-pane></div>
        ${hooks.tools ? '<section class="gb-card gb-store" data-tools aria-label="Speichern und teilen"></section>' : ''}
        ${back('gm-down')}
      </div>
    </div>
    <p class="gb-toast" role="status" aria-live="polite" data-toast></p>`;
  const f = frame(root, d);
  const body = root.querySelector<HTMLElement>('.gm-body')!;
  const pane = root.querySelector<HTMLElement>('[data-pane]')!;
  const tools = root.querySelector<HTMLElement>('[data-tools]');
  const toast = root.querySelector<HTMLElement>('[data-toast]')!;
  let stopped = false, toastN = 0;

  const focusKey = (el: Element | null): string | null => {
    if (!el || !root.contains(el)) return null;
    if (el.closest?.('[data-al-lage]')) return null;
    const keys = ['data-act', 'data-step', 'data-t', 'data-v', 'data-d', 'data-text', 'data-io', 'data-rg-bahn', 'data-rg-feld', 'data-rg-pm', 'data-rg-d', 'data-al-knopf'];
    const parts = keys.filter((k) => el.hasAttribute(k)).map((k) => `[${k}="${(el.getAttribute(k) ?? '').replace(/"/g, '')}"]`);
    return parts.length ? parts.join('') : null;
  };
  const S: Seite = {
    audio, fx, root, body,
    tab: o.tab ?? tabs[0]?.[0] ?? '',
    confirm: null,
    render() {
      if (stopped) return;
      const top = body.scrollTop;
      const fk = focusKey(document.activeElement);
      pane.innerHTML = hooks.draw(S.tab);
      if (tools && hooks.tools) tools.innerHTML = hooks.tools();
      for (const b of root.querySelectorAll<HTMLElement>('.gb-tab')) { const on = b.dataset.v === S.tab; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
      body.scrollTop = top;
      if (fk) { try { root.querySelector<HTMLElement>(fk)?.focus?.({ preventScroll: true }); } catch { /* ein Wert, den der Wähler nicht lesen kann */ } }
    },
    say(text, tone = '') {
      toast.textContent = text;
      toast.dataset.tone = tone;
      toast.classList.add('show');
      const n = ++toastN;
      f.later(tone === 'bad' || tone === 'warn' ? 4200 : 2600, () => { if (n === toastN) toast.classList.remove('show'); });
    },
    refuse(text, el) { S.say(text, 'bad'); audio.play('crack', 0.45, 0.62); if (el) nope(el); },
    ask(key, question, yes) {
      return S.confirm === key
        ? `<div class="gb-ask" role="alertdialog" aria-label="${esc(question)}"><p>${question}</p><div class="gb-row"><button type="button" class="gb-btn gb-danger" data-act="yes" data-v="${esc(key)}">${yes}</button><button type="button" class="gb-btn" data-act="no">Nein, behalten</button></div></div>` : '';
    },
    later: (ms, fn) => f.later(ms, fn),
    spark(el, colour = o.colour) { const [x, y] = centre(el); fx.burst(x, y, colour, 16, 260); },
    get stopped() { return stopped; },
    leave() { f.leave(null); },
    stop() {
      if (stopped) return;
      try { hooks.closing?.(); } catch { /* das Schließen geht weiter */ }
      dirty = false;
      holdEnd();
      stopped = true;
      f.stop();
      root.removeEventListener('click', onClick);
      root.removeEventListener('pointerdown', onDown);
      for (const ty of ENDS) window.removeEventListener(ty, holdEnd, true);
      window.removeEventListener('blur', holdEnd);
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChange);
      root.removeEventListener('keydown', onKey);
      rg.stop();
      al.stop();
    },
  };

  // ------------------------------------------------------------ Regler und Auswahllisten (src/ui/gmregler.ts)
  const rg = reglerSteuerung(root, {
    wert: (k) => hooks.wert?.(k) ?? null,
    setze: (k, v) => (!stopped && !f.leaving && hooks.setze ? hooks.setze(k, v) : false),
    fertig: () => S.render(),
    hinweis: (text, _el, ton) => S.say(text, ton === 'gut' ? 'good' : 'warn'),
  }, { audio });
  const al = auswahlSteuerung(root, {
    waehle(_key, _v, el, ev) {
      const a = el.dataset.act;
      if (!a || stopped || f.leaving) return;
      hooks.act(a, el, ev);
    },
  }, { audio });
  /** Regler und Auswahllisten bedienen sich selbst */
  const eigen = (t: Element) => !!t.closest?.('[data-rg], [data-al], [data-al-lage]');

  // ------------------------------------------------------------ Stepper: Gedrückthalten wiederholt
  const patch = (box: Element | null, key: string) => {
    const v = hooks.stepShow?.(key);
    if (!box || !v) return;
    const out = box.querySelector('.gb-val');
    if (out) out.textContent = v.text;
    const [minus, plus] = box.querySelectorAll<HTMLButtonElement>('.gb-pm');
    if (minus) minus.disabled = v.atMin;
    if (plus) plus.disabled = v.atMax;
  };
  let holdN = 0, dirty = false, stopRepeat: (() => void) | null = null;
  const holdEnd = () => {
    holdN++;
    stopRepeat?.(); stopRepeat = null;
    if (dirty) { dirty = false; S.render(); }
  };
  const onDown = (ev: Event) => {
    const b = (ev.target as Element).closest?.<HTMLButtonElement>('[data-step]');
    if (!b || b.disabled || stopped || !hooks.step) return;
    holdEnd();
    const key = b.dataset.step!, dir = Number(b.dataset.d), box = b.closest('.gb-step');
    const once = () => { if (!hooks.step!(key, dir)) return false; dirty = true; patch(box, key); return true; };
    audio.play('tap', 0.55, dir > 0 ? 1.15 : 0.95);
    if (!once()) return;
    const mine = holdN;
    f.later(420, () => {
      if (mine !== holdN || stopped) return;
      stopRepeat = f.every(90, () => { if (!once()) { stopRepeat?.(); stopRepeat = null; } });
    });
  };

  // ------------------------------------------------------------ Tipps
  const onClick = (ev: Event) => {
    const t0 = ev.target as Element;
    if (f.besideClick(t0)) return;
    const backBtn = t0.closest?.('[data-back]');
    if (backBtn) { f.leave(backBtn); return; }
    if (f.leaving || stopped) return;
    if (eigen(t0)) return;
    const map = t0.closest?.<SVGElement>('[data-map]');
    if (map && hooks.map) {
      const me = ev as MouseEvent;
      if (!me.detail) return;
      hooks.map(map, me.clientX, me.clientY);
      return;
    }
    const st = t0.closest?.<HTMLButtonElement>('[data-step]');
    if (st) { if (!(ev as MouseEvent).detail && !st.disabled && hooks.step?.(st.dataset.step!, Number(st.dataset.d))) S.render(); return; }
    const b = t0.closest?.<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const a = b.dataset.act!, v = b.dataset.v ?? '';
    switch (a) {
      case 'tab':
        if (S.tab === v) return;
        audio.play('tap', 0.7, 1.05);
        S.tab = v; S.confirm = null;
        hooks.tabbed?.(v);
        S.render();
        body.scrollTop = 0;
        return;
      case 'ask':
        audio.play('tap', 0.7, 0.9);
        S.confirm = S.confirm === v ? null : v;
        S.render();
        return;
      case 'no':
        audio.play('tap', 0.6, 0.9);
        S.confirm = null;
        S.render();
        return;
      case 'yes':
        S.confirm = null;
        hooks.answer?.(v, b);
        S.render();
        return;
    }
    hooks.act(a, b, ev);
  };
  const onInput = (ev: Event) => { const el = ev.target as HTMLInputElement; if (el.matches?.('input, textarea') && !eigen(el)) hooks.input?.(el); };
  const onChange = (ev: Event) => { const el = ev.target as HTMLInputElement; if (el.matches?.('input, textarea') && !eigen(el)) hooks.change?.(el); };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, el = k.target as HTMLElement;
    if (eigen(el) || k.defaultPrevented) return;
    if (k.key === 'Enter' && el.matches?.('input[data-text]')) { k.preventDefault(); el.blur?.(); return; }
    // Esc schließt erst eine offene Rückfrage oder Auswahl, dann die Seite
    if (k.key === 'Escape') {
      if (S.confirm) { k.preventDefault(); S.confirm = null; S.render(); return; }
      if (hooks.escape?.()) { k.preventDefault(); S.render(); }
    }
  };
  const ENDS = ['pointerup', 'pointercancel'] as const;
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onDown);
  for (const ty of ENDS) window.addEventListener(ty, holdEnd, true);
  window.addEventListener('blur', holdEnd);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKey);

  S.render();
  audio.play('reveal', 0.22, 1.1);
  f.later(380, () => {
    const card = root.querySelector('.gm-card'), sym = root.querySelector('.gm-head .gm-symbol');
    if (card) fx.trace(card, o.colour, 0.8, 0.5, 0, 'overlay');
    if (sym) { const [x, y] = centre(sym); fx.flare(x, y, 120, o.colour, 0.6, 'overlay'); }
  });
  f.later(1200, () => root.querySelector('.gb-col')?.classList.remove('first'));
  (root.querySelector('.gm-back') as HTMLElement | null)?.focus?.({ preventScroll: true });
  return S;
}
