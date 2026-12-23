// What the shared core needs from a game. No framework in here: a React game adds its own pieces on top
// (Kage no Sekai: src/menu/kit/host.ts), a plain game hands this object to `mountPanel` (dom/panel.ts).

export interface PanelAudio {
  /** resolves once `ctx` and `sfx` exist */
  init(): Promise<unknown> | unknown;
  resume(): unknown;
  ctx: AudioContext | null;
  /** the game's effects bus: the player's switch and volume apply to the panel too */
  sfx: AudioNode | null;
  /** the music steps back while the microphone listens */
  quiet?(on: boolean): void;
}

export interface Whereabouts {
  /** one line a person reads: level, wave, place. It goes to the lead word for word */
  where: string;
  fps: number;
  /** the same moment in numbers, for a ticket on this computer */
  context: object;
}

export interface GameHost {
  /** the game's id at NoteTree; '' = no colleague access */
  game: string;
  version: string;
  /** holds canvas and interface: the panel lives beside it and photographs it */
  stage: HTMLElement;
  audio: PanelAudio;
  /** stop or resume the game while the panel is open */
  hold(on: boolean): void;
  /** a copy of the game picture as it stands */
  frame(): HTMLCanvasElement;
  whereabouts(): Whereabouts;
}

/** Kept for games that name it so (Kage no Sekai's React host extends it). */
export type PanelHost = GameHost;
