/** Gespräch 5 (Lowkey): Alien-Sets – six changes in one go, named after the characters of Lowkey's name list.
 *
 * A set is a name, one short line, a colour and up to six changes (one per place, `aliens.ts` `MODS`). THE RULE: laying a set on a species
 * puts exactly the set into the six places – a place the set leaves empty is EMPTIED (a set means "so sieht er aus", not "das kommt dazu").
 * The workshop (src/ui/werksets.ts) lays a set on one species or, after asking, on all; it saves the six places of a species as an own set
 * (name it, rename it, delete it). Factory sets (`FACTORY_SETS`) cannot be deleted or renamed; the species' own "Zurücksetzen" still works.
 *
 * The same sets dress the rare set mutants of some encounters (src/game/encounters.ts `setMutant`, src/game/sim.ts `startBetween`): one
 * enemy wears a whole set instead of single mutations, a little tougher (`SET_MUTANT`), and takes its name from mutantName below.
 *
 * Storage: `ab.alienSets.v1` holds only the own sets ({ v: 1, own: [...] }); broken data is dropped, the factory sets are always there.
 * Nothing runs by itself: the game calls `loadAlienSets()` once at start (src/main.ts); without it (the checks) only the factory sets exist. */
import { SPECIES, type Species } from './data.ts';
import { MODS, SLOT_IDS, SPECIES_IDS, modDef, setSlots, slotOf, type ModId, type SlotId } from './aliens.ts';

export interface AlienSetDef {
  /** factory sets: the name in small letters; own ones: `eigen-<n>` */
  id: string;
  name: string;
  /** one short line: what the set is like */
  text: string;
  /** '#rrggbb': the card, the ring and the shimmer of a set mutant */
  colour: string;
  /** one change per place at most, in place order; a missing place is emptied when the set is laid */
  mods: ModId[];
  /** made in the workshop (can be renamed and deleted) */
  own?: boolean;
}

/** what a set mutant gets on top of its set (factors on the species' values) and the DNA it brings more */
export const SET_MUTANT = { hpMul: 1.4, dmgMul: 1.15, sizeMul: 1.15, xpMul: 2.5, dna: 2 } as const;
export const SET_LIMITS = { own: 24, name: 24, text: 80 } as const;
export const SETS_KEY = 'ab.alienSets.v1';

// ---------------------------------------------------------------- the factory sets (named after Lowkey's name list, parts after the sound)
const FACTORY_LIST: AlienSetDef[] = [
  { id: 'vroktok', name: 'Vroktok', text: 'Aggressiv und kräftig: Hörner voran, Scheren auf, und unter 30 % Leben rastet er aus.', colour: '#ff5a2a',
    mods: ['hoerner', 'riese', 'scheren', 'stacheln', 'sprung', 'wut'] },
  { id: 'ghade', name: 'Ghade', text: 'Düster und geheimnisvoll: sieht dich von weit, verschwindet im Schatten und zerfällt beim Tod in zwei.', colour: '#8a5ae8',
    mods: ['augen', 'glas', 'gift', 'schleier', 'zickzack', 'teilen'] },
  { id: 'brutluk', name: 'Brutluk', text: 'Brutal und kaum kleinzukriegen: Helm, dicke Haut, Platten – und er steht einmal wieder auf.', colour: '#8fa4cc',
    mods: ['helm', 'dickhaut', 'blutzwicker', 'platten', 'saugfuesse', 'unbeugsam'] },
  { id: 'zwuuk', name: 'Zwuuk', text: 'Elektrisch und nervös: zuckt flink umher, wer ihn haut, bekommt einen Schlag, und am Ende knallt es.', colour: '#3ad8ff',
    mods: ['augen', 'elektro', 'saugnapf', 'fluegelchen', 'flink', 'explosion'] },
  { id: 'gwobbler', name: 'Gwobbler', text: 'Schwabbelig und unbeholfen: kein Kopfteil, wabbelt Treffer weg, würgt Schleim und teilt sich.', colour: '#ff9ac8',
    mods: ['schwabbel', 'wuerg', 'platten', 'minifuesse', 'teilen'] },
  { id: 'kreesh', name: 'Kreesh', text: 'Kreischend und insektenhaft: lähmt dich mit Geschrei, schießt Stacheln und ruft Hilfe.', colour: '#ff4fd8',
    mods: ['kreisch', 'glas', 'gift', 'kamm', 'zickzack', 'ruft'] },
  { id: 'dromp', name: 'Dromp', text: 'Schwer und trampelnd: riesig, gepanzert, jedes Stampfen eine Bebenwelle.', colour: '#d08a3a',
    mods: ['helm', 'riese', 'saugnapf', 'platten', 'trampel', 'wut'] },
  { id: 'eep', name: 'Eep', text: 'Schreckhaft und niedlich: leuchtet, flattert, flitzt – und rennt weg, wenn es eng wird. Keine Hand.', colour: '#ffe45a',
    mods: ['augen', 'leucht', 'fluegelchen', 'flink', 'schreck'] },
  { id: 'mnum', name: 'Mnum', text: 'Verfressen: dicker Bauch, Mäuler an den Händen, frisst sich an dir satt und ruft die Familie.', colour: '#ff9a3a',
    mods: ['augen', 'nippelbauch', 'fress', 'platten', 'minifuesse', 'ruft'] },
  { id: 'uizuzu', name: 'Uizuzu', text: 'Mystisch und hypnotisch: Spiralaugen, Schattenschleier, und sein Blick hält dich fest.', colour: '#b07aff',
    mods: ['hypnoaugen', 'leucht', 'zwickhand', 'schleier', 'zickzack', 'hypnoblick'] },
];
const freeze = <T>(o: T): T => { if (o && typeof o === 'object') { for (const v of Object.values(o)) freeze(v); Object.freeze(o); } return o; };
/** the factory sets (frozen) */
export const FACTORY_SETS: readonly AlienSetDef[] = freeze(FACTORY_LIST.map((s) => ({ ...s, mods: cleanSetMods(s.mods) })));
const FACTORY_IDS = new Set(FACTORY_SETS.map((s) => s.id));

// ---------------------------------------------------------------- cleaning
/** known changes only, each in its own place, one per place (the first wins), in place order */
export function cleanSetMods(v: unknown): ModId[] {
  if (!Array.isArray(v)) return [];
  const by = new Map<SlotId, ModId>();
  for (const id of v) { const m = typeof id === 'string' ? modDef(id) : undefined; if (m && !by.has(m.slot)) by.set(m.slot, m.id); }
  return SLOT_IDS.map((s) => by.get(s)).filter((id): id is ModId => !!id);
}
/** shown text: no markup or control characters, one space at a time, trimmed and short */
export const cleanSetText = (v: unknown, max: number): string => (typeof v === 'string'
  // eslint-disable-next-line no-control-regex
  ? v.replace(/[\u0000-\u001f\u007f<>&"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isColour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
/** the colour of an own set: the colour of its body part, else of its first part */
const colourOf = (mods: readonly ModId[]): string => (modDef(mods.find((id) => modDef(id)?.slot === 'koerper')) ?? modDef(mods[0]))?.colour ?? '#7affd8';
const ownId = (taken: Set<string>): string => { for (let i = 1; ; i++) if (!taken.has(`eigen-${i}`)) return `eigen-${i}`; };

/** the own sets from any data: objects with a name and at least one known change; ids unique and never a factory id; at most `SET_LIMITS.own` */
export function cleanOwnSets(raw: unknown): AlienSetDef[] {
  if (!Array.isArray(raw)) return [];
  const out: AlienSetDef[] = [], taken = new Set<string>(FACTORY_IDS);
  for (const r of raw) {
    if (out.length >= SET_LIMITS.own) break;
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const o = r as Record<string, unknown>;
    const name = cleanSetText(o.name, SET_LIMITS.name), mods = cleanSetMods(o.mods);
    if (!name || !mods.length) continue;
    let id = typeof o.id === 'string' && /^eigen-\d{1,4}$/.test(o.id) ? o.id : '';
    if (!id || taken.has(id)) id = ownId(taken);
    taken.add(id);
    out.push({ id, name, text: cleanSetText(o.text, SET_LIMITS.text), colour: isColour(o.colour) ? o.colour.toLowerCase() : colourOf(mods), mods, own: true });
  }
  return out;
}

// ---------------------------------------------------------------- storage
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let own: AlienSetDef[] = [];
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function persist() {
  try {
    if (own.length) store?.setItem(SETS_KEY, JSON.stringify({ v: 1, own: own.map(({ own: _o, ...s }) => s) }));
    else store?.removeItem(SETS_KEY);
  } catch { /* storage full or blocked: the sets still count until the page closes */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener must not break saving */ } });
}

/** read the own sets (broken or foreign data → none; the factory sets are always there) */
export function loadAlienSets(storage: Store | null = defaultStore()): AlienSetDef[] {
  store = storage;
  own = [];
  try {
    const text = store?.getItem(SETS_KEY);
    const data = text ? JSON.parse(text) : null;
    if (data && typeof data === 'object' && data.v === 1) own = cleanOwnSets(data.own);
  } catch { own = []; }
  return allSets();
}

/** every set: the factory ones first, then the own ones (copies) */
export const allSets = (): AlienSetDef[] => [...FACTORY_SETS, ...own].map((s) => ({ ...s, mods: [...s.mods] }));
export const ownSets = (): AlienSetDef[] => own.map((s) => ({ ...s, mods: [...s.mods] }));
export const setById = (id: string | null | undefined): AlienSetDef | undefined => {
  const s = FACTORY_SETS.find((x) => x.id === id) ?? own.find((x) => x.id === id);
  return s ? { ...s, mods: [...s.mods] } : undefined;
};
export const isFactorySetId = (id: string): boolean => FACTORY_IDS.has(id);
/** what the set puts into one place (null = it empties it) */
export const slotOfSet = (set: Pick<AlienSetDef, 'mods'>, slot: SlotId): ModId | null => set.mods.find((id) => modDef(id)?.slot === slot) ?? null;

/** Each mutation ID belongs to one slot. Empty slots are absent, so array indices can differ. */
export function sharedMods(a: readonly ModId[], b: readonly ModId[]): number {
  return a.filter((id) => b.includes(id)).length;
}

const SPECIES_MIN_MODS = 5;
export const sameSpecies = (a: readonly ModId[], b: readonly ModId[]): boolean => sharedMods(a, b) >= SPECIES_MIN_MODS;

/** Large sets share the first matching name in definition order, factory sets first. */
export function mutantName(set: Pick<AlienSetDef, 'name' | 'mods'>, sp: Species): string {
  if (set.mods.length < SPECIES_MIN_MODS) return `${set.name}-${SPECIES[sp]?.name ?? sp}`;
  const matches = (candidate: AlienSetDef) => sameSpecies(set.mods, candidate.mods);
  return FACTORY_SETS.find(matches)?.name ?? own.find(matches)?.name ?? set.name;
}

/** the six places of a species now, as a set's list of changes */
export const modsNow = (sp: Species): ModId[] => cleanSetMods(SLOT_IDS.map((s) => slotOf(sp, s)));
/** does the species wear exactly this set now (every place as the set says, empty ones empty)? */
export function wearsSet(sp: Species, id: string): boolean {
  const s = setById(id);
  return !!s && SLOT_IDS.every((slot) => (slotOf(sp, slot) ?? null) === slotOfSet(s, slot));
}

/** lay a set on one species: all six places at once, a place the set leaves empty is emptied. false: unknown set */
export function applySet(sp: Species, id: string): boolean {
  const s = setById(id);
  if (!s || !SPECIES_IDS.includes(sp)) return false;
  return setSlots(sp, Object.fromEntries(SLOT_IDS.map((slot) => [slot, slotOfSet(s, slot)])));
}
/** lay a set on every species; returns how many took it (0: unknown set) */
export function applySetToAll(id: string): number {
  if (!setById(id)) return 0;
  return SPECIES_IDS.reduce((n, sp) => n + (applySet(sp, id) ? 1 : 0), 0);
}

/** save the six places of a species as a new own set. Returns the set, or a short reason in words (no name, nothing in the places, too many). */
export function saveSetFrom(sp: Species, name: string, text = ''): AlienSetDef | string {
  return saveSet(name, modsNow(sp), text);
}
/** save a list of changes as a new own set (see `saveSetFrom`) */
export function saveSet(name: string, mods: readonly string[], text = ''): AlienSetDef | string {
  const n = cleanSetText(name, SET_LIMITS.name), m = cleanSetMods(mods);
  if (!n) return 'Gib dem Set einen Namen.';
  if (!m.length) return 'Alle sechs Plätze sind leer – lege erst etwas hinein.';
  if (own.length >= SET_LIMITS.own) return `Höchstens ${SET_LIMITS.own} eigene Sets – lösche erst eins.`;
  if (FACTORY_SETS.some((s) => s.name.toLowerCase() === n.toLowerCase()) || own.some((s) => s.name.toLowerCase() === n.toLowerCase())) return `„${n}“ gibt es schon – nimm einen anderen Namen.`;
  const taken = new Set([...FACTORY_IDS, ...own.map((s) => s.id)]);
  const def: AlienSetDef = { id: ownId(taken), name: n, text: cleanSetText(text, SET_LIMITS.text), colour: colourOf(m), mods: m, own: true };
  own = [...own, def];
  persist();
  return { ...def, mods: [...m] };
}
/** rename an own set; factory sets refuse. Returns '' when done, else a short reason. */
export function renameSet(id: string, name: string): string {
  const s = own.find((x) => x.id === id);
  if (!s) return isFactorySetId(id) ? 'Werks-Sets behalten ihren Namen.' : 'Dieses Set gibt es nicht mehr.';
  const n = cleanSetText(name, SET_LIMITS.name);
  if (!n) return 'Ein Name braucht mindestens ein Zeichen.';
  if (FACTORY_SETS.some((x) => x.name.toLowerCase() === n.toLowerCase()) || own.some((x) => x !== s && x.name.toLowerCase() === n.toLowerCase())) return `„${n}“ gibt es schon.`;
  own = own.map((x) => (x === s ? { ...x, name: n } : x));
  persist();
  return '';
}
/** delete an own set; factory sets refuse (false) */
export function deleteSet(id: string): boolean {
  if (!own.some((x) => x.id === id)) return false;
  own = own.filter((x) => x.id !== id);
  persist();
  return true;
}

/** call `fn` after every change of the own sets; returns the way to stop */
export function onAlienSets(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** every factory set fits: known changes, one per place (the check reads this, too) */
export const FACTORY_SETS_OK = FACTORY_LIST.every((s) => cleanSetMods(s.mods).length === s.mods.length && s.mods.every((id) => MODS.some((m) => m.id === id)));
