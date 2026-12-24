/** Gemeinsame Bedien-Bauteile des Game-Master-Bereichs (Gespräch 1, „Regler und Auswahllisten“): der REGLER (Schiene + Zahlenfeld + Plus/Minus)
 * und die AUSWAHLLISTE (großer Knopf, der eine handytaugliche Liste öffnet). Aussehen in gmregler.css (Klassen `rg-…` und `al-…`).
 * Genutzt von src/ui/gmseite.ts (Planeten, Artefakte, Boss, Testprofile, Freischaltungen); jede andere Seite kann sie ohne gmseite nutzen:
 * Markup als Text schreiben, einmal die Steuerung an die Wurzel hängen (Ereignis-Delegation, überlebt jedes neue Zeichnen), beim Schließen `stop()`.
 *
 * ── REGLER ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 *   regler(key, w: ReglerWert, { label, sub?, extra?, eng? }) → Markup. `key` ist frei (z. B. "chance:glut"); `w` beschreibt den Wert JETZT:
 *     v (Daten-Einheit), lo/hi (Grenzen), s (Schritt für Plus/Minus und Pfeile), fein? (Raster für Ziehen/Eintippen, Standard s),
 *     werk? (Werkswert: Marke auf der Schiene, Doppeltipp setzt ihn), mal? (Anzeige = v × mal, z. B. 100 für 0–1 als %), stellen?,
 *     einheit? ('%', 's', 'm', '°', '/s' – steht hinter der Zahl), vor? ('×' – steht davor), wort?(v) (z. B. 0 → „aus“, klein daneben),
 *     rund? (Periode, z. B. 360: Plus/Minus laufen über die Grenze), kurve? (Exponent > 1: Schiene unten feiner), sHalten? ([nach 10, nach 30
 *     Wiederholungen] größere Schritte beim Halten), aus? (gesperrt), farbe? (Füllung; Standard --c der Seite).
 *   eng: eine Zeile (− Schiene + Zahl) ohne sichtbare Beschriftung (die steht dann nur für Vorleser da).
 *
 *   reglerSteuerung(root, hooks, { audio? }) → { stop(), zeige(key), aktiv }:
 *     hooks.wert(key)  → der ReglerWert jetzt (oder null: unbekannt)
 *     hooks.setze(key, v) → schreiben (v liegt schon auf dem Raster und in den Grenzen); true, wenn sich etwas änderte. NICHT neu zeichnen.
 *     hooks.fertig?(key) → eine Bedienung ist abgeschlossen (Loslassen, Enter, Taste, Doppeltipp): jetzt darf die Seite neu zeichnen.
 *     hooks.hinweis?(text, el, ton) → kurze Meldung (Grenze beim Eintippen: ton 'warn'; zurück auf Werk: ton 'gut').
 *   Bedienung: Ziehen auf der Schiene (Maus sofort; Finger erst nach klarer Seitwärtsbewegung ≥ 8 px, senkrecht = die Seite scrollt,
 *   CSS touch-action: pan-y); ein Tipp springt an die Stelle; Doppeltipp = Werk; Plus/Minus mit Gedrückthalten (nach 420 ms alle 90 ms);
 *   Zahlenfeld: Komma oder Punkt, Einheit darf mitgetippt werden, Enter/Verlassen übernimmt, Esc verwirft, außerhalb → auf die Grenze + Hinweis;
 *   Tastatur auf der Schiene (role="slider"): Pfeile ±s, Bild auf/ab ±10 %, Pos1/Ende = Grenze. Während des Ziehens schreibt `setze` je
 *   Rasterschritt (wie das Halten der Stepper vorher) und nur der Regler selbst folgt; `fertig` kommt einmal beim Loslassen.
 *
 * ── AUSWAHLLISTE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 *   auswahl(key, now, eintraege: AuswahlEintrag[], { label, act?, t?, cls?, leer?, aus? }) → Markup: ein großer Knopf mit dem gewählten
 *     Eintrag (Bild/Symbol/Farbpunkt + Name + Wirkungstext). Ein Eintrag: { v, name, text?, bild? (URL), symbol? (SVG-Markup), farbe?, aus? }.
 *     `act`/`t` landen als data-act/data-t auf jedem Eintrag der offenen Liste (so ruft gmseite einfach ihr `act` auf, wie bei `choice`).
 *     `now` darf leer sein (Liste zum Hinzufügen): der Knopf zeigt dann `leer`.
 *   auswahlSteuerung(root, { waehle(key, v, el, ev) }, { audio? }) → { stop(), zu(), offen }:
 *     ein Tipp auf den Knopf öffnet die Liste – am Handy (schmal oder ohne feinen Zeiger) als Blatt von unten, am Rechner als Klappliste
 *     unter (oder über) dem Knopf. Sie hängt an `root` (nicht im neu gezeichneten Inneren), nur eine ist offen (auch über Steuerungen hinweg).
 *     Wahl → `waehle` (nicht für den schon gewählten Eintrag), dann zu. Esc, ×, Tipp daneben: zu. Pfeile/Pos1/Ende wandern, Enter wählt,
 *     ein Buchstabe springt zum nächsten Eintrag mit diesem Anfang. Der Fokus kehrt auf den Knopf zurück.
 *
 * Geprüft von tools/gmregler-check.mts (auf tools/minidom.mts – Logik, nicht Aussehen). */
import type { Audio } from '../audio/audio.ts';
import './gmregler.css';

type Klang = Pick<Audio, 'play'>;
const still: Klang = { play() {} };

// ================================================================ REGLER
export interface ReglerWert {
  v: number;
  lo: number;
  hi: number;
  /** Schritt für Plus/Minus und Pfeiltasten */
  s: number;
  /** Raster für Ziehen und Eintippen (Standard: s) */
  fein?: number;
  /** Werkswert: kleine Marke, Doppeltipp setzt ihn */
  werk?: number;
  /** Anzeige = v × mal */
  mal?: number;
  /** Nachkommastellen der Anzeige (Standard: aus dem Raster) */
  stellen?: number;
  einheit?: string;
  vor?: string;
  /** ein Wort für besondere Werte („aus“, „wie Liste“), klein neben der Zahl; leer = keins */
  wort?: (v: number) => string;
  /** im Kreis mit dieser Periode (360 für Grad) */
  rund?: number;
  /** Exponent der Schiene (> 1: unten feiner) */
  kurve?: number;
  /** größere Schritte beim Halten: [nach 10, nach 30 Wiederholungen] */
  sHalten?: readonly [number, number];
  aus?: boolean;
  farbe?: string;
}
export interface ReglerOpts { label: string; sub?: string; extra?: string; eng?: boolean; cls?: string }

const escA = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Nachkommastellen einer Zahl wie 0.05 → 2 */
export const stellenVon = (r: number) => { const t = String(Number(Math.abs(r).toFixed(6))); const i = t.indexOf('.'); return i < 0 ? 0 : t.length - i - 1; };
/** auf das Raster `r` (Kommafehler weg) */
export const aufRaster = (v: number, r: number) => (r > 0 ? Number((Math.round(v / r) * r).toFixed(6)) : v);
const imKreis = (v: number, lo: number, p: number) => Number((lo + ((((v - lo) % p) + p) % p)).toFixed(6));
/** in die Grenzen (oder im Kreis) */
export const inGrenzen = (w: ReglerWert, v: number) => (w.rund ? imKreis(v, w.lo, w.rund) : clamp(v, w.lo, w.hi));
const stellen = (w: ReglerWert) => w.stellen ?? stellenVon((w.fein ?? w.s) * (w.mal ?? 1));
const deutsch = (n: number, d: number) => n.toLocaleString('de-DE', { maximumFractionDigits: d, useGrouping: false });
/** die Zahl, wie sie im Feld steht („1,05“) */
export const reglerZahl = (w: ReglerWert, v = w.v) => deutsch(Number((v * (w.mal ?? 1)).toFixed(6)), stellen(w));
const nahtlos = (e: string) => /^[/°]/.test(e);
/** die Zahl mit Einheit („×1,05“, „60 %“, „90°“) */
export const reglerText = (w: ReglerWert, v = w.v) => `${w.vor ?? ''}${reglerZahl(w, v)}${w.einheit ? `${nahtlos(w.einheit) ? '' : ' '}${w.einheit}` : ''}`;
/** Platz auf der Schiene 0 … 1 */
export const reglerAnteil = (w: ReglerWert, v = w.v) => {
  const span = w.hi - w.lo;
  if (!(span > 0)) return 0;
  const a = clamp((v - w.lo) / span, 0, 1);
  return w.kurve && w.kurve !== 1 ? a ** (1 / w.kurve) : a;
};
/** der Wert an einem Platz der Schiene (auf dem Raster, in den Grenzen) */
export const reglerAusAnteil = (w: ReglerWert, p: number) => {
  const a = clamp(p, 0, 1);
  const roh = w.lo + (w.hi - w.lo) * (w.kurve && w.kurve !== 1 ? a ** w.kurve : a);
  return clamp(aufRaster(roh, w.fein ?? w.s), w.lo, w.hi);
};
/** ein Schritt in Richtung `dir` (Größe `s`, Standard w.s) auf das Raster `raster` (Standard: die Schrittgröße) */
export const reglerSchritt = (w: ReglerWert, dir: number, s = w.s, raster = s) => inGrenzen(w, aufRaster(w.v + dir * s, raster));
/** eine getippte Zahl lesen: Komma oder Punkt, Einheit und Leerzeichen dürfen dabei sein; null = keine Zahl */
export const leseZahl = (raw: string): number | null => {
  const m = /[-+−]?\s*\d+(?:[.,]\d+)?|[-+−]?\s*[.,]\d+/.exec(String(raw).replace(/\s+/g, ''));
  if (!m) return null;
  const n = Number(m[0].replace('−', '-').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
/** gesperrt? (Eigenschaft oder Attribut – beides, damit auch frisch gezeichnetes Markup zählt) */
const gesperrt = (el: Element) => !!(el as HTMLButtonElement).disabled || el.hasAttribute('disabled');
const amRand = (w: ReglerWert) => ({ min: !!w.aus || (!w.rund && w.v <= w.lo), max: !!w.aus || (!w.rund && w.v >= w.hi) });

/** das Markup eines Reglers */
export function regler(key: string, w: ReglerWert, o: ReglerOpts): string {
  const k = escA(key), l = escA(o.label.replace(/<[^>]*>/g, ''));
  const rand = amRand(w), wort = w.wort?.(w.v) ?? '';
  const ab = w.werk !== undefined && w.v !== w.werk;
  const style = `--p:${reglerAnteil(w).toFixed(4)}${w.werk !== undefined ? `;--w:${reglerAnteil(w, w.werk).toFixed(4)}` : ''}${w.farbe ? `;--rc:${escA(w.farbe)}` : ''}`;
  const werkTitel = w.werk !== undefined ? ` title="Werk: ${escA(reglerText(w, w.werk))} – Doppeltipp setzt ihn"` : '';
  return `<div class="rg${o.eng ? ' rg-eng' : ''}${w.aus ? ' aus' : ''}${ab ? ' ab' : ''}${o.cls ? ` ${escA(o.cls)}` : ''}" data-rg="${k}" role="group" aria-label="${l}" style="${style}">
    <div class="rg-kopf">${o.eng ? '' : `<span class="rg-name">${o.label}${o.sub ? `<small>${o.sub}</small>` : ''}</span>`}<label class="rg-zahl">${w.vor ? `<span class="rg-vor" aria-hidden="true">${escA(w.vor)}</span>` : ''}<input class="rg-feld" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false" data-rg-feld="${k}" value="${escA(reglerZahl(w))}" aria-label="${l}${w.einheit ? ` in ${escA(w.einheit)}` : ''} – Zahl eintippen"${w.aus ? ' disabled' : ''}>${w.einheit ? `<span class="rg-einheit" aria-hidden="true">${escA(w.einheit)}</span>` : ''}</label><small class="rg-wort" data-rg-wort>${escA(wort)}</small></div>
    <div class="rg-reihe"><button type="button" class="rg-pm" data-rg-pm="${k}" data-rg-d="-1" aria-label="${l} weniger"${rand.min ? ' disabled' : ''}>−</button><div class="rg-bahn" data-rg-bahn="${k}" role="slider" tabindex="${w.aus ? -1 : 0}" aria-label="${l}" aria-valuemin="${w.lo}" aria-valuemax="${w.hi}" aria-valuenow="${w.v}" aria-valuetext="${escA(reglerText(w) + (wort ? ` (${wort})` : ''))}"${w.aus ? ' aria-disabled="true"' : ''}${werkTitel}><i class="rg-schiene"><i class="rg-fuell"></i>${w.werk !== undefined ? '<i class="rg-werk"></i>' : ''}<i class="rg-daumen"></i></i></div><button type="button" class="rg-pm" data-rg-pm="${k}" data-rg-d="1" aria-label="${l} mehr"${rand.max ? ' disabled' : ''}>+</button></div>${o.extra ?? ''}
  </div>`;
}

export interface ReglerHooks {
  wert(key: string): ReglerWert | null;
  setze(key: string, v: number): boolean;
  fertig?(key: string): void;
  hinweis?(text: string, el: Element | null, ton: 'warn' | 'gut'): void;
}
export interface ReglerSteuerung {
  stop(): void;
  /** den Regler `key` neu aus `wert` stellen (ohne die Seite zu zeichnen) */
  zeige(key: string): void;
  /** gerade unter dem Finger (Ziehen oder Halten) */
  readonly aktiv: boolean;
}

interface Geste {
  art: 'pm' | 'bahn';
  key: string;
  id: number;
  x0: number; y0: number;
  maus: boolean;
  zieht: boolean;
  bewegt: boolean;
  geaendert: boolean;
  n: number;
  stopRepeat: (() => void) | null;
}

const sel = (attr: string, key: string) => `[${attr}="${key.replace(/"/g, '')}"]`;
const zeit = (ev?: Event | null) => (ev && typeof ev.timeStamp === 'number' && ev.timeStamp > 0 ? ev.timeStamp : Date.now());

export function reglerSteuerung(root: HTMLElement, hooks: ReglerHooks, deps: { audio?: Klang } = {}): ReglerSteuerung {
  const audio = deps.audio ?? still;
  const timers = new Set<number>();
  const later = (ms: number, fn: () => void) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const every = (ms: number, fn: () => void) => { const t = window.setInterval(fn, ms); timers.add(t); return () => { window.clearInterval(t); timers.delete(t); }; };
  let stopped = false;
  let g: Geste | null = null;
  let tipp: { key: string; t: number } | null = null;
  let klangT = 0;
  let commits = 0;
  let esc: string | null = null;

  const box = (key: string) => root.querySelector<HTMLElement>(sel('data-rg', key));
  const zeige = (key: string, feldAuch = false) => {
    const w = hooks.wert(key), el = box(key);
    if (!w || !el) return;
    el.style.setProperty('--p', reglerAnteil(w).toFixed(4));
    el.classList.toggle('ab', w.werk !== undefined && w.v !== w.werk);
    const feld = el.querySelector<HTMLInputElement>('[data-rg-feld]');
    if (feld && (feldAuch || document.activeElement !== feld)) feld.value = reglerZahl(w);
    const wort = w.wort?.(w.v) ?? '';
    const wo = el.querySelector('[data-rg-wort]');
    if (wo) wo.textContent = wort;
    const bahn = el.querySelector('[data-rg-bahn]');
    if (bahn) { bahn.setAttribute('aria-valuenow', String(w.v)); bahn.setAttribute('aria-valuetext', reglerText(w) + (wort ? ` (${wort})` : '')); }
    const rand = amRand(w);
    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-rg-pm]')) b.disabled = Number(b.dataset.rgD) < 0 ? rand.min : rand.max;
  };
  const setze = (key: string, v: number) => {
    const w = hooks.wert(key);
    if (!w || w.aus || v === w.v) return false;
    if (!hooks.setze(key, v)) return false;
    zeige(key);
    return true;
  };
  const fertig = (key: string) => { if (!stopped) hooks.fertig?.(key); };
  const werk = (key: string, el: Element | null) => {
    const w = hooks.wert(key);
    if (!w || w.werk === undefined || w.aus) return;
    if (w.v === w.werk) { hooks.hinweis?.(`Steht schon auf Werk (${reglerText(w)}).`, el, 'gut'); return; }
    if (!setze(key, w.werk)) return;
    audio.play('reveal', 0.28, 1.35);
    hooks.hinweis?.(`Zurück auf Werk: ${reglerText(w, w.werk)}.`, el, 'gut');
    fertig(key);
  };

  // ------------------------------------------------------------ Gesten (Fenster-Zuhörer nur, solange ein Finger liegt)
  const schiene = (key: string) => box(key)?.querySelector<HTMLElement>('.rg-schiene') ?? box(key)?.querySelector<HTMLElement>('[data-rg-bahn]') ?? null;
  const zuX = (key: string, x: number) => {
    const w = hooks.wert(key), s = schiene(key);
    if (!w || !s || !g) return;
    const r = s.getBoundingClientRect();
    const v = reglerAusAnteil(w, r.width > 0 ? (x - r.left) / r.width : 0);
    if (setze(key, v)) {
      g.geaendert = true;
      const jetzt = Date.now();
      if (jetzt - klangT > 70) { klangT = jetzt; audio.play('tap', 0.16, 0.85 + reglerAnteil(w, v) * 0.6); }
    }
  };
  const lauschen = (an: boolean) => {
    const f = an ? window.addEventListener.bind(window) : window.removeEventListener.bind(window);
    f('pointermove', onMove as EventListener, true);
    f('pointerup', onUp as EventListener, true);
    f('pointercancel', onUp as EventListener, true);
    f('blur', onBlur, true);
  };
  const ende = (ev: Event | null) => {
    const x = g;
    if (!x) return;
    g = null;
    x.stopRepeat?.();
    lauschen(false);
    box(x.key)?.classList.remove('zieht');
    if (x.art === 'bahn') {
      if (ev?.type === 'pointercancel' && !x.zieht) return; // die Seite scrollte
      if (!x.bewegt) {
        const t = zeit(ev);
        if (tipp && tipp.key === x.key && t - tipp.t < 360) { tipp = null; werk(x.key, box(x.key)); return; }
        tipp = { key: x.key, t };
        if (!x.maus) { g = x; zuX(x.key, x.x0); g = null; }
      } else tipp = null;
    }
    if (x.geaendert) fertig(x.key);
  };
  const onUp = (ev: PointerEvent) => { if (g && (ev.pointerId === undefined || ev.pointerId === g.id || g.art === 'pm')) ende(ev); };
  const onBlur = () => ende(null);
  const onMove = (ev: PointerEvent) => {
    const x = g;
    if (!x || x.art !== 'bahn' || (ev.pointerId !== undefined && ev.pointerId !== x.id)) return;
    const dx = (ev.clientX ?? x.x0) - x.x0, dy = (ev.clientY ?? x.y0) - x.y0;
    if (!x.zieht || !x.bewegt) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      x.bewegt = true;
      if (!x.zieht) {
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) { g = null; lauschen(false); return; } // senkrecht: die Seite scrollt
        x.zieht = true;
        box(x.key)?.classList.add('zieht');
        root.querySelector<HTMLElement>(sel('data-rg-bahn', x.key))?.setPointerCapture?.(x.id);
      }
    }
    ev.preventDefault?.();
    zuX(x.key, ev.clientX ?? x.x0);
  };
  const onDown = (ev: PointerEvent) => {
    if (stopped || (ev.button ?? 0) > 0) return;
    const t = ev.target as Element;
    const pm = t.closest?.<HTMLButtonElement>('[data-rg-pm]');
    if (pm) {
      if (gesperrt(pm)) return;
      ende(null);
      const key = pm.dataset.rgPm!, dir = Number(pm.dataset.rgD) || 1;
      const w0 = hooks.wert(key);
      if (!w0 || w0.aus) return;
      const x: Geste = { art: 'pm', key, id: ev.pointerId ?? 1, x0: 0, y0: 0, maus: false, zieht: false, bewegt: false, geaendert: false, n: 0, stopRepeat: null };
      const once = () => {
        const w = hooks.wert(key);
        if (!w) return false;
        const s = w.sHalten ? (x.n > 30 ? w.sHalten[1] : x.n > 10 ? w.sHalten[0] : w.s) : w.s;
        x.n++;
        if (!setze(key, reglerSchritt(w, dir, s))) return false;
        x.geaendert = true;
        return true;
      };
      audio.play('tap', 0.55, dir > 0 ? 1.15 : 0.95);
      if (!once()) return;
      g = x;
      lauschen(true);
      later(420, () => {
        if (g !== x || stopped) return;
        x.stopRepeat = every(90, () => { if (!once()) { x.stopRepeat?.(); x.stopRepeat = null; } });
      });
      return;
    }
    const bahn = t.closest?.<HTMLElement>('[data-rg-bahn]');
    if (!bahn) return;
    const key = bahn.dataset.rgBahn!;
    const w = hooks.wert(key);
    if (!w || w.aus) return;
    ende(null);
    const maus = ev.pointerType === 'mouse';
    g = { art: 'bahn', key, id: ev.pointerId ?? 1, x0: ev.clientX ?? 0, y0: ev.clientY ?? 0, maus, zieht: maus, bewegt: false, geaendert: false, n: 0, stopRepeat: null };
    lauschen(true);
    if (maus) {
      ev.preventDefault?.();
      bahn.setPointerCapture?.(g.id);
      box(key)?.classList.add('zieht');
      zuX(key, g.x0);
    }
  };

  // ------------------------------------------------------------ Tipps ohne Zeiger (Tastatur auf Plus/Minus)
  const onClick = (ev: MouseEvent) => {
    const pm = (ev.target as Element).closest?.<HTMLButtonElement>('[data-rg-pm]');
    if (!pm || gesperrt(pm) || ev.detail) return;
    const key = pm.dataset.rgPm!, w = hooks.wert(key);
    if (!w) return;
    audio.play('tap', 0.55, Number(pm.dataset.rgD) > 0 ? 1.15 : 0.95);
    if (setze(key, reglerSchritt(w, Number(pm.dataset.rgD) || 1))) fertig(key);
  };

  // ------------------------------------------------------------ das Zahlenfeld
  const uebernimm = (feld: HTMLInputElement) => {
    commits++;
    const key = feld.dataset.rgFeld!, w = hooks.wert(key);
    if (!w) return;
    const raw = feld.value, n = leseZahl(raw);
    if (n === null) {
      if (raw.trim()) { hooks.hinweis?.(`„${raw.trim().slice(0, 12)}“ ist keine Zahl – der Wert bleibt ${reglerText(w)}.`, feld, 'warn'); audio.play('crack', 0.3, 1.3); }
      zeige(key, true);
      return;
    }
    let v = n / (w.mal ?? 1), note = '';
    if (!w.rund && v < w.lo - 1e-9) { v = w.lo; note = `Mindestens ${reglerText(w, w.lo)} – auf die Grenze gesetzt.`; }
    else if (!w.rund && v > w.hi + 1e-9) { v = w.hi; note = `Höchstens ${reglerText(w, w.hi)} – auf die Grenze gesetzt.`; }
    v = inGrenzen(w, aufRaster(v, w.fein ?? w.s));
    const neu = setze(key, v);
    zeige(key, true);
    if (note) {
      hooks.hinweis?.(note, feld, 'warn');
      audio.play('crack', 0.3, 1.3);
      const b = box(key);
      if (b) { b.classList.remove('grenze'); void b.offsetWidth; b.classList.add('grenze'); }
    }
    if (neu) { if (!note) audio.play('tap', 0.5, 1.1); fertig(key); }
  };
  const onChange = (ev: Event) => {
    const feld = ev.target as HTMLInputElement;
    if (!feld.matches?.('[data-rg-feld]')) return;
    if (esc === feld.dataset.rgFeld) return;
    uebernimm(feld);
  };
  const onFocus = (ev: Event) => { const feld = ev.target as HTMLInputElement; if (feld.matches?.('[data-rg-feld]')) feld.select?.(); };

  // ------------------------------------------------------------ Tasten (Schiene und Feld)
  const onKey = (ev: KeyboardEvent) => {
    const t = ev.target as HTMLElement;
    if (t.matches?.('[data-rg-feld]')) {
      const feld = t as HTMLInputElement, key = feld.dataset.rgFeld!;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const vor = commits;
        feld.blur?.();
        if (commits === vor) uebernimm(feld);
      } else if (ev.key === 'Escape') {
        ev.preventDefault(); ev.stopPropagation();
        esc = key;
        zeige(key, true);
        feld.blur?.();
        esc = null;
      }
      return;
    }
    const bahn = t.closest?.<HTMLElement>('[data-rg-bahn]');
    if (!bahn) return;
    const key = bahn.dataset.rgBahn!, w = hooks.wert(key);
    if (!w || w.aus) return;
    const gross = Math.max(w.s, aufRaster((w.hi - w.lo) / 10, w.s));
    let v: number | null = null;
    switch (ev.key) {
      case 'ArrowRight': case 'ArrowUp': v = reglerSchritt(w, 1); break;
      case 'ArrowLeft': case 'ArrowDown': v = reglerSchritt(w, -1); break;
      case 'PageUp': v = reglerSchritt(w, 1, gross, w.s); break;
      case 'PageDown': v = reglerSchritt(w, -1, gross, w.s); break;
      case 'Home': v = w.lo; break;
      case 'End': v = w.hi; break;
      default: return;
    }
    ev.preventDefault();
    if (setze(key, v)) { audio.play('tap', 0.4, 0.85 + reglerAnteil(w, v) * 0.6); fertig(key); }
  };

  root.addEventListener('pointerdown', onDown as EventListener);
  root.addEventListener('click', onClick as EventListener);
  root.addEventListener('change', onChange);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('keydown', onKey as EventListener);
  return {
    zeige: (key) => zeige(key),
    get aktiv() { return !!g; },
    stop() {
      if (stopped) return;
      stopped = true;
      ende(null);
      lauschen(false);
      for (const t of timers) { window.clearTimeout(t); window.clearInterval(t); }
      timers.clear();
      root.removeEventListener('pointerdown', onDown as EventListener);
      root.removeEventListener('click', onClick as EventListener);
      root.removeEventListener('change', onChange);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('keydown', onKey as EventListener);
    },
  };
}

// ================================================================ AUSWAHLLISTE
export interface AuswahlEintrag {
  v: string;
  name: string;
  /** kurzer Wirkungstext */
  text?: string;
  /** Bild (URL) */
  bild?: string;
  /** Symbol (SVG-Markup) */
  symbol?: string;
  /** Farbe des Punkts / Rahmens */
  farbe?: string;
  aus?: boolean;
}
export interface AuswahlOpts { label: string; act?: string; t?: string; cls?: string; leer?: string; aus?: boolean }

const innen = (e: AuswahlEintrag | null, leer: string) => {
  if (!e) return `<span class="al-bild al-ohne" aria-hidden="true"></span><span class="al-txt"><b>${leer}</b></span>`;
  const bild = e.bild ? `<img src="${escA(e.bild)}" alt="">` : e.symbol ? e.symbol : '';
  return `<span class="al-bild${bild ? '' : ' al-punkt'}"${e.farbe ? ` style="--f:${escA(e.farbe)}"` : ''} aria-hidden="true">${bild}</span><span class="al-txt"><b>${e.name}</b>${e.text ? `<small>${e.text}</small>` : ''}</span>`;
};
const ohneTags = (s: string) => s.replace(/<[^>]*>/g, '').trim();

/** das Markup einer Auswahlliste (der Knopf; die Einträge liegen verborgen daneben) */
export function auswahl(key: string, now: string, eintraege: readonly AuswahlEintrag[], o: AuswahlOpts): string {
  const k = escA(key), cur = eintraege.find((e) => e.v === now) ?? null;
  const leer = o.leer ?? 'Wählen …';
  const opts = eintraege.map((e) => `<button type="button" class="al-ein${e.v === now ? ' sel' : ''}" role="option" aria-selected="${e.v === now}" data-v="${escA(e.v)}"${e.aus ? ' disabled' : ''}>${innen(e, leer)}</button>`).join('');
  return `<div class="al${o.cls ? ` ${escA(o.cls)}` : ''}" data-al="${k}"${o.act ? ` data-act="${escA(o.act)}"` : ''}${o.t !== undefined ? ` data-t="${escA(o.t)}"` : ''} data-label="${escA(ohneTags(o.label))}">
    <button type="button" class="al-knopf" data-al-knopf="${k}" aria-haspopup="listbox" aria-expanded="false" aria-label="${escA(ohneTags(o.label))}: ${escA(cur ? ohneTags(cur.name) : ohneTags(leer))}"${o.aus ? ' disabled' : ''}>${innen(cur, leer)}<i class="al-pfeil" aria-hidden="true"></i></button>
    <div class="al-vorrat" hidden>${opts}</div>
  </div>`;
}

export interface AuswahlHooks { waehle(key: string, v: string, el: HTMLElement, ev: Event): void }
export interface AuswahlSteuerung {
  stop(): void;
  /** die offene Liste schließen */
  zu(): void;
  /** der Schlüssel der offenen Liste (oder null) */
  readonly offen: string | null;
}

/** die eine offene Liste (über alle Steuerungen) */
let offenIrgendwo: { zu(fokus: boolean): void } | null = null;

export function auswahlSteuerung(root: HTMLElement, hooks: AuswahlHooks, deps: { audio?: Klang } = {}): AuswahlSteuerung {
  const audio = deps.audio ?? still;
  let stopped = false;
  let offen: { key: string; lage: HTMLElement; opts: HTMLButtonElement[]; cur: number; zu(fokus: boolean): void } | null = null;

  const blatt = () => window.innerWidth < 640 || !(window.matchMedia?.('(pointer: fine)').matches ?? true);
  const markiere = (i: number) => {
    if (!offen) return;
    const n = offen.opts.length;
    if (!n) return;
    offen.cur = ((i % n) + n) % n;
    offen.opts.forEach((o, j) => o.classList.toggle('cur', j === offen!.cur));
    const o = offen.opts[offen.cur];
    o.focus?.({ preventScroll: true });
    o.scrollIntoView?.({ block: 'nearest' });
  };
  const wandern = (dir: number) => {
    if (!offen) return;
    const n = offen.opts.length;
    for (let s = 1; s <= n; s++) { const i = offen.cur + dir * s; const o = offen.opts[((i % n) + n) % n]; if (!gesperrt(o)) { markiere(i); return; } }
  };

  const oeffne = (key: string, knopf: HTMLElement) => {
    const wrap = knopf.closest<HTMLElement>('[data-al]'), vorrat = wrap?.querySelector<HTMLElement>('.al-vorrat');
    if (!wrap || !vorrat) return;
    offenIrgendwo?.zu(false);
    const istBlatt = blatt();
    const label = wrap.dataset.label ?? '';
    const lage = document.createElement('div');
    lage.className = `al-lage ${istBlatt ? 'blatt' : 'klapp'}`;
    lage.setAttribute('data-al-lage', key);
    lage.innerHTML = `<div class="al-schleier" data-al-zu></div><div class="al-liste" role="listbox" aria-label="${escA(label)}">
      <div class="al-kopf"><b>${escA(label)}</b><button type="button" class="al-x" data-al-zu aria-label="Liste schließen">×</button></div>
      <div class="al-rolle">${vorrat.innerHTML}</div></div>`;
    const opts = [...lage.querySelectorAll<HTMLButtonElement>(".al-ein")];
    for (const o of opts) {
      if (wrap.dataset.act) o.setAttribute('data-act', wrap.dataset.act);
      if (wrap.dataset.t !== undefined) o.setAttribute('data-t', wrap.dataset.t);
    }
    if (!istBlatt) {
      const r = knopf.getBoundingClientRect(), h = window.innerHeight || 800;
      const unten = h - r.bottom, oben = r.top;
      const hoch = unten < 280 && oben > unten;
      const liste = lage.querySelector<HTMLElement>('.al-liste')!;
      if (hoch) lage.classList.add('oben');
      liste.style.setProperty('--x', `${Math.max(8, Math.round(r.left))}px`);
      liste.style.setProperty('--y', `${Math.round(hoch ? h - r.top + 6 : r.bottom + 6)}px`);
      liste.style.setProperty('--bw', `${Math.round(r.width)}px`);
      liste.style.setProperty('--mh', `${Math.max(160, Math.round((hoch ? oben : unten) - 16))}px`);
    }
    const zu = (fokus: boolean) => {
      if (!offen || offen.lage !== lage) return;
      offen = null;
      if (offenIrgendwo === me) offenIrgendwo = null;
      lage.removeEventListener('click', onLageClick as EventListener);
      lage.removeEventListener('keydown', onLageKey as EventListener);
      window.removeEventListener('resize', onResize);
      lage.remove();
      const w = root.querySelector(sel('data-al', key));
      w?.classList.remove('offen');
      const k = root.querySelector<HTMLElement>(sel('data-al-knopf', key));
      k?.setAttribute('aria-expanded', 'false');
      if (fokus) k?.focus?.({ preventScroll: true });
    };
    const me = { zu };
    offen = { key, lage, opts, cur: 0, zu };
    offenIrgendwo = me;
    lage.addEventListener('click', onLageClick as EventListener);
    lage.addEventListener('keydown', onLageKey as EventListener);
    window.addEventListener('resize', onResize);
    root.appendChild(lage);
    wrap.classList.add('offen');
    knopf.setAttribute('aria-expanded', 'true');
    audio.play('tap', 0.6, 1.08);
    const s = opts.findIndex((o) => o.classList.contains('sel'));
    if (opts.length) { offen.cur = s >= 0 ? s : 0; if (s < 0 && gesperrt(opts[0])) wandern(1); else markiere(offen.cur); }
  };
  const schliesse = (fokus: boolean, klang = true) => { if (!offen) return; if (klang) audio.play('tap', 0.45, 0.88); offen.zu(fokus); };
  const nimm = (o: HTMLElement, ev: Event) => {
    if (!offen || gesperrt(o)) return;
    const key = offen.key, v = o.dataset.v ?? '';
    if (o.classList.contains('sel')) { schliesse(true); return; }
    try { hooks.waehle(key, v, o, ev); } finally { schliesse(true, false); }
  };
  const onResize = () => schliesse(false, false);
  const onLageClick = (ev: MouseEvent) => {
    ev.stopPropagation();
    const t = ev.target as Element;
    if (t.closest?.('[data-al-zu]')) { schliesse(true); return; }
    const o = t.closest?.<HTMLElement>('.al-ein');
    if (o) nimm(o, ev);
  };
  const onLageKey = (ev: KeyboardEvent) => {
    if (!offen) return;
    const k = ev.key;
    const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
    if (k === 'Escape') { stop(); schliesse(true); return; }
    if (k === 'Tab') { stop(); schliesse(true); return; }
    if (k === 'ArrowDown') { stop(); wandern(1); return; }
    if (k === 'ArrowUp') { stop(); wandern(-1); return; }
    if (k === 'Home') { stop(); markiere(0); if (gesperrt(offen.opts[0])) wandern(1); return; }
    if (k === 'End') { stop(); markiere(offen.opts.length - 1); if (gesperrt(offen.opts[offen.cur])) wandern(-1); return; }
    if (k === 'Enter' || k === ' ') {
      const o = (ev.target as Element).closest?.<HTMLElement>('.al-ein') ?? offen.opts[offen.cur];
      if (o) { stop(); nimm(o, ev); }
      return;
    }
    if (k.length === 1 && /\S/.test(k)) {
      const b = k.toLocaleLowerCase('de-DE'), n = offen.opts.length;
      for (let s = 1; s <= n; s++) {
        const i = (offen.cur + s) % n, o = offen.opts[i] as HTMLButtonElement;
        const name = (o.querySelector('.al-txt b')?.textContent ?? '').trim().toLocaleLowerCase('de-DE');
        if (!gesperrt(o) && name.startsWith(b)) { stop(); markiere(i); return; }
      }
    }
  };
  const onClick = (ev: MouseEvent) => {
    if (stopped) return;
    const k = (ev.target as Element).closest?.<HTMLButtonElement>('[data-al-knopf]');
    if (!k || gesperrt(k) || k.closest('[data-al-lage]')) return;
    const key = k.dataset.alKnopf!;
    if (offen?.key === key) schliesse(true);
    else oeffne(key, k);
  };
  const onKey = (ev: KeyboardEvent) => {
    const k = (ev.target as Element).closest?.<HTMLButtonElement>('[data-al-knopf]');
    if (!k || gesperrt(k) || (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp')) return;
    ev.preventDefault();
    if (offen?.key !== k.dataset.alKnopf) oeffne(k.dataset.alKnopf!, k);
  };
  root.addEventListener('click', onClick as EventListener);
  root.addEventListener('keydown', onKey as EventListener);
  return {
    get offen() { return offen?.key ?? null; },
    zu: () => schliesse(false, false),
    stop() {
      if (stopped) return;
      stopped = true;
      schliesse(false, false);
      root.removeEventListener('click', onClick as EventListener);
      root.removeEventListener('keydown', onKey as EventListener);
    },
  };
}
