// Telling the colleague that something happened while he was not watching the chat, like Slack does: a short sound
// and a quiet line in the game while he looks at the tab, a Chrome notification while he does not, and the unread
// count in the tab title and icon until he has read it. One tab tells it, never two. Nothing here asks NoteTree.
import type { Kind, Lage } from './hub.ts';
import { prefs } from './prefs';

/** something new from the lead in one conversation */
export interface News {
  /** the same news has the same key in every tab */
  key: string;
  talk: string;
  title: string;
  text: string;
  kind?: Kind;
  lage: Lage;
}

export type Asked = 'unsupported' | 'default' | 'granted' | 'denied';

/** a problem sounds and looks different from a finished step */
export const troubled = (n: Pick<News, 'kind' | 'lage'>) => n.kind === 'fehler' || n.kind === 'gesperrt' || n.lage === 'fehler';

const workerPath = '/_tor/hinweise/worker.js';
let unavailable = false;
const can = () => !unavailable && typeof window !== 'undefined' && !!window.Notification;

/** Android needs a service worker even for local notifications while a tab is open. */
async function showOnPhone(title: string, options: NotificationOptions) {
  const registration = await navigator.serviceWorker.register(workerPath);
  if (!registration.active) {
    const worker = registration.installing ?? registration.waiting;
    if (worker) await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (worker.state !== 'activated' && worker.state !== 'redundant') return;
        worker.removeEventListener('statechange', check);
        if (worker.state === 'activated') resolve();
        else reject(new Error('Notification worker unavailable'));
      };
      worker.addEventListener('statechange', check);
      check();
    });
  }
  await registration.showNotification(title, options);
}
const ASKED = 'nm.notice.asked';

export function permission(): Asked {
  return can() ? Notification.permission : 'unsupported';
}

/**
 * Asks Chrome once, after the colleague did something himself (his first sent wish, or the button in the settings).
 * Never on load. Returns what Chrome allows now.
 */
export async function ask(always = false): Promise<Asked> {
  if (!can()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    if (!always && localStorage.getItem(ASKED)) return 'default';
    localStorage.setItem(ASKED, '1');
  } catch {
    // private mode: asking again next time is fine
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** the tab is in front of him: sound and the line in the game, no Chrome notification */
const looking = () => !document.hidden && document.hasFocus();

export class Notices {
  /** the game's name as NoteTree knows it (the colleague reads this in Chrome's notification) */
  game = '';
  private seenKey: string;
  private lockName: string;
  private generation = 0;
  private worker?: ServiceWorkerContainer;

  constructor(
    key: string,
    private here: (n: News) => void,
    private open: (talk: string) => void,
  ) {
    this.seenKey = `nm.notice.${key}`;
    this.lockName = `nm-notice-${key}`;
  }

  tell(news: News[]) {
    if (!news.length || !prefs.get().notices) return;
    // a tab nobody looks at waits a moment: a tab in front gets it first
    const delay = looking() ? 0 : 2500;
    const generation = this.generation;
    window.setTimeout(() => {
      if (generation !== this.generation || !prefs.get().notices) return;
      // A hidden tab cannot show the in-game fallback. Leave the reply unclaimed
      // until a visible tab checks what is still unread.
      if (document.hidden && permission() !== 'granted') return;
      void this.tellOnce(news, generation);
    }, delay);
  }

  private clicked = (event: MessageEvent) => {
    const sender = event.source as ServiceWorker | null;
    if (sender?.scriptURL !== location.origin + workerPath || event.data?.type !== 'spiel-antwort') return;
    if (typeof event.data.talk === 'string') this.open(event.data.talk);
  };

  clearPending() {
    this.generation++;
    this.worker?.removeEventListener('message', this.clicked);
    this.worker = undefined;
  }

  /** Claim only after a successful delivery. If the phone refuses, catch up on return. */
  private async tellOnce(news: News[], generation: number) {
    const take = async () => {
      let told: string[] = [];
      try {
        const seen = JSON.parse(localStorage.getItem(this.seenKey) ?? '[]');
        if (Array.isArray(seen)) told = seen;
      } catch {
        // unreadable: start over
      }
      for (const n of news) {
        if (generation !== this.generation || !prefs.get().notices) return;
        if (!told.includes(n.key) && await this.show(n)) told.push(n.key);
      }
      try {
        localStorage.setItem(this.seenKey, JSON.stringify(told.slice(-80)));
      } catch {
        // full or blocked: the worst case is a second tab telling it too
      }
    };
    if (navigator.locks) await navigator.locks.request(this.lockName, take);
    else await take();
  }

  private async show(n: News) {
    if (!looking() && permission() === 'granted') {
      const title = this.game || 'AI chat';
      const options = {
        body: n.text.length > 180 ? `${n.text.slice(0, 179).trimEnd()}…` : n.text,
        tag: `${this.lockName}-${n.talk}`,
        renotify: true,
        icon: badgeIcon(0, troubled(n)),
        data: { talk: n.talk },
      };
      try {
        const note = new Notification(title, options);
        note.onclick = () => {
          window.focus();
          note.close();
          this.open(n.talk);
        };
        return true;
      } catch {
        try {
          this.worker = navigator.serviceWorker;
          this.worker.addEventListener('message', this.clicked);
          await showOnPhone(title, options);
          return true;
        } catch {
          unavailable = true;
        }
      }
    }
    if (document.hidden) return false;
    this.here(n);
    return true;
  }
}

/* ------------------------------------------------------------------ the tab: title and icon */

const COUNT = /^\(\d+\+?\) /;
let made: HTMLLinkElement | null = null;
let shown = -1;

/** the count in the tab title and a small mark on the tab icon; 0 gives the tab back as it was */
export function badge(count: number) {
  const n = Math.max(0, Math.min(count, 99));
  const base = document.title.replace(COUNT, '');
  const title = n ? `(${n}) ${base}` : base;
  if (document.title !== title) document.title = title;
  if (n === shown) return;
  shown = n;
  if (!n) {
    made?.remove();
    made = null;
    return;
  }
  if (!made) {
    made = document.createElement('link');
    made.rel = 'icon';
    made.type = 'image/png';
    document.head.append(made);
  }
  made.href = badgeIcon(n, false);
}

/** the colours of the mark: a game may give its own (the ready-made panel's `badge` option) */
export interface BadgeLook { fill: string; edge: string; alert: string; count: string }
let look: BadgeLook = { fill: '#140a0f', edge: '#e8c068', alert: '#ff4a4a', count: '#d61f2c' };
export function setBadgeLook(next: Partial<BadgeLook>) {
  look = { ...look, ...next };
}

/** an ink diamond, gold when all is well, red for a problem; with a number when there is one */
function badgeIcon(n: number, problem: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.translate(32, 32);
  g.rotate(Math.PI / 4);
  g.fillStyle = look.fill;
  g.fillRect(-21, -21, 42, 42);
  g.lineWidth = 4;
  g.strokeStyle = problem ? look.alert : look.edge;
  g.strokeRect(-21, -21, 42, 42);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (n) {
    g.fillStyle = look.count;
    g.beginPath();
    g.arc(44, 20, 18, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `700 ${n > 9 ? 20 : 26}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 44, 21);
  }
  return c.toDataURL('image/png');
}
