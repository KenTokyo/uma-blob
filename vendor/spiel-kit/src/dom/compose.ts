// The note being written: the moment from the game, more pictures, spoken or typed words, where he is, and one
// press to send. Every conversation keeps its own draft (talks/store.ts).
import type { GameHost, Whereabouts } from '../host.ts';
import { takeMoment, type Moment } from '../moment.ts';
import { ask } from '../notice.ts';
import { dataUrl, imagesIn, makePicture, MAX_PICTURES, type Picture } from '../pictures.ts';
import { prefs } from '../prefs.ts';
import type { Talks, Unsent } from '../talks/store.ts';
import { joined, Voice, type Recogniser, type Tongue, type VoiceState } from '../voice.ts';
import { h, sign, SIGN, type Play } from './ui.ts';
import type { Words } from './words.ts';

/** the server takes this much; a longer note is refused, never cut */
const LEAD_MAX = 20_000;
const REFUSED: VoiceState[] = ['blocked', 'missing', 'busy', 'unsupported'];

export interface ComposeDeps {
  host: GameHost;
  talks: Talks;
  w: Words;
  play: Play;
  /** a picture was tapped: show it large */
  enlarge(url: string, from: HTMLElement): void;
  /** the game picture again, from inside the game */
  retake(): void;
  /** the note is on its way (its id), from the send button */
  sent(id: string, from: DOMRect): void;
}

export class Composer {
  readonly el: HTMLElement;
  readonly field: HTMLTextAreaElement;
  private picker: ReturnType<typeof wishPicker>;
  private ghost: HTMLElement;
  private grow: HTMLElement;
  private errorLine: HTMLElement;
  private tray: HTMLElement;
  private tools: HTMLElement;
  private sendBtn: HTMLButtonElement;
  private micBtn: HTMLButtonElement;
  private file: HTMLInputElement;
  private voiceBox: HTMLElement;
  private voiceLine: HTMLElement;
  private tongues: HTMLElement;
  private privacy: HTMLElement;
  private wave: HTMLCanvasElement;

  /** the conversation whose draft is on the sheet */
  private talk: string | null = null;
  private moment: Moment | null = null;
  private shotUrl = '';
  private pictures: Picture[] = [];
  /** send where I am with this one? null: as the settings say */
  private along: boolean | null = null;
  /** where the game stood when the chat opened, and the picture taken then (if the settings want one) */
  private here: Whereabouts | null = null;
  private opening: Moment | null = null;
  private sending = false;
  private traySig = '';
  private toolsSig = '';

  private voice: Voice;
  private voiceState: VoiceState = 'off';
  private recogniser: Recogniser;
  private pending = '';
  private levels: number[] = [];
  private heardAt = 0;
  private silent = false;
  private speakingIn: string | null = null;
  private waving = 0;

  constructor(private d: ComposeDeps) {
    const { w, play } = d;
    this.field = h('textarea', { class: 'sk-field', rows: 1, placeholder: w.write, enterKeyHint: 'send', 'aria-label': w.write });
    this.ghost = h('div', { class: 'sk-ghost', 'aria-hidden': 'true' });
    this.grow = h('div', { class: 'sk-grow' }, this.ghost, this.field);
    this.errorLine = h('p', { class: 'sk-error', role: 'alert', hidden: true });
    this.tray = h('div', { class: 'sk-tray', hidden: true });
    this.tools = h('div', { class: 'sk-tools' });
    this.sendBtn = h('button', { class: 'sk-send', type: 'button', 'aria-label': w.send, onclick: () => void this.send() }, h('span', {}, w.send), sign(SIGN.send));
    this.micBtn = h('button', { class: 'sk-icon sk-mic', type: 'button', 'aria-label': w.mic, title: w.mic, 'aria-pressed': 'false', onclick: () => this.toggleMic() }, sign(SIGN.mic));
    this.file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true, onchange: () => {
      void this.addFiles(Array.from(this.file.files ?? []));
      this.file.value = '';
    } });

    this.wave = h('canvas', { class: 'sk-wave', 'aria-hidden': 'true' });
    this.voiceLine = h('p', { role: 'status' });
    this.tongues = h('span', { class: 'sk-tongue', role: 'group', 'aria-label': w.language });
    this.privacy = h('small', { class: 'sk-privacy' }, w.voicePrivacy);
    this.voiceBox = h('div', { class: 'sk-voice', hidden: true }, this.wave, h('div', { class: 'sk-voice-line' }, this.voiceLine, this.tongues), this.privacy);

    this.picker = wishPicker(d.talks, w.locale, play);
    this.el = h('div', { class: 'sk-compose' }, this.picker.el, this.errorLine, this.tray, this.voiceBox, this.tools,
      h('div', { class: 'sk-row' }, this.micBtn, h('div', { class: 'sk-fieldbox' }, this.grow), this.sendBtn), this.file);

    this.field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!e.repeat) void this.send();
      }
    });
    this.field.addEventListener('input', () => {
      this.setError('');
      if (REFUSED.includes(this.voiceState)) (this.voiceState = 'off'), this.drawVoice();
      this.drawGhost();
      this.stash();
    });
    this.field.addEventListener('focus', () => play('click'));

    this.recogniser = 'browser';
    this.voice = new Voice({
      state: (s) => {
        this.voiceState = s;
        d.host.audio.quiet?.(s === 'listening' || s === 'asking');
        if (s === 'listening') (this.heardAt = performance.now()), (this.silent = false);
        if (s === 'off') this.pending = '';
        this.drawVoice();
        this.drawGhost();
      },
      level: (v) => {
        this.levels.push(v);
        if (this.levels.length > 48) this.levels.shift();
        const now = performance.now();
        const was = this.silent;
        if (v > 0.25) (this.heardAt = now), (this.silent = false);
        else if (now - this.heardAt > 5000) this.silent = true;
        if (was !== this.silent) this.drawVoice();
      },
      words: (t) => {
        this.pending = this.speakingIn !== this.talk ? '' : t;
        this.drawGhost();
      },
      commit: (said) => {
        const there = this.speakingIn;
        if (there !== null && there !== this.talk) {
          // already looking at another conversation: the words go to the one they were said in
          const had = d.talks.draft(there);
          d.talks.keepDraft(there, { text: joined(had?.text ?? '', said), pictures: had?.pictures ?? [], moment: had?.moment ?? null, along: had?.along ?? null });
          return;
        }
        this.field.value = joined(this.field.value, said);
        if (!d.talks.sendNotice) this.setError('');
        this.drawGhost();
        this.stash();
      },
      recogniser: (r) => {
        this.recogniser = r;
        this.drawVoice();
      },
      // the lead gets words and pictures, not the recording
      take: () => {},
    });
    this.drawTools();
    this.drawTray();
    this.drawGhost();
    this.drawTongues();
  }

  /* ---------------------------------------------------------------- the chat opens and closes */

  /** `arriving`: the chat was opened by him (not on the way back from taking a picture) */
  opened(arriving: boolean) {
    this.here = this.d.host.whereabouts();
    this.opening = arriving && prefs.get().shot ? takeMoment(this.d.host, true) : this.opening;
    this.drawTools();
  }

  /** after the panel stands: what the settings ask for */
  arrived() {
    if (this.talk === null) return;
    if (this.opening && (!this.moment || this.moment.auto) && this.pictures.length < MAX_PICTURES) this.attach(this.opening);
    if (prefs.get().listen) this.listen();
  }

  closed() {
    this.opening = null;
    void this.voice.stop();
  }

  /* ---------------------------------------------------------------- which conversation */

  /** switch to this conversation's draft (null: none in front) */
  show(talk: string | null) {
    if (talk === this.talk) return;
    this.stash();
    void this.voice.stop();
    this.talk = talk;
    this.setError('');
    const draft = talk === null ? undefined : this.d.talks.draft(talk);
    this.field.value = draft?.text ?? '';
    for (const p of this.pictures) URL.revokeObjectURL(p.url);
    this.pictures = draft?.pictures.map((p) => ({ ...p, id: crypto.randomUUID(), url: URL.createObjectURL(p.blob) })) ?? [];
    this.attach(draft?.moment && !draft.moment.auto ? draft.moment : (this.opening ?? draft?.moment ?? null), false);
    this.along = draft?.along ?? null;
    this.pending = '';
    this.drawTools();
    this.drawGhost();
  }

  /** what he started writing waits in its conversation */
  stash() {
    if (this.talk === null || this.sending) return;
    this.d.talks.keepDraft(this.talk, {
      text: this.field.value,
      pictures: this.pictures.map((p) => ({ blob: p.blob, width: p.width, height: p.height })),
      moment: this.moment,
      along: this.along,
    });
  }

  /* ---------------------------------------------------------------- pictures */

  attach(m: Moment | null, keep = true) {
    this.moment = m;
    if (this.shotUrl) URL.revokeObjectURL(this.shotUrl);
    this.shotUrl = '';
    this.drawTray();
    this.drawTools();
    if (m)
      void m.image.then((blob) => {
        if (this.moment !== m) return;
        this.shotUrl = URL.createObjectURL(blob);
        this.drawTray();
      }, () => this.moment === m && this.attach(null));
    if (keep) this.stash();
  }

  /** pressed for it: the game as it stands, without the panel */
  shoot() {
    this.d.play('shot');
    try {
      const m = takeMoment(this.d.host);
      // paused since the chat opened: the game is where it was then (its frame rate too)
      if (this.here) m.here = this.here;
      this.attach(m);
      this.setError('');
    } catch {
      this.d.play('error');
    }
  }

  async addFiles(files: File[]) {
    const data = new DataTransfer();
    for (const f of files) data.items.add(f);
    const images = imagesIn(data);
    if (files.length && !images.length) return this.refuse(this.d.w.notAPicture);
    if (!images.length) return;
    const talk = this.talk;
    const room = MAX_PICTURES - this.pictures.length - (this.moment ? 1 : 0);
    this.setError(images.length > room ? this.d.w.tooMany : '');
    for (const f of images.slice(0, Math.max(0, room))) {
      try {
        const picture = await makePicture(f);
        // switched away meanwhile: it belongs to the conversation it was added in
        if (this.talk !== talk) return URL.revokeObjectURL(picture.url);
        this.pictures.push(picture);
        this.d.play('shot');
        this.drawTray();
        this.drawTools();
        this.stash();
      } catch {
        this.refuse(this.d.w.notAPicture);
      }
    }
  }

  private drawTray() {
    const { w, play } = this.d;
    const sig = `${this.moment ? (this.shotUrl || 'developing') : ''}|${this.pictures.map((p) => p.id).join()}`;
    if (sig === this.traySig) return;
    const before = new Set(this.traySig.split('|')[1]?.split(',') ?? []);
    const hadShot = !!this.traySig.split('|')[0];
    this.traySig = sig;
    const cell = (url: string, label: string, remove: () => void, fresh: boolean, extra?: HTMLElement) => {
      const img = h('img', { alt: '', src: url || undefined });
      return h('figure', { class: `sk-cell ${fresh ? 'fresh' : ''} ${url ? '' : 'developing'}` },
        h('button', { type: 'button', class: 'sk-thumb', 'aria-label': w.enlarge, disabled: !url, onclick: (e: Event) => this.d.enlarge(url, e.currentTarget as HTMLElement) }, img),
        h('button', { type: 'button', class: 'sk-x', 'aria-label': label, title: label, onclick: () => (play('remove'), remove()) }, sign(SIGN.close)),
        extra);
    };
    const kids: HTMLElement[] = [];
    if (this.moment)
      kids.push(cell(this.shotUrl, w.removeShot, () => this.attach(null), !hadShot,
        h('button', { type: 'button', class: 'sk-retake', onclick: () => (play('click'), this.d.retake()) }, sign(SIGN.camera), w.retake)));
    for (const p of this.pictures)
      kids.push(cell(p.url, w.removePicture, () => {
        URL.revokeObjectURL(p.url);
        this.pictures = this.pictures.filter((x) => x !== p);
        this.setError('');
        this.drawTray();
        this.drawTools();
        this.stash();
      }, !before.has(p.id)));
    this.tray.replaceChildren(...kids);
    this.tray.hidden = !kids.length;
  }

  /* ---------------------------------------------------------------- the chips: pictures and where he is */

  /** word for word what goes with the note about the game */
  private line(about: Whereabouts) {
    return `${about.where} · ${about.fps}\u00a0FPS · ${window.innerWidth}×${window.innerHeight} · ${this.d.host.version}`;
  }

  private drawTools() {
    const { w, play } = this.d;
    const room = MAX_PICTURES - this.pictures.length - (this.moment ? 1 : 0);
    const about = this.moment?.here ?? this.here;
    const usual = prefs.get().along;
    const along = this.along ?? usual;
    const text = about ? this.line(about) : '';
    const sig = `${room > 0}|${!!this.moment}|${along}|${usual}|${text}`;
    if (sig === this.toolsSig) return;
    this.toolsSig = sig;
    const chip = (cls: string, icon: string, label: string, press: () => void, props: Record<string, unknown> = {}) =>
      h('button', { type: 'button', class: `sk-chip ${cls}`, onclick: press, ...props }, sign(icon), h('span', {}, label));
    const keepAlong = (on: boolean | null) => {
      this.along = on;
      this.drawTools();
      this.stash();
    };
    const place = !text ? null : along
      ? h('span', { class: 'sk-chip sk-along', title: `${w.goesAlong}: ${text}` }, sign(SIGN.pin), h('span', {}, h('b', {}, `${w.goesAlong} `), text),
        h('button', { type: 'button', class: 'sk-x', 'aria-label': w.leaveOut, title: w.leaveOut, onclick: () => (play('remove'), keepAlong(false)) }, sign(SIGN.close)))
      : h('span', { class: 'sk-alongoff' }, chip('', SIGN.pin, w.addPlace, () => (play('on'), keepAlong(true))),
        usual ? h('button', { type: 'button', class: 'sk-link', onclick: () => (play('off'), prefs.set({ along: false }), keepAlong(null)) }, w.neverPlace) : null);
    this.tools.replaceChildren(...[
      !this.moment && room > 0 ? chip('sk-shoot', SIGN.camera, w.shot, () => this.shoot()) : null,
      room > 0 ? chip('sk-add', SIGN.image, w.addPicture, () => (play('click'), this.file.click())) : null,
      place,
    ].filter((n): n is HTMLElement => !!n));
  }

  /* ---------------------------------------------------------------- speaking */

  private listen() {
    this.speakingIn = this.talk;
    void this.voice.start();
  }

  toggleMic() {
    const s = this.voice.state;
    if (s === 'listening' || s === 'asking') {
      this.d.play('micOff');
      void this.voice.stop();
    } else {
      this.setError('');
      this.d.play('micOn');
      this.listen();
    }
  }

  private drawTongues() {
    const now = this.voice.tongue;
    this.tongues.replaceChildren(...(['de', 'en'] as const).map((t: Tongue) =>
      h('button', { type: 'button', class: now === t ? 'on' : '', 'aria-pressed': String(now === t), onclick: () => (this.d.play('click'), this.voice.setTongue(t), this.drawTongues()) }, t === 'de' ? 'Deutsch' : 'English')));
  }

  private drawVoice() {
    const { w } = this.d;
    const s = this.voiceState;
    const listening = s === 'listening';
    this.micBtn.classList.toggle('on', listening || s === 'asking');
    this.micBtn.classList.toggle('refused', REFUSED.includes(s));
    this.micBtn.setAttribute('aria-pressed', String(listening));
    this.micBtn.disabled = s === 'finishing';
    this.micBtn.title = listening ? w.micStop : w.mic;
    this.micBtn.setAttribute('aria-label', this.micBtn.title);
    this.voiceBox.hidden = s === 'off';
    this.voiceBox.className = `sk-voice ${s}`;
    let line = w.voice[s];
    if (listening && this.silent) line = w.voiceSilent;
    else if (listening && this.recogniser === 'browser') line = w.voiceHearing;
    else if (listening && this.recogniser === 'down') line = w.voiceDown;
    else if (listening && this.recogniser === 'none') line = w.voiceNone;
    this.voiceLine.textContent = line;
    this.tongues.hidden = !listening || (this.recogniser !== 'browser' && this.recogniser !== 'down');
    this.privacy.hidden = !listening || this.recogniser !== 'browser';
    this.field.placeholder = listening && (this.recogniser === 'browser' || this.recogniser === 'local') ? w.writeListening : w.write;
    if (listening && !this.waving) this.startWave();
  }

  /** a soft line that moves with the voice, drawn only while listening */
  private startWave() {
    const c = this.wave;
    const pen = c.getContext('2d')!;
    const N = 56;
    const eased = new Float32Array(N);
    const css = getComputedStyle(this.el);
    const colours = [css.getPropertyValue('--sk-accent') || '#ffb547', css.getPropertyValue('--sk-spark') || '#ff8ac8', css.getPropertyValue('--sk-ink') || '#fff'];
    const draw = (t: number) => {
      const live = this.voiceState === 'listening';
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.max(2, Math.round(c.clientWidth * dpr)), H = Math.max(2, Math.round(c.clientHeight * dpr));
      if (c.width !== W || c.height !== H) (c.width = W), (c.height = H);
      pen.clearRect(0, 0, W, H);
      const heard = this.levels;
      for (let i = 0; i < N; i++) {
        const v = live ? (heard[heard.length - 1 - Math.floor((N - 1 - i) / 2)] ?? 0) : 0;
        eased[i] += (v - eased[i]) * 0.28;
      }
      colours.forEach((colour, k) => {
        pen.beginPath();
        for (let i = 0; i < N; i++) {
          const x = (i / (N - 1)) * W;
          const taper = Math.sin((i / (N - 1)) * Math.PI);
          const y = H / 2 + (Math.sin(i * 0.55 + k * 2.1 - t * 0.011) * eased[i] * (H / 2) * 0.9 * (1 - k * 0.24) + Math.sin(i * 0.2 + t * 0.002 + k * 2) * dpr) * taper;
          if (i) pen.lineTo(x, y);
          else pen.moveTo(x, y);
        }
        pen.strokeStyle = colour.trim();
        pen.globalAlpha = 1 - k * 0.32;
        pen.lineWidth = (3 - k) * dpr;
        pen.lineCap = pen.lineJoin = 'round';
        pen.stroke();
      });
      pen.globalAlpha = 1;
      this.waving = live ? requestAnimationFrame(draw) : 0;
    };
    this.waving = requestAnimationFrame(draw);
  }

  /** the note, and behind it where the words still being spoken will land */
  private drawGhost() {
    const text = this.field.value;
    const solid = this.pending ? text.replace(/[ \t]+$/, '') : text;
    const open = this.pending ? joined(text, this.pending).slice(solid.length) : '';
    this.ghost.replaceChildren(solid, open ? h('em', {}, open) : '', '​');
    this.field.placeholder = open ? '' : this.field.placeholder || this.d.w.write;
    if (this.voiceState === 'listening') this.grow.scrollTop = this.grow.scrollHeight;
  }

  /* ---------------------------------------------------------------- sending */

  setError(line: string) {
    this.errorLine.textContent = line;
    this.errorLine.hidden = !line;
  }

  private refuse(why: string) {
    this.d.play('error');
    this.setError(why);
    this.el.classList.remove('nudge');
    void this.el.offsetWidth;
    this.el.classList.add('nudge');
  }

  async send() {
    const talk = this.talk;
    if (talk === null || this.sending) return;
    const { w, host, talks, play } = this.d;
    if (talks.sendNotice) {
      // Finish dictation into the draft without delaying the notice or disabling the editor.
      void this.voice.stop();
      return this.refuse(talks.sendNotice);
    }
    this.sending = true;
    this.sendBtn.disabled = true;
    try {
      await this.voice.stop();
      const said = this.field.value.trim();
      const m = this.moment;
      const count = this.pictures.length + (m ? 1 : 0);
      if (!said) return this.refuse(count ? w.needWords : w.empty), this.field.focus();
      if (said.length > LEAD_MAX) return this.refuse(w.tooLong(said.length - LEAD_MAX));
      if (count > MAX_PICTURES) return this.refuse(w.tooMany);
      const all = m ? [await makePicture(await m.image), ...this.pictures] : this.pictures;
      // a screenshot says where it was taken; without one it is where the game stands
      const about = m?.here ?? this.here ?? host.whereabouts();
      const note: Unsent = {
        id: crypto.randomUUID(),
        text: said,
        images: await Promise.all(all.map(async (p) => ({ dataUrl: await dataUrl(p.blob), width: p.width, height: p.height }))),
        place: (this.along ?? prefs.get().along) ? { stelle: about.where, fps: about.fps, bildschirm: `${window.innerWidth}x${window.innerHeight}`, version: host.version } : {},
        at: new Date().toISOString(),
        talk,
      };
      if (talks.sendNotice) return this.refuse(talks.sendNotice);
      const from = this.sendBtn.getBoundingClientRect();
      // clean the sheet first: the new line then arrives in the conversation with an empty one below it
      this.clear();
      talks.post(note);
      // the natural moment to ask Chrome once: he just sent a wish and will want to know when it is done
      if (prefs.get().notices) void ask();
      play('send');
      this.sendBtn.classList.remove('sent');
      void this.sendBtn.offsetWidth;
      this.sendBtn.classList.add('sent');
      this.d.sent(note.id, from);
    } catch (e) {
      this.refuse(w.rejected((e as Error).message));
    } finally {
      this.sending = false;
      this.sendBtn.disabled = false;
    }
  }

  private clear() {
    for (const p of this.pictures) URL.revokeObjectURL(p.url);
    this.pictures = [];
    this.field.value = '';
    this.along = null;
    this.opening = null;
    this.pending = '';
    this.setError('');
    this.attach(null, false);
    this.drawTray();
    this.drawTools();
    this.drawGhost();
  }

  /** NoteTree could not take it: back on the sheet (or into that conversation's draft) */
  async giveBack(m: Unsent, why: string) {
    const pictures = (await Promise.all(m.images.map(async (i) => makePicture(await (await fetch(i.dataUrl)).blob())))).slice(0, MAX_PICTURES);
    const had = this.d.talks.draft(m.talk);
    if (this.talk !== m.talk) {
      this.d.talks.keepDraft(m.talk, { text: had?.text ? `${m.text} ${had.text}` : m.text, pictures, moment: null, along: Object.keys(m.place).length ? null : false });
    } else {
      this.field.value = this.field.value.trim() ? `${m.text} ${this.field.value}` : m.text;
      this.pictures.push(...pictures.slice(0, MAX_PICTURES - this.pictures.length - (this.moment ? 1 : 0)));
      this.drawTray();
      this.drawTools();
      this.drawGhost();
      this.stash();
      this.setError(this.d.w.rejected(why));
    }
    this.d.play('error');
  }

  /** signed out: nothing of that account stays on the sheet */
  drop() {
    void this.voice.stop();
    this.talk = null;
    this.clear();
  }

  /** the settings may have changed what goes along */
  refresh() {
    this.picker.refresh();
    this.drawTools();
  }

  dispose() {
    this.voice.dispose();
    if (this.waving) cancelAnimationFrame(this.waving);
    for (const p of this.pictures) URL.revokeObjectURL(p.url);
  }
}

const levels: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High', max: 'Max' };
function modelName(id: string) {
  if (id === 'gpt-6.3-astra') return 'Astra 6.3';
  return id.replace(/^claude-(\w+)-([\d-]+)$/, (_, name: string, version: string) =>
    name.charAt(0).toUpperCase() + name.slice(1) + ' ' + version.replaceAll('-', '.'));
}

/** One choice for the next wish. Actual runs belong to the sent message, never the current button. */
export function wishPicker(talks: Talks, locale: string, play: Play) {
  const de = locale.startsWith('de');
  const label = de ? 'Wer setzt deinen Wunsch um?' : 'Who should make this change?';
  const toggle = h('button', { type: 'button', class: 'sk-advanced', onclick: () => {
    play('tab');
    talks.choose({ ...talks.selection, advanced: !talks.selection.advanced });
  } });
  const option = (choice: 'opus' | 'astra', title: string, hint: string, path: string) =>
    h('button', { type: 'button', class: 'sk-choice sk-choice-' + choice, onclick: () => {
      play('click');
      talks.choose({ ...talks.selection, choice: talks.selection.choice === choice ? null : choice });
    } }, sign(path), h('span', {}, h('strong', {}, title), h('small', {}, hint)));
  const opus = option('opus', 'Opus 5.6', de ? 'Menüs und Details' : 'Menus and fine details',
    'M4 19l1-5L16 3q2-2 5 2L9 18zM14 6l4 4M3 22q10-3 17-1');
  const astra = option('astra', 'Astra 6.3', de ? 'Welten und Effekte' : 'Worlds and effects', SIGN.spark);
  const info = h('div', { class: 'sk-runs', 'aria-live': 'polite' });
  const el = h('div', { class: 'sk-picker', role: 'group', 'aria-label': label },
    h('div', { class: 'sk-pick-head' }, h('span', {}, label), toggle),
    h('div', { class: 'sk-options' }, opus, astra), info);
  let previous = '';
  function refresh() {
    const { advanced, choice } = talks.selection;
    const messages = advanced && talks.open !== null ? talks.thread(talks.open).messages : [];
    let last;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (!messages[i].mine) continue;
      last ??= messages[i];
      if (messages[i].builds?.some(run => run.state === 'running')) { last = messages[i]; break; }
    }
    const sig = JSON.stringify([advanced, choice, last?.builds]);
    if (previous === sig) return;
    previous = sig;
    toggle.textContent = advanced ? (de ? 'Einfach' : 'Simple') : (de ? 'Erweitert' : 'Advanced');
    toggle.setAttribute('aria-expanded', String(advanced));
    for (const [id, button] of [['opus', opus], ['astra', astra]] as const) {
      button.setAttribute('aria-pressed', String(choice === id));
      button.title = choice === id ? (de ? 'Zurück zur Spielvorgabe' : 'Use game default') : '';
    }
    info.hidden = !advanced;
    if (advanced) {
      const runs = last?.builds?.map(b => {
        const state = de ? ({ running: 'Läuft', completed: 'Fertig', interrupted: 'Gestoppt', error: 'Fehler' } as Record<string, string>)[b.state] : b.state;
        const prefix = b.state === 'completed' ? (de ? 'Zuletzt' : 'Last run') : state;
        return `${prefix} · ${modelName(b.model)} · ${de ? 'Denkstufe' : 'Level'} ${levels[b.level] ?? b.level}`;
      });
      info.textContent = runs?.length ? [...new Set(runs)].join(' / ') :
        (de ? 'Die Denkstufe wird automatisch gewählt. Hier siehst du sie beim Start.' : 'The level is automatic. It appears here when work starts.');
      if (!choice) info.textContent += de ? ' Nächster Wunsch wie im Spiel eingestellt.' : 'Next wish uses game settings.';
    }
  }
  return { el, refresh };
}
