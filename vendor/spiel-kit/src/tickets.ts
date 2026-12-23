// A note on this computer: the local dev server writes a folder (server/tickets.mjs). Colleagues who are
// signed in reach the lead through hub.ts instead.
import { dataUrl } from './pictures.ts';

export interface TicketDraft {
  text: string;
  /** what the microphone heard (also part of `text`, kept separately so a reader can tell) */
  spoken: string;
  screenshot: Blob | null;
  /** pasted or attached ones */
  pictures: Blob[];
  audio: Blob[];
  context: object;
  where: string;
  settings: object | null;
  createdAt: string;
}

export type TicketStatus = 'open' | 'seen' | 'in-progress' | 'done' | (string & {});

export interface Ticket {
  id: string;
  number: number;
  createdAt: string;
  status: TicketStatus;
  text: string;
  where: string;
  /** addresses the panel can show */
  screenshot: string | null;
  pictures: string[];
  audio: string[];
  /** where it lies, for the receipt */
  folder: string;
}

export interface TicketSink {
  send(draft: TicketDraft): Promise<Ticket>;
  /** newest first */
  list(): Promise<Ticket[]>;
}

function localFolder(base: string): TicketSink {
  const ask = async <T>(init?: RequestInit): Promise<T> => {
    let r: Response;
    try {
      r = await fetch(base, { ...init, signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new Error('The local game server does not answer.');
    }
    // a built game without the server answers with its own page, not with data
    if (!r.headers.get('content-type')?.includes('application/json')) throw new Error('No ticket folder here: start the game with `pnpm dev`.');
    const body = (await r.json()) as T & { error?: string };
    if (!r.ok) throw new Error(body.error ?? `The server said ${r.status}.`);
    return body;
  };
  return {
    async send(d) {
      const screenshot = d.screenshot ? await dataUrl(d.screenshot) : null;
      const audio = await Promise.all(d.audio.map(dataUrl));
      const pictures = await Promise.all(d.pictures.map(dataUrl));
      return ask<Ticket>({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...d, screenshot, pictures, audio }) });
    },
    list: async () => (await ask<{ tickets: Ticket[] }>()).tickets,
  };
}

export const tickets: TicketSink = localFolder('/__tickets');

export const STATUS_WORDS: Record<string, string> = { open: 'waiting', seen: 'seen', 'in-progress': 'in work', done: 'done' };
