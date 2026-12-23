import { gameStore } from 'spiel-kit/storage.ts';
/** Plays the Sound Studio files. Effects on from the start, music off until switched on; both choices are remembered. */
export type Sfx =
  | 'fall' | 'landing' | 'hop' | 'tackle' | 'snap' | 'dive' | 'slam' | 'spit' | 'splash' | 'zap' | 'hit' | 'crit' | 'pop' | 'hurt'
  | 'xp' | 'levelup' | 'reveal' | 'pick' | 'grow' | 'heal' | 'split' | 'merge' | 'crack' | 'burst' | 'artefact' | 'tap' | 'enemyshot'
  | 'swarm' | 'win' | 'lose';

const NAMES: Sfx[] = ['fall', 'landing', 'hop', 'tackle', 'snap', 'dive', 'slam', 'spit', 'splash', 'zap', 'hit', 'crit', 'pop', 'hurt', 'xp', 'levelup', 'reveal', 'pick', 'grow', 'heal', 'split', 'merge', 'crack', 'burst', 'artefact', 'tap', 'enemyshot', 'swarm', 'win', 'lose'];
/** how many takes a sound has */
const TAKES: Partial<Record<Sfx, number>> = { hop: 3, tackle: 3, snap: 3, hit: 3, pop: 3, spit: 2, hurt: 2, xp: 2 };
const GAP: Partial<Record<Sfx, number>> = { hop: 0.12, hit: 0.07, xp: 0.06, pop: 0.06, snap: 0.08, splash: 0.08, hurt: 0.18, enemyshot: 0.15 };

export class Audio {
  private ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private raw = new Map<string, Promise<ArrayBuffer | null>>();
  private last = new Map<Sfx, number>();
  private music: AudioBufferSourceNode | null = null;
  sfxOn = gameStore.getItem('ab.sfx') !== '0';
  musicOn = gameStore.getItem('ab.music') === '1';
  volume = Number(gameStore.getItem('ab.vol') ?? '0.9');
  /** what was played when, for the sound track of recordings */
  log: { t: number; file: string; gain: number; rate: number }[] | null = null;
  clock = 0;

  constructor() {
    for (const name of NAMES) {
      const n = TAKES[name] ?? 1;
      for (let i = 1; i <= n; i++) this.fetch(n > 1 ? `${name}${i}` : name);
    }
  }

  private fetch(key: string) {
    this.raw.set(key, fetch(`./audio/${key}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  }

  /** must come from a touch */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    this.sfxGain.connect(comp); this.musicGain.connect(comp); comp.connect(this.ctx.destination);
    this.apply();
    for (const [key, data] of this.raw) void data.then(async (d) => {
      if (d) this.buffers.set(key, await this.ctx!.decodeAudioData(d));
    });
    if (this.musicOn) void this.startMusic();
  }

  private apply() {
    if (!this.ctx) return;
    this.sfxGain.gain.value = this.sfxOn ? this.volume : 0;
    this.musicGain.gain.value = this.musicOn ? this.volume * 0.5 : 0;
  }

  setSfx(on: boolean) { this.sfxOn = on; gameStore.setItem('ab.sfx', on ? '1' : '0'); this.apply(); }
  setVolume(v: number) { this.volume = v; gameStore.setItem('ab.vol', String(v)); this.apply(); }
  setMusic(on: boolean) {
    this.musicOn = on; gameStore.setItem('ab.music', on ? '1' : '0');
    this.apply();
    if (on) void this.startMusic();
    else { this.music?.stop(); this.music = null; }
  }

  private async startMusic() {
    if (!this.ctx || this.music) return;
    if (!this.buffers.has('music')) {
      const d = await fetch('./audio/music.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      if (!d || !this.ctx) return;
      this.buffers.set('music', await this.ctx.decodeAudioData(d));
    }
    if (!this.musicOn || this.music) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffers.get('music')!;
    s.loop = true;
    s.connect(this.musicGain);
    s.start();
    this.music = s;
  }

  /** for the F2 chat: its sounds go through the effects switch and volume like every other */
  get context() { return this.ctx; }
  get effects(): AudioNode | null { return this.ctx ? this.sfxGain : null; }
  /** the music steps back (the chat's microphone is listening) */
  duck(on: boolean) { if (this.ctx) this.musicGain.gain.value = on || !this.musicOn ? 0 : this.volume * 0.5; }
  suspend() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }

  play(name: Sfx, gain = 1, rate = 1, pan = 0) {
    const takes = TAKES[name] ?? 1;
    const key = takes > 1 ? `${name}${1 + Math.floor(Math.random() * takes)}` : name;
    const now = this.log ? this.clock : this.ctx?.currentTime ?? 0;
    if (now - (this.last.get(name) ?? -9) < (GAP[name] ?? 0.03)) return;
    this.last.set(name, now);
    const speed = rate * (1 + (Math.random() - 0.5) * 0.08);
    if (this.log) this.log.push({ t: this.clock, file: key, gain, rate: speed });
    const buf = this.buffers.get(key);
    if (!this.ctx || !buf || !this.sfxOn) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.playbackRate.value = speed;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    if (pan) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      s.connect(p); p.connect(g);
    } else s.connect(g);
    g.connect(this.sfxGain);
    s.start();
  }
}
