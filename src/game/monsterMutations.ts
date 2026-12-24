/** Auftrag 009/010: Monster→Mutations-Tabelle, Herkunft, Sets, erst nach Nutzung freigeschaltete Synergien,
 * Schadensart (physisch/psychisch) und Angriffsart (Nah-/Fernkampf) – zentral und ohne DOM.
 * Spielstand der Mutationstheorie: localStorage `ab.mutationstheorie.v1`; alte Stände (nichts) starten leer und heil. */
import { BASE_SPECIES, PARTS, type PartId, type Species } from './data.ts';
import { gibSterne } from './freischalt.ts';
import type { Sim } from './sim.ts';

const SPECIES_IDS_ALL = Object.keys(BASE_SPECIES) as Species[];
export const MONSTER_MUTATIONEN: Readonly<Record<Species, readonly PartId[]>> = Object.fromEntries(SPECIES_IDS_ALL.map((sp) => {
  // Gespräch 2: jede neue UMA-Art gibt ihre eigene neue Mutation (PARTS[..].gives -> `gives`)
  const g = BASE_SPECIES[sp].gives;
  return [sp, sp === 'nippel' ? ['schere'] : (g ? [g] : [])];
})) as unknown as Record<Species, readonly PartId[]>;
/** welche Art welche Mutation vergibt (Reihenfolge = erste Zuordnung in MONSTER_MUTATIONEN) */
export const MUTATION_HERKUNFT: Readonly<Partial<Record<PartId, Species>>> = (() => {
  const out: Partial<Record<PartId, Species>> = {};
  for (const [sp, list] of Object.entries(MONSTER_MUTATIONEN) as [Species, readonly PartId[]][]) for (const p of list) if (!out[p]) out[p] = sp;
  out.stirnauge = 'heiler'; out.dornenpanzer = 'panzer'; out.spiegelhaut = 'panzer'; out.rammfaust = 'zwick';
  out.stachelruecken = 'spucker'; out.klettfuesse = 'spucker'; out.sprungfuesse = 'nippel'; out.platzkapsel = 'spucker';
  return out;
})();

export const THEORIE_KEY = 'ab.mutationstheorie.v1';
export interface TheorieStand { version: 1; synergien: string[]; sets: string[]; erfolge: string[]; teile: PartId[] }
export interface SynergieDef { id: string; a: PartId; b: PartId; name: string; text: string }
export interface SetDef { id: string; name: string; parts: readonly PartId[]; erfolg: string; text: string; sterne: number }

export const SYNERGIEN: readonly SynergieDef[] = [
  ['schere', 'stirnauge'], ['fluegel', 'sprungfuesse'], ['panzer', 'spiegelhaut'], ['dornenpanzer', 'spiegelhaut'], ['dornenpanzer', 'klettfuesse'],
].map(([a, b]) => ({ id: `${a}+${b}`, a: a as PartId, b: b as PartId, name: `${PARTS[a as PartId].name} + ${PARTS[b as PartId].name}`,
  text: PARTS[a as PartId].synergie ?? PARTS[b as PartId].synergie ?? '' }));
export const SETS: readonly SetDef[] = [
  { id: 'schimmer-set', name: 'Schimmer-Set', parts: ['schimmerfluegel', 'schimmerbeine', 'schimmerfuehler'], erfolg: 'Schimmer-Set',
    text: 'Schimmerflügel, Schimmerbeine und Schimmerfühler zugleich: schweben, schneller laufen, Giftspur und mehr Giftschaden bei wenig Ziel-Leben.', sterne: 1 },
];

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const leer = (): TheorieStand => ({ version: 1, synergien: [], sets: [], erfolge: [], teile: [] });
const KNOWN_SYN = new Set(SYNERGIEN.map((s) => s.id)), KNOWN_SET = new Set(SETS.map((s) => s.id)), KNOWN_ERF = new Set(SETS.map((s) => s.erfolg));
const KNOWN_TEIL = new Set<string>(Object.keys(PARTS).filter((p) => p !== 'tackle'));
export function sanitizeTheorie(raw: unknown): TheorieStand {
  let o: Record<string, unknown> = {};
  try { if (typeof raw === 'string') raw = JSON.parse(raw); if (raw && typeof raw === 'object') o = raw as Record<string, unknown>; } catch { /* kaputt → leer */ }
  const list = (v: unknown, known: Set<string>) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && known.has(x)))] : [];
  return { version: 1, synergien: list(o.synergien, KNOWN_SYN), sets: list(o.sets, KNOWN_SET), erfolge: list(o.erfolge, KNOWN_ERF), teile: list(o.teile, KNOWN_TEIL) as PartId[] };
}
let current: TheorieStand = leer();
let loaded = false, store: Store | null = defaultStore();
const listeners = new Set<() => void>();
function ensure() { if (loaded) return; loaded = true; try { current = sanitizeTheorie(store?.getItem(THEORIE_KEY)); } catch { current = leer(); } }
function persist() { ensure(); try { store?.setItem(THEORIE_KEY, JSON.stringify(current)); } catch { /* Speicher voll: gilt bis Neustart */ } for (const fn of listeners) { try { fn(); } catch { /* Zuhörer */ } } }
export function ladeTheorie(s: Store | null = defaultStore()): TheorieStand { store = s; loaded = true; try { current = sanitizeTheorie(s?.getItem(THEORIE_KEY)); } catch { current = leer(); } return copy(); }
export function theorieStand(): TheorieStand { ensure(); return copy(); }
export function onTheorie(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function theorieZurueck(): TheorieStand { current = leer(); persist(); return copy(); }
const copy = (): TheorieStand => ({ version: 1, synergien: [...current.synergien], sets: [...current.sets], erfolge: [...current.erfolge], teile: [...current.teile] });

/** prüft nach einer Änderung am Blob: aktive Synergien (beide Teile getragen) und vollständige Sets werden dauerhaft freigeschaltet. */
export function pruefeTheorie(sim: Pick<Sim, 'has'>): { synergien: string[]; sets: string[] } {
  ensure();
  const neuSyn: string[] = [], neuSet: string[] = [];
  for (const p of Object.keys(PARTS) as PartId[]) if (p !== 'tackle' && sim.has(p) && !current.teile.includes(p)) current.teile.push(p);
  for (const s of SYNERGIEN) if (sim.has(s.a) && sim.has(s.b) && !current.synergien.includes(s.id)) { current.synergien.push(s.id); neuSyn.push(s.id); }
  for (const s of SETS) if (s.parts.every((p) => sim.has(p)) && !current.sets.includes(s.id)) {
    current.sets.push(s.id); neuSet.push(s.id);
    if (!current.erfolge.includes(s.erfolg)) { current.erfolge.push(s.erfolg); try { gibSterne(s.sterne); } catch { /* Freischaltung nicht geladen (Tests) */ } }
  }
  if (neuSyn.length || neuSet.length || current.teile.length) persist();
  return { synergien: neuSyn, sets: neuSet };
}

/** Auftrag 010: Schadensart und Angriffsart je Mutation/Angriff (nur Kennzeichnung, keine Kampfwerte). */
export type Schadensart = 'physisch' | 'psychisch' | 'nutzen';
export type Angriffsart = 'nahkampf' | 'fernkampf' | 'nutzen';
export interface AngriffArt { schaden: Schadensart; angriff: Angriffsart; text: string; kurz: string }
const ANGRIFF_ART_BASIS: Record<string, AngriffArt> = {
  tackle: { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff', kurz: 'Physisch · Nahkampf' },
  schere: { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff', kurz: 'Physisch · Nahkampf' },
  fluegel: { schaden: 'nutzen', angriff: 'nutzen', text: 'Nutzen (kein Angriff)', kurz: 'Nutzen' },
  panzer: { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff', kurz: 'Physisch · Nahkampf' },
  sporen: { schaden: 'psychisch', angriff: 'fernkampf', text: 'Psychischer Fernkampfangriff', kurz: 'Psychisch · Fernkampf' },
  fuehler: { schaden: 'psychisch', angriff: 'fernkampf', text: 'Psychischer Fernkampfangriff', kurz: 'Psychisch · Fernkampf' },
  stirnauge: { schaden: 'nutzen', angriff: 'nutzen', text: 'Nutzen (verstärkt Krit)', kurz: 'Nutzen' },
  dornenpanzer: { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff (Rückschlag)', kurz: 'Physisch · Nahkampf' },
  spiegelhaut: { schaden: 'psychisch', angriff: 'fernkampf', text: 'Psychischer Fernkampfangriff (Rückschlag)', kurz: 'Psychisch · Fernkampf' },
  rammfaust: { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff', kurz: 'Physisch · Nahkampf' },
  stachelruecken: { schaden: 'physisch', angriff: 'fernkampf', text: 'Physischer Fernkampfangriff', kurz: 'Physisch · Fernkampf' },
  klettfuesse: { schaden: 'nutzen', angriff: 'nutzen', text: 'Nutzen (macht Angreifer langsam)', kurz: 'Nutzen' },
  sprungfuesse: { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff', kurz: 'Physisch · Nahkampf' },
  platzkapsel: { schaden: 'physisch', angriff: 'fernkampf', text: 'Physischer Fernkampfangriff', kurz: 'Physisch · Fernkampf' },
  schimmerfluegel: { schaden: 'nutzen', angriff: 'nutzen', text: 'Nutzen (Tempo + Schweben)', kurz: 'Nutzen' },
  schimmerbeine: { schaden: 'psychisch', angriff: 'nahkampf', text: 'Psychischer Nahkampfangriff (Giftspur)', kurz: 'Psychisch · Nahkampf' },
  schimmerfuehler: { schaden: 'nutzen', angriff: 'nutzen', text: 'Nutzen (verstärkt Gift)', kurz: 'Nutzen' },
};
// Gespräch 2: die Angriffsart der 50 neuen Mutationen ergibt sich aus ihrem geliehenen Verhalten
for (const p of Object.keys(PARTS) as PartId[]) {
  if (ANGRIFF_ART_BASIS[p]) continue;
  const art = PARTS[p].art;
  if (!art || art === 'passiv') ANGRIFF_ART_BASIS[p] = { schaden: 'nutzen', angriff: 'nutzen', text: 'Nutzen (verstärkt deine Werte)', kurz: 'Nutzen' };
  else if (art === 'sporen' || art === 'fuehler' || art === 'stachelruecken' || art === 'platzkapsel') {
    const artWord = art === 'platzkapsel' ? 'Physischer' : 'Psychischer';
    ANGRIFF_ART_BASIS[p] = { schaden: art === 'platzkapsel' ? 'physisch' : 'psychisch', angriff: 'fernkampf', text: `${artWord} Fernkampfangriff`, kurz: `${artWord === 'Physischer' ? 'Physisch' : 'Psychisch'} · Fernkampf` };
  } else ANGRIFF_ART_BASIS[p] = { schaden: 'physisch', angriff: 'nahkampf', text: 'Physischer Nahkampfangriff', kurz: 'Physisch · Nahkampf' };
}
export const ANGRIFF_ART: Readonly<Record<PartId, AngriffArt>> = ANGRIFF_ART_BASIS as Record<PartId, AngriffArt>;
export const angriffArt = (p: PartId): AngriffArt => ANGRIFF_ART[p];
/** Ergänzt den Beschreibungstext einmal um die ausdrückliche Angriffsart (nicht doppelt). */
export function mitAngriffsArt(text: string, p: PartId): string {
  const a = ANGRIFF_ART[p];
  if (a.angriff === 'nutzen') return text;
  const wort = a.angriff === 'nahkampf' ? 'Nahkampfangriff' : 'Fernkampfangriff';
  return text.toLowerCase().includes(wort.toLowerCase()) ? text : `${text} (${a.text})`;
}
/** Monsterarten, die ein Schimmer-Teil vergeben (für Archiv/Bestiarium). */
export const SCHIMMER_MONSTER: readonly { sp: Species; name: string; part: PartId; farbe: string }[] = [
  { sp: 'schimmerfalter', name: 'Schimmerfalter', part: 'schimmerfluegel', farbe: '#ffb4f0' },
  { sp: 'schimmerlaeufer', name: 'Schimmerläufer', part: 'schimmerbeine', farbe: '#9fffe0' },
  { sp: 'schimmerkriecher', name: 'Schimmerkriecher', part: 'schimmerfuehler', farbe: '#d8ff8a' },
];

/** Name des Monsters, das eine Mutation vergibt („Kebo“). */
export function herkunftName(p: PartId): string { const sp = MUTATION_HERKUNFT[p]; return sp ? BASE_SPECIES[sp].name : 'Unbekannt'; }
