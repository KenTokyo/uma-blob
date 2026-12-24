/** The player's blob as data the Game Master can edit ("Charaktereditor", Gespräch 1, step 4). Pure data and logic – no DOM, no three.
 *
 * ## The model (one `BlobProfile`, saved as a whole)
 * - `look`: body colour (`skin`, its shade `deep`), heart / glow colour (`heart`), gloss, number of eyes (1–5) and their size, body size,
 *   how much the jelly wobbles. Only the picture changes (src/creatures/blob.ts); the body size is NOT the size the fight counts with.
 * - `parts`: the body parts the blob starts with (`PARTS`, src/game/data.ts) and their level; 0 = not there. The Tackle is always there (1–3).
 * - `perks`: the level-up values the blob starts with (`PERKS`: Dicke Haut, Urkraft, Scharfe Sinne, Zuckmuskel), 0–5 each; they count like
 *   picked ones (Dicke Haut: +35 life each).
 * - `mods`: mutations from the alien workshop's list (`MODS`, src/game/aliens.ts) that also work on the blob – only those in `BLOB_MODS`;
 *   their numbers are in `BLOB_MOD`, sim.ts asks the helpers below.
 * - `stats`: start values on top: life, damage bonus, attack speed (×), walking speed (×), crit chance (+), defence (+).
 * - `abilities`: Heilung amount (flat life, always there for every hero) and its wait; Teilen on/off, its wait and how long the three stay apart.
 * The factory (`FACTORY_BLOB`) is the blob as it was before the editor: 170 life, Tackle 1, nothing else, Heilung 50 life every 30 s (always there),
 * Teilen 26 s / 12 s off (the GM switches it on). With the heroes (src/game/helden.ts) the profile is a
 * surcharge on the chosen hero (src/game/heldenkampf.ts `heroValues`): life × (value / 170), damage bonus + STR / AGI, speeds ×, crit +, defence +.
 *
 * ## API
 * - `FACTORY_BLOB` (read only) / `factoryBlob()` (a fresh copy); `sanitizeBlob(raw: unknown)` – ANY input (broken, old, foreign, a JSON
 *   string) → always a valid profile; never throws.
 * - `loadBlob(storage?)` – read the saved profile (once at start, src/main.ts); `currentBlob()` – the profile that counts now.
 * - `saveBlob(p)`, `updateBlob(fn)` (change a copy, then clean and save), `resetBlob()`, `onBlob(fn)` (called after every change, returns
 *   the way to stop), `isFactoryBlob(p?)`, `sameBlob(a, b)`, `exportBlob()` / `importBlob(text)`.
 * - For sim.ts (applied once when a run starts – "gilt im nächsten Lauf"): `startParts`, `startMax`, `dmgFactor`, `moveFactor`, `rageMove`,
 *   `takenAfter`, `regenPerSecond`. For the picture: `rimOf`, `eyeLayout`, `lookSize`.
 * - For the GM page: `LOOK_FIELDS`, `STAT_FIELDS`, `ABILITY_FIELDS` (label, limits, step, factory value, one line in everyday German),
 *   `BODY_PALETTES`, `HEART_COLOURS`, `deepFor(skin)`, `PERK_MAX`, `PART_MAX`.
 *
 * Storage: localStorage key `ab.blob.v1`, the profile as JSON; nothing is stored while it equals the factory. */
import { HEAL_AMOUNT, HEAL_CD, MUTATION_SLOTS, PARTS, PERKS, SPLIT_CD, SPLIT_TIME, type PartId, type PerkId } from './data.ts';
import { MODS, type ModId } from './aliens.ts';

export const PART_IDS = Object.keys(PARTS) as PartId[];
export const PERK_IDS = Object.keys(PERKS) as PerkId[];
export const PART_MAX = 3;
export const PERK_MAX = 5;

/** a number the page can change: label, limits, step, the factory value, decimals, a line that says what it does */
export interface FieldDef { label: string; min: number; max: number; step: number; def: number; digits: number; why: string }

export const LOOK_FIELDS = {
  gloss: { label: 'Glanz', min: 0.2, max: 1.8, step: 0.1, def: 1, digits: 1, why: 'Wie nass und glänzend die Haut aussieht.' },
  eyes: { label: 'Augen', min: 1, max: 5, step: 1, def: 2, digits: 0, why: 'Wie viele Augen dein Blob hat.' },
  eyeSize: { label: 'Augengröße', min: 0.6, max: 1.6, step: 0.05, def: 1, digits: 2, why: 'Kleine Knopfaugen oder riesige Kulleraugen.' },
  size: { label: 'Körpergröße', min: 0.8, max: 1.3, step: 0.05, def: 1, digits: 2, why: 'Nur fürs Auge: im Kampf zählt die Größe wie immer.' },
  wobble: { label: 'Wackeln', min: 0.3, max: 3, step: 0.1, def: 1, digits: 1, why: 'Wie stark der Glibber wabbelt und schwabbelt.' },
} as const satisfies Record<string, FieldDef>;
export type LookField = keyof typeof LOOK_FIELDS;

export const STAT_FIELDS = {
  hp: { label: 'Leben', min: 40, max: 600, step: 10, def: 170, digits: 0, why: 'Das Leben deines Helden mal Wert ÷ 170 (170 = so viel wie der Held selbst hat).' },
  dmg: { label: 'Schaden-Bonus', min: -4, max: 20, step: 1, def: 0, digits: 0, why: 'Kommt als STR und AGI auf deinen Helden drauf: stärkerer Angriff, stärkere Teile.' },
  atk: { label: 'Angriffstempo', min: 0.5, max: 2.5, step: 0.05, def: 1, digits: 2, why: 'Wie schnell die Teile wieder zuschlagen können.' },
  move: { label: 'Lauftempo', min: 0.5, max: 2, step: 0.05, def: 1, digits: 2, why: 'Wie schnell dein Blob über den Boden hüpft.' },
  krit: { label: 'Krit-Chance', min: 0, max: 0.6, step: 0.02, def: 0, digits: 2, why: 'Kommt auf die Krit-Chance deines Helden drauf (UMA 5 %, PIP 10 %, BORK 3 %). Ein Krit macht 80 % mehr Schaden.' },
  def: { label: 'Verteidigung', min: 0, max: 20, step: 1, def: 0, digits: 0, why: 'Jeder Punkt nimmt einem Treffer etwa 0,7 Schaden weg.' },
} as const satisfies Record<string, FieldDef>;
export type StatField = keyof typeof STAT_FIELDS;

export const ABILITY_FIELDS = {
  healAmount: { label: 'Heilen: Menge', min: 10, max: 500, step: 5, def: HEAL_AMOUNT, digits: 0, why: 'So viel Leben gibt eine Heilung zurück.' },
  healCd: { label: 'Heilen: Abklingzeit', min: 3, max: 60, step: 1, def: HEAL_CD, digits: 0, why: 'So viele Sekunden, bis du wieder heilen kannst.' },
  splitCd: { label: 'Teilen: Abklingzeit', min: 5, max: 90, step: 1, def: SPLIT_CD, digits: 0, why: 'So viele Sekunden nach dem Zusammenfinden, bis du wieder teilen kannst.' },
  splitTime: { label: 'Teilen: Dauer', min: 3, max: 40, step: 1, def: SPLIT_TIME, digits: 0, why: 'So lange jagen die drei kleinen Blobs getrennt.' },
} as const satisfies Record<string, FieldDef>;
export type AbilityField = keyof typeof ABILITY_FIELDS;

/** the mutations of the workshop that also work on the blob (sim.ts acts on exactly these); `text` says what they do to YOUR blob */
export const BLOB_MODS = [
  { id: 'leucht', text: 'Heilt sich von selbst: 3 % Leben pro Sekunde (nicht solange er vergiftet ist).' },
  { id: 'dickhaut', text: 'Jeder Treffer macht 3 Schaden weniger (mindestens 1).' },
  { id: 'nippelbauch', text: '25 % mehr Leben beim Start.' },
  { id: 'platten', text: '50 % mehr Leben, aber 20 % langsamer.' },
  { id: 'glas', text: '30 % weniger Leben, dafür 50 % mehr Schaden.' },
  { id: 'riese', text: '25 % härtere Treffer und sichtbar größer, aber 10 % langsamer.' },
  { id: 'flink', text: '35 % schneller unterwegs.' },
  { id: 'wut', text: 'Unter 30 % Leben: 35 % schneller und 50 % mehr Schaden.' },
] as const satisfies readonly { id: ModId; text: string }[];
export type BlobModId = (typeof BLOB_MODS)[number]['id'];
export const BLOB_MOD_IDS = BLOB_MODS.map((m) => m.id) as BlobModId[];
/** name and colour come from the workshop's list */
export const blobModInfo = (id: BlobModId) => {
  const m = MODS.find((x) => x.id === id)!;
  return { id, name: m.name, colour: m.colour, text: BLOB_MODS.find((x) => x.id === id)!.text };
};
/** the numbers behind `BLOB_MODS` (the sentences above say the same) */
export const BLOB_MOD = {
  regen: 0.03, skin: 3, belly: 1.25, platten: 1.5, plattenMove: 0.8, glassHp: 0.7, glassDmg: 1.5,
  giantDmg: 1.25, giantMove: 0.9, giantLook: 1.15, flink: 1.35, rageBelow: 0.3, rageMove: 1.35, rageDmg: 1.5,
} as const;

/** body colours: the skin, its shade below; the first one is the factory */
export const BODY_PALETTES = [
  { name: 'Glutrosa', skin: '#ff6a5c', deep: '#a8125e' },
  { name: 'Minze', skin: '#5cf0b8', deep: '#0e6a6a' },
  { name: 'Himmel', skin: '#6ab8ff', deep: '#1f3fa8' },
  { name: 'Veilchen', skin: '#c27aff', deep: '#5a1a9e' },
  { name: 'Sonne', skin: '#ffd25a', deep: '#b8501a' },
  { name: 'Schleim', skin: '#a8f04a', deep: '#2f7a12' },
  { name: 'Zucker', skin: '#ffb0e0', deep: '#b8327e' },
  { name: 'Nacht', skin: '#7a72c8', deep: '#1e1448' },
] as const;
/** heart and glow colours; the first one is the factory */
export const HEART_COLOURS = [
  { name: 'Glut', c: '#ffb62e' }, { name: 'Zitrone', c: '#fff06a' }, { name: 'Minze', c: '#6affd8' }, { name: 'Kirsche', c: '#ff4a6a' },
  { name: 'Eis', c: '#8fd8ff' }, { name: 'Flieder', c: '#c89aff' }, { name: 'Weiß', c: '#ffffff' }, { name: 'Gift', c: '#7aff6a' },
] as const;

export interface BlobLook { skin: string; deep: string; heart: string; gloss: number; eyes: number; eyeSize: number; size: number; wobble: number }
export type BlobStats = { [K in StatField]: number };
export interface BlobAbilities { healAmount: number; healCd: number; split: boolean; splitCd: number; splitTime: number }
export interface BlobProfile {
  version: 1;
  look: BlobLook;
  parts: Record<PartId, number>;
  perks: Record<PerkId, number>;
  mods: BlobModId[];
  stats: BlobStats;
  abilities: BlobAbilities;
}

// ---------------------------------------------------------------- factory
const defaults = <T extends Record<string, FieldDef>>(f: T) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.def])) as { [K in keyof T]: number };
function makeFactory(): BlobProfile {
  return {
    version: 1,
    look: { skin: BODY_PALETTES[0].skin, deep: BODY_PALETTES[0].deep, heart: HEART_COLOURS[0].c, ...defaults(LOOK_FIELDS) },
    parts: Object.fromEntries(PART_IDS.map((p) => [p, p === 'tackle' ? 1 : 0])) as Record<PartId, number>,
    perks: Object.fromEntries(PERK_IDS.map((p) => [p, 0])) as Record<PerkId, number>,
    mods: [],
    stats: defaults(STAT_FIELDS),
    // Heilen hat jeder Held (50 Leben, 30 s); Teilen schaltet der GM im Charaktereditor an
    abilities: { split: false, ...defaults(ABILITY_FIELDS) } as BlobAbilities,
  };
}
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
function deepFreeze<T>(o: T): T { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; }
export const FACTORY_BLOB: Readonly<BlobProfile> = deepFreeze(makeFactory());
export const factoryBlob = (): BlobProfile => makeFactory();
/** Gespräch 10: das Werk, aber mit Heilen und Teilen an (wie das Werk vor Gespräch 10) – für Prüfläufe „mit Hilfe“ und den GM */
export const helpBlob = (): BlobProfile => { const p = makeFactory(); p.abilities.split = true; return p; };

// ---------------------------------------------------------------- cleaning
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const HEX = /^#[0-9a-f]{6}$/;
/** '#abc', '#AABBCC', ' #aabbcc ' → '#aabbcc'; anything else → `def` */
export function cleanColour(v: unknown, def: string): string {
  if (typeof v !== 'string') return def;
  let s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX.test(s) ? s : def;
}
/** a number in its limits, on its step (a whole number when the step is whole); anything not a number → the factory value */
export function cleanField(f: FieldDef, v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return f.def;
  const c = Math.min(f.max, Math.max(f.min, n));
  // on the step's grid from the lower limit; rounded so 0.1-steps do not drift (0.30000000000000004)
  const k = Math.round((c - f.min) / f.step);
  const r = Math.min(f.max, f.min + k * f.step);
  return Number(r.toFixed(Math.max(f.digits, 2)));
}
const cleanInt = (v: unknown, lo: number, hi: number, def: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : def;
};
const cleanFields = <T extends Record<string, FieldDef>>(fields: T, raw: unknown) => {
  const r = obj(raw) ? raw : {};
  return Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, cleanField(f, r[k])])) as { [K in keyof T]: number };
};

/** ANY input → a valid profile. Never throws. A JSON string is read first; unknown keys fall away; numbers stay in their limits. */
export function sanitizeBlob(raw: unknown): BlobProfile {
  try {
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
    const f = makeFactory();
    if (!obj(raw)) return f;
    const look = obj(raw.look) ? raw.look : {};
    const parts = obj(raw.parts) ? raw.parts : {};
    const perks = obj(raw.perks) ? raw.perks : {};
    const ab = obj(raw.abilities) ? raw.abilities : {};
    const modsIn = Array.isArray(raw.mods) ? raw.mods : [];
    const cleanParts = Object.fromEntries(PART_IDS.map((p) => [p, cleanInt(parts[p], p === 'tackle' ? 1 : 0, PART_MAX, f.parts[p])])) as Record<PartId, number>;
    // Auftrag 004: at most one mutation per slot (the first in the table order stays) – tackle is outside the slots
    for (const slot of MUTATION_SLOTS) {
      let taken = false;
      for (const p of PART_IDS) if (PARTS[p].slot === slot && cleanParts[p] > 0) { if (taken) cleanParts[p] = 0; else taken = true; }
    }
    return {
      version: 1,
      look: {
        skin: cleanColour(look.skin, f.look.skin), deep: cleanColour(look.deep, f.look.deep), heart: cleanColour(look.heart, f.look.heart),
        ...cleanFields(LOOK_FIELDS, look),
      },
      parts: cleanParts,
      perks: Object.fromEntries(PERK_IDS.map((p) => [p, cleanInt(perks[p], 0, PERK_MAX, 0)])) as Record<PerkId, number>,
      // known ones only, each once, in the list's order (so two profiles that mean the same are the same)
      mods: BLOB_MOD_IDS.filter((id) => modsIn.includes(id)),
      stats: cleanFields(STAT_FIELDS, raw.stats),
      abilities: {
        split: typeof ab.split === 'boolean' ? ab.split : false,
        ...cleanFields(ABILITY_FIELDS, ab),
      } as BlobAbilities,
    };
  } catch {
    return makeFactory();
  }
}

// ---------------------------------------------------------------- what the fight asks (sim.ts)
const has = (p: Pick<BlobProfile, 'mods'>, id: BlobModId) => p.mods.includes(id);
/** the parts the run starts with (Tackle first, then in the order of `PARTS`) */
export const startParts = (p: BlobProfile): [PartId, number][] => PART_IDS.filter((id) => p.parts[id] > 0).map((id) => [id, p.parts[id]]);
/** life at the start: the value, the mutations, then +35 for each "Dicke Haut" (like a picked one) */
export function startMax(p: BlobProfile): number {
  return Math.max(1, Math.round(p.stats.hp * lifeFactor(p))) + p.perks.leben * 35;
}
/** what the mutations do to life (Gespräch 10: the hero's life is multiplied by it too, src/game/heldenkampf.ts) */
export const lifeFactor = (p: Pick<BlobProfile, 'mods'>): number =>
  (has(p, 'nippelbauch') ? BLOB_MOD.belly : 1) * (has(p, 'platten') ? BLOB_MOD.platten : 1) * (has(p, 'glas') ? BLOB_MOD.glassHp : 1);
/** what the mutations do to a blow (`frac` = the striking blob's life share) */
export const dmgFactor = (p: BlobProfile, frac: number): number =>
  (has(p, 'glas') ? BLOB_MOD.glassDmg : 1) * (has(p, 'riese') ? BLOB_MOD.giantDmg : 1) * (has(p, 'wut') && frac < BLOB_MOD.rageBelow ? BLOB_MOD.rageDmg : 1);
/** what the start value and the mutations do to walking (the same for every blob of the run; "Wut" comes on top: `rageMove`) */
export const moveFactor = (p: BlobProfile): number =>
  p.stats.move * (has(p, 'platten') ? BLOB_MOD.plattenMove : 1) * (has(p, 'riese') ? BLOB_MOD.giantMove : 1) * (has(p, 'flink') ? BLOB_MOD.flink : 1);
/** "Wut": a blob under 30 % life walks faster (`frac` = its life share) */
export const rageMove = (p: BlobProfile, frac: number): number => (has(p, 'wut') && frac < BLOB_MOD.rageBelow ? BLOB_MOD.rageMove : 1);
/** a blow after "Dicke Haut" (never below 1) */
export const takenAfter = (p: BlobProfile, amount: number): number => (has(p, 'dickhaut') ? Math.max(1, amount - BLOB_MOD.skin) : amount);
/** life a blob heals by itself each second (share of its full life); 0 without "Leuchtkörper" */
export const regenPerSecond = (p: BlobProfile): number => (has(p, 'leucht') ? BLOB_MOD.regen : 0);

// ---------------------------------------------------------------- what the picture asks (src/creatures/blob.ts)
/** the dark outline round the body: the factory's own one, else the shade a little darker (colours are plain sRGB, see gfx/shared.ts) */
export function rimOf(deep: string): [number, number, number] {
  if (deep === FACTORY_BLOB.look.deep) return [0.30, 0.03, 0.24];
  const n = parseInt(deep.slice(1), 16);
  return [((n >> 16) & 255) / 255 * 0.42, ((n >> 8) & 255) / 255 * 0.42, (n & 255) / 255 * 0.42];
}
/** a shade for a freely chosen skin colour: darker and a little toward purple */
export function deepFor(skin: string): string {
  const n = parseInt(cleanColour(skin, FACTORY_BLOB.look.skin).slice(1), 16);
  const ch = (v: number, p: number) => Math.round(v * 0.5 + p * 0.18).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255, 0x5a)}${ch((n >> 8) & 255, 0x0a)}${ch(n & 255, 0x50)}`;
}
/** where the eyes sit (directions on the face; two = the factory pair) and how big each one is next to the factory's */
export function eyeLayout(n: number): { at: [number, number, number][]; scale: number } {
  switch (Math.min(5, Math.max(1, Math.round(n)))) {
    case 1: return { at: [[0, 0.3, 0.95]], scale: 1.35 };
    case 3: return { at: [[-0.42, 0.2, 0.88], [0.42, 0.2, 0.88], [0, 0.55, 0.83]], scale: 0.8 };
    case 4: return { at: [[-0.46, 0.14, 0.88], [0.46, 0.14, 0.88], [-0.22, 0.52, 0.83], [0.22, 0.52, 0.83]], scale: 0.72 };
    case 5: return { at: [[-0.52, 0.1, 0.85], [0.52, 0.1, 0.85], [-0.3, 0.45, 0.84], [0.3, 0.45, 0.84], [0, 0.7, 0.71]], scale: 0.64 };
    default: return { at: [[-0.37, 0.27, 0.89], [0.37, 0.27, 0.89]], scale: 1 };
  }
}
/** how big the body is drawn next to the factory's */
export const lookSize = (p: Pick<BlobProfile, 'look' | 'mods'>): number => p.look.size * (p.mods.includes('riese') ? BLOB_MOD.giantLook : 1);

// ---------------------------------------------------------------- storage
export const BLOB_KEY = 'ab.blob.v1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let current: BlobProfile = makeFactory();
const listeners = new Set<() => void>();
/** JSON with sorted keys: two profiles that mean the same give the same text */
const canon = (o: unknown): string => JSON.stringify(o, (_k, v: unknown) => (obj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
const FACTORY_TEXT = canon(FACTORY_BLOB);
export const sameBlob = (a: unknown, b: unknown): boolean => canon(a) === canon(b);
export const isFactoryBlob = (p: BlobProfile = current): boolean => canon(p) === FACTORY_TEXT;
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function persist() {
  try {
    if (isFactoryBlob(current)) store?.removeItem(BLOB_KEY);
    else store?.setItem(BLOB_KEY, JSON.stringify(current));
  } catch { /* storage full or blocked: the profile still counts until the page closes */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener must not break saving */ } });
}

/** read the saved profile (cleaned) and make it the current one; call once at start. Without storage (checks) it is the factory. */
export function loadBlob(storage: Store | null = defaultStore()): BlobProfile {
  store = storage;
  let text: string | null = null;
  try { text = store?.getItem(BLOB_KEY) ?? null; } catch { text = null; }
  current = text ? sanitizeBlob(text) : makeFactory();
  return current;
}
/** the profile that counts now (do not change it in place: use `updateBlob`) */
export const currentBlob = (): BlobProfile => current;
export function saveBlob(p: unknown): BlobProfile {
  current = sanitizeBlob(p);
  persist();
  return current;
}
/** change a copy of the current profile in `fn` (or return a new one), then clean and save it */
export function updateBlob(fn: (draft: BlobProfile) => BlobProfile | void): BlobProfile {
  const draft = copy(current);
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return current; }
  return saveBlob(next);
}
export function resetBlob(): BlobProfile {
  current = makeFactory();
  persist();
  return current;
}
export function onBlob(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export const exportBlob = (): string => JSON.stringify(current, null, 2);
export const importBlob = (text: string): BlobProfile => saveBlob(sanitizeBlob(text));
