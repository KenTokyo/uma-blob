// AlienBlob's side of the F2 chat to NoteTree: the shared panel (spiel-kit) with AlienBlob's look and sounds.
// Everything else (connection, conversations, notices, settings) is the one shared piece in notetree/packages/spiel-kit.
import { mountPanel, type PanelHandle } from 'spiel-kit/dom/panel.ts';
import type { GameHost } from 'spiel-kit/host.ts';
import type { Game } from '../game/game.ts';
import { liveLage, liveZeile } from '../game/livelage.ts';
import type { GmLiveChat } from './gmlive.ts';
import './chat.css';
import './phone.css';

const PHASE: Record<string, string> = { title: 'Titelbild', intro: 'Rundflug', play: 'im Kampf', levelup: 'Level-up', encore: 'Zugabe', over: 'Ende' };

export function mountChat(game: Game, stage: HTMLElement, canvas: HTMLCanvasElement, wake: () => void, fps: () => number, ready: Promise<unknown>): PanelHandle {
  let pausedBefore = false;
  const version = document.querySelector<HTMLMetaElement>('meta[name="nt-fassung"]')?.content;
  const host: GameHost = {
    game: 'alienblob',
    version: version ? `Fassung ${version}` : 'eigener Stand',
    stage,
    audio: {
      init: () => game.audio.unlock(),
      resume: () => game.audio.resume(),
      get ctx() { return game.audio.context; },
      get sfx() { return game.audio.effects; },
      // the music (if switched on) steps back while the microphone listens
      quiet: (on) => game.audio.duck(on),
    },
    hold(on) {
      if (on) {
        pausedBefore = game.paused;
        if (!pausedBefore) game.setPaused(true);
      } else if (!pausedBefore) {
        game.setPaused(false);
        wake();
      }
    },
    frame() {
      // the picture as it stands: drawn again and copied at once, before the browser clears it
      game.render();
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d')!.drawImage(canvas, 0, 0);
      return copy;
    },
    whereabouts() {
      const sim = game.sim;
      const where = `Planet ${sim.stufen.planet} · Stufe ${sim.stufe}/${sim.stufen.gesamt} · Level ${sim.level} · ${PHASE[game.phase] ?? game.phase}`;
      const context = { level: sim.level, phase: game.phase, tier: game.tier, enemies: sim.enemies.filter((e) => e.alive).length };
      // Gespräch 1, Schritt 7: im GM-Testlauf geht die Live-Lage mit (src/game/livelage.ts); sonst bleibt alles wie es war
      const live = liveLage(game);
      if (!live) return { where, fps: Math.round(fps()), context };
      return { where: `${where} · ${liveZeile(live)}`, fps: Math.round(fps()), context: { ...context, live } };
    },
  };
  const handle = mountPanel(host, {
    theme: 'alienblob',
    sounds: { base: './audio/chat-', ext: 'mp3' },
    badge: { fill: '#3a1250', edge: '#ffd35a', alert: '#ff6a86', count: '#ff4f9a' },
    ready,
  });
  // Gespräch 5: Nachrichten lassen sich markieren und mit einem Tipp kopieren (der Chat selbst bringt keinen Kopier-Knopf mit)
  const root = stage.querySelector<HTMLElement>('.sk-root');
  if (root) mountCopyButtons(root);
  return handle;
}

/** schreibt Text in die Zwischenablage; ohne Clipboard-Schnittstelle über ein markiertes Feld */
export function writeClipboard(text: string): Promise<void> {
  const clip = (globalThis.navigator as Navigator | undefined)?.clipboard;
  if (clip?.writeText) return clip.writeText(text);
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
      ta.remove();
      if (ok) resolve(); else reject(new Error('copy'));
    } catch (e) { reject(e); }
  });
}

const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M5 15V6a3 3 0 0 1 3-3h9"/></svg>';

/** gibt jeder Chat-Nachricht einen kleinen Knopf „Kopieren“ (auch wenn der Chat neue Nachrichten einsetzt oder die Zeitzeile erneuert) */
export function mountCopyButtons(root: HTMLElement, write: (text: string) => Promise<void> = writeClipboard): void {
  const add = () => {
    for (const msg of root.querySelectorAll<HTMLElement>('.sk-msg')) {
      const meta = msg.querySelector<HTMLElement>('.sk-meta');
      if (!meta || meta.querySelector('.ab-copy')) continue;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ab-copy'; b.title = 'Nachricht kopieren'; b.setAttribute('aria-label', 'Nachricht kopieren');
      b.innerHTML = `${COPY_ICON}<span>Kopieren</span>`;
      b.addEventListener('click', (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const text = msg.querySelector('p')?.textContent ?? '';
        if (!text) return;
        const label = b.querySelector('span');
        write(text).then(() => {
          b.classList.add('ok'); if (label) label.textContent = 'Kopiert';
          setTimeout(() => { b.classList.remove('ok'); if (label) label.textContent = 'Kopieren'; }, 1500);
        }, () => {
          b.classList.add('fail'); if (label) label.textContent = 'Nicht kopiert';
          setTimeout(() => { b.classList.remove('fail'); if (label) label.textContent = 'Kopieren'; }, 1800);
        });
      });
      meta.appendChild(b);
    }
  };
  add();
  if (typeof MutationObserver !== 'undefined') new MutationObserver(add).observe(root, { childList: true, subtree: true });
}

/** Der Chat für den Chat-Knopf der GM-Live-Leiste (src/ui/gmlive.ts `dockGmLiveChat`): derselbe Chat, nur von dort geöffnet.
 * Ungelesene Antworten: spiel-kit hat dafür kein Ereignis und keine Abfrage; sein runder Knopf trägt dann die Klasse `news` und die Zahl in
 * `.sk-fab-count` (dom/panel.ts) – das wird hier nur gelesen, nie geändert. Fehlt der Knopf, zeigt die Leiste keinen Punkt. */
export function chatDock(handle: PanelHandle, stage: HTMLElement): GmLiveChat {
  return {
    open: () => handle.open(),
    get isOpen() { return handle.isOpen; },
    unread() {
      const fab = stage.querySelector('.sk-root .sk-fab');
      if (!fab?.classList.contains('news')) return 0;
      const n = Number.parseInt(fab.querySelector('.sk-fab-count')?.textContent ?? '', 10);
      return Number.isFinite(n) && n > 0 ? n : 1;
    },
  };
}
