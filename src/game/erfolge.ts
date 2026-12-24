/** Gespräch 6 (Overnight 2/3): das große Erfolgssystem – Kategorien, Seltenheiten, Sterne/DNA/Kristalle, optionale Freischaltungen,
 * Mutationsmeisterschaft, Charaktermeisterschaft, Planeten, Herausforderungen und Geheimnisse.
 * Rein: kein DOM, kein three. Speicher: localStorage `ab.erfolge.v1` (version 2; alte v1-Stände werden beim Laden übernommen).
 *
 * - Jeder Erfolg hat ID, Name, Beschreibung, Symbol, Kategorie, Seltenheit, Ziel, Fortschritt, Sternenbelohnung und optionale DNA-,
 *   Kristall- und Freischaltungs-Belohnungen. Sterne kommen aus der Seltenheit (Gewöhnlich 1, Ungewöhnlich 3, Selten 5, Episch 10,
 *   Legendär 20) und sind je Erfolg einzeln überschreibbar.
 * - Fortschritt wird aus Lauf-Live-Werten (`laufWerte(sim)`) und dem gespeicherten Langzeit-Stand zusammengeführt. `erfolgeSichern(sim)`
 *   ist idempotent: ein WeakMap-Schnappschuss je Sim zählt jedes Ereignis genau einmal (auch wenn alle 0,5 s gesichert wird).
 * - Ein Erfolg wird als `unlocked` erkannt, sobald sein Ziel erreicht ist; die Belohnung wird mit `claimErfolg(id)` genau EINMAL
 *   eingelöst (`claimed`). Belohnungen: Sterne (`gibSterne`), DNA (`gibDna`), Kristalle (`bucheKristalle`), Freischaltung (Planet/Mod).
 * - Die Oberfläche (src/ui/seiten/erfolge.ts) filtert nach Kategorie und Fortschritt. `erfolgeFortschritt`/`erfolgeNaechste` bleiben für
 *   Pause-Karte und Prüfungen erhalten. */
import { ARTEFACTS, PARTS, SPECIES, type PartId } from './data.ts';
import { dnaImLauf, gibDna, type DnaSim } from './dna.ts';
import { HEROES, HERO_IDS, type HeroId } from './helden.ts';
import { PLANET_IDS } from './planetprofile.ts';
import { EVO_KNOTEN, ZWEIGE, evoStand, evoSumme, punkteImPfad, punkteStand, stufeVon } from './evolution.ts';
import { aendereFreischalt, bucheKristalle, gibSterne } from './freischalt.ts';
import type { Sim } from './sim.ts';

export const ERFOLGE_KEY = 'ab.erfolge.v1';
/** wie viele Alien-Arten es gibt (sechs: Kebo, Fwuop, Peckmo, Trisdy, Gweep, Nippel) */
export const ARTEN_ZAHL = 6;
export const MAX_TEILE = 6;
/** alle Mutationen im Sinne der Mutationsmeisterschaft (alles außer dem Primärangriff tackle) */
export const MUTATION_IDS: readonly PartId[] = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle');

/** Seltenheitsstufen mit ihrem Sternenwert ab Werk (einzeln überschreibbar) */
export type SeltenheitId = 'gewoehnlich' | 'ungewoehnlich' | 'selten' | 'episch' | 'legendaer';
export const SELTENHEITEN: Readonly<Record<SeltenheitId, { name: string; sterne: number; farbe: string }>> = {
  gewoehnlich: { name: 'Gewöhnlich', sterne: 1, farbe: '#b8c6dc' },
  ungewoehnlich: { name: 'Ungewöhnlich', sterne: 3, farbe: '#6ee3ff' },
  selten: { name: 'Selten', sterne: 5, farbe: '#b98aff' },
  episch: { name: 'Episch', sterne: 10, farbe: '#ffb04a' },
  legendaer: { name: 'Legendär', sterne: 20, farbe: '#ff6ad8' },
};

export type ErfolgKategorie = 'allgemein' | 'kampf' | 'ueberleben' | 'evolution' | 'mutation' | 'charakter' | 'planeten' | 'herausforderungen' | 'geheimnisse';
export const KATEGORIEN: readonly { id: ErfolgKategorie; name: string; farbe: string }[] = [
  { id: 'allgemein', name: 'Allgemein', farbe: '#d8c8ff' },
  { id: 'kampf', name: 'Kampf', farbe: '#ff8a5a' },
  { id: 'ueberleben', name: 'Überleben', farbe: '#46e07a' },
  { id: 'evolution', name: 'Evolution', farbe: '#9aff6a' },
  { id: 'mutation', name: 'Mutationsmeisterschaft', farbe: '#ff7ab0' },
  { id: 'charakter', name: 'Charaktermeisterschaft', farbe: '#7aa8ff' },
  { id: 'planeten', name: 'Planeten', farbe: '#ffd35a' },
  { id: 'herausforderungen', name: 'Herausforderungen', farbe: '#ffa04a' },
  { id: 'geheimnisse', name: 'Geheimnisse', farbe: '#6ee3ff' },
];
export const KATEGORIE_BY_ID: Readonly<Record<ErfolgKategorie, { name: string; farbe: string }>> = Object.fromEntries(KATEGORIEN.map((k) => [k.id, k])) as never;

export interface ErfolgFreischaltung { art: 'planet' | 'mod'; id: string; text: string }

export interface ErfolgStand {
  version: 2;
  runs: number;
  wins: number;
  bestKills: number;
  bestParts: number;
  bestLevel: number;
  bestRunDna: number;
  bestCrystals: number;
  bestStages: number;
  bestSpecial: number;
  seen: string[];
  healedLow: boolean;
  splitWin: boolean;
  unlocked: Record<string, number>;
  /** eingelöste Belohnungen: Erfolgs-ID → Zeitstempel (jeder Erfolg nur einmal) */
  claimed: Record<string, number>;
  // ---- Langzeit-Zähler (Overnight 2/3)
  totalKills: number;
  totalStages: number;
  totalDna: number;
  totalCrystals: number;
  totalSpecial: number;
  healCount: number;
  healLowCount: number;
  secretCount: number;
  secrets: string[];
  artefactCount: number;
  artefacts: string[];
  planetsWon: Record<string, number>;
  heroRuns: Partial<Record<HeroId, number>>;
  heroWins: Partial<Record<HeroId, number>>;
  mutDamage: Partial<Record<PartId, number>>;
  mutRuns: Partial<Record<PartId, number>>;
  /** schnellster gewonnener Lauf in Sekunden (0 = noch kein Sieg) */
  fastestWin: number;
  bestTopHit: number;
  bestArtefacts: number;
  bestRunSecrets: number;
  splitWins: number;
  winsNoHeal: number;
  winsNoSpecial: number;
  winsLowHp: number;
  expeditionWins: number;
  missionWins: number;
  /** Gespräch 11 (Fassung 59): manuell angeheftete Top-3-Erfolge für links/Pause (höchstens 3, Reihenfolge zählt) */
  top3: string[];
}

const leer = (): ErfolgStand => ({
  version: 2, runs: 0, wins: 0, bestKills: 0, bestParts: 0, bestLevel: 0, bestRunDna: 0, bestCrystals: 0, bestStages: 0, bestSpecial: 0,
  seen: [], healedLow: false, splitWin: false, unlocked: {}, claimed: {},
  totalKills: 0, totalStages: 0, totalDna: 0, totalCrystals: 0, totalSpecial: 0, healCount: 0, healLowCount: 0,
  secretCount: 0, secrets: [], artefactCount: 0, artefacts: [], planetsWon: {}, heroRuns: {}, heroWins: {}, mutDamage: {}, mutRuns: {},
  fastestWin: 0, bestTopHit: 0, bestArtefacts: 0, bestRunSecrets: 0, splitWins: 0, winsNoHeal: 0, winsNoSpecial: 0, winsLowHp: 0, expeditionWins: 0, missionWins: 0, top3: [],
});

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const zahl = (v: unknown, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0);
const istArt = (s: unknown): s is string => typeof s === 'string' && s in SPECIES;
const istHero = (s: unknown): s is HeroId => typeof s === 'string' && (HERO_IDS as readonly string[]).includes(s);
const istMutation = (s: unknown): s is PartId => typeof s === 'string' && (MUTATION_IDS as readonly string[]).includes(s);

/** jede Eingabe (kaputt, alt, JSON-Text, v1 ohne neue Zähler) → ein gültiger Stand; wirft nie */
export function sanitizeErfolge(raw: unknown): ErfolgStand {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return leer(); } }
    if (!obj(d)) return leer();
    const out = leer();
    out.runs = zahl(d.runs, 999999); out.wins = zahl(d.wins, 999999);
    out.bestKills = zahl(d.bestKills, 999999); out.bestParts = Math.min(MAX_TEILE, zahl(d.bestParts, MAX_TEILE));
    out.bestLevel = Math.min(99, zahl(d.bestLevel, 99)); out.bestRunDna = zahl(d.bestRunDna, 9999999);
    out.bestCrystals = zahl(d.bestCrystals, 999999); out.bestStages = zahl(d.bestStages, 999); out.bestSpecial = zahl(d.bestSpecial, 999999);
    if (Array.isArray(d.seen)) out.seen = [...new Set(d.seen.filter(istArt))];
    out.healedLow = d.healedLow === true; out.splitWin = d.splitWin === true;
    if (obj(d.unlocked)) for (const [k, v] of Object.entries(d.unlocked)) {
      if (k.length > 0 && k.length <= 64) out.unlocked[k] = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    }
    if (obj(d.claimed)) for (const [k, v] of Object.entries(d.claimed)) {
      if (k.length > 0 && k.length <= 64 && typeof v === 'number' && Number.isFinite(v) && v > 0) out.claimed[k] = Math.round(v);
    }
    out.totalKills = zahl(d.totalKills, 999999999); out.totalStages = zahl(d.totalStages, 999999); out.totalDna = zahl(d.totalDna, 99999999);
    out.totalCrystals = zahl(d.totalCrystals, 9999999); out.totalSpecial = zahl(d.totalSpecial, 999999);
    out.healCount = zahl(d.healCount, 999999); out.healLowCount = zahl(d.healLowCount, 999999);
    out.secretCount = zahl(d.secretCount, 999999); out.artefactCount = zahl(d.artefactCount, 999999);
    if (Array.isArray(d.secrets)) out.secrets = [...new Set(d.secrets.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 64))].slice(0, 512);
    if (Array.isArray(d.artefacts)) out.artefacts = [...new Set(d.artefacts.filter((s): s is string => typeof s === 'string' && s in ARTEFACTS))];
    if (obj(d.planetsWon)) for (const id of PLANET_IDS) { const v = zahl(d.planetsWon[id], 999999); if (v > 0) out.planetsWon[id] = v; }
    if (obj(d.heroRuns)) for (const h of HERO_IDS) { const v = zahl(d.heroRuns[h], 999999); if (v > 0) out.heroRuns[h] = v; }
    if (obj(d.heroWins)) for (const h of HERO_IDS) { const v = zahl(d.heroWins[h], 999999); if (v > 0) out.heroWins[h] = v; }
    if (obj(d.mutDamage)) for (const m of MUTATION_IDS) { const v = zahl(d.mutDamage[m], 99999999); if (v > 0) out.mutDamage[m] = v; }
    if (obj(d.mutRuns)) for (const m of MUTATION_IDS) { const v = zahl(d.mutRuns[m], 999999); if (v > 0) out.mutRuns[m] = v; }
    out.fastestWin = zahl(d.fastestWin, 999999); out.bestTopHit = zahl(d.bestTopHit, 99999999); out.bestArtefacts = Math.min(3, zahl(d.bestArtefacts, 3));
    out.bestRunSecrets = zahl(d.bestRunSecrets, 999); out.splitWins = zahl(d.splitWins, 999999); out.winsNoHeal = zahl(d.winsNoHeal, 999999);
    out.winsNoSpecial = zahl(d.winsNoSpecial, 999999); out.winsLowHp = zahl(d.winsLowHp, 999999); out.expeditionWins = zahl(d.expeditionWins, 999999); out.missionWins = zahl(d.missionWins, 999999);
    if (Array.isArray(d.top3)) out.top3 = [...new Set(d.top3.filter((x): x is string => typeof x === 'string' && NACH_ID.has(x)))].slice(0, 3);
    return out;
  } catch { return leer(); }
}

// ---------------------------------------------------------------- Speicher
let store: Store | null = null;
let current: ErfolgStand = leer();
let geladen = false;
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function lies(): ErfolgStand {
  let t: string | null = null;
  try { t = store?.getItem(ERFOLGE_KEY) ?? null; } catch { t = null; }
  return t ? sanitizeErfolge(t) : (store ? leer() : current);
}
function schreib(next: ErfolgStand) {
  current = next;
  try { store?.setItem(ERFOLGE_KEY, JSON.stringify(next)); } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer bricht das Speichern nicht */ } });
}
/** Stand laden (auch für Prüfungen mit eigenem Speicher) */
export function ladeErfolge(storage: Store | null = defaultStore()): ErfolgStand { store = storage; geladen = true; current = store ? lies() : leer(); return current; }
const ensure = () => { if (!geladen) ladeErfolge(); };
export const erfolgeStand = (): ErfolgStand => (ensure(), current);
/** auf Änderungen hören (z. B. Erfolgsseite nach dem Einlösen) */
export function onErfolge(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

// ---------------------------------------------------------------- Lauf-Werte
export interface LaufWerte {
  kills: number; parts: number; level: number; dna: number; kristalle: number; stufen: number;
  seen: string[]; healedLow: boolean; usedSplit: boolean; splitWin: boolean; win: boolean; special: number;
  hero: HeroId; planet: string; time: number; heals: number; healLows: number; specials: number;
  secrets: number; secretIds: string[]; artefacts: number; artefactIds: string[]; damage: Record<string, number>; owned: string[];
  expedition: boolean; einzel: boolean; topHit: number; healsUsed: number;
}
export function leererLauf(): LaufWerte {
  return { kills: 0, parts: 1, level: 1, dna: 0, kristalle: 0, stufen: 0, seen: [], healedLow: false, usedSplit: false, splitWin: false, win: false, special: 0,
    hero: 'uma', planet: 'moosmond', time: 0, heals: 0, healLows: 0, specials: 0, secrets: 0, secretIds: [], artefacts: 0, artefactIds: [], damage: {}, owned: ['tackle'],
    expedition: false, einzel: false, topHit: 0, healsUsed: 0 };
}
/** die Werte des Laufs aus der Sim (nur lesen) */
export function laufWerte(sim: Sim): LaufWerte {
  const dq = sim.dnaQuellen ?? {};
  const special = (dq.elite?.n ?? 0) + (dq.zwischenboss?.n ?? 0) + (dq.endboss?.n ?? 0);
  const einzel = sim.startWahl?.modus === 'einzelmission' || (!!sim.station && sim.startWahl?.modus !== 'expedition');
  const stufen = einzel ? (sim.over === 'win' ? 1 : 0) : Math.max(0, sim.over === 'win' ? sim.stufen.gesamt : sim.stufe - 1);
  const win = sim.over === 'win';
  const secretIds = (sim.secrets ?? []).filter((s) => s.found).map((s) => s.id);
  const artefactIds = [...(sim.artefacts ?? [])];
  return {
    kills: sim.kills, parts: sim.parts.size, level: sim.level,
    dna: dnaImLauf(sim as unknown as DnaSim), kristalle: sim.beute.kristalle, stufen,
    seen: [...sim.seenKinds], healedLow: sim.healedLow, usedSplit: sim.usedSplit, splitWin: win && sim.usedSplit, win, special,
    hero: sim.hero?.id ?? 'uma', planet: sim.planet?.id ?? 'moosmond', time: Math.max(0, sim.time ?? 0),
    heals: sim.healCount ?? 0, healLows: sim.healLowCount ?? 0, healsUsed: sim.healCount ?? 0,
    specials: sim.held?.tally?.specials ?? 0,
    secrets: secretIds.length, secretIds, artefacts: artefactIds.length, artefactIds,
    damage: Object.fromEntries(Object.entries(sim.damage ?? {}).filter(([, v]) => typeof v === 'number')) as Record<string, number>, owned: [...sim.parts.keys()],
    expedition: sim.startWahl?.modus === 'expedition', einzel,
    topHit: sim.topHit?.dmg ?? 0,
  };
}

// ---------------------------------------------------------------- Erfolgs-Definitionen
export interface ErfolgDef {
  id: string;
  name: string;
  text: string;
  /** Symbolschlüssel für die Oberfläche (src/ui/icons.ts ICON + eigene) */
  symbol: string;
  kategorie: ErfolgKategorie;
  seltenheit: SeltenheitId;
  ziel: number;
  /** aktueller Wert (0 … ziel, wird beim Anzeigen gekappt) */
  wert: (w: LaufWerte, c: ErfolgStand) => number;
  /** was noch fehlt, in Alltagsworten */
  fehlt: (wert: number, w: LaufWerte, c: ErfolgStand) => string;
  /** Sternenbelohnung (ab Werk die Seltenheitsstufe, einzeln überschreibbar) */
  sterne: number;
  /** optionale DNA-Belohnung */
  dna?: number;
  /** optionale Kristall-Belohnung */
  kristalle?: number;
  /** optionale permanente Freischaltung */
  freischaltung?: ErfolgFreischaltung;
  /** optionale Akzentfarbe (z. B. Mutationsfarbe) */
  farbe?: string;
}
type RohErfolg = Omit<ErfolgDef, 'sterne'> & { sterne?: number };
const erfolg = (d: RohErfolg): ErfolgDef => ({ ...d, sterne: d.sterne ?? SELTENHEITEN[d.seltenheit].sterne });
const noch = (n: number, eins: string, mehr: string) => `Noch ${n} ${n === 1 ? eins : mehr}`;
const max = (a: number, b: number) => Math.max(a, b);
const fehltZahl = (ziel: number, eins: string, mehr: string): ErfolgDef['fehlt'] => (wert) => noch(Math.max(0, Math.ceil(ziel - wert)), eins, mehr);
const fehltText = (text: string): ErfolgDef['fehlt'] => () => text;
const planetName = (id: string): string => ({ moosmond: 'Moosmond', zuckerfrost: 'Zuckerfrost', glutklumpen: 'Glutklumpen', kristallgarten: 'Kristallgarten', sturmriese: 'Sturmriese', ewigschein: 'Ewigschein', eisvii: 'Eis-VII-Mond', quasarnarbe: 'Quasarnarbe', pulsartakt: 'Pulsartakt', eisenregen: 'Eisenregen', glaswind: 'Glaswind', methanmond: 'Methanmond', diamantschauer: 'Diamantschauer', eisfontaenen: 'Eisfontänen', sturmzonen: 'Sturmzonen' } as Record<string, string>)[id] ?? id;
const claimedZahl = (c: ErfolgStand): number => Object.keys(c.claimed).length;

const ALT: ErfolgDef[] = [
  erfolg({ id: 'landung', name: 'Erste Landung', text: 'Starte deinen ersten Lauf.', symbol: 'sprout', kategorie: 'allgemein', seltenheit: 'gewoehnlich', ziel: 1,
    wert: (_w, c) => (c.runs > 0 ? 1 : 0), fehlt: fehltText('Starte einen Lauf') }),
  erfolg({ id: 'kills5', name: 'Fünf Käfer besiegt', text: 'Besiege fünf Gegner in einem Lauf.', symbol: 'target', kategorie: 'kampf', seltenheit: 'gewoehnlich', ziel: 5,
    wert: (w, c) => max(c.bestKills, w.kills), fehlt: (v) => noch(5 - v, 'Käfer', 'Käfer') }),
  erfolg({ id: 'splitwin', name: 'Geteilt und gewonnen', text: 'Gewinne einen Lauf, nachdem du dich geteilt hast.', symbol: 'split', kategorie: 'ueberleben', seltenheit: 'ungewoehnlich', ziel: 1,
    wert: (w, c) => (c.splitWin || w.splitWin ? 1 : 0), fehlt: (_v, w) => (w.usedSplit ? 'Gewinne den Lauf' : 'Teile dich und gewinne') }),
  erfolg({ id: 'heallaw', name: 'Frisch geflickt', text: 'Heile deinen Blob, wenn es knapp wird.', symbol: 'heal', kategorie: 'ueberleben', seltenheit: 'gewoehnlich', ziel: 1,
    wert: (w, c) => (c.healedLow || w.healedLow ? 1 : 0), fehlt: fehltText('Heile dich bei wenig Leben') }),
  erfolg({ id: 'allkinds', name: 'Alle Arten getroffen', text: 'Begegne allen sechs Alien-Arten.', symbol: 'planet', kategorie: 'allgemein', seltenheit: 'ungewoehnlich', ziel: ARTEN_ZAHL, dna: 20,
    wert: (w, c) => new Set([...c.seen, ...w.seen]).size, fehlt: (v) => noch(ARTEN_ZAHL - v, 'Art', 'Arten') }),
  erfolg({ id: 'fullgear', name: 'Volle Ausrüstung', text: 'Trage sechs Teile zugleich.', symbol: 'dna', kategorie: 'mutation', seltenheit: 'selten', ziel: MAX_TEILE,
    wert: (w, c) => Math.min(MAX_TEILE, max(c.bestParts, w.parts)), fehlt: (v) => noch(MAX_TEILE - v, 'Teil', 'Teile') }),
  erfolg({ id: 'stage1', name: 'Erste Stufe geschafft', text: 'Schließe eine Stufe ab.', symbol: 'sprout', kategorie: 'allgemein', seltenheit: 'gewoehnlich', ziel: 1,
    wert: (w, c) => (max(c.bestStages, w.stufen) >= 1 ? 1 : 0), fehlt: fehltText('Schaff eine Stufe') }),
  erfolg({ id: 'win', name: 'Planetensieg', text: 'Gewinne einen Lauf.', symbol: 'sterne', kategorie: 'planeten', seltenheit: 'ungewoehnlich', ziel: 1, dna: 30,
    wert: (w, c) => (c.wins > 0 || w.win ? 1 : 0), fehlt: fehltText('Gewinne einen Lauf') }),
  erfolg({ id: 'boss', name: 'Großer Gegner', text: 'Besiege einen Elitegegner, Wächter oder Boss.', symbol: 'shield', kategorie: 'kampf', seltenheit: 'ungewoehnlich', ziel: 1, sterne: 4,
    wert: (w, c) => (max(c.bestSpecial, w.special) >= 1 ? 1 : 0), fehlt: fehltText('Besiege einen Elite oder Boss') }),
  erfolg({ id: 'level10', name: 'Level 10 erreicht', text: 'Erreiche Level 10 in einem Lauf.', symbol: 'kraft', kategorie: 'kampf', seltenheit: 'ungewoehnlich', ziel: 10,
    wert: (w, c) => Math.min(10, max(c.bestLevel, w.level)), fehlt: (v) => noch(10 - v, 'Level', 'Level') }),
  erfolg({ id: 'dna100', name: 'DNA-Sammler', text: 'Sammle 100 DNA in einem Lauf.', symbol: 'helix', kategorie: 'allgemein', seltenheit: 'ungewoehnlich', ziel: 100,
    wert: (w, c) => Math.min(100, max(c.bestRunDna, w.dna)), fehlt: (v) => noch(100 - v, 'DNA', 'DNA') }),
  erfolg({ id: 'crystals5', name: 'Kristallsammler', text: 'Finde 5 Kristalle in einem Lauf.', symbol: 'sterne', kategorie: 'geheimnisse', seltenheit: 'gewoehnlich', ziel: 5,
    wert: (w, c) => Math.min(5, max(c.bestCrystals, w.kristalle)), fehlt: (v) => noch(5 - v, 'Kristall', 'Kristalle') }),
];

const NEU: ErfolgDef[] = [
  // ---- Allgemein
  erfolg({ id: 'laeufer10', name: 'Zehn Läufe', text: 'Starte zehn Läufe.', symbol: 'sprout', kategorie: 'allgemein', seltenheit: 'gewoehnlich', ziel: 10,
    wert: (_w, c) => c.runs, fehlt: fehltZahl(10, 'Lauf', 'Läufe') }),
  erfolg({ id: 'laeufer50', name: 'Erfahrene Läuferin', text: 'Starte fünfzig Läufe.', symbol: 'sprout', kategorie: 'allgemein', seltenheit: 'selten', ziel: 50, kristalle: 5,
    wert: (_w, c) => c.runs, fehlt: fehltZahl(50, 'Lauf', 'Läufe') }),
  erfolg({ id: 'laeufer150', name: 'Unermüdlich', text: 'Starte einhundertfünfzig Läufe.', symbol: 'sprout', kategorie: 'allgemein', seltenheit: 'legendaer', ziel: 150, dna: 100, kristalle: 10,
    wert: (_w, c) => c.runs, fehlt: fehltZahl(150, 'Lauf', 'Läufe') }),
  erfolg({ id: 'killsGesamt100', name: 'Große Jagd', text: 'Besiege insgesamt einhundert Gegner.', symbol: 'target', kategorie: 'allgemein', seltenheit: 'gewoehnlich', ziel: 100,
    wert: (_w, c) => c.totalKills, fehlt: fehltZahl(100, 'Gegner', 'Gegner') }),
  erfolg({ id: 'killsGesamt1000', name: 'Beutezug', text: 'Besiege insgesamt eintausend Gegner.', symbol: 'target', kategorie: 'allgemein', seltenheit: 'selten', ziel: 1000, dna: 50,
    wert: (_w, c) => c.totalKills, fehlt: fehltZahl(1000, 'Gegner', 'Gegner') }),
  erfolg({ id: 'dnaGesamt500', name: 'DNA-Schatzkammer', text: 'Sammle insgesamt 500 DNA.', symbol: 'helix', kategorie: 'allgemein', seltenheit: 'selten', ziel: 500, dna: 25,
    wert: (_w, c) => c.totalDna, fehlt: fehltZahl(500, 'DNA', 'DNA') }),
  erfolg({ id: 'sammler25', name: 'Erfolgsjäger', text: 'Löse 25 Erfolge ein.', symbol: 'sterne', kategorie: 'allgemein', seltenheit: 'selten', ziel: 25, dna: 30,
    wert: (_w, c) => claimedZahl(c), fehlt: fehltZahl(25, 'Erfolg', 'Erfolge') }),
  erfolg({ id: 'sammler60', name: 'Sternensammler', text: 'Löse 60 Erfolge ein.', symbol: 'sterne', kategorie: 'allgemein', seltenheit: 'episch', ziel: 60, dna: 60, kristalle: 10,
    wert: (_w, c) => claimedZahl(c), fehlt: fehltZahl(60, 'Erfolg', 'Erfolge') }),
  erfolg({ id: 'sammler100', name: 'Legende der Sterne', text: 'Löse 100 Erfolge ein.', symbol: 'sterne', kategorie: 'allgemein', seltenheit: 'legendaer', ziel: 100, dna: 100, kristalle: 15,
    wert: (_w, c) => claimedZahl(c), fehlt: fehltZahl(100, 'Erfolg', 'Erfolge') }),
  // ---- Kampf
  erfolg({ id: 'kills25', name: 'Käferplage', text: 'Besiege 25 Gegner in einem Lauf.', symbol: 'target', kategorie: 'kampf', seltenheit: 'ungewoehnlich', ziel: 25,
    wert: (w, c) => max(c.bestKills, w.kills), fehlt: fehltZahl(25, 'Käfer', 'Käfer') }),
  erfolg({ id: 'kills50', name: 'Aufräumer', text: 'Besiege 50 Gegner in einem Lauf.', symbol: 'target', kategorie: 'kampf', seltenheit: 'selten', ziel: 50,
    wert: (w, c) => max(c.bestKills, w.kills), fehlt: fehltZahl(50, 'Käfer', 'Käfer') }),
  erfolg({ id: 'kills100', name: 'Feld geräumt', text: 'Besiege 100 Gegner in einem Lauf.', symbol: 'target', kategorie: 'kampf', seltenheit: 'episch', ziel: 100,
    wert: (w, c) => max(c.bestKills, w.kills), fehlt: fehltZahl(100, 'Käfer', 'Käfer') }),
  erfolg({ id: 'level20', name: 'Level 20 erreicht', text: 'Erreiche Level 20 in einem Lauf.', symbol: 'kraft', kategorie: 'kampf', seltenheit: 'selten', ziel: 20,
    wert: (w, c) => Math.min(20, max(c.bestLevel, w.level)), fehlt: fehltZahl(20, 'Level', 'Level') }),
  erfolg({ id: 'level30', name: 'Level 30 erreicht', text: 'Erreiche Level 30 in einem Lauf.', symbol: 'kraft', kategorie: 'kampf', seltenheit: 'episch', ziel: 30,
    wert: (w, c) => Math.min(30, max(c.bestLevel, w.level)), fehlt: fehltZahl(30, 'Level', 'Level') }),
  erfolg({ id: 'special5', name: 'Elitejäger', text: 'Besiege fünf Elitegegner, Wächter oder Bosse in einem Lauf.', symbol: 'shield', kategorie: 'kampf', seltenheit: 'selten', ziel: 5,
    wert: (w, c) => max(c.bestSpecial, w.special), fehlt: fehltZahl(5, 'Gegner', 'Gegner') }),
  erfolg({ id: 'specialTotal25', name: 'Kopfjäger', text: 'Besiege insgesamt 25 Elitegegner, Wächter oder Bosse.', symbol: 'shield', kategorie: 'kampf', seltenheit: 'episch', ziel: 25, dna: 40,
    wert: (_w, c) => c.totalSpecial, fehlt: fehltZahl(25, 'Gegner', 'Gegner') }),
  erfolg({ id: 'treffer100', name: 'Wuchtbrumme', text: 'Teile einen Treffer mit mindestens 100 Schaden aus.', symbol: 'crit', kategorie: 'kampf', seltenheit: 'ungewoehnlich', ziel: 100,
    wert: (_w, c) => c.bestTopHit, fehlt: fehltZahl(100, 'Schaden', 'Schaden') }),
  erfolg({ id: 'treffer400', name: 'Kolossaler Hieb', text: 'Teile einen Treffer mit mindestens 400 Schaden aus.', symbol: 'crit', kategorie: 'kampf', seltenheit: 'episch', ziel: 400,
    wert: (_w, c) => c.bestTopHit, fehlt: fehltZahl(400, 'Schaden', 'Schaden') }),
  // ---- Überleben
  erfolg({ id: 'heal10', name: 'Flickwerk', text: 'Heile dich zehnmal bei knappem Leben.', symbol: 'heal', kategorie: 'ueberleben', seltenheit: 'ungewoehnlich', ziel: 10,
    wert: (_w, c) => c.healLowCount, fehlt: fehltZahl(10, 'Heilung', 'Heilungen') }),
  erfolg({ id: 'heal50', name: 'Unverwüstlich', text: 'Heile dich fünfzigmal bei knappem Leben.', symbol: 'heal', kategorie: 'ueberleben', seltenheit: 'selten', ziel: 50,
    wert: (_w, c) => c.healLowCount, fehlt: fehltZahl(50, 'Heilung', 'Heilungen') }),
  erfolg({ id: 'split5', name: 'Zellteilung', text: 'Gewinne fünf Läufe, nachdem du dich geteilt hast.', symbol: 'split', kategorie: 'ueberleben', seltenheit: 'ungewoehnlich', ziel: 5,
    wert: (_w, c) => c.splitWins, fehlt: fehltZahl(5, 'Sieg', 'Siege') }),
  erfolg({ id: 'siege10', name: 'Zehn Siege', text: 'Gewinne zehn Läufe.', symbol: 'sterne', kategorie: 'ueberleben', seltenheit: 'ungewoehnlich', ziel: 10,
    wert: (_w, c) => c.wins, fehlt: fehltZahl(10, 'Sieg', 'Siege') }),
  erfolg({ id: 'siege50', name: 'Fünfzig Siege', text: 'Gewinne fünfzig Läufe.', symbol: 'sterne', kategorie: 'ueberleben', seltenheit: 'selten', ziel: 50, dna: 40,
    wert: (_w, c) => c.wins, fehlt: fehltZahl(50, 'Sieg', 'Siege') }),
  erfolg({ id: 'siege200', name: 'Unbesiegbar', text: 'Gewinne zweihundert Läufe.', symbol: 'sterne', kategorie: 'ueberleben', seltenheit: 'legendaer', ziel: 200, dna: 100, kristalle: 15,
    wert: (_w, c) => c.wins, fehlt: fehltZahl(200, 'Sieg', 'Siege') }),
  erfolg({ id: 'knappEntkommen', name: 'Knapp entkommen', text: 'Gewinne einen Lauf mit weniger als 12 % Leben.', symbol: 'heart', kategorie: 'ueberleben', seltenheit: 'selten', ziel: 1,
    wert: (_w, c) => c.winsLowHp, fehlt: fehltText('Gewinne mit unter 12 % Leben') }),
  // ---- Evolution
  erfolg({ id: 'evo1', name: 'Erste Entwicklung', text: 'Investiere deinen ersten Evolutions-Rang.', symbol: 'sprout', kategorie: 'evolution', seltenheit: 'gewoehnlich', ziel: 1,
    wert: () => (evoSumme().stufen >= 1 ? 1 : 0), fehlt: fehltText('Investiere einen Skillpunkt') }),
  erfolg({ id: 'evo25', name: 'Ausgeprägt', text: 'Investiere 25 Evolutions-Ränge.', symbol: 'sprout', kategorie: 'evolution', seltenheit: 'ungewoehnlich', ziel: 25,
    wert: () => Math.min(25, evoSumme().stufen), fehlt: fehltZahl(25, 'Rang', 'Ränge') }),
  erfolg({ id: 'evo100', name: 'Weit entwickelt', text: 'Investiere 100 Evolutions-Ränge.', symbol: 'sprout', kategorie: 'evolution', seltenheit: 'selten', ziel: 100, dna: 30,
    wert: () => Math.min(100, evoSumme().stufen), fehlt: fehltZahl(100, 'Rang', 'Ränge') }),
  erfolg({ id: 'evo250', name: 'Vollendete Evolution', text: 'Erwirb 250 dauerhafte Skillpunkte.', symbol: 'sprout', kategorie: 'evolution', seltenheit: 'legendaer', ziel: 250, dna: 100, kristalle: 10,
    wert: () => Math.min(250, punkteStand().verdient), fehlt: fehltZahl(250, 'Punkt', 'Punkte') }),
  erfolg({ id: 'pfadVoll', name: 'Ein Pfad gemeistert', text: 'Bringe einen der fünf Evolutionspfade auf 70 Punkte.', symbol: 'sprout', kategorie: 'evolution', seltenheit: 'selten', ziel: 1,
    wert: () => (ZWEIGE.some((z) => punkteImPfad(z.id) >= 70) ? 1 : 0), fehlt: (v, _w, c) => `Höchster Pfad: ${Math.max(...ZWEIGE.map((z) => punkteImPfad(z.id)))}/70` }),
  erfolg({ id: 'dreiPfade', name: 'Drei Pfade gemeistert', text: 'Bringe drei Evolutionspfade auf jeweils 70 Punkte.', symbol: 'sprout', kategorie: 'evolution', seltenheit: 'episch', ziel: 3, kristalle: 10,
    wert: () => ZWEIGE.filter((z) => punkteImPfad(z.id) >= 70).length, fehlt: fehltZahl(3, 'Pfad', 'Pfade') }),
  erfolg({ id: 'ersterHybrid', name: 'Biologische Brücke', text: 'Erwirb deine erste Hybrid-Synergie.', symbol: 'dna', kategorie: 'evolution', seltenheit: 'ungewoehnlich', ziel: 1,
    wert: () => (EVO_KNOTEN.some((k) => k.art === 'hybrid' && stufeVon(k.id) > 0) ? 1 : 0), fehlt: fehltText('Erwirb eine Hybrid-Synergie') }),
  erfolg({ id: 'alleHybride', name: 'Netz des Lebens', text: 'Erwirb alle zehn Hybrid-Synergien.', symbol: 'dna', kategorie: 'evolution', seltenheit: 'episch', ziel: 10,
    wert: () => EVO_KNOTEN.filter((k) => k.art === 'hybrid' && stufeVon(k.id) > 0).length, fehlt: fehltZahl(10, 'Hybrid', 'Hybride') }),
  // ---- Herausforderungen
  erfolg({ id: 'ohneHeilung', name: 'Ohne Flickwerk', text: 'Gewinne einen Lauf, ohne ein einziges Mal zu heilen.', symbol: 'shield', kategorie: 'herausforderungen', seltenheit: 'ungewoehnlich', ziel: 1,
    wert: (_w, c) => (c.winsNoHeal > 0 ? 1 : 0), fehlt: fehltText('Gewinne ohne Heilung') }),
  erfolg({ id: 'ohneSpezial', name: 'Nur mit den Händen', text: 'Gewinne einen Lauf, ohne die Spezialfähigkeit zu benutzen.', symbol: 'sword', kategorie: 'herausforderungen', seltenheit: 'selten', ziel: 1,
    wert: (_w, c) => (c.winsNoSpecial > 0 ? 1 : 0), fehlt: fehltText('Gewinne ohne Spezialfähigkeit') }),
  erfolg({ id: 'schnell60', name: 'Zügig', text: 'Gewinne einen Lauf in unter 60 Sekunden.', symbol: 'zeit', kategorie: 'herausforderungen', seltenheit: 'selten', ziel: 1,
    wert: (_w, c) => (c.fastestWin > 0 && c.fastestWin < 60 ? 1 : 0), fehlt: (_v, _w, c) => c.fastestWin > 0 ? `Schnellster Sieg: ${Math.round(c.fastestWin)} s (Ziel unter 60 s)` : 'Gewinne einen Lauf in unter 60 s' }),
  erfolg({ id: 'schnell40', name: 'Blitzsieg', text: 'Gewinne einen Lauf in unter 40 Sekunden.', symbol: 'zeit', kategorie: 'herausforderungen', seltenheit: 'episch', ziel: 1,
    wert: (_w, c) => (c.fastestWin > 0 && c.fastestWin < 40 ? 1 : 0), fehlt: (_v, _w, c) => c.fastestWin > 0 ? `Schnellster Sieg: ${Math.round(c.fastestWin)} s (Ziel unter 40 s)` : 'Gewinne einen Lauf in unter 40 s' }),
  erfolg({ id: 'expedition1', name: 'Expedition bestanden', text: 'Gewinne eine Expedition.', symbol: 'planet', kategorie: 'herausforderungen', seltenheit: 'selten', ziel: 1, dna: 30, kristalle: 5,
    wert: (_w, c) => (c.expeditionWins > 0 ? 1 : 0), fehlt: fehltText('Gewinne eine Expedition') }),
  erfolg({ id: 'expedition10', name: 'Weltenbummler', text: 'Gewinne zehn Expeditionen.', symbol: 'planet', kategorie: 'herausforderungen', seltenheit: 'legendaer', ziel: 10, dna: 80, kristalle: 10,
    wert: (_w, c) => c.expeditionWins, fehlt: fehltZahl(10, 'Expedition', 'Expeditionen') }),
  erfolg({ id: 'missionen10', name: 'Missionsprofi', text: 'Gewinne zehn Einzelmissionen.', symbol: 'target', kategorie: 'herausforderungen', seltenheit: 'selten', ziel: 10,
    wert: (_w, c) => c.missionWins, fehlt: fehltZahl(10, 'Mission', 'Missionen') }),
  erfolg({ id: 'missionen50', name: 'Missionslegende', text: 'Gewinne fünfzig Einzelmissionen.', symbol: 'target', kategorie: 'herausforderungen', seltenheit: 'episch', ziel: 50, dna: 50,
    wert: (_w, c) => c.missionWins, fehlt: fehltZahl(50, 'Mission', 'Missionen') }),
  // ---- Geheimnisse
  erfolg({ id: 'secret1', name: 'Geheimnis entdeckt', text: 'Finde ein Geheimnis in der Welt.', symbol: 'target', kategorie: 'geheimnisse', seltenheit: 'gewoehnlich', ziel: 1,
    wert: (_w, c) => (c.secretCount > 0 ? 1 : 0), fehlt: fehltText('Finde ein Geheimnis') }),
  erfolg({ id: 'secret5', name: 'Geheimnissammler', text: 'Finde fünf Geheimnisse.', symbol: 'target', kategorie: 'geheimnisse', seltenheit: 'ungewoehnlich', ziel: 5,
    wert: (_w, c) => c.secretCount, fehlt: fehltZahl(5, 'Geheimnis', 'Geheimnisse') }),
  erfolg({ id: 'secret15', name: 'Geheimnisjäger', text: 'Finde fünfzehn Geheimnisse.', symbol: 'target', kategorie: 'geheimnisse', seltenheit: 'selten', ziel: 15,
    freischaltung: { art: 'planet', id: 'kristallgarten', text: 'Öffnet Kristallgarten dauerhaft' },
    wert: (_w, c) => c.secretCount, fehlt: fehltZahl(15, 'Geheimnis', 'Geheimnisse') }),
  erfolg({ id: 'secret40', name: 'Herr der Geheimnisse', text: 'Finde vierzig Geheimnisse.', symbol: 'target', kategorie: 'geheimnisse', seltenheit: 'episch', ziel: 40, dna: 40, kristalle: 10,
    wert: (_w, c) => c.secretCount, fehlt: fehltZahl(40, 'Geheimnis', 'Geheimnisse') }),
  erfolg({ id: 'artefakt1', name: 'Artefakt gefunden', text: 'Sammle ein Artefakt.', symbol: 'stern', kategorie: 'geheimnisse', seltenheit: 'gewoehnlich', ziel: 1,
    wert: (_w, c) => (c.artefactCount > 0 ? 1 : 0), fehlt: fehltText('Sammle ein Artefakt') }),
  erfolg({ id: 'artefakt10', name: 'Artefaktsammler', text: 'Sammle insgesamt zehn Artefakte.', symbol: 'stern', kategorie: 'geheimnisse', seltenheit: 'ungewoehnlich', ziel: 10,
    wert: (_w, c) => c.artefactCount, fehlt: fehltZahl(10, 'Artefakt', 'Artefakte') }),
  erfolg({ id: 'artefakt3', name: 'Dreifaches Glück', text: 'Halte alle drei Artefakte in einem Lauf.', symbol: 'stern', kategorie: 'geheimnisse', seltenheit: 'selten', ziel: 3,
    wert: (_w, c) => c.bestArtefacts, fehlt: fehltZahl(3, 'Artefakt', 'Artefakte') }),
  erfolg({ id: 'kristall50', name: 'Kristallhort', text: 'Finde insgesamt 50 Kristalle.', symbol: 'sterne', kategorie: 'geheimnisse', seltenheit: 'ungewoehnlich', ziel: 50,
    wert: (_w, c) => c.totalCrystals, fehlt: fehltZahl(50, 'Kristall', 'Kristalle') }),
  erfolg({ id: 'kristall250', name: 'Kristallkönigin', text: 'Finde insgesamt 250 Kristalle.', symbol: 'sterne', kategorie: 'geheimnisse', seltenheit: 'selten', ziel: 250, kristalle: 10,
    wert: (_w, c) => c.totalCrystals, fehlt: fehltZahl(250, 'Kristall', 'Kristalle') }),
];

// ---- Charaktermeisterschaft (3 Helden × 3 Stufen + alle Helden)
const CHARAKTER: ErfolgDef[] = [
  ...HERO_IDS.flatMap((id): ErfolgDef[] => {
    const name = HEROES[id].name;
    return [
      erfolg({ id: `char_${id}_run`, name: `${name}: Erste Schritte`, text: `Starte einen Lauf mit ${name}.`, symbol: 'heart', kategorie: 'charakter', seltenheit: 'gewoehnlich', ziel: 1,
        wert: (_w, c) => (c.heroRuns[id] ?? 0) > 0 ? 1 : 0, fehlt: fehltText(`Spiele einen Lauf mit ${name}`), farbe: HEROES[id].look.skin }),
      erfolg({ id: `char_${id}_win10`, name: `${name}: Zehn Siege`, text: `Gewinne zehn Läufe mit ${name}.`, symbol: 'heart', kategorie: 'charakter', seltenheit: 'selten', ziel: 10,
        wert: (_w, c) => c.heroWins[id] ?? 0, fehlt: fehltZahl(10, 'Sieg', 'Siege'), farbe: HEROES[id].look.skin }),
      erfolg({ id: `char_${id}_win50`, name: `${name}: Fünfzig Siege`, text: `Gewinne fünfzig Läufe mit ${name}.`, symbol: 'heart', kategorie: 'charakter', seltenheit: 'episch', ziel: 50, dna: 40,
        wert: (_w, c) => c.heroWins[id] ?? 0, fehlt: fehltZahl(50, 'Sieg', 'Siege'), farbe: HEROES[id].look.skin }),
    ];
  }),
  erfolg({ id: 'alleHelden', name: 'Drei Gesichter', text: 'Gewinne je einen Lauf mit UMA, PIP und BORK.', symbol: 'heart', kategorie: 'charakter', seltenheit: 'selten', ziel: 3,
    wert: (_w, c) => HERO_IDS.filter((id) => (c.heroWins[id] ?? 0) > 0).length, fehlt: fehltZahl(3, 'Held', 'Helden') }),
];

// ---- Planeten (ein Sieg je Planet + alle)
const PLANETEN: ErfolgDef[] = [
  ...PLANET_IDS.map((pid, i): ErfolgDef => {
    const ra: SeltenheitId = i < 5 ? 'selten' : i < 10 ? 'episch' : 'legendaer';
    const nm = planetName(pid);
    return erfolg({ id: `planet_${pid}`, name: `Sieg auf ${nm}`, text: `Gewinne einen Lauf auf ${nm}.`, symbol: 'planet', kategorie: 'planeten', seltenheit: ra, ziel: 1,
      wert: (_w, c) => ((c.planetsWon[pid] ?? 0) > 0 ? 1 : 0), fehlt: fehltText(`Gewinne auf ${nm}`) });
  }),
  erfolg({ id: 'allePlaneten', name: 'Herrin der Welten', text: 'Gewinne auf allen fünfzehn Planeten.', symbol: 'planet', kategorie: 'planeten', seltenheit: 'legendaer', ziel: PLANET_IDS.length, dna: 150, kristalle: 20,
    wert: (_w, c) => PLANET_IDS.filter((pid) => (c.planetsWon[pid] ?? 0) > 0).length, fehlt: fehltZahl(PLANET_IDS.length, 'Planet', 'Planeten') }),
];

// ---- Mutationsmeisterschaft: jede der 13 Mutationen mit 3 langfristigen Stufen (offensiv: Schaden, passiv: Einsätze)
const MEISTER_ZIELE = { offensiv: [400, 3000, 12000], passiv: [3, 15, 50] } as const;
const MEISTER_STUFEN: readonly { nr: 1 | 2 | 3; name: string; seltenheit: SeltenheitId }[] = [
  { nr: 1, name: 'I', seltenheit: 'gewoehnlich' },
  { nr: 2, name: 'II', seltenheit: 'selten' },
  { nr: 3, name: 'III', seltenheit: 'episch' },
];
export function meisterZiel(part: PartId, stufe: 1 | 2 | 3): number {
  const off = (PARTS[part].power ?? 0) > 0;
  return (off ? MEISTER_ZIELE.offensiv : MEISTER_ZIELE.passiv)[stufe - 1];
}
export function meisterWert(part: PartId, stufe: 1 | 2 | 3, c: ErfolgStand): number {
  const off = (PARTS[part].power ?? 0) > 0;
  return Math.min(meisterZiel(part, stufe), off ? (c.mutDamage[part] ?? 0) : (c.mutRuns[part] ?? 0));
}
const MEISTERSCHAFT: ErfolgDef[] = [
  ...MUTATION_IDS.flatMap((part): ErfolgDef[] => {
    const off = (PARTS[part].power ?? 0) > 0, pname = PARTS[part].name, farbe = PARTS[part].colour;
    return MEISTER_STUFEN.map((st) => {
      const ziel = meisterZiel(part, st.nr);
      return erfolg({
        id: `meister_${part}_${st.nr}`, name: `${pname}: Meister ${st.name}`,
        text: off ? `Verursache ${ziel.toLocaleString('de-DE')} Schaden mit ${pname}.` : `Nutze ${pname} in ${ziel} Läufen.`,
        symbol: 'dna', kategorie: 'mutation', seltenheit: st.seltenheit, ziel, farbe,
        dna: st.nr === 3 ? 20 : undefined,
        wert: (_w, c) => meisterWert(part, st.nr, c),
        fehlt: (wert) => off ? noch(Math.max(0, Math.ceil(ziel - wert)), 'Schaden', 'Schaden') : noch(Math.max(0, Math.ceil(ziel - wert)), 'Lauf', 'Läufe'),
      });
    });
  }),
  erfolg({ id: 'meister3', name: 'Drei Mutationen gemeistert', text: 'Meistere drei Mutationen auf Stufe I.', symbol: 'dna', kategorie: 'mutation', seltenheit: 'ungewoehnlich', ziel: 3,
    wert: (_w, c) => MUTATION_IDS.filter((p) => meisterWert(p, 1, c) >= meisterZiel(p, 1)).length, fehlt: fehltZahl(3, 'Mutation', 'Mutationen') }),
  erfolg({ id: 'meisterAlle', name: 'Herrin aller Mutationen', text: 'Meistere alle dreizehn Mutationen auf Stufe I.', symbol: 'dna', kategorie: 'mutation', seltenheit: 'episch', ziel: MUTATION_IDS.length, dna: 50, kristalle: 10,
    wert: (_w, c) => MUTATION_IDS.filter((p) => meisterWert(p, 1, c) >= meisterZiel(p, 1)).length, fehlt: fehltZahl(MUTATION_IDS.length, 'Mutation', 'Mutationen') }),
  erfolg({ id: 'meisterLegende', name: 'Lebende Legende', text: 'Bringe eine Mutation auf Meisterstufe III.', symbol: 'dna', kategorie: 'mutation', seltenheit: 'legendaer', ziel: 1, dna: 60, kristalle: 10,
    wert: (_w, c) => (MUTATION_IDS.some((p) => meisterWert(p, 3, c) >= meisterZiel(p, 3)) ? 1 : 0), fehlt: fehltText('Bringe eine Mutation auf Stufe III') }),
];

// ---- DIE Liste (erste sechs = alte Abzeichen-Reihenfolge für die Pause und Prüfungen)
export const ERFOLGE: readonly ErfolgDef[] = [...ALT, ...NEU, ...CHARAKTER, ...PLANETEN, ...MEISTERSCHAFT];
const NACH_ID = new Map(ERFOLGE.map((e) => [e.id, e]));
export function erfolgDef(id: string): ErfolgDef | undefined { return NACH_ID.get(id); }

// ---------------------------------------------------------------- Sichern (idempotent je Sim)
interface LaufSpur {
  kills: number; dna: number; crystals: number; stages: number; special: number;
  secrets: Set<string>; artefacts: Set<string>; heals: number; healLows: number;
  parts: Set<string>; damage: Record<string, number>; minHp: number; topHit: number;
}
const spuren = new WeakMap<object, LaufSpur>();
const winSchon = new WeakSet<object>();
const neueSpur = (): LaufSpur => ({ kills: 0, dna: 0, crystals: 0, stages: 0, special: 0, secrets: new Set(), artefacts: new Set(), heals: 0, healLows: 0, parts: new Set(), damage: {}, minHp: 1, topHit: 0 });

/** Lauf-Bestwerte und Langzeit-Zähler in den gespeicherten Stand übernehmen; schreibt nur, wenn sich etwas ändert.
 *  Gibt neu geschaffene Erfolge zurück. Ein Sim wird je Ereignis nur einmal gezählt (auch bei mehrfachem Aufruf). */
export function erfolgeSichern(sim: Sim): string[] {
  ensure();
  const w = laufWerte(sim);
  const c = lies();
  const vorher = JSON.stringify(c);
  let sp = spuren.get(sim);
  if (!sp) { sp = neueSpur(); spuren.set(sim, sp); c.heroRuns[w.hero] = (c.heroRuns[w.hero] ?? 0) + 1; }
  // Lauf-Minimum an Leben (für „Knapp entkommen“, auch wenn nur alle 0,5 s gesichert wird)
  const main = sim.main;
  if (main && main.max > 0 && main.alive) sp.minHp = Math.min(sp.minHp, Math.max(0, main.hp / main.max));
  // Zuwächse dieses Laufs
  if (w.kills > sp.kills) { c.totalKills += w.kills - sp.kills; sp.kills = w.kills; }
  if (w.dna > sp.dna) { c.totalDna += w.dna - sp.dna; sp.dna = w.dna; }
  if (w.kristalle > sp.crystals) { c.totalCrystals += w.kristalle - sp.crystals; sp.crystals = w.kristalle; }
  if (w.stufen > sp.stages) { c.totalStages += w.stufen - sp.stages; sp.stages = w.stufen; }
  if (w.special > sp.special) { c.totalSpecial += w.special - sp.special; sp.special = w.special; }
  for (const sid of w.secretIds) if (!sp.secrets.has(sid)) { sp.secrets.add(sid); c.secretCount += 1; if (!c.secrets.includes(sid)) c.secrets.push(sid); }
  for (const aid of w.artefactIds) if (!sp.artefacts.has(aid)) { sp.artefacts.add(aid); c.artefactCount += 1; if (!c.artefacts.includes(aid)) c.artefacts.push(aid); }
  if (w.heals > sp.heals) { c.healCount += w.heals - sp.heals; sp.heals = w.heals; }
  if (w.healLows > sp.healLows) { c.healLowCount += w.healLows - sp.healLows; sp.healLows = w.healLows; }
  for (const p of w.owned) {
    if (p === 'tackle' || !(p in PARTS) || sp.parts.has(p)) continue;
    sp.parts.add(p); c.mutRuns[p as PartId] = (c.mutRuns[p as PartId] ?? 0) + 1;
  }
  for (const part of MUTATION_IDS) {
    const jetzt = Math.max(0, Math.round(w.damage[part] ?? 0)), alt = sp.damage[part] ?? 0;
    if (jetzt > alt) { c.mutDamage[part] = (c.mutDamage[part] ?? 0) + (jetzt - alt); sp.damage[part] = jetzt; }
  }
  if (w.topHit > sp.topHit) { sp.topHit = w.topHit; c.bestTopHit = Math.max(c.bestTopHit, w.topHit); }
  // alte Bestwerte
  c.bestKills = max(c.bestKills, w.kills);
  c.bestParts = Math.min(MAX_TEILE, max(c.bestParts, w.parts));
  c.bestLevel = Math.min(99, max(c.bestLevel, w.level));
  c.bestRunDna = max(c.bestRunDna, w.dna);
  c.bestCrystals = max(c.bestCrystals, w.kristalle);
  c.bestStages = max(c.bestStages, w.stufen);
  c.bestSpecial = max(c.bestSpecial, w.special);
  c.bestArtefacts = max(c.bestArtefacts, w.artefacts);
  c.bestRunSecrets = max(c.bestRunSecrets, w.secrets);
  if (w.seen.length) c.seen = [...new Set([...c.seen, ...w.seen])];
  if (w.healedLow) c.healedLow = true;
  if (w.splitWin) c.splitWin = true;
  // Sieg genau einmal je Sim
  if (w.win && !winSchon.has(sim)) {
    winSchon.add(sim);
    c.wins += 1;
    c.heroWins[w.hero] = (c.heroWins[w.hero] ?? 0) + 1;
    c.planetsWon[w.planet] = (c.planetsWon[w.planet] ?? 0) + 1;
    if (w.usedSplit) c.splitWins += 1;
    if (w.heals === 0) c.winsNoHeal += 1;
    if (w.specials === 0) c.winsNoSpecial += 1;
    if (sp.minHp < 0.12) c.winsLowHp += 1;
    if (w.expedition) c.expeditionWins += 1;
    if (w.einzel) c.missionWins += 1;
    if (w.time > 0 && (c.fastestWin === 0 || w.time < c.fastestWin)) c.fastestWin = Math.round(w.time * 10) / 10;
  }
  c.version = 2;
  const neu: string[] = [];
  for (const e of ERFOLGE) {
    if (c.unlocked[e.id] !== undefined) continue;
    if (e.wert(w, c) >= e.ziel) { c.unlocked[e.id] = Date.now(); neu.push(e.id); }
  }
  if (JSON.stringify(c) !== vorher) { current = sanitizeErfolge(c); schreib(current); }
  return neu;
}

/** ein neuer Spieler-Lauf beginnt: `runs` + 1, „Erste Landung“ ist damit geschafft */
export function erfolgeLaufStart(): void {
  ensure();
  const c = lies();
  c.runs += 1;
  if (c.unlocked.landung === undefined) c.unlocked.landung = Date.now();
  schreib(sanitizeErfolge(c));
}

// ---------------------------------------------------------------- Einlösen (einmalig)
export interface ClaimErgebnis { ok: boolean; grund?: 'unbekannt' | 'offen' | 'schon'; id: string; sterne?: number; dna?: number; kristalle?: number; freischaltung?: string }
function wendeFreischaltungAn(f: ErfolgFreischaltung): void {
  if (f.art === 'planet') aendereFreischalt((d) => { d.planeten[f.id] = true; });
  else if (f.art === 'mod') aendereFreischalt((d) => {
    if (d.mods === null) return;
    if (!d.mods.includes(f.id as never)) d.mods = [...d.mods, f.id as never];
  });
}

/** Belohnung EINES Erfolgs einlösen – genau einmal. Auch live erfüllte Erfolge (z. B. Evolution) werden dabei als geschafft übernommen. */
export function claimErfolg(id: string): ClaimErgebnis {
  ensure();
  const def = erfolgDef(id);
  if (!def) return { ok: false, grund: 'unbekannt', id };
  const c = lies();
  if (c.claimed[id] !== undefined) return { ok: false, grund: 'schon', id };
  if (c.unlocked[id] === undefined) {
    if (def.wert(leererLauf(), c) >= def.ziel) c.unlocked[id] = Date.now();
    else return { ok: false, grund: 'offen', id };
  }
  c.claimed[id] = Date.now();
  schreib(sanitizeErfolge(c));
  if (def.sterne > 0) gibSterne(def.sterne);
  if (def.dna && def.dna > 0) gibDna(def.dna);
  if (def.kristalle && def.kristalle > 0) bucheKristalle(def.kristalle);
  if (def.freischaltung) wendeFreischaltungAn(def.freischaltung);
  return { ok: true, id, sterne: def.sterne, dna: def.dna, kristalle: def.kristalle, freischaltung: def.freischaltung?.text };
}

/** alle fertigen, noch nicht eingelösten Erfolge auf einmal einlösen; gibt die Ergebnisse zurück */
export function claimAlle(): ClaimErgebnis[] {
  ensure();
  const c = lies(), out: ClaimErgebnis[] = [];
  for (const e of ERFOLGE) {
    if (c.claimed[e.id] !== undefined) continue;
    if (c.unlocked[e.id] === undefined && e.wert(leererLauf(), c) < e.ziel) continue;
    const r = claimErfolg(e.id);
    if (r.ok) out.push(r);
  }
  return out;
}

// ---------------------------------------------------------------- Fortschritt & Ansicht
export interface NaechsterErfolg {
  id: string; name: string; text: string;
  wert: number; ziel: number;
  anteil: number; anzeige: string; fehlt: string;
}
/** alle offenen Erfolge mit Fortschritt, die nächsten zuerst (kleinster fehlender Anteil) */
export function erfolgeFortschritt(w: LaufWerte, c: ErfolgStand = erfolgeStand()): NaechsterErfolg[] {
  const offen: { e: ErfolgDef; wert: number; rest: number; i: number }[] = [];
  ERFOLGE.forEach((e, i) => {
    if (c.unlocked[e.id] !== undefined) return;
    const wert = Math.max(0, Math.min(e.ziel, Math.round(e.wert(w, c))));
    if (wert >= e.ziel) return;
    offen.push({ e, wert, rest: (e.ziel - wert) / e.ziel, i });
  });
  offen.sort((a, b) => a.rest - b.rest || a.i - b.i);
  return offen.map(({ e, wert }) => ({
    id: e.id, name: e.name, text: e.text, wert, ziel: e.ziel,
    anteil: wert / e.ziel, anzeige: `${wert}/${e.ziel}`, fehlt: e.fehlt(wert, w, c),
  }));
}
/** Gespräch 11 (Fassung 59): einen Erfolg in die Top 3 anheften / abheften; bei vollen 3 weicht der älteste. Gibt den neuen Zustand zurück. */
export function erfolgAnheften(id: string): boolean {
  ensure();
  const c = lies();
  if (!NACH_ID.has(id)) return false;
  const i = c.top3.indexOf(id);
  if (i >= 0) c.top3.splice(i, 1);
  else { if (c.top3.length >= 3) c.top3.shift(); c.top3.push(id); }
  schreib(sanitizeErfolge(c));
  return c.top3.includes(id);
}
/** die angehefteten Top-3-IDs (Reihenfolge) */
export function erfolgeTop3(c: ErfolgStand = erfolgeStand()): string[] { ensure(); return [...(c_top3(c))]; }
const c_top3 = (c: ErfolgStand): string[] => (Array.isArray(c.top3) ? c.top3 : []);

/** die `anzahl` Erfolge für links/Pause: zuerst die angehefteten, dann mit den nächsten offenen auffüllen (ein angehefteter Geschaffter bleibt mit vollem Balken) */
export function erfolgeNaechste(sim: Sim, anzahl = 3, c?: ErfolgStand): NaechsterErfolg[] {
  ensure();
  const stand = c ?? erfolgeStand();
  const w = laufWerte(sim), offen = erfolgeFortschritt(w, stand), out: NaechsterErfolg[] = [];
  for (const id of c_top3(stand)) {
    if (out.length >= anzahl) break;
    const def = erfolgDef(id); if (!def || out.some((e) => e.id === id)) continue;
    const e = offen.find((x) => x.id === id);
    out.push(e ?? { id, name: def.name, text: def.text, wert: def.ziel, ziel: def.ziel, anteil: 1, anzeige: `${def.ziel}/${def.ziel}`, fehlt: 'Geschafft' });
  }
  for (const e of offen) { if (out.length >= anzahl) break; if (!out.some((x) => x.id === e.id)) out.push(e); }
  return out;
}
/** sind alle Erfolge geschafft? */
export function alleErfolgeGeschafft(c: ErfolgStand = erfolgeStand()): boolean {
  return ERFOLGE.every((e) => c.unlocked[e.id] !== undefined);
}

export interface ErfolgSicht {
  def: ErfolgDef; wert: number; ziel: number; anteil: number; anzeige: string; fehlt: string;
  fertig: boolean; eingeloest: boolean; claimedAt: number;
  belohnungen: { sterne: number; dna: number; kristalle: number; freischaltung?: ErfolgFreischaltung };
}
/** alle Erfolge mit Fortschritt, fertig/eingelöst und Belohnungen – für die Erfolgsseite */
export function erfolgeUebersicht(w: LaufWerte = leererLauf(), c: ErfolgStand = erfolgeStand()): ErfolgSicht[] {
  return ERFOLGE.map((def) => {
    const roh = Math.max(0, Math.min(def.ziel, Math.round(def.wert(w, c))));
    const eingeloest = c.claimed[def.id] !== undefined;
    const gespeichert = c.unlocked[def.id] !== undefined;
    const fertig = gespeichert || roh >= def.ziel;
    const wert = eingeloest ? def.ziel : roh;
    return {
      def, wert, ziel: def.ziel, anteil: def.ziel > 0 ? Math.min(1, wert / def.ziel) : 0,
      anzeige: `${wert}/${def.ziel}`, fehlt: fertig ? '' : def.fehlt(wert, w, c),
      fertig, eingeloest, claimedAt: c.claimed[def.id] ?? 0,
      belohnungen: { sterne: def.sterne, dna: def.dna ?? 0, kristalle: def.kristalle ?? 0, freischaltung: def.freischaltung },
    };
  });
}
/** die 3 Erfolge für die linke Spalte der Erfolgsseite: angeheftete zuerst, sonst die nächsten offenen (nach fehlendem Anteil) */
export function erfolgeTopAuswahl(sicht: readonly ErfolgSicht[], anzahl = 3, top3: readonly string[] = erfolgeTop3()): ErfolgSicht[] {
  const byId = new Map(sicht.map((s, i) => [s.def.id, { s, i }])), out: ErfolgSicht[] = [], used = new Set<string>();
  for (const id of top3) {
    if (out.length >= anzahl) break;
    const hit = byId.get(id); if (hit && !used.has(id)) { out.push(hit.s); used.add(id); }
  }
  const offen = sicht.map((s, i) => ({ s, i })).filter(({ s }) => !s.fertig && !used.has(s.def.id))
    .sort((a, b) => ((a.s.ziel - a.s.wert) / Math.max(1, a.s.ziel) - (b.s.ziel - b.s.wert) / Math.max(1, b.s.ziel)) || a.i - b.i);
  for (const { s } of offen) { if (out.length >= anzahl) break; out.push(s); used.add(s.def.id); }
  return out;
}

/** wie viele fertige Erfolge warten auf das Einlösen? (Punkt an der Lobby-Kachel) */
export function erfolgeEinloesbar(c: ErfolgStand = erfolgeStand()): number {
  let n = 0;
  for (const e of ERFOLGE) {
    if (c.claimed[e.id] !== undefined) continue;
    if (c.unlocked[e.id] !== undefined || e.wert(leererLauf(), c) >= e.ziel) n++;
  }
  return n;
}
/** Summe aller Sterne, die aus Erfolgen schon eingelöst wurden (für Übersicht/Tests) */
export function eingeloesteSterne(c: ErfolgStand = erfolgeStand()): number {
  let s = 0;
  for (const [id] of Object.entries(c.claimed)) { const e = erfolgDef(id); if (e) s += e.sterne; }
  return s;
}
