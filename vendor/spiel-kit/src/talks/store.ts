import { gameStore } from '../storage';
// Everything the colleague's chat knows: the conversations, their messages, one draft per conversation and
// the notes still on their way. It is kept in the browser, so switching is instant and it all survives a
// reload or a dead line. Polls only while it matters: 4 s / 15 s with the chat open; without it 20 s, in a tab
// nobody looks at 30 s, and only while something runs (a wish on its way or being built, a new version being made).
// Nothing runs: nothing is asked until the colleague comes back or writes.
// A server without conversations yet (`plain`) is shown as one single conversation.
import { HubError, type Hub, type Message, type Outgoing, type WishChoice, type Status, type Talk, type TestPage } from '../hub';
import type { Moment } from '../moment.ts';
import type { News } from '../notice.ts';
import { Drawer } from './drawer';

export interface Unsent extends Outgoing { talk: string; at: string }
export interface DraftPicture { blob: Blob; width: number; height: number }
export interface Draft {
  text: string;
  pictures: DraftPicture[];
  moment: Moment | null;
  /** send where I am with this one? null: as the settings say */
  along: boolean | null;
  at: string;
}
export interface Thread { messages: Message[]; status: Status | null; cursor: string; older: string | null; loaded: boolean }

/** one line of the list: what NoteTree knows, plus what is only here yet */
export interface Row {
  id: string;
  title: string;
  picture: { id?: string; src?: string } | null;
  lage: Talk['lage'] | null;
  preview: string;
  mine: boolean;
  at: string;
  unread: number;
  steps?: { done: number; total: number };
  draft: boolean;
  /** a note of this conversation has not reached NoteTree yet */
  waiting: boolean;
}

type KeptMoment = Omit<Moment, 'at' | 'image'> & { at: string; image: Blob };
type KeptDraft = Omit<Draft, 'moment'> & { moment: KeptMoment | null };
interface Kept { list: Talk[]; more: string | null; threads: [string, Thread][]; outbox: Unsent[]; unread: number; name: string; last: string }

/** a lead at work, a wish on its way to him or waiting for the owner's machine: something can still arrive */
const RUNNING: readonly Talk['lage'][] = ['arbeitet', 'wartet', 'freigabe', 'rechner-aus'];
const AWAY_MS = 30_000;

const words = (t: string) => {
  const plain = t.replace(/\s+/g, ' ').trim();
  return plain.length > 80 ? `${plain.slice(0, 79).trimEnd()}…` : plain;
};

export class Talks {
  /** the conversation in front; null: the list */
  open: string | null = null;
  /** the one used last */
  private last = '';
  list: Talk[] = [];
  more: string | null = null;
  private threads = new Map<string, Thread>();
  private drafts = new Map<string, Draft>();
  outbox: Unsent[] = [];
  unread = 0;
  trouble = '';
  name: string;
  plain = false;
  /** the list has arrived from NoteTree at least once since the page loaded */
  listed = false;
  /** goes up when an answer arrives */
  replies = 0;
  /** unread answers in the conversation just opened */
  fresh = 0;
  /** the game's name as NoteTree knows it */
  game = '';
  /** a new version for the test page is being made */
  building = false;
  /** where the finished wishes are playable, if NoteTree has a test page for this game */
  test: TestPage | null = null;
  onRejected?: (m: Unsent, why: string) => void;
  /** new lines from the lead the colleague is not reading right now */
  onNews?: (news: News[]) => void;

  private drawer: Drawer;
  private version = 0;
  private listeners = new Set<() => void>();
  private watching = false;
  private catchUp = true;
  private active = false;
  private running = false;
  private again = false;
  private timer = 0;
  private saving = 0;
  private saveNo = 0;
  private listAt = 0;
  private pause = '';
  private older = new Set<string>();
  private ready: Promise<void> | null = null;

  constructor(private hub: Hub) {
    this.drawer = new Drawer(`nt-talks-${hub.game}`);
    this.name = hub.name;
    window.addEventListener('online', () => this.poke());
    window.addEventListener('pagehide', () => void this.save());
    // a tab nobody sees asks only while something runs; coming back asks at once
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.catchUp = true;
        return this.poke();
      }
      window.clearTimeout(this.timer);
      if (this.active && !this.running && this.busy()) this.timer = window.setTimeout(() => void this.round(), AWAY_MS);
    });
  }

  /** resolves once what is kept in the browser is there */
  loaded() {
    return this.ready ?? Promise.resolve();
  }

  /* ---------------------------------------------------------------- for React */

  subscribe = (fn: () => void) => (this.listeners.add(fn), () => void this.listeners.delete(fn));
  snapshot = () => this.version;
  private changed(keep = true) {
    this.version++;
    for (const fn of this.listeners) fn();
    if (keep && !this.saving) this.saving = window.setTimeout(() => void this.save(), 250);
  }

  /* ---------------------------------------------------------------- kept in the browser */

  selection: WishChoice = { choice: null, advanced: false };
  private pickKey = '';
  private picked = false;

  choose(selection: WishChoice) {
    this.selection = selection;
    this.picked = true;
    if (this.pickKey) {
      try { gameStore.setItem(this.pickKey, JSON.stringify(selection)); } catch { /* private tab */ }
    }
    this.changed(false);
  }

  private restore(pick?: WishChoice) {
    if (!pick || this.picked || ![null, 'opus', 'astra'].includes(pick.choice)) return;
    this.selection = { choice: pick.choice, advanced: pick.advanced === true };
    this.picked = true;
  }

  private async load() {
    const owner = await this.hub.owner();
    if (!this.active) return;
    this.pickKey = `nt.wahl.${this.hub.game}.${owner}`;
    try { this.restore(JSON.parse(gameStore.getItem(this.pickKey) ?? 'null')); } catch { /* unreadable */ }
    if ((await this.drawer.get<string>('owner')) !== owner) {
      await this.drawer.clear();
      await this.drawer.set('owner', owner);
    }
    const k = await this.drawer.get<Kept>('talks');
    if (k) {
      this.list = k.list;
      this.more = k.more;
      this.threads = new Map(k.threads);
      this.outbox = [...k.outbox, ...this.outbox.filter((m) => !k.outbox.some((x) => x.id === m.id))];
      this.unread = k.unread;
      this.name ||= k.name;
      this.last ||= k.last;
    }
    for (const [id, d] of (await this.drawer.get<[string, KeptDraft][]>('drafts')) ?? [])
      if (!this.drafts.has(id)) this.drafts.set(id, { ...d, moment: d.moment && { ...d.moment, at: new Date(d.moment.at), image: Promise.resolve(d.moment.image) } });
    // notes the panel kept before conversations existed
    const old = `nt.outbox.${this.hub.game}`;
    try {
      for (const m of JSON.parse(gameStore.getItem(old) ?? '[]') as Unsent[]) if (!this.outbox.some((x) => x.id === m.id)) this.outbox.push({ ...m, talk: m.talk ?? '' });
    } catch {
      // nothing readable there
    }
    gameStore.removeItem(old);
    this.changed(false);
  }

  async save() {
    window.clearTimeout(this.saving);
    this.saving = 0;
    if (!this.active) return;
    const newest = [...this.threads].sort((a, b) => (b[1].messages.at(-1)?.at ?? '').localeCompare(a[1].messages.at(-1)?.at ?? '')).slice(0, 25);
    const kept: Kept = {
      list: this.list.slice(0, 90), more: this.list.length > 90 ? null : this.more, outbox: this.outbox, unread: this.unread, name: this.name, last: this.last,
      // only the newest part of a very long one: the rest comes again on scrolling up
      threads: newest.map(([id, t]) => [id, t.messages.length > 200 ? { ...t, messages: t.messages.slice(-200), cursor: '', loaded: false } : t]),
    };
    // written before anything is waited for: a note on its way survives a reload at any moment
    const written = this.drawer.set('talks', kept);
    const no = ++this.saveNo;
    const drafts: [string, KeptDraft][] = await Promise.all(
      [...this.drafts].map(async ([id, d]): Promise<[string, KeptDraft]> => {
        const m = d.moment;
        const image = m && (await m.image.catch(() => null));
        return [id, { ...d, moment: m && image ? { ...m, at: m.at.toISOString(), image } : null }];
      }),
    );
    await written;
    // a later save may have overtaken this one while the pictures developed
    if (no === this.saveNo && this.active) await this.drawer.set('drafts', drafts);
  }

  /** signed in: show what is kept, then ask NoteTree */
  start() {
    if (this.active) return;
    this.active = true;
    this.ready = this.load();
    void this.ready.then(() => this.poke());
  }

  /** signed out: nothing of this account stays in the browser */
  forget() {
    this.active = false;
    this.pickKey = '';
    this.picked = false;
    this.selection = { choice: null, advanced: false };
    window.clearTimeout(this.timer);
    window.clearTimeout(this.saving);
    this.saving = 0;
    this.list = [];
    this.threads.clear();
    this.drafts.clear();
    this.outbox = [];
    this.open = null;
    this.last = this.name = this.trouble = this.pause = '';
    this.more = null;
    this.unread = 0;
    this.listed = this.plain = false;
    this.catchUp = true;
    void this.drawer.clear();
    this.changed(false);
  }

  watch(on: boolean) {
    if (on === this.watching) return;
    this.watching = on;
    if (on) this.poke();
  }

  /* ---------------------------------------------------------------- reading the state */

  thread(id: string): Thread {
    return this.threads.get(id) ?? { messages: [], status: null, cursor: '', older: null, loaded: false };
  }

  title(id: string) {
    return this.list.find((t) => t.id === id)?.title || words(this.thread(id).messages.find((m) => m.mine)?.text ?? this.outbox.find((m) => m.talk === id)?.text ?? '');
  }

  /** is this a conversation NoteTree or this browser already has something of? */
  known(id: string) {
    return this.list.some((t) => t.id === id) || this.thread(id).messages.length > 0 || this.outbox.some((m) => m.talk === id) || this.drafts.has(id);
  }

  rows(): Row[] {
    const rows = new Map<string, Row>(
      this.list.map((t) => [t.id, { id: t.id, title: t.title, picture: t.picture && { id: t.picture.id }, lage: t.lage, preview: t.preview, mine: t.mine, at: t.at, unread: t.unread, steps: t.steps, draft: false, waiting: false }]),
    );
    for (const m of this.outbox) {
      const r = rows.get(m.talk) ?? { id: m.talk, title: words(m.text), picture: m.images[0] ? { src: m.images[0].dataUrl } : null, lage: null, preview: '', mine: true, at: m.at, unread: 0, draft: false, waiting: true };
      rows.set(m.talk, { ...r, preview: words(m.text), mine: true, waiting: true, at: m.at > r.at ? m.at : r.at });
    }
    for (const [id, d] of this.drafts) {
      const r = rows.get(id);
      if (r) rows.set(id, { ...r, draft: true, preview: words(d.text) || 'picture' });
      else rows.set(id, { id, title: words(d.text) || 'New talk', picture: null, lage: null, preview: words(d.text) || 'picture', mine: true, at: d.at, unread: 0, draft: true, waiting: false });
    }
    return [...rows.values()].sort((a, b) => b.at.localeCompare(a.at));
  }

  /** where F2 lands: an unread answer, else where you were, else the newest, else a new one */
  pick() {
    if (this.plain) return '';
    return this.list.find((t) => t.unread > 0)?.id ?? (this.last && this.known(this.last) ? this.last : (this.rows()[0]?.id ?? this.last) || crypto.randomUUID());
  }

  /* ---------------------------------------------------------------- moving around and drafts */

  show(id: string | null) {
    // one single conversation: there is no list to go back to
    if (this.plain) id = '';
    if (id === this.open) return;
    this.open = id;
    this.fresh = 0;
    if (id !== null) {
      this.last = id;
      this.fresh = this.list.find((t) => t.id === id)?.unread ?? 0;
    }
    this.changed();
    this.poke();
  }

  draft(id: string) {
    return this.drafts.get(id);
  }

  keepDraft(id: string, d: Omit<Draft, 'at'> | null) {
    const had = this.drafts.get(id);
    if (!d || (!d.text.trim() && !d.pictures.length && (!d.moment || d.moment.auto))) {
      if (had) (this.drafts.delete(id), this.changed());
      return;
    }
    const same = had && had.text === d.text && had.moment === d.moment && had.along === d.along && had.pictures.length === d.pictures.length && had.pictures.every((p, i) => p.blob === d.pictures[i].blob);
    if (same) return;
    this.drafts.set(id, { ...d, at: new Date().toISOString() });
    this.changed();
  }

  /* ---------------------------------------------------------------- sending */

  // The list carries the decision for this signed-in account. Never queue while that decision is pending.
  get sendNotice(): string {
    if (!this.listed && !this.plain && (this.hub.game === 'alienblob' || this.hub.game === 'nachtglut-japan'))
      return 'F2 ist gerade nicht verfügbar. Es wurde nichts eingereicht. Du kannst deinen Entwurf kopieren.';
    return this.pause;
  }

  post(m: Unsent) {
    // Older panel integrations already catch errors here and leave the sheet intact.
    if (this.sendNotice) throw new HubError('invalid', this.sendNotice);
    this.outbox = [...this.outbox, { ...m, place: { ...m.place, f2: { ...this.selection } } }];
    this.drafts.delete(m.talk);
    this.changed();
    void this.save();
    this.poke();
  }

  private async flush() {
    while (this.outbox.length && this.active) {
      const m = this.outbox[0];
      try {
        const r = await this.hub.send(this.plain ? { ...m, talk: undefined } : m);
        const id = this.plain ? '' : r.talk;
        const t = this.thread(id);
        this.threads.set(id, { ...t, messages: merged(t.messages, [r.message]), status: r.status ?? t.status });
        // it moves to the top of the list at once
        const entry = this.list.find((x) => x.id === id);
        if (!this.plain && id) {
          const next: Talk = { ...(entry ?? { id, title: words(m.text), picture: r.message.pictures[0] ?? null, unread: 0 }), lage: r.status?.lage ?? entry?.lage ?? 'wartet', preview: words(m.text), mine: true, at: r.message.at };
          this.list = [next, ...this.list.filter((x) => x.id !== id)];
        }
      } catch (e) {
        if (!(e instanceof HubError && e.kind === 'invalid')) throw e;
        this.onRejected?.(m, e.message);
      }
      this.outbox = this.outbox.filter((x) => x.id !== m.id);
      this.changed();
    }
  }

  /* ---------------------------------------------------------------- asking NoteTree */

  poke() {
    if (!this.active) return;
    if (this.running) this.again = true;
    else void this.round();
  }

  private async round() {
    this.running = true;
    window.clearTimeout(this.timer);
    let wait: number;
    const was = this.mark();
    const away = document.hidden;
    try {
      await this.ready;
      await this.flush();
      // nobody looks and nothing runs: nothing to ask
      if (away && this.listed && !this.busy()) {
        this.running = false;
        return;
      }
      const front = this.watching && !away ? this.open : null;
      // the list first: it also tells whether this server knows conversations at all
      const first = !this.plain && !this.listed;
      if (first) await this.readList();
      if (this.plain) await this.readThread('');
      else {
        const total = front !== null ? await this.readThread(front) : null;
        const unreadShown = this.list.reduce((n, t) => n + t.unread, 0);
        if ((!first && front === null) || Date.now() - this.listAt > 14_000 || (total ?? 0) > unreadShown) await this.readList();
      }
      this.trouble = '';
      const busy = front !== null ? this.thread(front).status?.lage === 'arbeitet' : this.list.some((t) => t.lage === 'arbeitet');
      // 0: nothing runs, no timer
      wait = away ? (this.busy() ? AWAY_MS : 0) : this.watching ? (busy ? 4000 : 15_000) : this.busy() ? 20_000 : 0;
    } catch (e) {
      const err = e as HubError;
      if (err.kind === 'missing' && !this.plain) {
        // no conversations on this server yet: one single one
        this.plain = true;
        this.open = '';
        this.again = true;
        wait = 1000;
      } else {
        this.trouble = err.message;
        wait = this.watching || this.busy() || !this.listed ? Math.max(err.retryMs ?? 0, this.watching ? 8000 : 60_000) : 0;
      }
    }
    this.running = false;
    if (!this.active) return;
    // only a real change redraws and is written down: in a fight the quiet poll costs next to nothing
    if (this.mark() !== was) this.changed();
    if (this.again) {
      this.again = false;
      void this.round();
    } else if (wait) this.timer = window.setTimeout(() => void this.round(), wait);
  }

  /** something can still arrive without the colleague doing anything */
  busy() {
    return this.outbox.length > 0 || this.building || this.list.some((t) => RUNNING.includes(t.lage));
  }

  private mark() {
    const t = this.open === null ? null : this.thread(this.open);
    return JSON.stringify([
      this.selection, this.trouble, this.unread, this.plain, this.listed, this.more, this.name, this.replies, this.fresh, this.outbox.length,
      this.list.map((x) => `${x.id} ${x.at} ${x.unread} ${x.lage} ${x.title}`),
      t && [this.open, t.cursor, t.messages.length, t.status, t.loaded, t.older],
    ]);
  }

  private async readList() {
    const r = await this.hub.talks();
    if (!this.active) return;
    if (this.listed && r.unread > this.unread) this.replies++;
    // new from the lead since the last look, in a conversation he is not reading right now
    const reading = this.watching && !document.hidden ? this.open : null;
    // On return (also after moving to a new origin) tell the newest unread reply once.
    // Notices remembers the same key across reloads and tabs, even without a cached list.
    const news: News[] = [];
    for (const t of r.talks) {
      if (t.mine || t.id === reading || !t.unread) continue;
      const was = !this.catchUp && this.list.find((x) => x.id === t.id);
      if (was && (t.unread <= was.unread || t.at === was.at)) continue;
      news.push({ key: `${t.id}@${t.at}`, talk: t.id, title: t.title, text: t.preview, kind: t.kind, lage: t.lage });
      if (this.catchUp) break;
    }
    this.catchUp = false;
    this.pause = r.f2Pause ?? '';
    this.restore(r.selection);
    if (r.game) this.game = r.game;
    this.building = r.building;
    this.test = r.test;
    const ids = new Set(r.talks.map((t) => t.id));
    // pages already scrolled to stay below the fresh first page
    const end = r.talks.at(-1)?.at ?? '';
    const tail = r.more ? this.list.filter((t) => !ids.has(t.id) && t.at < end) : [];
    this.list = [...r.talks, ...tail];
    if (!tail.length) this.more = r.more;
    this.unread = r.unread;
    this.listed = true;
    this.listAt = Date.now();
    if (news.length) this.onNews?.(news);
  }

  /** returns the unread total NoteTree reports */
  private async readThread(id: string) {
    const was = this.thread(id);
    const h = await this.hub.history(id, was.cursor);
    if (!this.active) return null;
    const t = this.thread(id);
    const news = h.messages.filter((m) => !m.mine && !t.messages.some((x) => x.id === m.id));
    this.threads.set(id, { messages: merged(t.messages, h.messages), status: h.status ?? t.status, cursor: h.cursor, older: was.cursor ? t.older : h.older, loaded: true });
    if (news.length && was.cursor) this.replies++;
    if (h.name) this.name = h.name;
    if (h.unread !== null) this.unread = h.unread;
    if (h.talk) this.list = this.list.map((x) => (x.id === h.talk!.id ? h.talk! : x));
    if (id && this.watching && this.open === id) {
      const entry = this.list.find((x) => x.id === id);
      if ((entry?.unread ?? 0) > 0 || news.length) {
        if (!was.cursor) this.fresh ||= entry?.unread ?? 0;
        this.list = this.list.map((x) => (x.id === id ? { ...x, unread: 0 } : x));
        const total = await this.hub.read(id, h.cursor);
        if (this.active) this.unread = total;
        return total;
      }
    }
    return h.unread;
  }

  /** stop the running wish here: NoteTree answers with the new state; the message about it follows on the next read */
  async stop(id: string) {
    const status = await this.hub.stop(id);
    const t = this.thread(id);
    if (status) this.threads.set(id, { ...t, status });
    this.changed();
    this.poke();
  }

  /** the part before what is shown; true while there may be more */
  async readOlder(id: string): Promise<boolean> {
    const t = this.thread(id);
    if (!t.older || this.older.has(id)) return !!t.older;
    this.older.add(id);
    try {
      const h = await this.hub.history(id, '', t.older);
      const now = this.thread(id);
      this.threads.set(id, { ...now, messages: merged(h.messages, now.messages), older: h.older });
      this.changed();
      return !!h.older;
    } finally {
      this.older.delete(id);
    }
  }

  async readMoreTalks() {
    if (!this.more || this.older.has('list')) return;
    this.older.add('list');
    try {
      const r = await this.hub.talks(this.more);
      this.list = [...this.list, ...r.talks.filter((t) => !this.list.some((x) => x.id === t.id))];
      this.more = r.more;
      this.changed();
    } catch {
      // stays as it is; the next scroll tries again
    } finally {
      this.older.delete('list');
    }
  }
}

/** by id, newer wins, in reading order */
function merged(a: Message[], b: Message[]) {
  if (!b.length) return a;
  const all = new Map(a.map((m) => [m.id, m]));
  for (const m of b) all.set(m.id, m);
  return [...all.values()].sort((x, y) => x.at.localeCompare(y.at));
}
