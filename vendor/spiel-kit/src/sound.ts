// The panel's sounds. They go through the game's effects bus, so the player's switch and volume apply.
import type { PanelAudio } from './host.ts';

/**
 * SOUND CONNECTION POINTS: one line per moment. A game's own set wins (`ui_<name>`, here public/klang/);
 * without one, `<file>.ogg` (or `<file>-1…n.ogg` with `takes`) from public/menu-sfx/ plays.
 * `hover` and `tick` are pitched by the panel and must stay very short.
 */
const CUES = {
  open: { file: 'open', gain: 0.7 }, // the panel slides in
  close: { file: 'close', gain: 0.7 }, // back to the fight
  tab: { file: 'tab', gain: 0.65 }, // Settings <-> AI chat
  hover: { file: 'hover', takes: 3, gain: 0.35 }, // pointer or pad reaches a control
  click: { file: 'click', takes: 3, gain: 0.65 }, // a button
  tick: { file: 'tick', takes: 3, gain: 0.4 }, // a slider or the camera eye moves
  on: { file: 'on', gain: 0.7 }, // a switch goes on
  off: { file: 'off', gain: 0.7 }, // a switch goes off
  micOn: { file: 'micOn', gain: 0.55 }, // listening starts
  micOff: { file: 'micOff', gain: 0.55 }, // listening ends
  shot: { file: 'shot', gain: 0.75 }, // a picture is taken or added
  send: { file: 'send', gain: 0.95 }, // the red seal: ticket filed or note sent
  error: { file: 'error', gain: 0.7 }, // it did not go
  remove: { file: 'remove', gain: 0.7 }, // a picture or recording is taken off
  zoom: { file: 'zoom', gain: 0.65 }, // a picture grows large
  signedIn: { file: 'on', gain: 0.8 }, // the gate opens (borrows `on` until it has its own)
  reply: { file: 'done', gain: 0.6 }, // the lead answered in the conversation that is open
  done: { file: 'done', gain: 0.75 }, // news: a step or the wish is done, or the lead answered elsewhere
  problem: { file: 'problem', gain: 0.75 }, // news: something went wrong or was refused
} as const;
export type Cue = keyof typeof CUES;

/** where a game keeps its panel sounds; without it: public/menu-sfx/<name>.ogg, every cue */
export interface SoundFiles {
  /** folder and name prefix, e.g. './audio/chat-' */
  base?: string;
  ext?: string;
  /** only these are fetched (the rest stays silent) */
  only?: Cue[];
}

export class PanelSound {
  private buffers = new Map<Cue, AudioBuffer[]>();
  private loading: Promise<void> | null = null;
  private last = new Map<Cue, number>();

  constructor(private audio: PanelAudio, private files: SoundFiles = {}) {}

  /** needs a user gesture the first time (any key or click counts) */
  load() {
    this.loading ??= (async () => {
      await this.audio.init();
      const ctx = this.audio.ctx!;
      await Promise.all(
        (this.files.only ?? (Object.keys(CUES) as Cue[])).map(async (name) => {
          const c: { file: string; takes?: number } = CUES[name];
          const { base = '/menu-sfx/', ext = 'ogg' } = this.files;
          const files = Array.from({ length: c.takes ?? 1 }, (_, i) => `${base}${c.takes ? `${c.file}-${i + 1}` : c.file}.${ext}`);
          const got = await Promise.all(files.map((f) => fetch(f).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null)));
          this.buffers.set(name, got.filter((b): b is AudioBuffer => !!b));
        }),
      );
    })();
    void this.audio.resume();
    return this.loading;
  }

  play(name: Cue, rate = 1, vol = 1) {
    const now = performance.now();
    // hover and slider ticks must not machine-gun
    if ((name === 'hover' || name === 'tick') && now - (this.last.get(name) ?? 0) < 45) return;
    this.last.set(name, now);
    const fire = () => {
      // a game with a sound set of its own (here src/klang, events `ui_<cue>`) plays that instead
      const spiel = this.audio as unknown as { neu?: { spiele(n: string, v: number, p: number, r: number): boolean } | null };
      if (spiel.neu?.spiele(`ui_${name}`, vol, 0, rate)) return;
      const ctx = this.audio.ctx, bus = this.audio.sfx, list = this.buffers.get(name);
      if (!ctx || !bus || !list?.length) return;
      const src = ctx.createBufferSource();
      src.buffer = list[Math.floor(Math.random() * list.length)];
      src.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
      const gain = ctx.createGain();
      gain.gain.value = CUES[name].gain * vol;
      src.connect(gain).connect(bus);
      src.start();
    };
    if (this.buffers.has(name)) (void this.audio.resume(), fire());
    else void this.load().then(fire).catch(() => {});
  }
}
