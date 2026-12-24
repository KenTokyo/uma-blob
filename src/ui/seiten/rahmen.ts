/** What every preview page of the lobby shares: the shape of a page (`SeiteDef`) and the little pieces of markup the pages build from.
 *
 * One page = one module in this folder (blobs.ts, uma.ts, …) that exports one `SeiteDef`: a sentence, what is coming, and `preview(ctx)`, a function that
 * returns the sketch of the page as an HTML string. It needs no screen, so tools/seiten-check.mts can run every page in Node.
 * When Lowkey wants a page worked out, only its module changes (and, if it needs new looks, its own block in lobbyseiten.css); the frame
 * around it (head, "Das kommt hier hin", the "Vorschau" sign, the way back) lives in src/ui/lobbyseiten.ts and stays the same.
 *
 * A page that already does something real (Blobs: click through the blobs, read their values) adds `own` (`SeiteEigen`): its markup for the left card
 * and the right column, and a `mount` the frame runs; every other page stays a pure preview.
 *
 * Rules of a preview: nothing in it is a button (it must not pretend that something works), invented values are marked as examples
 * (`Beispiel`), real values (the blob's picture and name, the five beetles from data.ts, the wallet) stand as they are. */
import type { Audio } from '../../audio/audio.ts';
import type { Portraits } from '../icons.ts';
import type { LobbyState, TileId } from '../lobbydata.ts';
import type { UiFx } from '../uivfx/fx.ts';

/** the tiles that open a preview page (the help has a real sheet) */
export type SeitenId = Exclude<TileId, 'hilfe'>;

export interface SeitenCtx {
  art: Portraits;
  state: Readonly<LobbyState>;
  /** the colour of the tile: the accent of the whole page */
  colour: string;
}

export interface SeiteDef {
  id: SeitenId;
  /** the one sentence under the name */
  lead: string;
  /** what will be here, in three or four short points */
  coming: readonly string[];
  /** what the sketch shows, for readers of the page ("Vorschau: …") */
  label: string;
  /** a word under the sketch (sign-in, "only to look at", …) */
  note?: string;
  preview(c: SeitenCtx): string;
  /** optional: a page that already does something real (Blobs). Without it a page is a pure preview, exactly as before. */
  own?: SeiteEigen;
}

/** What the frame hands a page with a part of its own once the page stands. */
export interface SeitenBuehne {
  audio: Pick<Audio, 'play'>;
  fx: UiFx;
  /** the colour of the tile */
  colour: string;
  /** less movement is wanted */
  calm: boolean;
  /** a timer that the frame clears when the page goes */
  later(ms: number, fn: () => void): void;
}
/** What such a part hands back: how it stops, and (optional) keys it wants. Esc always stays the frame's way back. */
export interface SeitenTeil {
  stop(): void;
  /** a key the page got (never Esc, never with Ctrl/Cmd/Alt, never in somebody else's field); true if it did something */
  key?(key: string): boolean;
}
/** A page with a part of its own: the left card gets `card` under its head (instead of "Das kommt hier hin", which moves small under `side` on the
 * right, into the "Vorschau" frame), the right column starts with `side`, and `mount` makes both work once the page stands.
 * Its buttons may carry `data-hover` (and `data-tone`): a mouse over them ticks and glows like over the way back. */
export interface SeiteEigen {
  card(c: SeitenCtx): string;
  side(c: SeitenCtx): string;
  mount(root: HTMLElement, b: SeitenBuehne): SeitenTeil;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** "nothing here yet": a dash that a screen reader reads as words */
export const dash = () => '<span role="img" aria-label="noch leer">–</span>';

/** marks an element of the sketch as not working: it is dimmed, and a tap on it only answers with a dull tick */
export const ghost = (i: number, style = '') => ` data-ghost style="--i:${i}${style ? `;${style}` : ''}"`;

/** a small pill: `kind` picks its colour (ok = green, off = rose, tip = the page's accent) */
export const pill = (text: string, kind: 'ok' | 'off' | 'tip' = 'tip') => `<em class="pg-pill ${kind}"><i></i>${esc(text)}</em>`;
