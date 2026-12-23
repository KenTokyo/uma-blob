// Where the wish stands, kept in view above the talk: state, Stop, the lead's estimate and his plan.
import type { Status, Step } from '../hub.ts';
import type { Talks } from '../talks/store.ts';
import { h, order, type Play } from './ui.ts';
import type { Words } from './words.ts';

export class NowBox {
  readonly el = h('div', { class: 'sk-nowslot', hidden: true });
  private sig = '';
  private shownLage = '';
  private all = false;
  private asking = false;
  private askTimer = 0;
  private stopping = false;
  private failed = false;
  private id: string | null = null;

  constructor(private d: { talks: Talks; w: Words; play: Play; redraw(): void; done(el: HTMLElement): void }) {}

  /** Esc: first the question goes, then the chat */
  cancel() {
    if (!this.asking) return false;
    this.asking = false;
    this.d.redraw();
    return true;
  }

  update(id: string | null, status: Status | null) {
    if (id !== this.id) {
      this.id = id;
      // never equal to a real one: leaving a talk for the list must clear its box, not keep it standing
      this.sig = '\u0000';
      this.shownLage = '';
      this.all = this.asking = this.failed = false;
    }
    const trouble = id === null ? '' : this.d.talks.trouble;
    const over = !!status?.dauer && Date.now() - new Date(status.dauer.seit).getTime() > status.dauer.minuten * 60_000 * 1.25;
    const sig = id === null ? '' : JSON.stringify([trouble, status, this.all, this.asking, this.stopping, this.failed, over]);
    if (sig === this.sig) return;
    this.sig = sig;
    const box = id === null ? null : this.build(id, status, trouble, over);
    this.el.hidden = !box;
    this.el.replaceChildren(...(box ? [box] : []));
    const lage = trouble ? 'offline' : (status?.lage ?? '');
    // it moves when the state changes, not on every new line of the plan
    if (box && lage !== this.shownLage) {
      box.classList.add('arrive');
      if (lage === 'fertig' && this.shownLage === 'arbeitet') this.d.done(box);
    }
    this.shownLage = lage;
  }

  private build(id: string, status: Status | null, trouble: string, over: boolean): HTMLElement | null {
    const { w } = this.d;
    if (trouble)
      return h('div', { class: 'sk-now offline', role: 'status' }, h('i', { class: 'sk-dot' }), h('div', { class: 'sk-now-main' }, h('b', {}, w.trouble(trouble)), h('p', {}, w.offlineKept)));
    if (!status) return null;
    const all = status.schritte ?? [];
    const stopped = all.some((s) => s.stand === 'weg');
    // a stopped plan belongs to the stopped wish: once a new one waits, only the new one shows
    const steps = stopped && ['wartet', 'freigabe', 'rechner-aus'].includes(status.lage) ? [] : all;
    const guess = status.dauer;
    const done = status.fertig ?? [];
    return h('div', { class: `sk-now ${status.lage}`, role: 'status' },
      h('i', { class: 'sk-dot' }),
      h('div', { class: 'sk-now-main' },
        h('div', { class: 'sk-now-head' }, h('b', {}, status.lage === 'ruhig' && stopped ? w.stopped : (w.state[status.lage] ?? status.titel)), this.stop(id, status.anhalten ?? null)),
        status.jetzt ? h('p', {}, status.jetzt) : null,
        guess ? h('p', { class: 'sk-guess' }, h('span', {}, w.estimate(guess.minuten)), h('small', {}, w.estimateNote(new Date(guess.seit), over))) : null,
        steps.length > 0 ? this.plan(steps) : null,
        steps.length === 0 && done.length > 0
          ? h('ul', { class: 'sk-done' }, ...done.slice(0, 3).map((d, i) => h('li', { style: order(i) }, d)), done.length > 3 ? h('li', { class: 'more' }, w.more(done.length - 3)) : null)
          : null));
  }

  private plan(steps: Step[]) {
    const { w, play } = this.d;
    const done = steps.filter((s) => s.stand === 'fertig').length;
    const now = steps.findIndex((s) => s.stand === 'laeuft');
    const stopped = steps.some((s) => s.stand === 'weg');
    // a long plan shows only what matters now (the running step and the next one); all of it on request
    const long = steps.length > 3;
    let from = 0;
    let to = steps.length;
    if (long && !this.all) {
      const open = steps.findIndex((s) => s.stand !== 'fertig');
      const at = now >= 0 ? now : open >= 0 ? open : steps.length - 1;
      from = Math.max(0, Math.min(at, steps.length - 2));
      to = from + 2;
    }
    return h('div', { class: `sk-plan ${long ? (this.all ? 'all' : 'short') : ''}` },
      h('div', { class: 'sk-plan-top' },
        h('small', { class: 'sk-label' }, w.stepsHead(done, steps.length, now, stopped)),
        long ? h('button', { type: 'button', class: 'sk-link', 'aria-expanded': String(this.all), onclick: () => (play('click'), (this.all = !this.all), this.d.redraw()) },
          this.all ? w.stepsLess : w.stepsAll(steps.length)) : null),
      h('div', { class: 'sk-track', style: `--k:${(done / steps.length).toFixed(3)}` }, h('i', {})),
      h('ol', {}, ...steps.slice(from, to).map((s, i) => h('li', { class: s.stand, style: order(i), 'aria-label': `${s.titel}: ${w.step[s.stand]}` }, h('i', {}), h('span', {}, s.titel)))));
  }

  /** one button stops the lead and every builder; a second press confirms, the question falls back by itself */
  private stop(id: string, state: Status['anhalten']) {
    const { w, play, talks, redraw } = this.d;
    if (state === 'laeuft' || this.stopping) return h('span', { class: 'sk-stop busy', role: 'status' }, w.stopping);
    if (!state) return null;
    if (this.asking)
      return h('span', { class: 'sk-stop ask' },
        h('button', { type: 'button', class: 'sk-stop-yes', onclick: async () => {
          play('off');
          this.asking = false;
          this.stopping = true;
          this.failed = false;
          redraw();
          try { await talks.stop(id); } catch { this.failed = true; play('error'); } finally { this.stopping = false; redraw(); }
        } }, w.stopAll),
        h('button', { type: 'button', class: 'sk-stop-no', onclick: () => (play('click'), (this.asking = false), redraw()) }, w.keepGoing));
    return h('span', { class: 'sk-stop' },
      h('button', { type: 'button', title: w.stopTitle, onclick: () => {
        play('click');
        this.asking = true;
        window.clearTimeout(this.askTimer);
        this.askTimer = window.setTimeout(() => ((this.asking = false), redraw()), 6000);
        redraw();
      } }, h('i', {}), w.stop),
      this.failed ? h('small', { role: 'alert' }, w.stopFailed) : null);
  }
}
