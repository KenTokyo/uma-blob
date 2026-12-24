/** Gespräch 10, Phase 3 (Schritt 5): das kurze, interaktive Tutorial in der ersten Welle von Stufe 1 – nur beim ersten Mal, überspringbar.
 *
 * Drei Schritte, jeder zeigt auf einen Knopf der Kampf-Oberfläche (src/ui/hud.ts) und wartet, bis der Spieler ihn wirklich benutzt:
 *   1. Spezial – der große Knopf unten in der Mitte (zählt, wenn die Fähigkeit wirklich losging)
 *   2. Zielwahl – eine Wahl in der Liste oder ein angetippter Gegner
 *   3. Tempo – den Regler rechts unten schieben (oder T am Rechner, oder die Pause) – Gespräch 5
 * Danach ein kurzes „Super!“. „Überspringen“ beendet es sofort. Solange es läuft, hält das Spiel die nächste Welle zurück (`sim.halt`), der
 * Kampf selbst läuft weiter. Gemerkt wird es auf dem Gerät (`ab.tutorial.v1`), auch wenn es übersprungen wurde.
 *
 * Aufbau zum Prüfen ohne Browser (tools/ablauf-check.mts): die Schrittlogik `TutorialLogik` ohne DOM, `startTutorial` hängt die Sprechblase an. */
import { gameStore } from 'spiel-kit/storage.ts';
import type { HeroDef } from '../game/helden.ts';

/** was der Spieler tut (die HUD meldet es, game.ts meldet einen angetippten Gegner als 'ziel') */
export type TutTat = 'spezial' | 'ziel' | 'tempo' | 'pause';
export interface TutSchritt { id: 'spezial' | 'ziel' | 'tempo'; titel: string; text: string; /** der Knopf, auf den die Blase zeigt */ ziel: string; /** diese Taten erfüllen den Schritt */ taten: readonly TutTat[] }

export const TUT_KEY = 'ab.tutorial.v1';
/** Sekunden nach dem Beginn der ersten Welle, bis die erste Blase kommt; wie lange „Super!“ stehen bleibt; Pause zwischen zwei Schritten */
export const TUT_ZEIT = { start: 1.4, ende: 2.6, weiter: 0.5 } as const;

export function tutSchritte(h: HeroDef): TutSchritt[] {
  return [
    { id: 'spezial', titel: `Dein Spezial: ${h.special.name}`, text: `${h.special.text} Tippe den großen Knopf, wenn Gegner nah sind – er kostet ${h.special.mana} Mana.`, ziel: '[data-a="spezial"]', taten: ['spezial'] },
    { id: 'ziel', titel: 'Zielwahl', text: 'Tippe hier und wähle, wen dein Blob zuerst angreift – oder tippe direkt einen Gegner an.', ziel: '[data-a="ziel"]', taten: ['ziel'] },
    { id: 'tempo', titel: 'Tempo und Pause', text: 'Schieb den großen Regler rechts unten: 0,5× bis 2×. Die Pause rechts daneben hält alles an.', ziel: '[data-r="tempoRegler"]', taten: ['tempo', 'pause'] },
  ];
}

export const tutorialGesehen = (): boolean => { try { return gameStore.getItem(TUT_KEY) === '1'; } catch { return false; } };
export const tutorialMerken = () => { try { gameStore.setItem(TUT_KEY, '1'); } catch { /* kein Speicher */ } };

/** die Schritte ohne DOM: `tat` geht weiter, wenn sie zum Schritt passt; `skip` beendet. Danach tut sie nichts mehr. */
export class TutorialLogik {
  readonly schritte: TutSchritt[];
  i = 0;
  state: 'laeuft' | 'fertig' | 'uebersprungen' = 'laeuft';
  private h: { zeige(i: number): void; ende(skipped: boolean): void };
  constructor(schritte: TutSchritt[], h: { zeige(i: number): void; ende(skipped: boolean): void }) {
    this.schritte = schritte; this.h = h;
  }
  get offen() { return this.state === 'laeuft'; }
  get schritt(): TutSchritt | null { return this.offen ? this.schritte[this.i] ?? null : null; }
  /** der Spieler hat etwas getan; true = der Schritt ist damit erfüllt */
  tat(t: TutTat): boolean {
    const s = this.schritt;
    if (!s || !s.taten.includes(t)) return false;
    this.i++;
    if (this.i >= this.schritte.length) { this.state = 'fertig'; this.h.ende(false); } else this.h.zeige(this.i);
    return true;
  }
  skip(): boolean {
    if (!this.offen) return false;
    this.state = 'uebersprungen';
    this.h.ende(true);
    return true;
  }
}

export interface Tutorial {
  readonly logic: TutorialLogik;
  tat(t: TutTat): void;
  /** jedes Bild: die Blase folgt ihrem Knopf; false, sobald alles vorbei ist (auch das „Super!“) */
  frame(dt: number): boolean;
  /** sofort weg (neuer Lauf, Lauf vorbei) */
  stop(): void;
}

const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

/** where the bubble stands (pure, tools/ablauf-check.mts reckons it for phone upright, lying and desk): over the button `r`, centred on it but
 * at least 8 px from the screen's edges; `pfeil` = from the bubble's left edge to the arrow's tip (over the button's middle, never in the
 * rounded corners). */
export function blasenLage(r: { left: number; top: number; width: number }, breite: number, vw: number, vh: number): { left: number; bottom: number; pfeil: number } {
  const mitte = r.left + r.width / 2;
  const left = Math.round(Math.max(8, Math.min(mitte - breite / 2, vw - 8 - breite)));
  return { left, bottom: Math.round(Math.max(8, vh - r.top + 14)), pfeil: Math.round(Math.max(20, Math.min(breite - 20, mitte - left))) };
}

/** hängt die Sprechblase an `root` (das HUD). `ende(skipped)` kommt einmal, wenn der letzte Schritt erfüllt oder übersprungen ist. */
export function startTutorial(root: HTMLElement, d: {
  hero: HeroDef;
  audio: { play(name: string, vol?: number, rate?: number): void };
  fx?: { burst(x: number, y: number, c: string, n: number, s: number): void; flash(x: number, y: number, w: number, h: number, c: string, a: number, t: number): void };
  ende(skipped: boolean): void;
}): Tutorial {
  const blase = document.createElement('div');
  blase.className = 'tut glass';
  blase.setAttribute('role', 'dialog');
  blase.setAttribute('aria-live', 'polite');
  root.appendChild(blase);
  let hl: HTMLElement | null = null;
  let weg = false, nachT = -1, warte = 0, naechst = -1;

  const mark = (sel: string | null) => {
    hl?.classList.remove('tut-hl');
    hl = sel ? root.querySelector<HTMLElement>(sel) : null;
    hl?.classList.add('tut-hl');
  };
  // Runde 2: the buttons stand at the bottom in the middle – the bubble stands centred over its button (kept on the screen), the tip of its
  // arrow exactly over the button's middle (wherever the buttons are: upright, lying, desk)
  const place = () => {
    if (!hl || weg) return;
    // over the whole block of buttons (so it covers none of them), the arrow still over its own button
    const r = hl.getBoundingClientRect(), k = hl.closest?.('.knoepfe')?.getBoundingClientRect();
    const p = blasenLage({ left: r.left, width: r.width, top: k ? Math.min(r.top, k.top) : r.top }, blase.getBoundingClientRect().width || 270, window.innerWidth || 0, window.innerHeight || 0);
    blase.style.setProperty('left', `${p.left}px`);
    blase.style.setProperty('bottom', `${p.bottom}px`);
    blase.style.setProperty('--pfeil', `${p.pfeil}px`);
  };
  const zeige = (i: number) => {
    const s = logic.schritte[i];
    blase.classList.remove('fertig');
    blase.innerHTML = `<small>Tutorial ${i + 1}/${logic.schritte.length}</small><b>${s.titel}</b><p>${s.text}</p><button class="tut-skip" data-tut="skip">Überspringen</button>`;
    mark(s.ziel);
    place();
    d.audio.play('reveal', 0.5, 1.2 + i * 0.08);
  };
  const logic = new TutorialLogik(tutSchritte(d.hero), {
    // the next bubble a moment later (the button's own sparks first)
    zeige: (i) => { blase.classList.add('wechsel'); mark(null); naechst = i; warte = TUT_ZEIT.weiter; },
    ende: (skipped) => {
      mark(null);
      tutorialMerken();
      if (skipped) { stop(); d.ende(true); return; }
      blase.classList.add('fertig');
      blase.innerHTML = '<b>Super!</b><p>Ab jetzt kämpft dein Blob allein. Viel Glück!</p>';
      d.audio.play('artefact', 0.6, 1.25);
      const [x, y] = centre(blase);
      d.fx?.burst(x, y, '#ffd76a', 30, 320);
      nachT = TUT_ZEIT.ende;
      d.ende(false);
    },
  });
  const onClick = (ev: Event) => {
    if ((ev.target as Element).closest?.('[data-tut="skip"]')) { d.audio.play('tap', 0.7); logic.skip(); }
  };
  blase.addEventListener('click', onClick);
  const onResize = () => place();
  window.addEventListener('resize', onResize);

  function stop() {
    if (weg) return;
    weg = true;
    mark(null);
    blase.removeEventListener('click', onClick);
    window.removeEventListener('resize', onResize);
    blase.remove();
  }
  zeige(0);

  return {
    logic,
    tat: (t) => {
      if (!logic.offen || naechst >= 0) return;
      const at = hl;
      if (logic.tat(t) && at) { const [x, y] = centre(at); d.fx?.flash(x, y, 90, 90, '#7affd8', 0.9, 0.5); }
    },
    frame: (dt) => {
      if (weg) return false;
      if (naechst >= 0 && (warte -= dt) <= 0) { const i = naechst; naechst = -1; blase.classList.remove('wechsel'); zeige(i); }
      if (nachT >= 0 && (nachT -= dt) <= 0) { stop(); return false; }
      place();
      return true;
    },
    stop,
  };
}
