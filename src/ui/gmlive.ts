/** Die GM-Live-Leiste (Gespräch 1, Schritt 6): steuert einen GM-Testlauf live. Sie ist NUR da, wenn das Spiel einen GM-Testlauf spielt (`game.gmRun`,
 * gesetzt in `Game.start` aus `takeTestRun()`; die Lobby beendet ihn) und nur während des Laufs (play / levelup / encore). Normale Spieler sehen nie
 * etwas davon: ohne Testlauf wird nichts gebaut, nichts liegt an der Sim, kein Haken greift.
 *
 * Handy zuerst: zu ist nur ein kleiner Knopf „LIVE“ am linken Rand (unter dem „GM“ der Test-Leiste); offen steht unten ein Blatt über der Fußleiste
 * (der Blob bleibt frei, er steht über der Mitte): oben Kopfzeile (Einklappen, Pause, Schließen) und der TEMPO-REGLER (¼×–5×, rastet auf die festen
 * Stufen ¼×, ½×, 1×–5×, gerechnet in festen 1/60-Schritten; Werk 1×, Doppeltipp = 1×), darunter vier Reiter
 *  - Gegner: Art (Auswahlliste mit Bild wie in der Werkstatt), Level (Liste), Anzahl (Regler 1–12), wach, Mutationen (je Platz eine Liste) →
 *    „Auf den Boden tippen“ (jeder Tipp setzt einen an die Stelle, nur auf begehbaren Boden, mit dem Aufbrechen wie sonst), „Verstärkung um den
 *    Blob“; „Entfernen (Tipp)“, „Alle entfernen“; Spawnrate für den Rest des Laufs (Regler, rastet auf Halt, ½×, 1×, 1½×, 2×, 3×) und „Welle jetzt“
 *  - Ereignisse: Ereignis wählen (Liste: voll heilen, Level-up jetzt, Zufalls-Begegnung jetzt, Stufe überspringen, Bossphase – Andockstelle
 *    `startBossPhase`) + „Jetzt auslösen“ (bleibt gewählt, ein zweiter Tipp löst es wieder aus); unverwundbar als Schalter
 *  - Debug: Trefferflächen, Aggro/Wachradius, Ziele, Reichweiten (eine einzige Linien-Figur in der Szene, deren Puffer neu belegt werden), Zahlenzeile
 *  - Lauf: Planet, Seed, Neustart mit gleichem Planeten + Seed, zurück zur Lobby.
 * Regler und Listen sind die gemeinsamen Bauteile aus src/ui/gmregler.ts: Ziehen wirkt sofort im laufenden Kampf (nichts hält an), eine offene Liste
 * ist am Handy ein Blatt von unten, ein Tipp daneben schließt sie. Die Leiste wird einmal gebaut; `paint` stellt nur nach (Regler über `zeige`,
 * Listen werden nur neu geschrieben, wenn sich ihr Inhalt ändert).
 * Im Tipp-Modus klappt das Blatt auf Kopfzeile + Tempo zusammen, damit das Feld frei ist. Die Logik steht in src/game/gmlive.ts und in der Sim. */
import './gmlive.css';
import * as THREE from 'three';
import { MAX_LEVEL, SPECIES, type Species } from '../game/data.ts';
import { SLOT_NAMES, type ModId } from '../game/aliens.ts';
import type { Sim } from '../game/sim.ts';
import type { Sfx } from '../audio/audio.ts';
import { groundHeight } from '../game/layout.ts';
import { kampf } from '../game/kampfanalyse.ts';
import { auswahl, auswahlSteuerung, regler, reglerSteuerung, type AuswahlEintrag, type AuswahlSteuerung, type ReglerSteuerung, type ReglerWert } from './gmregler.ts';
import {
  applyLive, clearLive, cleanPick, cleanRate, COUNT_MAX, createLive, DEBUG_IDS, DEBUG_MAX_SEG, DEBUG_NAMES, dpsNow, fillDebug, LEVELS, MODS_IN_SLOTS,
  numbersLine, RATES, rateText, SPECIES_IDS, SPEED_MAX, SPEEDS, speedText, stufeText, toggleMod, ZUSTAND_FARBE, ZUSTAND_NAME,
  type DebugId, type LiveState, type Pick, type Zustand,
} from '../game/gmlive.ts';

/** was die Leiste vom Spiel braucht (src/game/game.ts `Game` hat alles; tools/gmlive-check.mts gibt einen Stellvertreter) */
export interface GmLiveGame {
  sim: Sim;
  readonly phase: string;
  paused: boolean;
  speed: number;
  gmRun: { planet: string; seed: number | null } | null;
  gmHook: { tap(x: number, y: number): boolean; frame(dt: number): void } | null;
  readonly hud: { readonly blocked: boolean; close(resume?: boolean, back?: boolean): void };
  setPaused(on: boolean): void;
  restart(seed?: number): void;
  toLobby(): void;
  readonly scene?: THREE.Object3D;
  readonly rig?: { readonly camera: THREE.Camera; project(x: number, y: number, z: number): [number, number] };
  readonly art?: { readonly species: Readonly<Record<Species, string>> };
  readonly audio?: { play(name: Sfx, gain?: number, rate?: number): void };
  render?(): void;
}

export interface GmLiveOptions {
  /** die Spielfläche (für Bildschirm → Boden) */
  canvas?: HTMLElement;
  /** Bildschirm → Boden (x, z); ohne: Strahl aus der Kamera des Spiels auf den Boden. Das Prüfskript gibt eine eigene */
  ground?: (x: number, y: number) => [number, number] | null;
}

/** Der Spiel-Chat für den Chat-Knopf der Leiste (Gespräch 1, Schritt 7): derselbe Chat wie F2 / der runde Knopf, kein zweiter. src/ui/chat.ts
 * `chatDock` baut ihn aus dem PanelHandle von spiel-kit, src/main.ts dockt ihn mit `dockGmLiveChat` an – wann immer der Chat fertig ist (vorher
 * ist der Knopf aus). Halten und Weiterlaufen macht der Chat selbst (`hold` in chat.ts): er hält den Kampf an und setzt im eingestellten Tempo fort.
 * `unread`: wie viele Antworten ungelesen sind (0 = keine) – die Leiste zeigt dann einen Punkt am Knopf. */
export interface GmLiveChat {
  open(): void;
  readonly isOpen: boolean;
  unread?(): number;
}
let chat: GmLiveChat | null = null;
/** den Chat an die Leiste hängen (null nimmt ihn wieder ab); die nächste Runde der Leiste zeigt den Knopf */
export function dockGmLiveChat(c: GmLiveChat | null) { chat = c; }

/** die Phasen eines Laufs, in denen die Leiste da ist */
export const GMLIVE_PHASES: readonly string[] = ['play', 'levelup', 'encore'];
export const GMLIVE_POLL = 250;
/** wie nah (Bildpunkte) ein Tipp an einem Gegner sein muss, um ihn zu entfernen (wie das Antippen im Spiel) */
export const PICK_PX = 62;

type Tab = 'gegner' | 'ereignisse' | 'debug' | 'lauf';
const TABS: [Tab, string][] = [['gegner', 'Gegner'], ['ereignisse', 'Ereignisse'], ['debug', 'Debug'], ['lauf', 'Lauf']];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sw = (key: string, name: string, text: string, extra = '') => `<button type="button" class="gml-switch" role="switch" aria-checked="false" data-gml="${key}"${extra}>
    <span class="gml-knob" aria-hidden="true"></span><span class="gml-sw-txt"><b>${esc(name)}</b><small>${esc(text)}</small></span></button>`;

// ---------------------------------------------------------------- Regler und Listen
/** der Schritt, den Plus/Minus und die Pfeiltasten an einem Stufen-Regler (Tempo, Spawnrate) machen: so klein, dass weder Ziehen (Raster 0,01) noch
 * Eintippen ihn treffen – ein Schritt dieser Größe heißt „eine Stufe weiter“, alles andere „die nächste Stufe“ */
const TIPP = 0.001;
/** der nächste erlaubte Wert aus `list` zu `v`; ein Schritt (Plus/Minus, Pfeil, Bild auf/ab) geht mindestens eine Stufe weiter */
export function stufe(list: readonly number[], cur: number, v: number, schritt = false): number {
  let best = list[0];
  for (const x of list) if (Math.abs(x - v) < Math.abs(best - v) - 1e-9) best = x;
  const d = v - cur;
  if (best === cur && d !== 0 && (schritt || Math.abs(d) < TIPP * 5)) {
    const next = d > 0 ? list.find((x) => x > cur + 1e-9) : [...list].reverse().find((x) => x < cur - 1e-9);
    if (next !== undefined) best = next;
  }
  return best;
}
const tempoWort = (v: number) => (v < 1 ? 'Zeitlupe' : v === 1 ? 'normal' : 'schneller');
const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const LV_LIST: readonly AuswahlEintrag[] = [
  { v: '1', name: 'Level 1', text: 'Leicht: wenig Leben, schwache Schläge', farbe: '#7affd8' },
  { v: '2', name: 'Level 2', text: 'Mittel: deutlich mehr Leben und Schlagkraft', farbe: '#ffd35a' },
  { v: '3', name: 'Level 3', text: 'Stark: am meisten Leben, härteste Schläge', farbe: '#ff7a5a' },
].filter((e) => (LEVELS as readonly number[]).includes(Number(e.v)));
/** was eine Art im Kampf ist, kurz (die Wirkungszeile ihres Listeneintrags) */
const spText = (sp: Species) => {
  const s = SPECIES[sp];
  const kind = s.healer ? 'heilt andere' : s.flies ? 'fliegt' : s.ranged ? 'spuckt aus der Ferne' : 'kämpft aus der Nähe';
  return `${de(s.hp)} Leben · ${de(s.dmg)} Schaden · ${kind}`;
};
const spListe = (art: GmLiveGame['art']): AuswahlEintrag[] => SPECIES_IDS.map((sp) => ({ v: sp, name: esc(SPECIES[sp].name), text: esc(spText(sp)), bild: art?.species?.[sp], farbe: SPECIES[sp].colour }));
const modListe = (i: number): AuswahlEintrag[] => [
  { v: '', name: 'Keine', text: 'ohne Mutation an diesem Platz', farbe: '#8a7a9a' },
  ...MODS_IN_SLOTS[i].mods.map((m) => ({ v: m.id, name: esc(m.name), text: esc(m.text), farbe: m.colour })),
];
const modJetzt = (pick: Pick, i: number) => pick.mods.find((id) => MODS_IN_SLOTS[i].mods.some((m) => m.id === id)) ?? '';

/** die Ereignisse der Liste „Ereignis“ (ausgelöst mit „Jetzt auslösen“) */
export type Ereignis = 'heal' | 'levelup' | 'encounter' | 'skip' | 'boss';
export const EREIGNISSE: readonly { id: Ereignis; name: string; text: string; farbe: string }[] = [
  { id: 'heal', name: 'Blob voll heilen', text: 'Leben voll, Gift und Blutung weg', farbe: '#7affb0' },
  { id: 'levelup', name: 'Level-up jetzt', text: 'ein Level mehr, die Kartenwahl kommt', farbe: '#ffd35a' },
  { id: 'encounter', name: 'Zufalls-Begegnung jetzt', text: 'eine Begegnung aus GM → Begegnungen', farbe: '#b88aff' },
  { id: 'skip', name: 'Stufe überspringen', text: 'weiter zur nächsten Stufe, Welle oder zum Finale', farbe: '#8fd0ff' },
  { id: 'boss', name: 'Bossphase auslösen', text: 'der Boss kommt jetzt – oder seine nächste Phase', farbe: '#ff7a8a' },
];
/** warum ein Ereignis gerade nicht geht (leer: es geht) */
function evNicht(id: Ereignis, sim: Sim, phase: string): string {
  switch (id) {
    case 'heal': return '';
    case 'levelup': return sim.over ? 'der Lauf ist vorbei' : phase !== 'play' ? 'nur im laufenden Kampf' : sim.level >= MAX_LEVEL ? 'höchstes Level erreicht' : '';
    case 'encounter': return sim.over ? 'der Lauf ist vorbei' : sim.encore || sim.swarmed ? 'nicht im Schwarm oder Finale' : sim.encounter ? 'eine Begegnung läuft schon' : '';
    case 'skip': return sim.over ? 'der Lauf ist vorbei' : sim.encore ? 'nicht im Finale' : '';
    case 'boss': return typeof sim.startBossPhase === 'function' && sim.bossReady === true ? '' : 'kommt mit dem Boss';
  }
}
const evListe = (sim: Sim, phase: string): AuswahlEintrag[] => EREIGNISSE.map((e) => {
  const nicht = evNicht(e.id, sim, phase);
  return { v: e.id, name: esc(e.name), text: esc(nicht ? `${e.text} · gerade nicht: ${nicht}` : e.text), farbe: e.farbe };
});

function html(tempo: string, anzahl: string, rate: string): string {
  const mods = MODS_IN_SLOTS.map(({ slot }) => `<div class="gml-slot" data-alslot="mod:${slot}" data-slot-name="${esc(SLOT_NAMES[slot])}"></div>`).join('');
  const dbg = DEBUG_IDS.map((id) => sw('dbg', DEBUG_NAMES[id].name, DEBUG_NAMES[id].text, ` data-id="${id}"`)).join('');
  const legend = (Object.keys(ZUSTAND_FARBE) as Zustand[]).map((z) => `<span><i style="--c:${ZUSTAND_FARBE[z]}"></i>${ZUSTAND_NAME[z]}</span>`).join('');
  const tabs = TABS.map(([id, name]) => `<button type="button" role="tab" data-gml="tab" data-tab="${id}" aria-selected="false">${name}</button>`).join('');
  return `<p class="gml-nums" data-nums aria-hidden="true" hidden></p>
    <button type="button" class="gml-fab" data-gml="open" aria-expanded="false" aria-controls="gml-sheet" aria-label="GM-Live-Steuerung öffnen"><b>LIVE</b></button>
    <section class="gml-sheet" id="gml-sheet" role="region" aria-label="GM-Live-Steuerung" hidden>
      <div class="gml-mode" data-modebar hidden><span data-modetext></span><button type="button" class="gml-done" data-gml="done">Fertig</button></div>
      <header class="gml-head">
        <button type="button" class="gml-fold" data-gml="fold" aria-expanded="true" aria-label="Leiste ein- oder ausklappen"><span aria-hidden="true">▾</span></button>
        <b class="gml-title">Live · Tempo <em data-speedtxt>1×</em></b>
        <button type="button" class="gml-chat" data-gml="chat" aria-label="Chat zu uns öffnen – die Live-Lage geht mit" title="Chat (F2) – die Live-Lage geht mit">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5C4 4.1 5.1 3 6.5 3h11C18.9 3 20 4.1 20 5.5v8c0 1.4-1.1 2.5-2.5 2.5H11l-4.6 3.8c-.5.4-1.4.1-1.4-.6V16h0c-.6-.2-1-.8-1-1.5Z"/><circle cx="8.5" cy="9.5" r="1.3"/><circle cx="12" cy="9.5" r="1.3"/><circle cx="15.5" cy="9.5" r="1.3"/></svg>
          <span class="gml-chat-txt">Chat</span><i class="gml-chat-dot" data-chatdot hidden></i></button>
        <button type="button" class="gml-pause" data-gml="pause" aria-pressed="false" aria-label="Pause">❚❚</button>
        <button type="button" class="gml-x" data-gml="close" aria-label="Live-Steuerung schließen">×</button>
      </header>
      <div class="gml-tempo">${tempo}</div>
      <div class="gml-body" data-body>
        <nav class="gml-tabs" role="tablist">${tabs}</nav>
        <div class="gml-pane" data-pane="gegner">
          <div class="gml-pick2"><div data-alslot="sp"></div><div data-alslot="lv"></div></div>
          ${anzahl}
          ${sw('aggro', 'Sofort wach', 'sonst wacht er auf, wenn der Blob nahe kommt')}
          <details class="gml-mods"><summary>Mutationen <em data-modsum>keine</em></summary><div class="gml-slots">${mods}
            <button type="button" class="gml-soft" data-gml="mods-clear">Keine Mutation</button></div></details>
          <div class="gml-grid2">
            <button type="button" class="gml-go" data-gml="place">Auf den Boden tippen</button>
            <button type="button" class="gml-go alt" data-gml="reinforce">Verstärkung um den Blob</button>
            <button type="button" class="gml-soft" data-gml="remove">Entfernen (Tipp)</button>
            <button type="button" class="gml-soft warn" data-gml="removeAll">Alle entfernen</button>
          </div>
          ${rate}
          <button type="button" class="gml-go" data-gml="wave">Welle jetzt</button>
        </div>
        <div class="gml-pane" data-pane="ereignisse" hidden>
          <div data-alslot="ev"></div>
          <button type="button" class="gml-go" data-gml="fire">Jetzt auslösen<small data-firenote hidden></small></button>
          ${sw('god', 'Unverwundbar', 'Treffer zählen weiter, Leben sinkt nicht')}
        </div>
        <div class="gml-pane" data-pane="debug" hidden>${dbg}<p class="gml-legend">${legend}</p></div>
        <div class="gml-pane" data-pane="lauf" hidden>
          <p class="gml-info" data-info></p>
          <div class="gml-grid2">
            <button type="button" class="gml-go" data-gml="restart">Neustart (gleicher Seed)</button>
            <button type="button" class="gml-soft" data-gml="lobby">Zurück zur Lobby</button>
          </div>
        </div>
      </div>
      <p class="gml-msg" data-msg aria-live="polite"></p>
    </section>`;
}

/** die Debug-Linien: EINE Figur in der Szene, ihre Puffer werden je Bild neu belegt (nichts wird neu angelegt) */
class DebugLayer {
  readonly lines: THREE.LineSegments;
  private pos = new Float32Array(DEBUG_MAX_SEG * 6);
  private cols = new Float32Array(DEBUG_MAX_SEG * 6);
  private pa: THREE.BufferAttribute;
  private ca: THREE.BufferAttribute;
  constructor() {
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.ca = new THREE.BufferAttribute(this.cols, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa);
    g.setAttribute('color', this.ca);
    g.setDrawRange(0, 0);
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false, toneMapped: false });
    this.lines = new THREE.LineSegments(g, m);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 40;
    this.lines.visible = false;
  }
  update(sim: Sim, on: Readonly<Record<DebugId, boolean>>) {
    const n = fillDebug(sim, on, this.pos, this.cols, groundHeight);
    const g = this.lines.geometry;
    g.setDrawRange(0, n * 2);
    if (n) {
      for (const a of [this.pa, this.ca]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 6); a.needsUpdate = true; }
    }
    this.lines.visible = n > 0;
    return n;
  }
  dispose() { this.lines.geometry.dispose(); (this.lines.material as THREE.Material).dispose(); }
}

/** Die Leiste ins Spiel hängen. Gibt zurück, wie man sie wieder abnimmt (danach hört und läuft nichts mehr). */
export function mountGmLive(game: GmLiveGame, host: HTMLElement, opts: GmLiveOptions = {}): () => void {
  let state: LiveState = createLive();
  let root: HTMLElement | null = null;
  let open = false, folded = false, tab: Tab = 'gegner';
  let mode: 'place' | 'remove' | null = null, left = 0;
  let lastSim: Sim | null = null;
  let layer: DebugLayer | null = null;
  /** ob die Leiste das Tempo über 2× gestellt hat (dann setzt sie es beim Verlassen des Testlaufs zurück) */
  let touchedSpeed = false;
  let fpsN = 0, fpsT = 0, fps = 0, numsT = 0;
  /** das gewählte Ereignis (bleibt gewählt, auch über Läufe) */
  let ev: Ereignis = 'heal';
  let rg: ReglerSteuerung | null = null, al: AuswahlSteuerung | null = null;
  /** Bild auf / Bild ab auf einem Stufen-Regler: eine ganze Stufe weiter (gesetzt von der Taste, gelöscht beim Schreiben) */
  let seite = false;
  /** was in jedem Listenplatz steht (neu geschrieben wird nur, was sich ändert) */
  const listen = new Map<string, string>();
  const q =<T extends HTMLElement = HTMLElement>(sel: string) => root?.querySelector(sel) as T | null;
  const all = (sel: string) => (root ? [...root.querySelectorAll<HTMLElement>(sel)] : []);
  const sound = (name: Sfx = 'tap', gain = 0.7, rate = 1) => game.audio?.play(name, gain, rate);
  const active = () => !!game.gmRun && !!root && GMLIVE_PHASES.includes(game.phase);

  const say = (text: string, tone: '' | 'good' | 'bad' = '') => {
    const m = q('[data-msg]');
    if (!m) return;
    m.textContent = text;
    if (tone) m.dataset.tone = tone; else delete m.dataset.tone;
  };

  // ---------------------------------------------------------------- Tempo
  /** der Tempo-Regler des HUD zeigt, was die Leiste stellt (ohne sein Ereignis; er kann nur seinen eigenen Bereich, Gespräch 5: 0,5×–3× –
   * darüber/darunter steht er am Ende, die Zahl daneben sagt den echten Wert; Füllung und Farbe zieht die HUD selbst nach) */
  const showSpeed = (v: number) => {
    const s = host.querySelector('#hud input[data-r="speed"]') as HTMLInputElement | null;
    if (s) s.value = String(Math.min(Number(s.getAttribute('max')) || 3, Math.max(Number(s.getAttribute('min')) || 0.5, v)));
    const o = host.querySelector('#hud [data-r="speedOut"]');
    if (o) o.textContent = speedText(v);
  };
  const setSpeed = (v: number) => {
    game.speed = v; state.speed = v;
    touchedSpeed = true;
    showSpeed(v);
    if (game.paused && !game.hud.blocked) game.setPaused(false);
  };

  // ---------------------------------------------------------------- die Regler: Tempo, Anzahl, Spawnrate
  const wert = (key: string): ReglerWert | null => {
    switch (key) {
      case 'tempo': return {
        v: game.speed, lo: SPEEDS[0], hi: SPEED_MAX, s: TIPP, fein: 0.01, stellen: 2, kurve: 2, werk: 1, vor: '×',
        wort: (v) => (game.paused ? 'Pause' : tempoWort(v)),
      };
      case 'n': return { v: state.pick.n, lo: 1, hi: COUNT_MAX, s: 1, werk: 1 };
      case 'rate': return {
        v: state.rate, lo: RATES[0], hi: RATES[RATES.length - 1], s: TIPP, fein: 0.01, stellen: 2, werk: 1, vor: '×',
        wort: (v) => (v === 0 ? 'Halt' : v === 1 ? 'wie geplant' : v < 1 ? 'langsamer' : 'schneller'),
      };
    }
    return null;
  };
  const setze = (key: string, v: number): boolean => {
    const schritt = seite;
    seite = false;
    gesagt = false;
    if (key === 'tempo') {
      const t = stufe(SPEEDS, game.speed, v, schritt);
      if (t === game.speed) return false;
      setSpeed(t);
      return true;
    }
    if (key === 'n') {
      const p = cleanPick({ ...state.pick, n: v });
      if (p.n === state.pick.n) return false;
      state.pick = p;
      return true;
    }
    if (key === 'rate') {
      const t = cleanRate(stufe(RATES, state.rate, v, schritt));
      if (t === state.rate) return false;
      state.rate = t;
      applyLive(game.sim, state);
      return true;
    }
    return false;
  };
  /** eine Bedienung ist fertig (Loslassen, Enter, Taste): jetzt die Meldung und alles andere nachstellen */
  /** der Regler hat zu dieser Bedienung selbst etwas gesagt (Grenze, Werk): das bleibt stehen */
  let gesagt = false;
  const fertig = (key: string) => {
    if (gesagt) gesagt = false;
    else if (key === 'rate') say(state.rate === 0 ? 'Halt: nichts Neues kommt von selbst – „Welle jetzt“ holt es' : `Spawnrate ${rateText(state.rate)}`);
    else if (key === 'tempo') say(`Tempo ${speedText(game.speed)}${game.speed === 1 ? '' : ' – in festen 1/60-Schritten, der Lauf bleibt gleich'}`);
    paint();
  };

  // ---------------------------------------------------------------- die Listen: Art, Level, Mutation je Platz, Ereignis
  const setList = (slot: string, markup: string) => {
    const box = q(`[data-alslot="${slot}"]`);
    if (!box || listen.get(slot) === markup) return;
    const act = document.activeElement as HTMLElement | null;
    const fokus = !!act && box.contains(act);
    box.innerHTML = markup;
    listen.set(slot, markup);
    if (fokus) box.querySelector<HTMLElement>('[data-al-knopf]')?.focus?.({ preventScroll: true });
  };
  const paintLists = () => {
    const pick = state.pick;
    setList('sp', auswahl('sp', pick.sp, spListe(game.art), { label: 'Gegnerart' }));
    setList('lv', auswahl('lv', String(pick.level), LV_LIST, { label: 'Level' }));
    MODS_IN_SLOTS.forEach(({ slot }, i) => setList(`mod:${slot}`, auswahl(`mod:${slot}`, modJetzt(pick, i), modListe(i), { label: `Mutation ${SLOT_NAMES[slot]}`, cls: 'gml-al-kurz' })));
    setList('ev', auswahl('ev', ev, evListe(game.sim, game.phase), { label: 'Ereignis' }));
  };
  const waehle = (key: string, v: string) => {
    const pick = state.pick;
    sound('tap', 0.6, 1.15);
    if (key === 'sp') state.pick = cleanPick({ ...pick, sp: v });
    else if (key === 'lv') state.pick = cleanPick({ ...pick, level: Number(v) });
    else if (key === 'ev') { if (EREIGNISSE.some((e) => e.id === v)) ev = v as Ereignis; }
    else if (key.startsWith('mod:')) {
      const i = MODS_IN_SLOTS.findIndex((s) => `mod:${s.slot}` === key);
      if (i < 0) return;
      const ohne = pick.mods.filter((id) => !MODS_IN_SLOTS[i].mods.some((m) => m.id === id));
      state.pick = cleanPick({ ...pick, mods: v ? toggleMod(ohne, v as ModId) : ohne });
    }
    paint();
  };

  /** das gewählte Ereignis jetzt (der Knopf „Jetzt auslösen“) */
  const fire = () => {
    const sim = game.sim;
    if (evNicht(ev, sim, game.phase)) return;
    switch (ev) {
      case 'heal': { const n = sim.gmHealFull(); say(n ? `Voll geheilt (+${n})` : 'Schon voll', 'good'); break; }
      case 'levelup': say(sim.gmLevelUp() ? `Level ${sim.level}: die Wahl kommt` : 'Höchstes Level erreicht', 'good'); break;
      case 'encounter': say(sim.gmEncounter() ? `Begegnung: ${sim.encounter?.name ?? ''}` : 'Keine Begegnung eingestellt (GM → Begegnungen)', sim.encounter ? 'good' : 'bad'); break;
      case 'skip': {
        const r = sim.gmSkip();
        say(r === 'stage' ? `Übersprungen – Stufe ${sim.stage + 1}` : r === 'finale' ? 'Übersprungen – Finale' : r === 'wave' ? 'Übersprungen – nächste Welle' : 'Übersprungen – das war die letzte', 'good');
        break;
      }
      case 'boss': say(sim.startBossPhase() ? 'Bossphase!' : 'Noch kein Boss', 'good'); break;
    }
  };

  // ---------------------------------------------------------------- Bildschirm → Boden
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const ground = opts.ground ?? ((px: number, py: number): [number, number] | null => {
    const cam = game.rig?.camera, c = opts.canvas;
    if (!cam || !c) return null;
    const r = c.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y > -1e-4) return null;
    // der Boden ist nicht flach: dreimal nachfassen (Höhe an der Stelle → neuer Schnitt)
    let h = 0, x = o.x, z = o.z;
    for (let i = 0; i < 4; i++) { const t = (h - o.y) / d.y; x = o.x + d.x * t; z = o.z + d.z * t; h = groundHeight(x, z); }
    return Number.isFinite(x) && Number.isFinite(z) ? [x, z] : null;
  });

  // ---------------------------------------------------------------- Tipp-Modus
  const setMode = (m: 'place' | 'remove' | null) => {
    mode = m;
    if (m) al?.zu();
    left = m === 'place' ? state.pick.n : 0;
    if (root) root.classList.toggle('tapping', !!m);
    paint();
  };

  const tap = (x: number, y: number): boolean => {
    if (!mode || !active() || game.phase !== 'play' || game.hud.blocked) return false;
    const sim = game.sim;
    if (mode === 'place') {
      const p = ground(x, y), pick = state.pick;
      if (!p || !sim.gmPlace(pick.sp, pick.level, { x: p[0], z: p[1], mods: pick.mods, aggro: pick.aggro })) {
        say('Hier ist kein begehbarer Boden', 'bad');
        sound('hit', 0.35, 0.6);
        return true;
      }
      left--;
      sound('tap', 0.6, 1.3);
      say(`${SPECIES[pick.sp].name} Lv ${pick.level} gesetzt${game.paused ? ' – bricht hervor, sobald es weiterläuft' : ''}`, 'good');
      if (left <= 0) setMode(null); else paint();
      return true;
    }
    // entfernen: der nächste Gegner am Tipp (wie das Antippen im Spiel)
    let best = 0, bd = PICK_PX;
    if (game.rig) for (const e of sim.enemies) {
      if (!e.alive || e.dummy) continue;
      const [px, py] = game.rig.project(e.x, groundHeight(e.x, e.z) + 0.6, e.z);
      const d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = e.id; }
    }
    if (best && sim.gmRemove(best)) { say('Gegner entfernt', 'good'); sound('tap', 0.5, 0.8); }
    else say('Dort steht kein Gegner', 'bad');
    paint();
    return true;
  };

  // ---------------------------------------------------------------- jedes Bild: Debug-Linien und Zahlenzeile
  const frame = (dt: number) => {
    // FPS nach der echten Uhr (das `dt` des Spiels ist bei 0,05 s gekappt und würde langsame Geräte schönrechnen)
    const now = typeof performance !== 'undefined' ? performance.now() / 1000 : fpsT + dt;
    if (!fpsT) fpsT = now;
    fpsN++;
    if (now - fpsT >= 0.5) { fps = fpsN / (now - fpsT); fpsN = 0; fpsT = now; }
    if (!active()) return;
    drawDebug();
    numsT -= dt;
    if (numsT <= 0) { numsT = 0.25; paintNums(); }
  };
  const anyLines = () => state.debug.flaechen || state.debug.aggro || state.debug.ziele || state.debug.reichweite;
  const drawDebug = () => {
    if (!anyLines()) { if (layer) layer.lines.visible = false; return; }
    if (!layer) {
      if (!game.scene) return;
      layer = new DebugLayer();
      game.scene.add(layer.lines);
    }
    layer.update(game.sim, state.debug);
  };
  const dropLayer = () => {
    if (!layer) return;
    layer.lines.removeFromParent();
    layer.dispose();
    layer = null;
  };
  const paintNums = () => {
    const el = q('[data-nums]');
    if (!el) return;
    el.hidden = !state.debug.zahlen;
    if (!state.debug.zahlen) return;
    const sim = game.sim, l = kampf.aktuelleSim === sim ? kampf.aktiv : null;
    const txt = numbersLine(sim, fps, dpsNow(l?.dps, sim.time));
    if (el.textContent !== txt) el.textContent = txt;
  };

  // ---------------------------------------------------------------- zeigen, was gilt
  const press = (el: HTMLElement, on: boolean, attr = 'aria-pressed') => { const v = String(on); if (el.getAttribute(attr) !== v) el.setAttribute(attr, v); };
  const paint = () => {
    if (!root) return;
    const sim = game.sim, blocked = game.hud.blocked, pick = state.pick;
    root.classList.toggle('open', open);
    q('.gml-sheet')!.hidden = !open;
    const fab = q('.gml-fab')!;
    fab.hidden = open;
    fab.setAttribute('aria-expanded', String(open));
    const fold = folded || !!mode;
    q('[data-body]')!.hidden = fold;
    q('.gml-fold')!.setAttribute('aria-expanded', String(!fold));
    // der Chat-Knopf: aus, bis der Chat fertig ist; ein Punkt bei ungelesenen Antworten
    const cb = q<HTMLButtonElement>('[data-gml="chat"]')!;
    cb.disabled = !chat;
    let neu = 0;
    try { neu = chat?.unread?.() ?? 0; } catch { neu = 0; }
    q('[data-chatdot]')!.hidden = !(neu > 0);
    const cl = neu > 0 ? `Chat zu uns öffnen – ${neu} ungelesen, die Live-Lage geht mit` : 'Chat zu uns öffnen – die Live-Lage geht mit';
    if (cb.getAttribute('aria-label') !== cl) cb.setAttribute('aria-label', cl);
    // Tempo
    const p = q('[data-gml="pause"]')!;
    press(p, game.paused && !blocked);
    (p as HTMLButtonElement).disabled = blocked;
    rg?.zeige('tempo');
    const st = q('[data-speedtxt]')!, stt = game.paused && !blocked ? 'Pause' : speedText(game.speed);
    if (st.textContent !== stt) st.textContent = stt;
    // Tipp-Modus
    const bar = q('[data-modebar]')!;
    bar.hidden = !mode;
    const mt = mode === 'place' ? `Tippe auf den Boden: ${SPECIES[pick.sp].name} Lv ${pick.level} · noch ${left}` : mode === 'remove' ? 'Tippe auf einen Gegner, um ihn zu entfernen' : '';
    const mtEl = q('[data-modetext]')!;
    if (mtEl.textContent !== mt) mtEl.textContent = mt;
    // Reiter
    for (const b of all('[data-gml="tab"]')) press(b, b.dataset.tab === tab, 'aria-selected');
    for (const pane of all('[data-pane]')) pane.hidden = pane.dataset.pane !== tab;
    // Gegner
    paintLists();
    rg?.zeige('n');
    press(q('[data-gml="aggro"]')!, pick.aggro, 'aria-checked');
    const ms = q('[data-modsum]')!, mtxt = pick.mods.length ? `${pick.mods.length} gewählt` : 'keine';
    if (ms.textContent !== mtxt) ms.textContent = mtxt;
    const run = game.phase === 'play' || game.phase === 'encore';
    for (const k of ['place', 'remove']) press(q(`[data-gml="${k}"]`)!, mode === k);
    (q('[data-gml="place"]') as HTMLButtonElement).disabled = !run || !!sim.over;
    (q('[data-gml="reinforce"]') as HTMLButtonElement).disabled = !!sim.over;
    rg?.zeige('rate');
    (q('[data-gml="wave"]') as HTMLButtonElement).disabled = !!sim.over || !!sim.encore || (sim.swarmed && sim.swarmLeft <= 0);
    // Ereignisse
    press(q('[data-gml="god"]')!, state.god, 'aria-checked');
    const nicht = evNicht(ev, sim, game.phase), fb = q<HTMLButtonElement>('[data-gml="fire"]')!, fn = q('[data-firenote]')!;
    fb.disabled = !!nicht;
    fb.classList.toggle('boss', ev === 'boss');
    fb.classList.toggle('alt', ev === 'encounter' || ev === 'skip');
    fn.hidden = !nicht;
    if (fn.textContent !== nicht) fn.textContent = nicht;
    // Debug
    for (const b of all('[data-gml="dbg"]')) press(b, state.debug[b.dataset.id as DebugId] === true, 'aria-checked');
    // Lauf
    const info = `${sim.planet.name} · Seed ${sim.seed} · ${stufeText(sim)}`;
    const ie = q('[data-info]')!;
    if (ie.textContent !== info) ie.textContent = info;
    paintNums();
  };

  const setOpen = (on: boolean) => {
    open = on;
    if (!on) { al?.zu(); if (mode) setMode(null); say(''); }
    paint();
  };

  /** der gleiche Lauf noch einmal: gleicher Planet, gleicher Seed (ohne Anflug); der Zustand der Leiste bleibt */
  const restartSame = () => {
    const seed = game.sim.seed;
    if (game.hud.blocked) game.hud.close(false, false);
    if (game.paused) game.setPaused(false);
    setMode(null);
    game.restart(seed);
    lastSim = game.sim;
    applyLive(game.sim, state);
    say(`Neu gestartet: ${game.sim.planet.name}, Seed ${seed}`, 'good');
  };

  // ---------------------------------------------------------------- Knöpfe
  const onClick = (ev: Event) => {
    const b = (ev.target as HTMLElement).closest?.('[data-gml]') as HTMLButtonElement | null;
    if (!b || !root?.contains(b) || b.disabled || !game.gmRun) return;
    const a = b.dataset.gml, sim = game.sim, pick = state.pick;
    sound();
    switch (a) {
      case 'open': setOpen(true); return;
      case 'close': setOpen(false); return;
      case 'chat':
        // derselbe Chat wie F2: er hält den Kampf an und setzt beim Schließen im eingestellten Tempo fort. Die Leiste bleibt, wie sie ist
        // (offen, Reiter, Auswahl); nur eine offene Auswahlliste geht zu, damit sie nicht über dem Chat hängt
        al?.zu();
        if (chat && !chat.isOpen) chat.open();
        return;
      case 'fold': if (mode) setMode(null); else folded = !folded; break;
      case 'done': setMode(null); return;
      case 'tab': tab = (b.dataset.tab as Tab) ?? 'gegner'; break;
      case 'pause': if (!game.hud.blocked) game.setPaused(!game.paused); break;
      case 'aggro': state.pick = cleanPick({ ...pick, aggro: !pick.aggro }); break;
      case 'mods-clear': state.pick = cleanPick({ ...pick, mods: [] }); break;
      case 'place': setMode(mode === 'place' ? null : 'place'); say(mode ? `Tippe ${pick.n}× auf den Boden` : ''); return;
      case 'remove': setMode(mode === 'remove' ? null : 'remove'); return;
      case 'reinforce': {
        const n = sim.gmReinforce(pick.sp, pick.level, pick.n, pick.mods);
        say(n ? `Verstärkung: ${n}× ${SPECIES[pick.sp].name} brechen um den Blob hervor` : 'Gerade nicht möglich', n ? 'good' : 'bad');
        break;
      }
      case 'removeAll': { const n = sim.gmRemoveAll(); say(n ? `${n} Gegner entfernt` : 'Keine Gegner im Feld', n ? 'good' : ''); break; }
      case 'wave': {
        const r = sim.gmWaveNow();
        say(r === 'stage' ? `Stufe ${sim.stage + 1} kommt jetzt` : r === 'finale' ? 'Das Finale beginnt' : r === 'wave' ? 'Die nächste Schwarm-Welle kommt' : 'Es kommt nichts mehr', r ? 'good' : '');
        break;
      }
      case 'fire': fire(); break;
      case 'god': state.god = !state.god; applyLive(sim, state); say(state.god ? 'Der Blob ist unverwundbar' : 'Der Blob nimmt wieder Schaden', state.god ? 'good' : ''); break;
      case 'dbg': {
        const id = b.dataset.id as DebugId;
        if ((DEBUG_IDS as readonly string[]).includes(id)) state.debug[id] = !state.debug[id];
        drawDebug();
        if (game.paused) game.render?.();
        break;
      }
      case 'restart': restartSame(); break;
      case 'lobby':
        if (game.hud.blocked) game.hud.close(false, false);
        if (game.paused) game.setPaused(false);
        game.toLobby();
        poll();
        return;
    }
    paint();
  };

  /** Tasten in der Leiste bleiben in der Leiste (F-Tasten wie F2 für den Chat gehen durch) */
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (/^F\d{1,2}$/.test(k.key)) return;
    e.stopPropagation();
    if (e.type !== 'keydown') return;
    const t = e.target as Element | null;
    // Bild auf/ab auf einem Stufen-Regler: eine ganze Stufe (dieser Zuhörer läuft vor dem des Reglers)
    if ((k.key === 'PageUp' || k.key === 'PageDown') && t?.closest?.('[data-rg-bahn]')) { seite = true; queueMicrotask(() => { seite = false; }); }
    // Esc im Zahlenfeld verwirft nur die Eingabe (das macht der Regler), die Leiste bleibt offen
    if (k.key === 'Escape' && !t?.matches?.('[data-rg-feld]')) { if (mode) setMode(null); else setOpen(false); }
  };

  const build = () => {
    const el = document.createElement('div');
    el.className = 'gml';
    el.innerHTML = html(
      regler('tempo', wert('tempo')!, { label: 'Tempo', eng: true }),
      regler('n', wert('n')!, { label: 'Anzahl', sub: 'je Tipp-Runde und Verstärkung' }),
      regler('rate', wert('rate')!, { label: 'Spawnrate', sub: 'für den Rest des Laufs: Halt, ½×, 1×, 1½×, 2×, 3×' }),
    );
    el.addEventListener('click', onClick);
    for (const t of ['keydown', 'keyup', 'keypress']) el.addEventListener(t, onKey);
    host.appendChild(el);
    root = el;
    listen.clear();
    // nach den eigenen Zuhörern: so sieht onKey eine Taste vor dem Regler
    rg = reglerSteuerung(el, { wert, setze, fertig, hinweis: (text, _el, ton) => { gesagt = true; say(text, ton === 'warn' ? 'bad' : 'good'); } }, { audio: game.audio });
    al = auswahlSteuerung(el, { waehle }, { audio: game.audio });
    paint();
  };
  const drop = () => {
    if (!root) return;
    rg?.stop(); al?.stop();
    rg = null; al = null;
    listen.clear();
    root.removeEventListener('click', onClick);
    for (const t of ['keydown', 'keyup', 'keypress']) root.removeEventListener(t, onKey);
    root.remove();
    root = null;
  };

  /** der Testlauf ist vorbei (Lobby): nichts der Leiste bleibt – nicht am Lauf, nicht im Bild, das Tempo wieder 1× */
  const leave = () => {
    if (lastSim) clearLive(lastSim);
    clearLive(game.sim);
    lastSim = null;
    mode = null; open = false; folded = false;
    dropLayer();
    drop();
    if (touchedSpeed) { game.speed = 1; showSpeed(1); touchedSpeed = false; }
    // Schalter und Auswahl bleiben als Vorliebe, was den Kampf ändert nicht
    state = { ...createLive(), pick: state.pick, debug: state.debug };
  };

  const poll = () => {
    if (!game.gmRun) { if (root || lastSim || layer) leave(); return; }
    if (game.sim !== lastSim) { lastSim = game.sim; if (mode) setMode(null); }
    applyLive(game.sim, state);
    const show = GMLIVE_PHASES.includes(game.phase);
    if (!show) {
      if (root) { al?.zu(); if (game.phase !== 'intro') { if (mode) setMode(null); } root.hidden = true; }
      if (layer) layer.lines.visible = false;
      return;
    }
    if (!root) build();
    // ein Blatt des Spiels ist offen (Level-up-Karten, Pause, Ergebnis): die Leiste tritt zurück und verdeckt nichts davon
    root!.hidden = game.hud.blocked;
    if (game.hud.blocked) al?.zu();
    paint();
  };

  game.gmHook = { tap, frame };
  const timer = window.setInterval(poll, GMLIVE_POLL);
  poll();
  return () => {
    window.clearInterval(timer);
    if (game.gmHook?.tap === tap) game.gmHook = null;
    leave();
  };
}
