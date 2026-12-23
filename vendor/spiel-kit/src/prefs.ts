// What F2 may do by itself. Nothing, until asked; only "where I am" goes along and news are told unless switched off.
export interface Prefs {
  /** start listening when the chat opens */
  listen: boolean;
  /** take a screenshot when the chat opens */
  shot: boolean;
  /** send level, wave and place with a note */
  along: boolean;
  /** tell me when the lead finished a step, the wish, or something went wrong (sound, a line, Chrome) */
  notices: boolean;
}

const DEFAULTS: Readonly<Prefs> = { listen: false, shot: false, along: true, notices: true };
const KEY = 'nm.prefs';

function load(): Prefs {
  const p: Prefs = { ...DEFAULTS };
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Record<keyof Prefs, unknown>> | null;
    for (const k of Object.keys(p) as (keyof Prefs)[]) if (typeof kept?.[k] === 'boolean') p[k] = kept[k] as boolean;
  } catch {
    // blocked or broken storage: the defaults are fine
  }
  return p;
}

let current = load();
const subs = new Set<() => void>();

export const prefs = {
  get: () => current,
  set(patch: Partial<Prefs>) {
    current = { ...current, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // private mode: holds for this visit
    }
    for (const f of subs) f();
  },
  reset: () => prefs.set({ ...DEFAULTS }),
  subscribe(f: () => void) {
    subs.add(f);
    return () => void subs.delete(f);
  },
};
