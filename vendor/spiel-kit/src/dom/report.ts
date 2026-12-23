// "Problem with the chat?" – a report about NoteTree itself (a talk missing, nothing updates, the test page stays
// old) goes to NoteTree as a ticket. An AI there checks whether it is right and answers; his reports and their state
// stand below, so he never has to leave the game to find out. Not for wishes about the game: those go to the lead.
import { HubError, type Hub, type Report, type ReportStand } from '../hub.ts';
import type { GameHost } from '../host.ts';
import { takeMoment, type Moment } from '../moment.ts';
import { dataUrl, makePicture } from '../pictures.ts';
import { h, order, sign, SIGN, type Play } from './ui.ts';
import type { Words } from './words.ts';

/** the most a ticket takes (NoteTree, `TICKET_LIMITS.textMax`) */
const TEXT_MAX = 4000;
/** while the page is open, his reports are looked at again after this long */
const FRESH_MS = 30_000;

interface ReportWords {
  title: string;
  lead: string;
  write: string;
  picture: string;
  pictureLine: string;
  along: string;
  send: string;
  sending: string;
  sent: string;
  empty: string;
  tooLong: (over: number) => string;
  yours: string;
  none: string;
  notYet: string;
  entry: string;
  entryLine: string;
  listLink: string;
  answer: string;
  stand: Record<ReportStand, string>;
}

const DE: ReportWords = {
  title: 'Problem melden',
  lead: 'Fehlt ein Gespräch, kommt keine Antwort an oder bleibt die Testseite alt? Schreib kurz, was du siehst. Es geht als Ticket an NoteTree, eine KI prüft es und antwortet hier.',
  write: 'Was stimmt nicht? Seit wann?',
  picture: 'Spielbild mitschicken',
  pictureLine: 'So, wie das Spiel gerade steht.',
  along: 'Automatisch dabei: wie dein Chat gerade steht (Gespräche, Verbindung, Fassung). Nichts Privates.',
  send: 'An NoteTree melden',
  sending: 'Wird gemeldet…',
  sent: 'Gemeldet',
  empty: 'Schreib kurz, was nicht geht.',
  tooLong: (over) => `${over} Zeichen zu lang.`,
  yours: 'Deine Meldungen',
  none: 'Noch keine Meldungen.',
  notYet: 'NoteTree nimmt Meldungen aus dem Spiel noch nicht an. Versuch es später noch einmal.',
  entry: 'Problem mit dem Chat melden',
  entryLine: 'Geht direkt an NoteTree.',
  listLink: 'Problem mit dem Chat? Melden',
  answer: 'Antwort',
  stand: {
    received: 'Eingegangen', reviewing: 'Wird geprüft', planned: 'Geplant', in_progress: 'In Arbeit', testing: 'Wird getestet',
    released: 'Behoben', deferred: 'Später', declined: 'Abgelehnt', duplicate: 'Schon gemeldet',
  },
};

const EN: ReportWords = {
  title: 'Report a problem',
  lead: 'A talk missing, no answer arriving or the test page staying old? Say briefly what you see. It goes to NoteTree as a ticket; an AI checks it and answers here.',
  write: 'What is wrong? Since when?',
  picture: 'Send a game picture',
  pictureLine: 'The game as it stands right now.',
  along: 'Sent along by itself: how your chat stands (talks, connection, version). Nothing private.',
  send: 'Report to NoteTree',
  sending: 'Reporting…',
  sent: 'Reported',
  empty: 'Say briefly what does not work.',
  tooLong: (over) => `${over} characters too long.`,
  yours: 'Your reports',
  none: 'No reports yet.',
  notYet: 'NoteTree does not take reports from the game yet. Try again later.',
  entry: 'Report a problem with the chat',
  entryLine: 'Goes straight to NoteTree.',
  listLink: 'Problem with the chat? Report it',
  answer: 'Answer',
  stand: {
    received: 'Received', reviewing: 'Being checked', planned: 'Planned', in_progress: 'In progress', testing: 'Being tested',
    released: 'Fixed', deferred: 'Later', declined: 'Declined', duplicate: 'Already reported',
  },
};

export const reportWords = (w: Words): ReportWords => (w.locale.toLowerCase().startsWith('de') ? DE : EN);

/** the tone of a state chip: being worked on, fixed, or quiet */
const TONE: Record<ReportStand, string> = {
  received: '', reviewing: 'busy', planned: 'busy', in_progress: 'busy', testing: 'busy', released: 'good', deferred: '', declined: '', duplicate: '',
};

export interface ReportDeps {
  hub: Hub;
  host: GameHost;
  w: Words;
  play: Play;
  /** how the chat stands right now (talks, state, network): goes along with every report */
  panelState(): Record<string, unknown>;
  /** the talk that was open when he came here */
  talk(): string | null;
  /** lights and the stamp, from the button */
  sent(from: DOMRect): void;
}

export class ReportView {
  readonly el: HTMLElement;
  private rw: ReportWords;
  private field: HTMLTextAreaElement;
  private sendBtn: HTMLButtonElement;
  private status: HTMLElement;
  private pictureToggle: HTMLButtonElement;
  private thumb: HTMLImageElement;
  private list: HTMLElement;
  /** made once per report and kept for every retry */
  private id = crypto.randomUUID();
  private moment: Moment | null = null;
  private withPicture = true;
  private sending = false;
  private reports: Report[] | null = null;
  private missing = false;
  private loadedAt = 0;
  private loading = false;
  private shownList = '';
  /** the report just sent: its row lights up once */
  private fresh = 0;

  constructor(private d: ReportDeps) {
    const rw = (this.rw = reportWords(d.w));
    this.field = h('textarea', { class: 'sk-report-field', rows: 4, maxLength: TEXT_MAX + 200, placeholder: rw.write, 'aria-label': rw.write,
      oninput: () => this.say('') });
    this.field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.preventDefault(), void this.send());
    });
    this.thumb = h('img', { class: 'sk-report-thumb', alt: '', hidden: true });
    this.pictureToggle = h('button', { type: 'button', class: 'sk-toggle on', role: 'switch', 'aria-checked': 'true',
      onclick: () => this.togglePicture() },
    h('i', { class: 'sk-switch' }), h('span', {}, h('b', {}, rw.picture), h('small', {}, rw.pictureLine)), this.thumb);
    this.sendBtn = h('button', { type: 'button', class: 'sk-cta', onclick: () => void this.send() }, sign(SIGN.send), h('span', {}, rw.send));
    this.status = h('p', { class: 'sk-note', role: 'status', hidden: true });
    this.list = h('div', { class: 'sk-reports' });
    this.el = h('div', { class: 'sk-report' },
      h('p', { class: 'sk-lead', style: order(0) }, rw.lead),
      h('div', { class: 'sk-fieldbox sk-report-box', style: order(1) }, this.field),
      h('div', { style: order(2) }, this.pictureToggle),
      h('p', { class: 'sk-note', style: order(3) }, rw.along),
      h('div', { class: 'sk-report-send', style: order(4) }, this.sendBtn),
      this.status,
      h('div', { style: order(5) }, this.list));
    this.drawList();
  }

  /** the page has just come up: a fresh game picture and his reports */
  opened() {
    if (!this.moment) this.takePicture();
    this.refresh(true);
    window.setTimeout(() => this.field.focus({ preventScroll: true }), 60);
  }

  /** called while the page stands (every redraw of the panel); asks NoteTree again only now and then */
  refresh(now = false) {
    if (this.loading || this.missing || (!now && Date.now() - this.loadedAt < FRESH_MS)) return;
    this.loading = true;
    void this.d.hub.reports().then((list) => {
      this.reports = list;
      this.loadedAt = Date.now();
    }, (e) => {
      if (e instanceof HubError && e.kind === 'missing') this.missing = true;
      this.loadedAt = Date.now();
    }).finally(() => {
      this.loading = false;
      this.drawList();
    });
  }

  private takePicture() {
    try {
      const m = takeMoment(this.d.host);
      this.moment = m;
      void m.image.then((blob) => {
        if (this.moment !== m) return;
        if (this.thumb.src) URL.revokeObjectURL(this.thumb.src);
        this.thumb.src = URL.createObjectURL(blob);
        this.thumb.hidden = !this.withPicture;
      }, () => this.moment === m && (this.moment = null));
    } catch {
      this.moment = null;
    }
  }

  private togglePicture() {
    this.withPicture = !this.withPicture;
    this.d.play(this.withPicture ? 'on' : 'off');
    this.pictureToggle.classList.toggle('on', this.withPicture);
    this.pictureToggle.setAttribute('aria-checked', String(this.withPicture));
    this.thumb.hidden = !this.withPicture || !this.thumb.src;
  }

  private say(line: string, trouble = false, done = false) {
    this.status.textContent = line;
    this.status.hidden = !line;
    this.status.classList.toggle('trouble', trouble);
    this.status.classList.toggle('done', done);
  }

  private refuse(line: string) {
    this.d.play('error');
    this.say(line, true);
    this.field.focus();
  }

  async send() {
    if (this.sending) return;
    const text = this.field.value.trim();
    const { rw } = this;
    if (!text) return this.refuse(rw.empty);
    if (text.length > TEXT_MAX) return this.refuse(rw.tooLong(text.length - TEXT_MAX));
    this.sending = true;
    this.sendBtn.disabled = true;
    this.say(rw.sending);
    try {
      const m = this.withPicture ? this.moment : null;
      const picture = m ? await m.image.then(makePicture).catch(() => null) : null;
      const images = picture ? [{ dataUrl: await dataUrl(picture.blob), width: picture.width, height: picture.height }] : [];
      if (picture) URL.revokeObjectURL(picture.url);
      const here = m?.here ?? this.d.host.whereabouts();
      const talk = this.d.talk();
      const result = await this.d.hub.report({
        id: this.id, text, images,
        place: { stelle: here.where, fps: here.fps, bildschirm: `${window.innerWidth}x${window.innerHeight}`, version: this.d.host.version },
        panel: this.d.panelState(),
        ...(talk ? { talk } : {}),
      });
      const from = this.sendBtn.getBoundingClientRect();
      this.id = crypto.randomUUID();
      this.field.value = '';
      this.reports = result.reports.length ? result.reports : result.report ? [result.report, ...(this.reports ?? [])] : this.reports;
      this.loadedAt = Date.now();
      // the stamp and the lit row below say it; a second line would only repeat it
      this.fresh = result.report?.number ?? 0;
      this.say(result.report ? '' : rw.sent, false, true);
      this.d.play('send');
      this.d.sent(from);
      this.drawList();
    } catch (e) {
      const missing = e instanceof HubError && e.kind === 'missing';
      this.refuse(missing ? rw.notYet : this.d.w.trouble((e as Error).message));
    } finally {
      this.sending = false;
      this.sendBtn.disabled = false;
    }
  }

  private drawList() {
    const { rw } = this;
    const sig = JSON.stringify([this.reports, this.missing, this.fresh, Math.floor(Date.now() / 60_000)]);
    if (sig === this.shownList) return;
    this.shownList = sig;
    if (this.missing) return void this.list.replaceChildren();
    const head = h('small', { class: 'sk-label' }, rw.yours);
    if (!this.reports) return void this.list.replaceChildren(head, h('p', { class: 'sk-note' }, '…'));
    if (!this.reports.length) return void this.list.replaceChildren(head, h('p', { class: 'sk-note' }, rw.none));
    this.list.replaceChildren(head, h('ol', {}, ...this.reports.map((r) => h('li', { class: `sk-report-row ${r.number === this.fresh ? 'fresh' : ''}` },
      h('div', { class: 'sk-report-top' },
        h('b', {}, h('span', { class: 'sk-report-no' }, `#${r.number}`), ' ', r.title),
        h('em', { class: `sk-state ${TONE[r.stand] ?? ''}` }, rw.stand[r.stand] ?? r.stand)),
      r.answer ? h('p', { class: 'sk-report-answer' }, h('span', { class: 'sk-label' }, `${rw.answer} · ${this.d.w.ago(r.answerAt ?? r.at)}`), r.answer)
        : h('small', { class: 'sk-label' }, this.d.w.ago(r.at))))));
  }

  destroy() {
    if (this.thumb.src) URL.revokeObjectURL(this.thumb.src);
  }
}
