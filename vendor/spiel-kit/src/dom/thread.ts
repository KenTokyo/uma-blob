// One conversation: everything said, readable from the start. Lines are kept and only changed where something
// changed, so a quiet poll never makes the talk jump or fly in again. Everything from the server is plain text.
import type { Hub, Message } from '../hub.ts';
import type { Talks, Unsent } from '../talks/store.ts';
import { h, lazyPicture, order, type Play } from './ui.ts';
import type { Words } from './words.ts';

export interface ThreadDeps {
  talks: Talks;
  hub: Hub;
  w: Words;
  play: Play;
  /** the scrolling box the conversation lives in */
  body: HTMLElement;
  /** the little pill above the composer: something new below */
  below: HTMLElement;
  enlarge(url: string, from: HTMLElement): void;
}

interface Line { el: HTMLLIElement; sig: string }

export class ThreadView {
  readonly el: HTMLElement;
  private older: HTMLButtonElement;
  private empty: HTMLElement;
  private list: HTMLOListElement;
  private lines = new Map<string, Line>();
  /** what was already there when it opened does not fly in */
  private seen: Set<string> | null = null;
  private openedCursor: string;
  private newFrom = '';
  private mark = h('li', { class: 'sk-newmark' });
  private atEnd = true;
  private placed = false;
  /** distance from the end while earlier messages are added above */
  private anchor: number | null = null;
  private lastId = '';
  private firstId = '';
  private watch: ResizeObserver;
  private onScroll = () => this.scrolled();
  private reading = false;

  constructor(readonly id: string, private d: ThreadDeps) {
    const { w } = d;
    this.older = h('button', { type: 'button', class: 'sk-older sk-link', hidden: true, onclick: () => void this.fromStart() }, w.fromStart);
    this.empty = h('p', { class: 'sk-note', hidden: true }, w.sayHere);
    this.list = h('ol', { class: 'sk-msgs' });
    this.el = h('div', { class: 'sk-thread' }, this.older, this.empty, this.list);
    this.mark.textContent = w.newMark;
    this.openedCursor = d.talks.thread(id).cursor;
    // stay on the newest line while sizes change around it: pictures arriving, the note growing, a banner
    this.watch = new ResizeObserver(() => this.atEnd && this.stick());
    this.watch.observe(d.body);
    this.watch.observe(this.list);
    d.body.addEventListener('scroll', this.onScroll, { passive: true });
    d.below.onclick = () => (d.play('click'), this.toEnd());
  }

  destroy() {
    this.watch.disconnect();
    this.d.body.removeEventListener('scroll', this.onScroll);
    this.d.below.hidden = true;
  }

  private stick() {
    const b = this.d.body;
    b.scrollTop = b.scrollHeight;
  }

  toEnd() {
    this.atEnd = true;
    this.stick();
    // lines far above are only measured once they are near
    requestAnimationFrame(() => this.atEnd && this.stick());
    this.d.below.hidden = true;
  }

  private scrolled() {
    const b = this.d.body;
    this.atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 60;
    if (this.atEnd) this.d.below.hidden = true;
    if (b.scrollTop < 160 && this.placed) this.earlier();
  }

  private earlier() {
    const t = this.d.talks.thread(this.id);
    if (!t.older || this.anchor !== null || this.reading) return;
    this.anchor = this.d.body.scrollHeight - this.d.body.scrollTop;
    this.d.talks.readOlder(this.id).catch(() => (this.anchor = null));
  }

  private async fromStart() {
    this.d.play('click');
    this.reading = true;
    try {
      for (let i = 0; i < 60 && (await this.d.talks.readOlder(this.id)); i++);
    } catch {
      // the line is gone: show what is here
    }
    this.reading = false;
    this.update();
    this.atEnd = false;
    requestAnimationFrame(() => (this.d.body.scrollTop = 0));
  }

  update() {
    const { talks, w, play } = this.d;
    const t = talks.thread(this.id);
    const unsent = talks.outbox.filter((m) => m.talk === this.id && !t.messages.some((x) => x.id === m.id));
    if (!this.seen && (t.loaded || t.messages.length)) this.seen = new Set(t.messages.map((m) => m.id));
    // the line before the unread ones: placed once NoteTree has answered since opening
    let jumpToMark = false;
    if (!this.newFrom && talks.fresh > 0 && t.loaded && t.cursor !== this.openedCursor) {
      const leads = t.messages.filter((m) => !m.mine);
      this.newFrom = leads[leads.length - talks.fresh]?.id ?? '';
      jumpToMark = !!this.newFrom;
    }
    // once you have written below it, that line has done its work
    const since = t.messages.findIndex((m) => m.id === this.newFrom);
    const answered = unsent.length > 0 || (since >= 0 && t.messages.slice(since).some((m) => m.mine));

    const want: HTMLElement[] = [];
    const keep = new Set<string>();
    for (const m of t.messages) {
      if (m.id === this.newFrom && !answered) want.push(this.mark);
      want.push(this.line(m.id, m));
      keep.add(m.id);
    }
    for (const m of unsent) {
      want.push(this.waiting(m));
      keep.add(m.id);
    }
    for (const [id, line] of this.lines)
      if (!keep.has(id)) (line.el.remove(), this.lines.delete(id));
    if (!want.includes(this.mark)) this.mark.remove();
    want.forEach((node, i) => {
      if (this.list.children[i] !== node) this.list.insertBefore(node, this.list.children[i] ?? null);
    });

    this.empty.hidden = want.length > 0 || !t.loaded && !!talks.list.some((x) => x.id === this.id);
    this.older.hidden = !t.older;
    if (this.older.hidden === false) this.older.disabled = this.reading;

    const first = t.messages[0]?.id ?? '';
    const last = unsent.at(-1)?.id ?? t.messages.at(-1)?.id ?? '';
    const body = this.d.body;
    if (this.anchor !== null && first !== this.firstId) {
      body.scrollTop = body.scrollHeight - this.anchor;
      this.anchor = null;
    } else if (last !== this.lastId) {
      if (!this.placed || this.atEnd || unsent.length || t.messages.at(-1)?.mine) this.toEnd();
      else (this.d.below.hidden = false), play('reply');
    }
    this.firstId = first;
    this.lastId = last;
    if (last) this.placed = true;
    // open at the first unread answer, not past it
    if (jumpToMark && this.mark.isConnected) {
      this.atEnd = false;
      body.scrollTop = this.mark.offsetTop - 6;
      this.atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
      if (!this.atEnd) this.d.below.hidden = false;
    }
  }

  private line(id: string, m: Message): HTMLLIElement {
    const { w } = this.d;
    const sig = `${m.delivery}|${m.reason}|${w.ago(m.at)}|${m.text.length}`;
    let line = this.lines.get(id);
    if (line && line.sig !== 'unsent') {
      if (line.sig !== sig) {
        line.sig = sig;
        line.el.querySelector('.sk-meta')!.replaceWith(this.meta(m));
        line.el.querySelector('p')!.textContent = m.text;
      }
      return line.el;
    }
    const kind = !m.mine && m.kind ? m.kind : null;
    // his own note that just left the outbox is not new to him
    const fresh = !line && !!this.seen && !this.seen.has(id);
    const el = h('li', { class: `sk-msg ${m.mine ? 'mine' : 'lead'} ${kind ?? ''} ${fresh ? 'new' : ''}` },
      !m.mine && h('small', { class: 'sk-kind' }, kind ? w.kind[kind] : w.lead),
      h('p', {}, m.text),
      m.pictures.length > 0 && this.pictures(m.pictures.map((p) => ({ id: p.id, width: p.width, height: p.height }))),
      this.meta(m));
    line?.el.replaceWith(el);
    this.lines.set(id, { el, sig });
    this.seen?.add(id);
    return el;
  }

  private meta(m: Message) {
    const { w } = this.d;
    return h('small', { class: 'sk-meta' }, w.ago(m.at), m.mine && m.delivery ? h('span', { class: `sk-delivery ${m.delivery}` }, `· ${w.delivery[m.delivery]}`) : null, m.reason ? ` · ${m.reason}` : '');
  }

  private waiting(m: Unsent): HTMLLIElement {
    const { w, talks, play } = this.d;
    const state = talks.trouble ? w.notSent : w.sending;
    let line = this.lines.get(m.id);
    if (!line) {
      const el = h('li', { class: 'sk-msg mine waiting new' },
        h('p', {}, m.text),
        m.images.length > 0 && this.pictures(m.images.map((p) => ({ src: p.dataUrl, width: p.width, height: p.height }))),
        h('small', { class: 'sk-meta' }, h('span', {}, state), h('button', { type: 'button', class: 'sk-link', hidden: !talks.trouble, onclick: () => (play('click'), talks.poke()) }, w.tryNow)));
      line = { el, sig: 'unsent' };
      this.lines.set(m.id, line);
      this.seen?.add(m.id);
    } else {
      line.el.querySelector('.sk-meta span')!.textContent = state;
      (line.el.querySelector('.sk-meta button') as HTMLButtonElement).hidden = !talks.trouble;
    }
    return line.el;
  }

  private pictures(list: { id?: string; src?: string; width: number; height: number }[]) {
    const { hub, w, enlarge } = this.d;
    return h('div', { class: `sk-pics ${list.length > 1 ? 'many' : ''}` }, ...list.map((p, i) => {
      const img = h('img', { class: 'sk-pic', alt: '', width: p.width, height: p.height, style: order(i) });
      if (p.src) img.src = p.src;
      else lazyPicture(hub, p.id!, img);
      return h('button', { type: 'button', class: 'sk-picbtn', 'aria-label': w.enlarge, onclick: (e: Event) => img.src && enlarge(img.src, e.currentTarget as HTMLElement) }, img);
    }));
  }
}
