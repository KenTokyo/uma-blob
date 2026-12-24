/** Die Heldenwahl: „Starten“ in der Lobby öffnet (auf einem offenen Planeten) dieses Blatt, bevor der Lauf beginnt.
 *
 * Drei Karten – UMA, PIP, BORK – mit Name, Rolle, Kurztext, den sieben Werten als kleine Balken (relativ zum Höchstwert der drei), dem
 * Primärangriff, der Spezialfähigkeit und, wo es sie gibt, der passiven Schadensminderung. Alle Zahlen kommen aus src/game/helden.ts.
 * Jede Karte zeigt ihren Blob als kleine drehende 3D-Vorschau (src/ui/heldenwahl3d.ts: EIN WebGL-Kontext für alle drei); ohne WebGL steht
 * dort ein CSS-Blob in der Farbe des Helden.
 *
 * Bedienung: Antippen einer Karte wählt (Rahmen leuchtet, der Blob hüpft, Klang „tap“), „Los“ speichert die Wahl (`setHero`) und gibt an die
 * Lobby zurück, die dann wie früher startet (Funken, Blitz, `hooks.start`). „Zurück“, Esc und ein Tipp neben das Blatt schließen es, die Lobby
 * bleibt. Tasten: ←/→ wechseln, 1–3 wählen direkt, Enter (ohne Fokus auf einem Knopf) ist „Los“. Vorgewählt ist `currentHero()`.
 * Handy: die Karten liegen nebeneinander und lassen sich wischen (scroll-snap), am Rechner stehen alle drei nebeneinander.
 *
 * Aufbau zum Prüfen ohne Browser (tools/heldenwahl-check.mts): reine Funktionen für die Inhalte (`statRows`, `heroCard`, `wahlHtml`), eine kleine
 * Zustandslogik ohne DOM (`WahlLogik`), und `openHeldenwahl`, das beides an die Seite hängt. Aussehen: src/ui/heldenwahl.css. */
import type { Audio } from '../audio/audio.ts';
import { HEROES, HERO_IDS, currentHero, isHero, setHero, type HeroDef, type HeroId, type HeroStats } from '../game/helden.ts';
import { ICON } from './icons.ts';
import { chevron } from './lobbyicons.ts';
import type { UiFx } from './uivfx/fx.ts';
import { startPreviews, type Previews } from './heldenwahl3d.ts';
import './heldenwahl.css';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const de = (n: number, digits = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });
const pct = (share: number) => `${de(Math.round(share * 100))} %`;

// ---------------------------------------------------------------- the contents (pure)
/** die sieben Werte in der Reihenfolge der Karten */
export const STAT_DEFS: readonly { key: keyof HeroStats; label: string; name: string }[] = [
  { key: 'hp', label: 'HP', name: 'Leben' },
  { key: 'str', label: 'STR', name: 'Stärke' },
  { key: 'int', label: 'INT', name: 'Intelligenz' },
  { key: 'agi', label: 'AGI', name: 'Beweglichkeit' },
  { key: 'mana', label: 'Mana', name: 'Mana' },
  { key: 'speed', label: 'Tempo', name: 'Lauftempo' },
  { key: 'crit', label: 'Krit', name: 'Krit-Chance' },
];

export interface StatRow {
  key: keyof HeroStats;
  /** kurz: „HP“, „STR“ … */
  label: string;
  /** ausgeschrieben, für Vorleser */
  name: string;
  value: number;
  /** wie die Karte die Zahl zeigt: „120“, „130 %“, „5 %“ */
  text: string;
  /** Länge des Balkens: Anteil am Höchstwert der drei Helden (0–1) */
  share: number;
}

const statText = (key: keyof HeroStats, v: number) => (key === 'crit' ? pct(v) : key === 'speed' ? `${de(v)} %` : de(v));

/** die sieben Werte eines Helden; die Balken messen am Höchstwert unter `all` */
export function statRows(h: HeroDef, all: readonly HeroDef[] = HERO_IDS.map((id) => HEROES[id])): StatRow[] {
  return STAT_DEFS.map(({ key, label, name }) => {
    const value = Number(h.stats[key]) || 0;
    const top = Math.max(0, ...all.map((o) => Number(o.stats[key]) || 0));
    const share = top > 0 ? Math.min(1, Math.max(0, value / top)) : 0;
    return { key, label, name, value, text: statText(key, value), share };
  });
}

export interface MoveInfo {
  name: string;
  /** Primärangriff: „100 % STR · alle 1 s“; Spezial: der Satz aus helden.ts */
  line: string;
}
/** Primärangriff: Name, Schaden und Takt, Nah oder Fern */
export function primaryInfo(h: HeroDef): MoveInfo & { range: 'Nah' | 'Fern' } {
  const p = h.primary;
  return { name: p.name, line: `${pct(p.power)} ${p.scale.toUpperCase()} · alle ${de(p.interval)} s`, range: p.kind === 'melee' ? 'Nah' : 'Fern' };
}
/** Spezialfähigkeit: Name, Satz, Mana und Abklingzeit */
export function specialInfo(h: HeroDef): MoveInfo & { cost: string } {
  const s = h.special;
  return { name: s.name, line: s.text, cost: `${de(s.mana)} Mana · ${de(s.cooldown)} s Abklingzeit` };
}
/** die passive Schadensminderung („10 % weniger Schaden“) oder null */
export const passiveLine = (h: HeroDef): string | null => (h.reduction > 0 ? `${pct(h.reduction)} weniger Schaden` : null);

export interface HeroCard {
  id: HeroId;
  name: string;
  role: string;
  text: string;
  /** Haut, Schatten, Kern (für Rahmen und CSS-Blob) */
  colour: string; deep: string; heart: string;
  /** Augen und Form des CSS-Blobs */
  eyes: number; eyeSize: number; width: number; height: number;
  stats: StatRow[];
  primary: MoveInfo & { range: 'Nah' | 'Fern' };
  special: MoveInfo & { cost: string };
  passive: string | null;
}
/** alles, was eine Karte zeigt */
export function heroCard(h: HeroDef): HeroCard {
  return {
    id: h.id, name: h.name, role: h.role, text: h.text,
    colour: h.look.skin, deep: h.look.deep, heart: h.look.heart,
    eyes: Math.max(1, Math.min(3, Math.round(h.look.eyes) || 1)), eyeSize: h.look.eyeSize, width: h.look.width, height: h.look.height,
    stats: statRows(h), primary: primaryInfo(h), special: specialInfo(h), passive: passiveLine(h),
  };
}

/** der Blob aus CSS (Ersatz für die 3D-Vorschau und Bild der Lobby-Seite „Blobs“): Farben, Form und Augen aus den Daten */
export function cssBlobStyle(c: Pick<HeroCard, 'colour' | 'deep' | 'heart' | 'width' | 'height' | 'eyeSize'>) {
  const n = (v: number) => String(Math.round((Number(v) || 1) * 1000) / 1000);
  return `--h:${c.colour};--hd:${c.deep};--hh:${c.heart};--bw:${n(c.width)};--bh:${n(c.height)};--es:${n(c.eyeSize)}`;
}
const cssBlob = (c: HeroCard) => `<span class="hw-css" aria-hidden="true"><span class="hw-body">${'<i></i>'.repeat(c.eyes)}</span></span>`;

const statsHtml = (rows: StatRow[]) => rows.map((r) =>
  `<span class="hw-stat" data-stat="${r.key}"><abbr class="hw-sl" title="${esc(r.name)}">${esc(r.label)}</abbr><span class="hw-bar" aria-hidden="true"><i style="--k:${r.share.toFixed(3)}"></i></span><b class="hw-sv">${esc(r.text)}</b></span>`).join('');

/** eine Karte als Knopf (in einem Knopf stehen nur `span`s) */
export function cardHtml(c: HeroCard, on: boolean, i = 0): string {
  return `<button class="hw-card${on ? ' on' : ''}" type="button" role="radio" aria-checked="${on}" data-hero="${c.id}" style="${cssBlobStyle(c)};--i:${i}">`
    + `<span class="hw-top"><span class="hw-pic" data-hw-pic>${cssBlob(c)}<canvas class="hw-gl" data-hw-gl="${c.id}" aria-hidden="true"></canvas></span>`
    + `<span class="hw-who"><b class="hw-name">${esc(c.name)}</b><small class="hw-role">${esc(c.role)}</small><em class="hw-check"><i></i>gewählt</em></span></span>`
    + `<span class="hw-text">${esc(c.text)}</span>`
    + `<span class="hw-stats">${statsHtml(c.stats)}</span>`
    + `<span class="hw-move"><small class="hw-mk">Angriff</small><span class="hw-mn"><b>${esc(c.primary.name)}</b><em class="hw-tag">${c.primary.range}</em></span><span class="hw-line">${esc(c.primary.line)}</span></span>`
    + `<span class="hw-move sp"><small class="hw-mk">Spezial</small><span class="hw-mn"><b>${esc(c.special.name)}</b></span><span class="hw-line">${esc(c.special.line)}</span><span class="hw-cost">${esc(c.special.cost)}</span></span>`
    + (c.passive ? `<span class="hw-passive"><small class="hw-mk">Passiv</small>${esc(c.passive)}</span>` : '')
    + '</button>';
}

/** „mit UMA“ unter „Los“ */
export const goName = (id: HeroId) => `mit ${HEROES[id].name}`;

/** das ganze Blatt als Markup (ohne den äußeren Kasten) */
export function wahlHtml(picked: HeroId): string {
  const cards = HERO_IDS.map((id, i) => cardHtml(heroCard(HEROES[id]), id === picked, i)).join('');
  return `<div class="hw-bg" data-hw-bg aria-hidden="true"></div>
    <div class="hw-panel" data-hw-panel role="dialog" aria-modal="true" aria-labelledby="hw-title">
      <div class="hw-head">
        <div class="hw-console"><span class="hw-leds" aria-hidden="true"><i></i><i></i><i></i></span><p class="hw-type" aria-hidden="true"><b>&gt;</b> Wer geht in den Lauf?<i class="hw-caret"></i></p></div>
        <h2 class="hw-title" id="hw-title">Wähle deinen Blob</h2>
      </div>
      <div class="hw-cards" role="radiogroup" aria-labelledby="hw-title">${cards}</div>
      <div class="hw-foot">
        <button class="hw-back" type="button" data-hw-back data-tone="#b8fff0"><span class="hw-back-ico" aria-hidden="true">${chevron('left')}</span><span class="hw-back-txt">Zurück</span><kbd class="hw-key" aria-hidden="true">Esc</kbd></button>
        <button class="hw-go" type="button" data-hw-go data-tone="#ff7ab0"><span class="hw-go-face"><span class="hw-go-text"><span class="hw-go-ico" aria-hidden="true">${ICON.play()}</span>Los</span><small class="hw-go-name" data-hw-goname>${esc(goName(picked))}</small></span></button>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- the choice (pure: no DOM)
export interface WahlHooks {
  /** ein Held wurde gewählt (auch derselbe noch einmal: der Blob hüpft wieder) */
  picked(id: HeroId): void;
  /** „Los“: der Held ist gespeichert */
  go(id: HeroId): void;
  /** „Zurück“ / Esc: das Blatt geht ohne Start */
  closed(): void;
  /** speichert die Wahl (Standard: `setHero`) */
  save?(id: HeroId): void;
}
/** Wahl, Tasten, „Los“ und „Zurück“. Nach „Los“ oder „Zurück“ ist sie zu und tut nichts mehr (kein doppelter Start). */
export class WahlLogik {
  picked: HeroId;
  state: 'open' | 'done' | 'closed' = 'open';
  private h: WahlHooks;
  constructor(start: unknown, h: WahlHooks) { this.picked = isHero(start) ? start : 'uma'; this.h = h; }
  get open() { return this.state === 'open'; }
  pick(id: unknown): boolean {
    if (!this.open || !isHero(id)) return false;
    this.picked = id;
    this.h.picked(id);
    return true;
  }
  /** der nächste (+1) oder vorige (-1) Held, rundherum */
  step(dir: number): boolean {
    const n = HERO_IDS.length, at = HERO_IDS.indexOf(this.picked);
    return this.pick(HERO_IDS[(((at + Math.sign(dir || 1)) % n) + n) % n]);
  }
  go(): boolean {
    if (!this.open) return false;
    this.state = 'done';
    (this.h.save ?? setHero)(this.picked);
    this.h.go(this.picked);
    return true;
  }
  close(): boolean {
    if (!this.open) return false;
    this.state = 'closed';
    this.h.closed();
    return true;
  }
  /** eine Taste; true, wenn sie etwas getan hat */
  key(key: string): boolean {
    switch (key) {
      case 'Escape': return this.close();
      case 'Enter': return this.go();
      case 'ArrowLeft': return this.step(-1);
      case 'ArrowRight': return this.step(1);
      case '1': case '2': case '3': return this.pick(HERO_IDS[Number(key) - 1]);
      default: return false;
    }
  }
}

// ---------------------------------------------------------------- the sheet
export interface HeldenwahlDeps {
  audio: Pick<Audio, 'play'>;
  fx: UiFx;
  /** „Los“: der Held ist gespeichert; x, y = Mitte des Knopfs (für Funken und Blitz) */
  go(x: number, y: number, id: HeroId): void;
  /** das Blatt ging ohne Start („Zurück“, Esc, Tipp daneben) */
  closed(): void;
  /** bekommt nach „Zurück“ den Fokus wieder (der „Starten“-Knopf) */
  from?: HTMLElement | null;
}
export interface Heldenwahl {
  readonly picked: HeroId;
  readonly logic: WahlLogik;
  /** still beenden (die Lobby geht): Tasten, Vorschau und Kontext weg; das Bild bleibt, bis die Lobby es mitnimmt */
  stop(): void;
}

const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const media = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;

/** Öffnet das Blatt in `host` (dem Kasten der Lobby). */
export function openHeldenwahl(host: HTMLElement, d: HeldenwahlDeps): Heldenwahl {
  const { audio, fx } = d;
  const calm = media('(prefers-reduced-motion: reduce)');
  const fine = media('(hover: hover) and (pointer: fine)');
  // an old sheet that went with "Los" while the lobby stayed (only a test does that) makes room
  for (const old of [...host.querySelectorAll<HTMLElement>('.hw-sheet')]) old.remove();
  const sheet = document.createElement('div');
  sheet.className = 'hw-sheet';
  const logic: WahlLogik = new WahlLogik(currentHero(), { picked: (id) => paint(id, true), go: () => went(), closed: () => gone() });
  sheet.innerHTML = wahlHtml(logic.picked);
  host.appendChild(sheet);
  const one = <T extends HTMLElement>(sel: string) => sheet.querySelector<T>(sel)!;
  const cards = [...sheet.querySelectorAll<HTMLElement>('[data-hero]')];
  const cardOf = (id: HeroId) => cards.find((c) => c.dataset.hero === id)!;

  // the lobby behind can neither be reached by Tab nor by a reader while the sheet stands
  const hidden: HTMLElement[] = [];
  for (const el of [...host.children] as HTMLElement[]) if (el !== sheet && !el.hasAttribute('inert')) { el.setAttribute('inert', ''); hidden.push(el); }

  // ---- the 3D preview (one context for all three); without it the CSS blobs stay
  const picSize = () => { const p = sheet.querySelector<HTMLElement>('[data-hw-pic]'); return p ? p.clientWidth : 0; };
  let previews: Previews | null = null;
  try {
    previews = startPreviews({
      cards: cards.map((c) => ({ id: c.dataset.hero as HeroId, canvas: c.querySelector<HTMLCanvasElement>('[data-hw-gl]')! })),
      css: picSize(), calm, picked: logic.picked,
      onReady: () => sheet.classList.add('gl'),
      onFail: () => { previews = null; sheet.classList.remove('gl'); sheet.classList.add('flat'); },
    });
  } catch (e) { console.warn('heldenwahl: die Vorschau ließ sich nicht starten', e); previews = null; }
  if (!previews) { sheet.classList.remove('gl'); sheet.classList.add('flat'); }
  const onResize = () => previews?.resize(picSize());
  window.addEventListener('resize', onResize);

  // ---- painting the choice
  function paint(id: HeroId, loud: boolean) {
    for (const c of cards) {
      const on = c.dataset.hero === id;
      c.classList.toggle('on', on);
      c.setAttribute('aria-checked', String(on));
    }
    one('[data-hw-goname]').textContent = goName(id);
    if (!loud) return;
    const card = cardOf(id);
    audio.play('tap', 0.8);
    const [x, y] = centre(card);
    const tone = HEROES[id].look.skin;
    fx.flash(x, y, card.offsetWidth * 0.5, card.offsetHeight * 0.4, tone, 0.6, 0.4, 'overlay');
    if (!calm) fx.burst(x, y, tone, 12, 240, 'overlay');
    if (previews) previews.select(id);
    // without 3D (or while it builds) the CSS blob hops
    const pic = card.querySelector<HTMLElement>('[data-hw-pic]');
    if (pic && !calm) { pic.classList.remove('hop'); void pic.offsetWidth; pic.classList.add('hop'); }
    card.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
  }

  // ---- the ways out
  let live = true;
  const teardown = () => {
    if (!live) return;
    live = false;
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    sheet.removeEventListener('click', onClick);
    sheet.removeEventListener('pointerover', onOver);
    sheet.removeEventListener('pointerout', onOut);
    previews?.stop();
    previews = null;
    for (const el of hidden) el.removeAttribute('inert');
    hidden.length = 0;
  };
  /** "Los": the choice is stored (WahlLogik); the sheet stays as a picture while the lobby fades away with it */
  function went() {
    const b = one('[data-hw-go]');
    teardown();
    sheet.classList.add('leave');
    const [x, y] = centre(b);
    d.go(x, y, logic.picked);
  }
  /** "Zurück", Esc, a tap beside it: the sheet goes, the lobby stays */
  function gone() {
    const b = one('[data-hw-back]');
    audio.play('tap', 0.8);
    const [x, y] = centre(b);
    fx.flash(x, y, 46, 40, '#b8fff0', 0.6, 0.4);
    teardown();
    sheet.remove();
    d.from?.focus?.({ preventScroll: true });
    d.closed();
  }

  const onClick = (ev: Event) => {
    if (!live) return;
    const at = ev.target as Element;
    const card = at.closest<HTMLElement>('[data-hero]');
    if (card) { logic.pick(card.dataset.hero); return; }
    if (at.closest('[data-hw-go]')) { logic.go(); return; }
    if (at.closest('[data-hw-back]') || at.hasAttribute('data-hw-bg') || at === sheet) logic.close();
  };
  sheet.addEventListener('click', onClick);

  const onKey = (ev: KeyboardEvent) => {
    if (!live || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const t = ev.target as Node;
    // somebody else's field (the AI chat) keeps its keys
    if (t !== document.body && !host.contains(t)) return;
    // Enter on a focused button is that button's own click
    if (ev.key === 'Enter' && t !== document.body) return;
    if (logic.key(ev.key)) ev.preventDefault?.();
  };
  window.addEventListener('keydown', onKey);

  // a mouse: a light tick and a soft glow over the cards and buttons (a finger has no hover)
  let hovered: Element | null = null;
  const HOVER = '[data-hero], [data-hw-go], [data-hw-back]';
  const onOver = (ev: Event) => {
    if (!fine || (ev as PointerEvent).pointerType !== 'mouse') return;
    const t = (ev.target as Element).closest<HTMLElement>(HOVER);
    if (!t || t === hovered) return;
    hovered = t;
    audio.play('tap', 0.16, 1.7);
    const [x, y] = centre(t);
    const tone = t.dataset.hero ? HEROES[t.dataset.hero as HeroId]?.look.skin ?? '#ffd9ee' : t.dataset.tone ?? '#ffd9ee';
    fx.flash(x, y, t.offsetWidth * 0.5, t.offsetHeight * 0.4, tone, 0.25, 0.45, 'overlay');
  };
  const onOut = (ev: Event) => {
    const t = (ev.target as Element).closest<HTMLElement>(HOVER);
    if (t && t === hovered && !t.contains((ev as PointerEvent).relatedTarget as Node | null)) hovered = null;
  };
  sheet.addEventListener('pointerover', onOver);
  sheet.addEventListener('pointerout', onOut);

  // the way in: a soft chime; the chosen card comes into view, the keyboard starts on "Los"
  audio.play('reveal', 0.22, 1.15);
  cardOf(logic.picked).scrollIntoView?.({ behavior: 'auto', block: 'nearest', inline: 'center' });
  one('[data-hw-go]').focus?.({ preventScroll: true });

  return {
    get picked() { return logic.picked; },
    logic,
    stop: teardown,
  };
}
