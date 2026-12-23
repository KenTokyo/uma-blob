import { gameStore } from './storage';
// The one connection to NoteTree: sign in with a short code in the browser, send wishes to the lead,
// read the replies and the status. Contract: notetree docs/chat/spiel-tickets-schnittstelle.md (v1).
// No game code in here; the address is fixed, so the access key can never be sent anywhere else.

const BASE = 'https://notetree.de/api/contributor/spiel/v1';
/** NoteTree's protected test pages of the games (Cloudflare Pages, one per game) */
const TEST_PAGE = /^https:\/\/[a-z0-9][a-z0-9-]{1,57}\.pages\.dev$/;

export interface TestPage { url: string; number: number }

export type Lage = 'ruhig' | 'wartet' | 'rechner-aus' | 'freigabe' | 'arbeitet' | 'frage' | 'fertig' | 'fehler';
export type Zustellung = 'wartet' | 'freigabe' | 'angekommen' | 'abgelehnt' | 'fehler' | 'angehalten';

/** one step of the lead's plan; `weg` = dropped when the wish was stopped */
export interface Step { titel: string; stand: 'fertig' | 'laeuft' | 'offen' | 'weg' }

export interface Status {
  lage: Lage;
  titel: string;
  jetzt?: string;
  fertig?: string[];
  seit?: string;
  /** the lead's estimate for the running wish */
  dauer?: { minuten: number; seit: string } | null;
  schritte?: Step[];
  /** `moeglich`: show Stop · `laeuft`: being stopped */
  anhalten?: 'moeglich' | 'laeuft' | null;
}

/** what a line from the lead's side is about; the text always says it in full */
export type Kind = 'schritt' | 'angehalten' | 'fehler' | 'gesperrt';

export type WishChoice = { choice: 'opus' | 'astra' | null; advanced: boolean };

export interface Message {
  builds?: { model: string; level: string; state: string }[];
  id: string;
  mine: boolean;
  text: string;
  pictures: { id: string; width: number; height: number }[];
  delivery?: Zustellung;
  reason?: string;
  at: string;
  talk?: string;
  kind?: Kind;
}

/** one conversation, as the list shows it */
export interface Talk {
  id: string;
  title: string;
  picture: { id: string; width: number; height: number } | null;
  lage: Lage;
  preview: string;
  /** the preview is the colleague's own last word */
  mine: boolean;
  at: string;
  unread: number;
  /** steps of the running or last wish */
  steps?: { done: number; total: number };
  /** what the last line is about, when it is not a plain answer */
  kind?: Kind;
}

export interface History {
  name: string;
  cursor: string;
  status: Status | null;
  messages: Message[];
  /** there is more before these */
  older: string | null;
  talk: Talk | null;
  /** unread answers over all conversations */
  unread: number | null;
}

export interface Outgoing {
  /** made once per message and kept for every retry: sent twice is one message */
  id: string;
  text: string;
  images: { dataUrl: string; width: number; height: number }[];
  place: Record<string, unknown>;
  /** the conversation it belongs to; a new id starts a new one */
  talk?: string;
}

/** where a report about NoteTree itself stands; the panel picks the words */
export type ReportStand = 'received' | 'reviewing' | 'planned' | 'in_progress' | 'testing' | 'released' | 'deferred' | 'declined' | 'duplicate';

/** a report about NoteTree itself (the chat, the talks, the test page), as a NoteTree ticket */
export interface Report {
  number: number;
  title: string;
  stand: ReportStand;
  at: string;
  /** the team's last word to him (checked, fixed, declined), or nothing yet */
  answer: string | null;
  answerAt: string | null;
}

export interface OutgoingReport {
  /** made once per report and kept for every retry: sent twice is one ticket */
  id: string;
  text: string;
  images: { dataUrl: string; width: number; height: number }[];
  place: Record<string, unknown>;
  /** the conversation that was open, if any */
  talk?: string;
  /** how the chat stood when he reported (talks, state, network): helps the check */
  panel: Record<string, unknown>;
}

export interface Invite { code: string; device: string; url: string; everyMs: number; until: number }

export type Trouble = 'signed-out' | 'no-access' | 'address' | 'invalid' | 'too-often' | 'down' | 'not-open' | 'missing';

export class HubError extends Error {
  constructor(public kind: Trouble, message: string, public retryMs = 0) {
    super(message);
  }
}

const WORDS: Record<Trouble, string> = {
  'signed-out': 'You are signed out. Sign in again.',
  'no-access': 'You no longer have access to this game.',
  address: 'This game address is not allowed yet. The owner can add it.',
  invalid: 'NoteTree could not take this note.',
  'too-often': 'Too many tries. A short pause, then again.',
  down: 'NoteTree does not answer right now.',
  'not-open': 'The sign-in is not open yet. Try again later.',
  missing: 'NoteTree does not know this yet.',
};

const offline = () => new HubError('down', navigator.onLine === false ? 'You are offline.' : WORDS.down);

interface RawMessage { bau?: Message['builds']; id: string; von: 'du' | 'leiter'; text: string; bilder?: { id: string; width: number; height: number }[]; zustellung?: Zustellung; grund?: string; zeit: string; gespraech?: string; art?: Kind }
interface RawTalk { id: string; titel: string; bild?: Talk['picture']; lage: Lage; vorschau?: string; von?: 'du' | 'leiter'; zeit: string; ungelesen?: number; schritte?: { fertig: number; gesamt: number }; art?: Kind }

interface RawReport { nummer: number; titel: string; stand: ReportStand; zeit: string; antwort?: string | null; antwortZeit?: string | null }
const report = (r: RawReport): Report => ({ number: r.nummer, title: String(r.titel ?? ''), stand: r.stand, at: r.zeit, answer: r.antwort ?? null, answerAt: r.antwortZeit ?? null });

const KINDS: readonly Kind[] = ['schritt', 'angehalten', 'fehler', 'gesperrt'];
const message = (m: RawMessage): Message => ({ builds: m.bau, id: m.id, mine: m.von === 'du', text: String(m.text ?? ''), pictures: m.bilder ?? [], delivery: m.zustellung, reason: m.grund, at: m.zeit, talk: m.gespraech, kind: KINDS.includes(m.art as Kind) ? m.art : undefined });
const talk = (t: RawTalk): Talk => ({
  id: t.id, title: String(t.titel ?? ''), picture: t.bild ?? null, lage: t.lage, preview: String(t.vorschau ?? ''), mine: t.von === 'du', at: t.zeit, unread: t.ungelesen ?? 0,
  ...(t.schritte && t.schritte.gesamt > 0 ? { steps: { done: t.schritte.fertig, total: t.schritte.gesamt } } : {}),
  ...(KINDS.includes(t.art as Kind) ? { kind: t.art } : {}),
});

export class Hub {
  private key: string;
  private store: string;
  private pictures = new Map<string, Promise<string>>();
  /** called whenever the access key appears or goes */
  onKey?: () => void;

  constructor(readonly game: string) {
    this.store = `nt.zugang.${game}`;
    this.key = gameStore.getItem(this.store) ?? '';
  }

  get signedIn() {
    return !!this.key;
  }

  get name() {
    return gameStore.getItem(`${this.store}.name`) ?? '';
  }

  /** a short fingerprint of the access, so cached talks are never shown to somebody else */
  async owner() {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.key));
    return Array.from(new Uint8Array(hash).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private keep(key: string, name = '') {
    this.key = key;
    if (key) (gameStore.setItem(this.store, key), gameStore.setItem(`${this.store}.name`, name));
    else (gameStore.removeItem(this.store), gameStore.removeItem(`${this.store}.name`));
    if (!key) this.pictures.clear();
    this.onKey?.();
  }

  private async fetch(path: string, body?: unknown): Promise<Response> {
    let r: Response;
    try {
      r = await fetch(BASE + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(this.key ? { authorization: `Bearer ${this.key}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'origin',
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw offline();
    }
    if (r.ok) return r;
    // a server that does not have this way yet
    if (r.status === 404 && !path.startsWith('/bilder/')) throw this.trouble('missing', r);
    const e = (await r.json().catch(() => ({}))) as { fehler?: string; meldung?: string };
    // an answer that is not the contract's: the game door is not there (yet), keep the key
    if (!e.fehler) throw r.status === 429 ? this.trouble('too-often', r) : new HubError(this.key ? 'down' : 'not-open', this.key ? WORDS.down : WORDS['not-open']);
    const kind: Trouble =
      r.status === 401 ? 'signed-out' : e.fehler === 'kein-zugang' ? 'no-access' : e.fehler === 'adresse' ? 'address' : r.status === 429 ? 'too-often' : r.status === 400 || r.status === 413 ? 'invalid' : 'down';
    if (kind === 'signed-out' || kind === 'no-access') this.keep('');
    throw this.trouble(kind, r, e.meldung);
  }

  private trouble(kind: Trouble, r: Response, said?: string) {
    return new HubError(kind, said || WORDS[kind], Number(r.headers.get('retry-after') ?? 0) * 1000);
  }

  private async json<T>(path: string, body?: unknown): Promise<T> {
    const r = await this.fetch(path, body);
    try {
      return (await r.json()) as T;
    } catch {
      throw new HubError('down', WORDS.down);
    }
  }

  /* ------------------------------------------------------------------ sign in */

  async begin(): Promise<Invite> {
    const r = await this.json<{ code?: string; geraet?: string; adresse?: string; warteSekunden?: number; gueltigBis?: string }>('/anmelden/start', { spiel: this.game });
    if (!r.code || !r.geraet || !r.adresse?.startsWith('https://notetree.de/')) throw new HubError('not-open', WORDS['not-open']);
    return { code: r.code, device: r.geraet, url: r.adresse, everyMs: Math.max(2, r.warteSekunden ?? 3) * 1000, until: r.gueltigBis ? Date.parse(r.gueltigBis) : Date.now() + 600_000 };
  }

  async ask(invite: Invite): Promise<'waiting' | 'done' | 'expired' | 'refused'> {
    const r = await this.json<{ stand: string; zugang?: string; name?: string }>('/anmelden/abfragen', { geraet: invite.device });
    if (r.stand === 'fertig' && r.zugang) return (this.keep(r.zugang, r.name ?? ''), 'done');
    return r.stand === 'abgelaufen' ? 'expired' : r.stand === 'abgelehnt' ? 'refused' : 'waiting';
  }

  async signOut() {
    // the key goes from this machine even if NoteTree cannot be reached
    await this.fetch('/abmelden', {}).catch(() => {});
    this.keep('');
  }

  /* ------------------------------------------------------------------ talk */

  async send(m: Outgoing): Promise<{ message: Message; status: Status | null; talk: string }> {
    const r = await this.json<{ nachricht: RawMessage; stand?: Status; gespraech?: string }>('/nachrichten', { id: m.id, text: m.text, bilder: m.images, ort: m.place, ...(m.talk ? { gespraech: m.talk } : {}) });
    return { message: message(r.nachricht), status: r.stand ?? null, talk: r.gespraech ?? r.nachricht.gespraech ?? m.talk ?? '' };
  }

  /** the conversations, newest activity first */
  async talks(before = ''): Promise<{ f2Pause?: string; selection?: WishChoice; talks: Talk[]; unread: number; more: string | null; game: string; building: boolean; test: TestPage | null }> {
    const r = await this.json<{ f2Pause?: string; wahl?: WishChoice; spiel?: string; gespraeche?: RawTalk[]; ungelesen?: number; weiter?: string | null; fassung?: { baut?: boolean; nummer?: number; testseite?: string } | null }>(before ? `/gespraeche?vor=${encodeURIComponent(before)}` : '/gespraeche');
    if (!Array.isArray(r.gespraeche)) throw new HubError('missing', WORDS.missing);
    // `game`: the name NoteTree gives this game · `building`: a new version is being made for the test page
    // `test`: where the finished wishes are playable (only a protected test page of NoteTree's, nothing else)
    const url = r.fassung?.testseite ?? '';
    const test = TEST_PAGE.test(url) && Number.isInteger(r.fassung?.nummer) ? { url, number: r.fassung!.nummer! } : null;
    return { f2Pause: typeof r.f2Pause === 'string' ? r.f2Pause : undefined, selection: r.wahl, talks: r.gespraeche.map(talk), unread: r.ungelesen ?? 0, more: r.weiter ?? null, game: String(r.spiel ?? ''), building: !!r.fassung?.baut, test };
  }

  /**
   * The test page, already signed in: the key rides after the `#`, which no server ever sees; the gate there takes
   * it, wipes it from the address and checks it with NoteTree. Only for a test page NoteTree named.
   */
  testLink(url: string): string {
    if (!TEST_PAGE.test(url)) throw new HubError('invalid', WORDS.invalid);
    return `${url}/_tor/link#${new URLSearchParams({ zugang: this.key, name: this.name })}`;
  }

  /** one conversation (`id` empty: everything), from `since` on or the part before `before` */
  async history(id = '', since = '', before = ''): Promise<History> {
    const q = new URLSearchParams();
    if (id) q.set('gespraech', id);
    if (since) q.set('seit', since);
    if (before) q.set('vor', before);
    const r = await this.json<{ name?: string; zeiger?: string; stand?: Status; nachrichten?: RawMessage[]; aelter?: string | null; gespraech?: RawTalk | null; ungelesen?: number }>(q.size ? `/verlauf?${q}` : '/verlauf');
    return { name: r.name ?? this.name, cursor: r.zeiger ?? since, status: r.stand ?? null, messages: (r.nachrichten ?? []).map(message), older: r.aelter ?? null, talk: r.gespraech ? talk(r.gespraech) : null, unread: r.ungelesen ?? null };
  }

  /** stops the running wish of this conversation: the lead and every builder under it */
  async stop(id: string): Promise<Status | null> {
    return (await this.json<{ stand?: Status }>(`/gespraeche/${encodeURIComponent(id)}/anhalten`, {})).stand ?? null;
  }

  /** everything up to `cursor` in this conversation has been seen */
  async read(id: string, cursor: string): Promise<number> {
    return (await this.json<{ ungelesen?: number }>(`/gespraeche/${encodeURIComponent(id)}/gelesen`, { zeiger: cursor })).ungelesen ?? 0;
  }

  /* ------------------------------------------------------------------ reports about NoteTree itself */

  /** a problem with the chat or NoteTree (not the game) becomes a NoteTree ticket; an AI checks it */
  async report(r: OutgoingReport): Promise<{ report: Report | null; reports: Report[] }> {
    const body = { id: r.id, text: r.text, bilder: r.images, ort: r.place, panel: r.panel, ...(r.talk ? { gespraech: r.talk } : {}) };
    const got = await this.json<{ ticket?: RawReport | null; tickets?: RawReport[] }>('/tickets', body);
    return { report: got.ticket ? report(got.ticket) : null, reports: (got.tickets ?? []).map(report) };
  }

  /** his reports, newest first, with the team's last word */
  async reports(): Promise<Report[]> {
    const got = await this.json<{ tickets?: RawReport[] }>('/tickets');
    if (!Array.isArray(got.tickets)) throw new HubError('missing', WORDS.missing);
    return got.tickets.map(report);
  }

  /** pictures need the key, so they are fetched and handed on as local addresses */
  picture(id: string): Promise<string> {
    let p = this.pictures.get(id);
    if (!p) {
      p = this.fetch(`/bilder/${encodeURIComponent(id)}`)
        .then((r) => r.blob())
        .then((b) => URL.createObjectURL(b));
      p.catch(() => this.pictures.delete(id));
      this.pictures.set(id, p);
    }
    return p;
  }
}
