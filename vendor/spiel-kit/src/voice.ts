import { gameStore } from './storage.ts';
// The microphone: records the note, shows how loud it hears you, and writes your words down while you
// speak. First choice is the browser's own speech service (Web Speech API; Chrome sends the sound to
// Google for it, and the chat tab says so). It listens to the very same microphone track that is being
// recorded, so the recording cannot get in its way. Only where a browser has no such service, or it does
// not answer, the local recogniser behind the dev server (server/voice.mjs) writes the words.

export type VoiceState = 'off' | 'asking' | 'listening' | 'finishing' | 'blocked' | 'missing' | 'busy' | 'unsupported';
/** who writes the words down; 'down': the browser's service does not answer, 'none': there is none */
export type Recogniser = 'browser' | 'local' | 'down' | 'none';
/** the browser cannot guess the language, so the player says which one */
export type Tongue = 'de' | 'en';

export interface VoiceListener {
  state(s: VoiceState): void;
  /** 0…1, about twelve times a second */
  level(v: number): void;
  /** words of the sentence still being spoken */
  words(text: string): void;
  /** a finished piece of speech */
  commit(text: string): void;
  recogniser(who: Recogniser): void;
  /** one finished recording */
  take(audio: Blob): void;
}

/** the browser's dictation, as far as this file needs it */
interface Dictation {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  /** a newer Chrome listens to the given track; an older one ignores it and opens the microphone itself */
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}
const dictation = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Dictation; webkitSpeechRecognition?: new () => Dictation };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const hasDictation = () => !!dictation();

const KEPT_TONGUE = 'nm.speech';
function firstTongue(): Tongue {
  const kept = gameStore.getItem(KEPT_TONGUE);
  if (kept === 'de' || kept === 'en') return kept;
  return navigator.languages.some((l) => /^de\b/i.test(l)) ? 'de' : 'en';
}
const locale = (t: Tongue) => navigator.languages.find((l) => l.toLowerCase().startsWith(`${t}-`)) ?? (t === 'de' ? 'de-DE' : 'en-US');

/** the note with `said` added: the same rule for the words still open and for the finished ones */
export function joined(before: string, said: string) {
  const head = before.replace(/[ \t]+$/, '');
  const capital = !head.trim() || /[.!?…]\s*$/.test(head) || head.endsWith('\n');
  const piece = capital ? said.charAt(0).toUpperCase() + said.slice(1) : said;
  if (!head.trim()) return piece;
  return head + (head.endsWith('\n') ? '' : ' ') + piece;
}

const RATE = 16_000;
const MAX_SECONDS = 180;

const TAP = `registerProcessor('nm-tap', class extends AudioWorkletProcessor {
  constructor(){ super(); this.b = new Float32Array(1280); this.n = 0; }
  process(inputs){ const c = inputs[0][0]; if (c) for (let i = 0; i < c.length; i++) { this.b[this.n++] = c[i];
    if (this.n === this.b.length) { this.port.postMessage(this.b.slice(0)); this.n = 0; } } return true; }
});`;

function wav(chunks: Float32Array[]) {
  const n = chunks.reduce((s, c) => s + c.length, 0);
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at: number, s: string) => [...s].forEach((ch, i) => buf.setUint8(at + i, ch.charCodeAt(0)));
  word(0, 'RIFF');
  buf.setUint32(4, 36 + n * 2, true);
  word(8, 'WAVEfmt ');
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, RATE, true);
  buf.setUint32(28, RATE * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  word(36, 'data');
  buf.setUint32(40, n * 2, true);
  let at = 44;
  for (const c of chunks) for (const v of c) (buf.setInt16(at, Math.max(-1, Math.min(1, v)) * 32767, true), (at += 2));
  return new Blob([buf.buffer], { type: 'audio/wav' });
}

/** the recogniser invents phrases out of silence and marks noises in brackets */
function clean(text: string) {
  const t = text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪/g, ' ').replace(/\s+/g, ' ').trim();
  return /^(thank you\.?|thanks for watching[.!]?|you|vielen dank\.?|untertitel.*|bye\.?|\.+)$/i.test(t) ? '' : t;
}

export class Voice {
  state: VoiceState = 'off';
  tongue: Tongue = firstTongue();
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private recorder: MediaRecorder | null = null;
  private parts: Blob[] = [];
  private sentence: Float32Array[] = [];
  private voiced = 0;
  /** seconds of speech in this whole recording */
  private spoke = 0;
  private quiet = 0;
  private fresh = false;
  /** the words heard for the sentence so far: reused when nothing new was said since */
  private guess = '';
  private floor = 0.004;
  private asked: Promise<void> | null = null;
  /** the local recogniser writes the words */
  private heard = false;
  private seconds = 0;
  private session = 0;
  private done: Promise<void> | null = null;
  private browser: Dictation | null = null;
  /** asked to stop, still handing over its last words */
  private ending: Dictation | null = null;
  /** the browser's words that are not final yet */
  private open = '';
  private useTrack = true;
  private answered = false;
  private begun = 0;
  private quick = 0;

  constructor(private on: VoiceListener) {}

  private set(s: VoiceState) {
    this.state = s;
    this.on.state(s);
  }

  setTongue(t: Tongue) {
    if (t === this.tongue) return;
    this.tongue = t;
    try {
      gameStore.setItem(KEPT_TONGUE, t);
    } catch {
      // no storage: the choice lasts until the page closes
    }
    if (this.state !== 'listening' || !this.browser) return;
    // the open words were heard in the wrong language
    this.show('');
    this.restart();
  }

  async start(): Promise<void> {
    if (this.state === 'listening' || this.state === 'asking') return;
    if (this.done) await this.done;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return this.set('unsupported');
    const mine = ++this.session;
    this.set('asking');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      if (mine !== this.session) return;
      const name = (e as DOMException).name;
      return this.set(name === 'NotAllowedError' || name === 'SecurityError' ? 'blocked' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'busy');
    }
    // closed again while the browser was still asking
    if (mine !== this.session) return stream.getTracks().forEach((t) => t.stop());
    try {
      this.stream = stream;
      this.parts = [];
      this.sentence = [];
      this.voiced = this.quiet = this.seconds = this.spoke = this.quick = 0;
      this.guess = this.open = '';
      this.heard = this.answered = false;
      this.useTrack = true;
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
      this.recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      this.recorder.ondataavailable = (e) => e.data.size && this.parts.push(e.data);
      this.recorder.start(250);
    } catch (e) {
      console.warn('microphone', e);
      this.release();
      return this.set('busy');
    }
    this.set('listening');
    // the words first: nothing waits between the press and the first of them
    if (!this.dictate()) void this.fallBack('none');
    await this.meter(stream, mine);
  }

  /** how loud it hears you, and the sound for the local recogniser */
  private async meter(stream: MediaStream, mine: number) {
    try {
      const ctx = (this.ctx = new AudioContext({ sampleRate: RATE }));
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      if (mine !== this.session || this.ctx !== ctx) return;
      const tap = new AudioWorkletNode(ctx, 'nm-tap');
      const mute = ctx.createGain();
      mute.gain.value = 0;
      ctx.createMediaStreamSource(stream).connect(tap).connect(mute).connect(ctx.destination);
      tap.port.onmessage = (e: MessageEvent<Float32Array>) => mine === this.session && this.chunk(e.data);
      if (ctx.state !== 'running') void ctx.resume();
    } catch (e) {
      if (mine === this.session) console.warn('microphone level', e);
    }
  }

  private show(text: string) {
    this.open = text.replace(/\s+/g, ' ').trim();
    this.on.words(this.open);
  }

  /** words that never became final are still words */
  private keepOpen() {
    if (!this.open) return;
    this.on.commit(this.open);
    this.show('');
  }

  private dictate() {
    const Ctor = dictation();
    if (!Ctor || this.state !== 'listening') return false;
    const mine = this.session;
    const rec = new Ctor();
    const current = () => mine === this.session && (this.browser === rec || this.ending === rec);
    /** results already handed on as finished */
    let kept = 0;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = locale(this.tongue);
    rec.onresult = (e) => {
      if (!current()) return;
      this.answered = true;
      let open = '';
      // Chrome keeps several open pieces at once: all of them, not only the one that changed
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r.isFinal) open += r[0].transcript;
        else if (i >= kept) {
          kept = i + 1;
          const said = r[0].transcript.trim();
          if (said) this.on.commit(said);
        }
      }
      this.show(open);
    };
    rec.onerror = (e) => {
      if (mine !== this.session || this.browser !== rec || e.error === 'no-speech' || e.error === 'aborted') return;
      this.browser = null;
      // the shared track was not taken: once more with the browser's own microphone
      if (e.error === 'audio-capture' && this.useTrack) {
        this.useTrack = false;
        if (this.dictate()) return;
      }
      console.warn('speech service', e.error);
      void this.fallBack('down');
    };
    // Chrome stops after a pause or about a minute: keep going while we listen
    rec.onend = () => {
      if (mine !== this.session || this.browser !== rec || this.state !== 'listening') return;
      this.browser = null;
      this.keepOpen();
      this.quick = performance.now() - this.begun < 800 ? this.quick + 1 : 0;
      if (this.quick > 4) return void this.fallBack('down');
      window.setTimeout(() => mine === this.session && !this.browser && this.dictate(), this.quick ? 600 : 0);
    };
    this.browser = rec;
    this.begun = performance.now();
    try {
      const track = this.useTrack ? this.stream?.getAudioTracks()[0] : undefined;
      if (track?.readyState === 'live') rec.start(track);
      else rec.start();
    } catch {
      try {
        rec.start();
      } catch {
        this.browser = null;
        return false;
      }
    }
    this.on.recogniser('browser');
    return true;
  }

  private restart() {
    const old = this.browser;
    this.browser = null;
    old?.abort();
    if (!this.dictate()) void this.fallBack('down');
  }

  /** no words from the browser: the recogniser on this computer, if there is one */
  private async fallBack(otherwise: 'none' | 'down') {
    const mine = this.session;
    this.keepOpen();
    let local = false;
    try {
      local = ((await (await fetch('/__voice')).json()) as { available: boolean }).available;
    } catch {
      // a game served from the web has none
    }
    if (mine !== this.session || this.state !== 'listening') return;
    this.heard = local;
    this.on.recogniser(local ? 'local' : otherwise);
  }

  /** let the browser's service finish its last words */
  private endDictation() {
    const rec = this.browser;
    if (!rec) return Promise.resolve();
    this.browser = null;
    this.ending = rec;
    return new Promise<void>((done) => {
      const finish = () => {
        window.clearTimeout(timer);
        if (this.ending === rec) (this.keepOpen(), (this.ending = null));
        done();
      };
      const timer = window.setTimeout(() => (finish(), rec.abort()), 2500);
      rec.onend = finish;
      rec.stop();
    });
  }

  private chunk(c: Float32Array) {
    let e = 0;
    for (const v of c) e += v * v;
    const rms = Math.sqrt(e / c.length);
    const dt = c.length / RATE;
    this.seconds += dt;
    // the room's own noise sets the bar
    this.floor = rms < this.floor ? rms : this.floor + (rms - this.floor) * 0.004;
    const speaking = rms > Math.max(0.012, this.floor * 3.2);
    this.on.level(Math.min(1, Math.sqrt(rms * 5)));
    // the browser's service does its own listening; the pieces are only kept for the local recogniser
    if (!this.browser) this.sentence.push(c);
    if (speaking) (this.voiced += dt), (this.spoke += dt), (this.quiet = 0), (this.fresh = true);
    else this.quiet += dt;
    // before the first word only a short run-up is kept
    if (!this.voiced && this.sentence.length > 8) this.sentence.shift();
    const long = this.sentence.length * dt;
    if (this.heard && !this.asked) {
      if (this.voiced > 0.25 && ((this.quiet > 0.85 && long > 1.4) || long > 22)) this.asked = this.recognise(true);
      else if (this.voiced > 0.8 && this.fresh && long > 1.3) this.asked = this.recognise(false);
    }
    // talking for a while and not one word back: let the browser open the microphone itself
    if (this.browser && this.useTrack && !this.answered && this.spoke > 6) {
      this.useTrack = false;
      this.restart();
    }
    if (this.seconds > MAX_SECONDS) void this.stop();
  }

  /** the sentence is over */
  private finish(text: string) {
    this.guess = '';
    this.on.words('');
    if (text) this.on.commit(text);
  }

  private async recognise(final: boolean) {
    const mine = this.session;
    const piece = this.sentence.slice();
    // nothing said since the last guess: those are the words, no second pass
    const known = final && !this.fresh ? this.guess : '';
    this.fresh = false;
    if (final) (this.sentence = []), (this.voiced = this.quiet = 0);
    try {
      if (known) return this.finish(known);
      const r = await fetch('/__voice', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav(piece), signal: AbortSignal.timeout(40_000) });
      const body = (await r.json()) as { text?: string; error?: string };
      if (!r.ok) throw new Error(body.error);
      const text = clean(body.text ?? '');
      if (mine !== this.session) return;
      if (final) this.finish(text);
      else if (this.sentence.length) this.on.words((this.guess = text));
    } catch (e) {
      console.warn('speech recognition', e);
      this.heard = false;
      this.on.recogniser('none');
    } finally {
      this.asked = null;
    }
  }

  private release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close();
    this.ctx = null;
    this.on.level(0);
  }

  /** stop listening and finish the words and the recording */
  stop(): Promise<void> {
    if (this.state === 'asking') {
      this.session++;
      this.set('off');
      return Promise.resolve();
    }
    if (this.state !== 'listening') return this.done ?? Promise.resolve();
    this.done = (async () => {
      this.set('finishing');
      const rec = this.recorder;
      const closed = new Promise<void>((ok) => {
        if (!rec || rec.state === 'inactive') return ok();
        rec.onstop = () => ok();
        rec.stop();
      });
      await closed;
      // a recording of silence is not worth keeping
      if (this.parts.length && this.spoke > 0.3) this.on.take(new Blob(this.parts, { type: rec?.mimeType || 'audio/webm' }));
      // the browser's service is still reading the track: its last words first, then the microphone goes
      await this.endDictation();
      this.release();
      if (this.asked) await this.asked;
      if (this.heard && this.voiced > 0.25 && this.sentence.length) await this.recognise(true);
      this.on.words('');
      this.session++;
      this.set('off');
    })().finally(() => (this.done = null));
    return this.done;
  }

  dispose() {
    this.session++;
    this.browser?.abort();
    this.ending?.abort();
    this.browser = this.ending = null;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.release();
    this.state = 'off';
  }
}
