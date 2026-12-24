/** Gespräch 8 (Lowkey): Lauf und Testlauf jederzeit beenden. Während eines Laufs – Landung/Vorführung, Kampf, Level-up-Wahl, Zugabe, Pause und das
 * Ende bis zur Auswertung – steht oben links neben Einstellungen und Mutationen ein kleiner Knopf „Beenden“ (Tür mit Pfeil; am Handy nur die Tür,
 * das Wort steht dann in aria-label/title). Er liegt über jedem offenen Blatt des Spiels (Ebene 40, Blätter 30, GM-Leisten 35/36).
 * Tippen → eine kleine Rückfrage im Stil der Pause-Karte („Lauf beenden?“, im GM-Testlauf „Testlauf beenden?“); solange sie steht, ist das Spiel
 * pausiert. „Weiterspielen“ (auch Esc) nimmt nur die Rückfrage weg: was darunter offen war (Level-up-Wahl, Pause …) bleibt unberührt und die Pause
 * steht wieder so wie vorher. „Ja, beenden“ geht den Weg der GM-Live-Leiste (src/ui/gmlive.ts, Fall 'lobby'): offenes Blatt zu, Pause aus,
 * Tempo 1×, GM-Leisten weg, `game.toLobby()`. In der Lobby, auf GM-Seiten und über der Auswertung (die hat „Zur Lobby“) ist der Knopf weg.
 * Prüfung: tools/beenden-check.mts. */
import './beenden.css';
import type { Sfx } from '../audio/audio.ts';
import { svg } from './icons.ts';

/** was der Knopf vom Spiel braucht (src/game/game.ts `Game` hat alles; tools/beenden-check.mts gibt einen Stellvertreter mit dem echten HUD) */
export interface BeendenGame {
  readonly phase: string;
  paused: boolean;
  speed: number;
  gmRun: { planet: string; seed: number | null } | null;
  readonly hud: { readonly blocked: boolean; close(resume?: boolean, back?: boolean): void };
  readonly audio?: { play(name: Sfx, gain?: number, rate?: number): void };
  setPaused(on: boolean): void;
  toLobby(): void;
}

/** die Phasen eines Laufs, in denen der Knopf steht ('title' = Lobby und GM-Seiten: nie) */
export const BEENDEN_PHASES: readonly string[] = ['intro', 'play', 'levelup', 'encore', 'over'];
/** wie oft der Knopf nachsieht, ob ein Lauf läuft (ms) */
export const BEENDEN_POLL = 200;

/** Tür mit Pfeil nach draußen, im Look der HUD-Symbole (Verlauf, dunkle Kontur) */
const door = () => svg('#ffe6f4', '#c25a9e', '<path d="M8 5h20v38H8Z"/><circle cx="22" cy="25" r="2.3" fill="#2a0c38" stroke="none"/>',
  '<path d="M27 24h15M36 17l7 7-7 7" fill="none" stroke="#2a0c38" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>'
  + '<path d="M27 24h15M36 17l7 7-7 7" fill="none" stroke="#7affd0" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>');

const label = (test: boolean) => (test ? 'Testlauf beenden' : 'Lauf beenden');

/** Den Knopf ins Spiel hängen. Gibt zurück, wie man ihn wieder abnimmt (danach hört und läuft nichts mehr). */
export function mountBeenden(game: BeendenGame, host: HTMLElement): () => void {
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'bn-fab';
  fab.dataset.bn = 'ask';
  fab.hidden = true;
  fab.innerHTML = `${door()}<span class="bn-word">Beenden</span>`;
  host.appendChild(fab);

  let ask: HTMLElement | null = null;
  /** ob das Spiel schon vor der Rückfrage pausiert war (Pause-Menü, KI-Chat): dann bleibt es nach „Weiterspielen“ pausiert */
  let wasPaused = false;
  let shownTest: boolean | null = null;

  /** ein Lauf läuft und seine Auswertung ist noch nicht da (sie hat ihr eigenes „Zur Lobby“) */
  const inRun = () => BEENDEN_PHASES.includes(game.phase)
    && ![...host.children].some((c) => c.classList.contains('overlay') && c.classList.contains('end') && !c.classList.contains('leave'));

  const sync = () => {
    const on = inRun() || !!ask;
    if (fab.hidden === on) fab.hidden = !on;
    const test = !!game.gmRun;
    if (test !== shownTest) {
      shownTest = test;
      fab.setAttribute('aria-label', label(test));
      fab.title = label(test);
    }
    // der Lauf ist unter der Rückfrage weg (z. B. die Live-Leiste hat ihn beendet): die Rückfrage geht mit
    if (ask && !BEENDEN_PHASES.includes(game.phase)) closeAsk();
  };

  const onKey = (ev: KeyboardEvent) => {
    if (!ask || ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    stay();
  };

  const closeAsk = () => {
    if (!ask) return;
    ask.removeEventListener('click', onAskClick);
    ask.remove();
    ask = null;
    window.removeEventListener('keydown', onKey, true);
  };

  /** eine Level-up-Karte ist schon gewählt und fliegt ab (430 ms, hud.ts `levelUp`): erst landet die Wahl, dann darf gefragt werden */
  const choosing = () => [...host.children].some((c) => c.classList.contains('levelup') && !c.classList.contains('leave') && !!c.querySelector('.pick.chosen'));

  const open = () => {
    if (ask || !inRun() || choosing()) return;
    wasPaused = game.paused;
    if (!wasPaused) game.setPaused(true);
    const test = !!game.gmRun;
    const o = document.createElement('div');
    o.className = 'overlay sheet bn-ask';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    o.setAttribute('aria-label', `${label(test)}?`);
    o.innerHTML = `<div class="card glass bn-card"><h2>${test ? 'Testlauf beenden?' : 'Lauf beenden?'}</h2>
      <p>Zurück in die Lobby. Der Lauf zählt nicht weiter.${test ? '' : ' Deine DNA bis hierher behältst du.'}</p>
      <button type="button" class="big" data-bn="yes"><span>${door()} Ja, beenden</span></button>
      <button type="button" class="to-lobby bn-stay" data-bn="no">Weiterspielen</button></div>`;
    o.addEventListener('click', onAskClick);
    host.appendChild(o);
    ask = o;
    window.addEventListener('keydown', onKey, true);
  };

  /** „Weiterspielen“: nur die Rückfrage geht; das Blatt darunter (Level-up-Wahl, Pause …) ist nie angefasst worden */
  const stay = () => {
    if (!ask) return;
    closeAsk();
    if (!wasPaused && game.paused) game.setPaused(false);
    sync();
  };

  /** „Ja, beenden“: wie die Live-Leiste ('lobby') – Blatt zu, Pause aus, Tempo 1×, GM-Leisten weg, Lobby */
  const end = () => {
    closeAsk();
    if (game.hud.blocked) game.hud.close(false, false);
    if (game.paused) game.setPaused(false);
    game.speed = 1;
    // der Tempo-Regler des HUD zeigt wieder 1× (wie gmlive.ts `showSpeed`)
    const s = host.querySelector('#hud input[data-r="speed"]') as HTMLInputElement | null;
    if (s) { s.value = '1'; s.style.setProperty('--k', '0'); }
    const out = host.querySelector('#hud [data-r="speedOut"]');
    if (out) out.textContent = '1×';
    game.toLobby();
    // die GM-Leisten nehmen sich bei ihrem nächsten Blick (≤ 250 ms) selbst ab; bis dahin sind sie schon unsichtbar
    for (const c of [...host.children]) if (c.classList.contains('gml') || c.classList.contains('gmt')) (c as HTMLElement).hidden = true;
    sync();
  };

  function onAskClick(ev: Event) {
    const b = (ev.target as HTMLElement).closest?.('[data-bn]') as HTMLElement | null;
    if (!b || !ask?.contains(b)) return;
    game.audio?.play('tap');
    if (b.dataset.bn === 'yes') end(); else stay();
  }

  const onFab = () => {
    if (fab.hidden) return;
    game.audio?.play('tap', 0.7);
    open();
  };
  fab.addEventListener('click', onFab);

  const timer = window.setInterval(sync, BEENDEN_POLL);
  sync();
  return () => {
    window.clearInterval(timer);
    closeAsk();
    fab.removeEventListener('click', onFab);
    fab.remove();
  };
}
