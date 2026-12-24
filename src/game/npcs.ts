/** Auftrag 006 Schritt 1: zentraler NPC-Katalog und NPC-Begegnungen (reine Daten/Logik, kein DOM, kein three).
 *
 * - **NPC-Katalog** (`NpcDef`): wiederverwendbare Figuren mit fester Funktion:
 *   - `haendler`: Sortiment mit Preisen (Kauf freiwillig, nur vorhandene Währungen DNA/Kristalle/Sterne; siehe npcbegegnungen.ts)
 *   - `artefakt`: Artefakthändler (Artefakte gegen Preis/Tausch)
 *   - `blob`: besondere Begegnung mit Dialog, Belohnung und optionaler Freischaltung (Mutation/Freischaltung/Archiv)
 *   Jeder NPC hat Name, Beschreibung, Dialog und seine eigenen Werte. Eine Begegnung kann Dialog, Sortiment, Belohnung oder
 *   Freischaltung für genau diesen Einsatz überschreiben, ohne den Katalog-NPC oder andere Einsätze zu ändern.
 * - **Begegnungen** (`NpcBegegnung`): Planet + Station (stabile Station-ID), Zeitpunkt `vorKampf` | `nachSieg` | `station`,
 *   Chance 0–100 %, Häufigkeit `besuch` | `run` | `spielstand`, optionale Voraussetzung. Chance wird in npcbegegnungen.ts
 *   deterministisch einmal je passendem Besuch ausgewertet; erscheint der NPC nicht, bleibt `weiter` direkt möglich.
 * - Standard: Moosmond 4 „Vergessene Lichtung“ = NPC-Station mit Händler (100 %, jeder Besuch), Moosmond 6 „Die Brutstätte“ =
 *   nach dem Sieg 20 %, besonderer Blob, höchstens einmal pro Spielstand; Zuckerfrost 5 = Blob-Begegnung, Kristallgarten 4 =
 *   Artefaktsammler (aus den geplanten Nicht-Kampf-Typen aus Auftrag 005).
 *
 * Die Auflösung (Voraussetzung, Würfel, Häufigkeit, Kauf/Belohnung) steht in src/game/npcbegegnungen.ts; der GM-Speicher und
 * die Vorschau in src/game/stationen.ts. */
import { PARTS, type ArtefactId, type PartId } from './data.ts';
import { MODS } from './aliens.ts';
import { OVERNIGHT_BEGEGNUNG_STANDARD, OVERNIGHT_NPCS } from './overnightInhalte.ts';

export type NpcFunktion = 'haendler' | 'artefakt' | 'blob';
export const NPC_FUNKTIONEN: readonly NpcFunktion[] = ['haendler', 'artefakt', 'blob'];
export const NPC_FUNKTION_NAMEN: Readonly<Record<NpcFunktion, string>> = {
  haendler: 'Händler', artefakt: 'Artefaktsammler', blob: 'Blob-Begegnung',
};

export type NpcWaehrung = 'dna' | 'kristalle' | 'sterne';
export const NPC_WAEHRUNGEN: readonly NpcWaehrung[] = ['dna', 'kristalle', 'sterne'];
export const NPC_WAEHRUNG_NAMEN: Readonly<Record<NpcWaehrung, string>> = { dna: 'DNA', kristalle: 'Kristalle', sterne: 'Sterne' };

export type NpcWareArt = 'heilung' | 'artefakt' | 'dna' | 'kristalle';
export const NPC_WAREN_ART_NAMEN: Readonly<Record<NpcWareArt, string>> = { heilung: 'Heilung', artefakt: 'Artefakt', dna: 'DNA-Gutschein', kristalle: 'Kristall-Gutschein' };
export interface NpcWare {
  id: string;
  name: string;
  text: string;
  art: NpcWareArt;
  /** `heilung`: Prozent (1–100) des maximalen Lebens; `artefakt`: das Artefakt; `dna`/`kristalle`: Menge fürs Konto */
  wert: number | ArtefactId;
  preis: number;
  waehrung: NpcWaehrung;
}
export interface NpcBelohnung { dna: number; kristalle: number; sterne: number }
export type NpcFreischaltungArt = 'keine' | 'planet' | 'mod' | 'mutation' | 'archiv';
export interface NpcFreischaltung { art: NpcFreischaltungArt; id: string; text: string }
export interface NpcDef {
  id: string;
  name: string;
  funktion: NpcFunktion;
  beschreibung: string;
  dialog: string;
  /** Händler/Artefaktsammler: Sortiment; Blob: leer */
  sortiment: NpcWare[];
  /** Blob: einmalige Belohnung (Händler/Sammler leer) */
  belohnung: NpcBelohnung;
  freischaltung: NpcFreischaltung;
  /** einmalige Belohnung/Freischaltung nur einmal pro Spielstand/Run (siehe npcbegegnungen.ts) */
  einmalig: boolean;
}

export type NpcZeitpunkt = 'vorKampf' | 'nachSieg' | 'station';
export const NPC_ZEITPUNKTE: readonly NpcZeitpunkt[] = ['vorKampf', 'nachSieg', 'station'];
export const NPC_ZEITPUNKT_NAMEN: Readonly<Record<NpcZeitpunkt, string>> = { vorKampf: 'Vor dem Kampf', nachSieg: 'Nach dem Sieg', station: 'Eigene Station' };
export type NpcHaeufigkeit = 'besuch' | 'run' | 'spielstand';
export const NPC_HAEUFIGKEITEN: readonly NpcHaeufigkeit[] = ['besuch', 'run', 'spielstand'];
export const NPC_HAEUFIGKEIT_NAMEN: Readonly<Record<NpcHaeufigkeit, string>> = { besuch: 'Jeder Besuch', run: 'Einmal pro Run', spielstand: 'Einmal pro Spielstand' };
export type NpcVoraussetzungArt = 'keine' | 'planetAbgeschlossen' | 'bossBesiegt' | 'modFrei' | 'mutationBekannt' | 'archivBekannt';
export const NPC_VORAUSSETZUNGEN: readonly NpcVoraussetzungArt[] = ['keine', 'planetAbgeschlossen', 'bossBesiegt', 'modFrei', 'mutationBekannt', 'archivBekannt'];
export interface NpcVoraussetzung { art: NpcVoraussetzungArt; id: string }
export interface NpcBegegnung {
  id: string;
  npcId: string;
  planet: string;
  stationId: string;
  zeitpunkt: NpcZeitpunkt;
  /** 0–100 % (bereinigt) */
  chance: number;
  haeufigkeit: NpcHaeufigkeit;
  voraussetzung: NpcVoraussetzung;
  /** optionale Werte nur für diesen Einsatz (ändern den Katalog-NPC nicht) */
  dialog?: string;
  sortiment?: NpcWare[];
  belohnung?: NpcBelohnung;
  freischaltung?: NpcFreischaltung;
  /** Overnight 01: einzeln deaktivierbar (fehlt = aktiv) */
  aktiv?: boolean;
}

const MUTATION_IDS: readonly PartId[] = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle');
const MOD_IDS = new Set(MODS.map((m) => m.id));
const ARTEFAKT_IDS: readonly ArtefactId[] = ['sterne', 'glut', 'zeit'];
export const NPC_LIMITS = {
  name: 40, text: 180, dialog: 320, id: 80, sortiment: 12, wareName: 40, wareText: 140, preis: [0, 99999] as readonly [number, number],
  chance: [0, 100] as readonly [number, number], belohnung: [0, 99999] as readonly [number, number], heilung: [1, 100] as readonly [number, number],
} as const;

type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const deep = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const num = (v: unknown, lo: number, hi: number, def: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
const int = (v: unknown, lo: number, hi: number, def: number): number => Math.round(num(v, lo, hi, def));
const txt = (v: unknown, max: number, def = ''): string => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s || def;
};
const idText = (v: unknown, max: number = NPC_LIMITS.id): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(s) ? s.slice(0, max) : '';
};
export const istNpcFunktion = (v: unknown): v is NpcFunktion => typeof v === 'string' && (NPC_FUNKTIONEN as readonly string[]).includes(v);
export const istNpcWaehrung = (v: unknown): v is NpcWaehrung => typeof v === 'string' && (NPC_WAEHRUNGEN as readonly string[]).includes(v);
export const istNpcZeitpunkt = (v: unknown): v is NpcZeitpunkt => typeof v === 'string' && (NPC_ZEITPUNKTE as readonly string[]).includes(v);
export const istNpcHaeufigkeit = (v: unknown): v is NpcHaeufigkeit => typeof v === 'string' && (NPC_HAEUFIGKEITEN as readonly string[]).includes(v);
export const istNpcVoraussetzungArt = (v: unknown): v is NpcVoraussetzungArt => typeof v === 'string' && (NPC_VORAUSSETZUNGEN as readonly string[]).includes(v);
export const istArtefaktId = (v: unknown): v is ArtefactId => typeof v === 'string' && (ARTEFAKT_IDS as readonly string[]).includes(v);
export const istSpielerMutation = (v: unknown): v is PartId => typeof v === 'string' && (MUTATION_IDS as readonly string[]).includes(v);
export const istModId = (v: unknown): boolean => typeof v === 'string' && MOD_IDS.has(v as never);

export function leereBelohnung(): NpcBelohnung { return { dna: 0, kristalle: 0, sterne: 0 }; }
export function keineFreischaltung(): NpcFreischaltung { return { art: 'keine', id: '', text: '' }; }
export function keineVoraussetzung(): NpcVoraussetzung { return { art: 'keine', id: '' }; }

function sanitizeWare(raw: unknown, idx: number, funktion: NpcFunktion): NpcWare | null {
  if (!obj(raw)) return null;
  const art: NpcWareArt = raw.art === 'artefakt' ? 'artefakt' : raw.art === 'dna' ? 'dna' : raw.art === 'kristalle' ? 'kristalle' : 'heilung';
  if (funktion === 'haendler' && art === 'artefakt') return null;
  if (funktion === 'artefakt' && art !== 'artefakt') return null;
  const name = txt(raw.name, NPC_LIMITS.wareName, art === 'artefakt' ? 'Artefakt' : art === 'dna' ? 'Frische Probe' : art === 'kristalle' ? 'Leuchtkristall' : 'Heilung');
  const text = txt(raw.text, NPC_LIMITS.wareText);
  const preis = Math.round(num(raw.preis, NPC_LIMITS.preis[0], NPC_LIMITS.preis[1], 0));
  const waehrung = istNpcWaehrung(raw.waehrung) ? raw.waehrung : 'dna';
  if (art === 'artefakt') {
    if (!istArtefaktId(raw.wert)) return null;
    return { id: idText(raw.id, 40) || `ware-${idx + 1}`, name, text, art, wert: raw.wert, preis, waehrung };
  }
  if (art === 'dna' || art === 'kristalle') {
    const menge = int(raw.wert, 1, NPC_LIMITS.belohnung[1], art === 'dna' ? 10 : 2);
    return { id: idText(raw.id, 40) || `ware-${idx + 1}`, name, text, art, wert: menge, preis, waehrung };
  }
  const wert = int(raw.wert, NPC_LIMITS.heilung[0], NPC_LIMITS.heilung[1], 50);
  return { id: idText(raw.id, 40) || `ware-${idx + 1}`, name, text, art, wert, preis, waehrung };
}

export function sanitizeNpcWare(raw: unknown, idx = 0, funktion: NpcFunktion = 'haendler'): NpcWare | null {
  return sanitizeWare(raw, idx, funktion);
}

export function sanitizeNpcBelohnung(raw: unknown): NpcBelohnung {
  const r = obj(raw) ? raw : {};
  return {
    dna: int(r.dna, NPC_LIMITS.belohnung[0], NPC_LIMITS.belohnung[1], 0),
    kristalle: int(r.kristalle, NPC_LIMITS.belohnung[0], NPC_LIMITS.belohnung[1], 0),
    sterne: int(r.sterne, NPC_LIMITS.belohnung[0], NPC_LIMITS.belohnung[1], 0),
  };
}

export function sanitizeNpcFreischaltung(raw: unknown): NpcFreischaltung {
  const r = obj(raw) ? raw : {};
  const art: NpcFreischaltungArt = raw === undefined || raw === null ? 'keine' : (typeof r.art === 'string' && ['keine', 'planet', 'mod', 'mutation', 'archiv'].includes(r.art) ? r.art as NpcFreischaltungArt : 'keine');
  const id = idText(r.id, 80);
  if (art === 'keine') return { art, id: '', text: txt(r.text, NPC_LIMITS.text) };
  if (art === 'planet') return { art, id, text: txt(r.text, NPC_LIMITS.text, id ? `Öffnet ${id}` : '') };
  if (art === 'mod') {
    if (!istModId(id)) return { art: 'keine', id: '', text: '' };
    return { art, id, text: txt(r.text, NPC_LIMITS.text, 'Mutation freigeschaltet') };
  }
  if (art === 'mutation') {
    if (!istSpielerMutation(id)) return { art: 'keine', id: '', text: '' };
    return { art, id, text: txt(r.text, NPC_LIMITS.text, 'Mutation freigeschaltet') };
  }
  if (art === 'archiv') {
    if (!id) return { art: 'keine', id: '', text: '' };
    return { art, id, text: txt(r.text, NPC_LIMITS.text, 'Archiv-Eintrag freigeschaltet') };
  }
  return keineFreischaltung();
}

export function sanitizeNpcVoraussetzung(raw: unknown): NpcVoraussetzung {
  const r = obj(raw) ? raw : {};
  const art: NpcVoraussetzungArt = istNpcVoraussetzungArt(r.art) ? r.art : 'keine';
  const id = idText(r.id, 80);
  if (art === 'keine') return keineVoraussetzung();
  if (art === 'modFrei') return istModId(id) ? { art, id } : keineVoraussetzung();
  if (art === 'mutationBekannt') return istSpielerMutation(id) ? { art, id } : keineVoraussetzung();
  if (art === 'archivBekannt') return id ? { art, id } : keineVoraussetzung();
  return { art, id };
}

/** jede NPC-Eingabe → gültiger Katalog-NPC; Funktion bleibt, wenn sie als `funktion` gültig ist (sonst Standard `haendler`) */
export function sanitizeNpc(raw: unknown, fallback?: NpcDef): NpcDef {
  const r = obj(raw) ? raw : {};
  const funktion: NpcFunktion = istNpcFunktion(r.funktion) ? r.funktion : fallback?.funktion ?? 'haendler';
  const id = idText(r.id, 80) || fallback?.id || 'npc';
  const name = txt(r.name, NPC_LIMITS.name, fallback?.name ?? (funktion === 'haendler' ? 'Händler' : funktion === 'artefakt' ? 'Artefaktsammler' : 'Blob-Begegnung'));
  const beschreibung = txt(r.beschreibung, NPC_LIMITS.text, fallback?.beschreibung ?? '');
  const dialog = txt(r.dialog, NPC_LIMITS.dialog, fallback?.dialog ?? 'Hallo!');
  const rawSort = Array.isArray(r.sortiment) ? r.sortiment : fallback?.sortiment ?? [];
  const sortiment = rawSort.slice(0, NPC_LIMITS.sortiment).map((w: unknown, i: number) => sanitizeWare(w, i, funktion)).filter((w: NpcWare | null): w is NpcWare => !!w);
  const seen = new Set<string>();
  const cleanSort = sortiment.filter((w) => (seen.has(w.id) ? false : (seen.add(w.id), true)));
  return {
    id, name, funktion, beschreibung, dialog, sortiment: cleanSort,
    belohnung: r.belohnung === undefined && fallback ? deep(fallback.belohnung) : sanitizeNpcBelohnung(r.belohnung ?? fallback?.belohnung),
    freischaltung: r.freischaltung === undefined && fallback ? deep(fallback.freischaltung) : sanitizeNpcFreischaltung(r.freischaltung ?? fallback?.freischaltung),
    einmalig: typeof r.einmalig === 'boolean' ? r.einmalig : fallback?.einmalig ?? funktion === 'blob',
  };
}

/** Liste von NPCs bereinigen: ungültige weg, IDs eindeutig (doppelte bekommen einen Zusatz), höchstens 100 */
export function sanitizeNpcs(raw: unknown): NpcDef[] {
  if (!Array.isArray(raw)) return [];
  const out: NpcDef[] = [], seen = new Set<string>();
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const n = sanitizeNpc(item);
    let id = n.id, k = 2;
    while (seen.has(id)) id = `${n.id}-${k++}`;
    seen.add(id); out.push({ ...n, id });
  }
  return out;
}

export function sanitizeBegegnung(raw: unknown, fallback?: NpcBegegnung): NpcBegegnung | null {
  if (!obj(raw) && !fallback) return null;
  const r = obj(raw) ? raw : {};
  const id = idText(r.id, 80) || fallback?.id || '';
  if (!id) return null;
  const npcId = idText(r.npcId, 80) || fallback?.npcId || '';
  const planet = idText(r.planet, 80) || fallback?.planet || '';
  const stationId = idText(r.stationId, 80) || fallback?.stationId || '';
  if (!npcId || !planet || !stationId) return null;
  const chance = Math.round(num(r.chance, NPC_LIMITS.chance[0], NPC_LIMITS.chance[1], fallback?.chance ?? 100) * 100) / 100;
  const out: NpcBegegnung = {
    id, npcId, planet, stationId,
    zeitpunkt: istNpcZeitpunkt(r.zeitpunkt) ? r.zeitpunkt : fallback?.zeitpunkt ?? 'station',
    chance,
    haeufigkeit: istNpcHaeufigkeit(r.haeufigkeit) ? r.haeufigkeit : fallback?.haeufigkeit ?? 'besuch',
    voraussetzung: r.voraussetzung === undefined && fallback ? deep(fallback.voraussetzung) : sanitizeNpcVoraussetzung(r.voraussetzung ?? fallback?.voraussetzung),
  };
  if (typeof r.dialog === 'string' && r.dialog.trim()) out.dialog = txt(r.dialog, NPC_LIMITS.dialog);
  else if (fallback?.dialog) out.dialog = fallback.dialog;
  if (Array.isArray(r.sortiment)) {
    // funktion unbekannt hier: erlaubt Heilung und Artefakt, gefiltert über NPC später
    const list = r.sortiment.slice(0, NPC_LIMITS.sortiment).map((w: unknown, i: number) => sanitizeWare(w, i, 'haendler')).filter((w: NpcWare | null): w is NpcWare => !!w);
    const seen = new Set<string>();
    const clean = list.map((w) => sanitizeWare(w, 0, w.art === 'artefakt' ? 'artefakt' : 'haendler')).filter((w: NpcWare | null): w is NpcWare => !!w)
      .filter((w) => (seen.has(w.id) ? false : (seen.add(w.id), true)));
    out.sortiment = clean;
  } else if (fallback?.sortiment) out.sortiment = deep(fallback.sortiment);
  if (r.belohnung !== undefined) out.belohnung = sanitizeNpcBelohnung(r.belohnung);
  else if (fallback?.belohnung) out.belohnung = deep(fallback.belohnung);
  if (r.freischaltung !== undefined) out.freischaltung = sanitizeNpcFreischaltung(r.freischaltung);
  else if (fallback?.freischaltung) out.freischaltung = deep(fallback.freischaltung);
  if (r.aktiv === false) out.aktiv = false;
  return out;
}

export function sanitizeBegegnungen(raw: unknown): NpcBegegnung[] {
  if (!Array.isArray(raw)) return [];
  const out: NpcBegegnung[] = [], seen = new Set<string>();
  for (const item of raw.slice(0, 500)) {
    const b = sanitizeBegegnung(item);
    if (!b) continue;
    let id = b.id, k = 2;
    while (seen.has(id)) id = `${b.id}-${k++}`;
    seen.add(id); out.push({ ...b, id });
  }
  return out;
}

/** wirksamer NPC eines Einsatzes: Katalog-NPC mit den optionalen Überschreibungen nur dieser Begegnung */
export function npcEffektiv(npc: NpcDef, b?: NpcBegegnung | null): NpcDef {
  const out = deep(npc);
  if (!b) return out;
  if (b.dialog !== undefined) out.dialog = b.dialog;
  if (b.sortiment !== undefined) out.sortiment = deep(b.sortiment).filter((w) => sanitizeWare(w, 0, npc.funktion));
  if (b.belohnung !== undefined) out.belohnung = deep(b.belohnung);
  if (b.freischaltung !== undefined) out.freischaltung = deep(b.freischaltung);
  return out;
}

export function voraussetzungText(v: NpcVoraussetzung): string {
  switch (v.art) {
    case 'keine': return 'keine Voraussetzung';
    case 'planetAbgeschlossen': return `Planet abgeschlossen: ${v.id}`;
    case 'bossBesiegt': return `Boss besiegt: ${v.id}`;
    case 'modFrei': return `Mutation frei: ${v.id}`;
    case 'mutationBekannt': return `Mutation bekannt: ${v.id}`;
    case 'archivBekannt': return `Archiv-Eintrag bekannt: ${v.id}`;
    default: return 'keine Voraussetzung';
  }
}

export const STANDARD_NPCS: readonly NpcDef[] = Object.freeze([
  {
    id: 'npc-haendler', name: 'Blob-Händler', funktion: 'haendler',
    beschreibung: 'Ein kleiner reisender Händler mit vollgepacktem Bauchladen.',
    dialog: 'Willkommen, kleiner Blob! Schau dich in Ruhe um – kaufen musst du nichts.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'kristall-probe', name: 'Leuchtkristall', text: 'Gibt +2 Kristalle auf dein Konto (auch außerhalb eines Laufs).', art: 'kristalle', wert: 2, preis: 15, waehrung: 'dna' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
      { id: 'heilung-100', name: 'Große Portion', text: 'Heilt deinen Blob im Lauf vollständig.', art: 'heilung', wert: 100, preis: 4, waehrung: 'kristalle' },
    ],
    belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false,
  },
  {
    id: 'npc-sammler', name: 'Der Sammler', funktion: 'artefakt',
    beschreibung: 'Ein stiller Sammler seltener Artefakte, der seine Schätze gegen DNA tauscht.',
    dialog: 'Diese Stücke tragen alte Kraft. Such dir eines aus – oder geh einfach weiter.',
    sortiment: [
      { id: 'art-sterne', name: 'Sternenkranz', text: 'Drei Splitter kreisen und schneiden (Artefakt für diesen Lauf).', art: 'artefakt', wert: 'sterne', preis: 25, waehrung: 'dna' },
      { id: 'art-glut', name: 'Glutkern', text: 'Besiegte Gegner explodieren (Artefakt für diesen Lauf).', art: 'artefakt', wert: 'glut', preis: 25, waehrung: 'dna' },
      { id: 'art-zeit', name: 'Zeitperle', text: 'Alles lädt schneller (Artefakt für diesen Lauf).', art: 'artefakt', wert: 'zeit', preis: 30, waehrung: 'dna' },
    ],
    belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false,
  },
  {
    id: 'npc-blob', name: 'Sonderbarer Blob', funktion: 'blob',
    beschreibung: 'Ein seltener Blob, der nur einmal vorbeischaut und etwas Besonderes dalässt.',
    dialog: 'Ich war lange nicht hier. Nimm das mit – und komm gut durch den Wald!',
    sortiment: [],
    belohnung: { dna: 30, kristalle: 2, sterne: 0 },
    freischaltung: { art: 'mod', id: 'leucht', text: 'Mutation „Leuchtkörper“ für Begegnungen freigeschaltet' },
    einmalig: true,
  },
  // Gespräch 2 (Planeten-Erweiterung): je neuerer Planet eine eigene besondere NPC-Begegnung
  { id: 'npc-ewigschein', name: 'Dämmerungs-Wanderer', funktion: 'haendler',
    beschreibung: 'Ein Reisender mit Sonnenschirm und Laterne, der an der Grenze zwischen Tag und Nacht rastet.',
    dialog: 'Auf der einen Seite brennt die Sonne, auf der anderen ist es stockdunkel. Nimm dir etwas mit, bevor du hinübergehst!',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-eisvii', name: 'Tiefen-Taucher', funktion: 'haendler',
    beschreibung: 'Ein zäher Taucher in einem Druckanzug, der unter dem Eis nach Wärmequellen sucht.',
    dialog: 'Unter dem Eis ist es still und schwer. Kauf dir etwas Ausdauer, bevor du hinuntersteigst.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-quasarnarbe', name: 'Glühender Chronist', funktion: 'haendler',
    beschreibung: 'Ein beschädigter Roboter, der trotz Strahlung noch immer Geschichten sammelt.',
    dialog: 'Meine Schaltkreise summen. Die Narbe hat mir viel genommen – aber nicht meine Vorräte.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-pulsartakt', name: 'Der Taktgeber', funktion: 'haendler',
    beschreibung: 'Ein Wesen, das im Rhythmus des Pulsars nickt und seine Waren im Takt auslegt.',
    dialog: 'Immer im Takt. Eins, zwei, drei – greif zu, bevor der nächste Impuls kommt.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-eisenregen', name: 'Rost-Schmiedin', funktion: 'haendler',
    beschreibung: 'Eine Schmiedin mit magnetischen Händen, die aus gefallenem Eisen Werkzeuge formt.',
    dialog: 'Pass auf, dass dich der Eisenregen nicht trifft. Was du hier kaufst, hält bestimmt.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-glaswind', name: 'Scherben-Sammlerin', funktion: 'haendler',
    beschreibung: 'Eine durchsichtige Gestalt, die gläserne Fundstücke im Wind sortiert.',
    dialog: 'Der Wind schneidet hier scharf. Bleib dicht bei mir, dann zeig ich dir meine Schätze.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-methanmond', name: 'Nebel-Fährmann', funktion: 'haendler',
    beschreibung: 'Ein aufgedunsener Fährmann, der über den Methansee schippert und allerlei Tauschware hat.',
    dialog: 'Das Gas steigt auf, der See atmet. Steig ein, solange der Nebel dicht genug ist.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-diamantschauer', name: 'Drusen-Hüter', funktion: 'haendler',
    beschreibung: 'Ein harter Kerl mit einer Krone aus Rohdiamanten, der den Schatz im Inneren bewacht.',
    dialog: 'Diamanten sind hart, aber Geduld ist härter. Schau dir meine Tauschstücke an.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-eisfontaenen', name: 'Geysir-Forscherin', funktion: 'haendler',
    beschreibung: 'Eine Forscherin mit dampfendem Rucksack, die die Fontänen unter dem Eis beobachtet.',
    dialog: 'Jede Fontäne schießt im Takt. Zwischen zwei Ausbrüchen ist der beste Moment für einen Handel.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  { id: 'npc-sturmzonen', name: 'Wolkenbote', funktion: 'haendler',
    beschreibung: 'Ein schwebender Bote, der auf wechselnden Winden von Front zu Front treibt.',
    dialog: 'Zwischen Morgen- und Abendfront wechselt der Sturm die Richtung. Halte dich fest und schau dich um.',
    sortiment: [
      { id: 'dna-probe', name: 'Frische Probe', text: 'Gibt +10 DNA auf dein Konto (auch außerhalb eines Laufs).', art: 'dna', wert: 10, preis: 2, waehrung: 'kristalle' },
      { id: 'heilung-50', name: 'Frischer Schleim', text: 'Heilt deinen Blob im Lauf um 50 % seines Lebens.', art: 'heilung', wert: 50, preis: 20, waehrung: 'dna' },
    ], belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'keine', id: '', text: '' }, einmalig: false },
  // Overnight 01 (Teil 03): die acht besonderen Begegnungs-NPCs (Dialog mit eigenen Entscheidungen)
  ...(OVERNIGHT_NPCS as unknown as NpcDef[])
]);

export const STANDARD_BEGEGNUNGEN: readonly NpcBegegnung[] = Object.freeze([
  {
    id: 'moosmond-4-haendler', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-4',
    zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' },
  },
  {
    id: 'moosmond-6-blob', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-6',
    zeitpunkt: 'nachSieg', chance: 20, haeufigkeit: 'spielstand', voraussetzung: { art: 'keine', id: '' },
  },
  {
    id: 'zuckerfrost-5-blob', npcId: 'npc-blob', planet: 'zuckerfrost', stationId: 'zuckerfrost-5',
    zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' },
  },
  {
    id: 'kristallgarten-4-sammler', npcId: 'npc-sammler', planet: 'kristallgarten', stationId: 'kristallgarten-4',
    zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' },
  },
  { id: 'ewigschein-3-daemmerung', npcId: 'npc-ewigschein', planet: 'ewigschein', stationId: 'ewigschein-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'eisvii-4-taucher', npcId: 'npc-eisvii', planet: 'eisvii', stationId: 'eisvii-4', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'quasarnarbe-3-chronist', npcId: 'npc-quasarnarbe', planet: 'quasarnarbe', stationId: 'quasarnarbe-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'pulsartakt-3-taktgeber', npcId: 'npc-pulsartakt', planet: 'pulsartakt', stationId: 'pulsartakt-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'eisenregen-3-schmiedin', npcId: 'npc-eisenregen', planet: 'eisenregen', stationId: 'eisenregen-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'glaswind-3-sammlerin', npcId: 'npc-glaswind', planet: 'glaswind', stationId: 'glaswind-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'methanmond-3-faehrmann', npcId: 'npc-methanmond', planet: 'methanmond', stationId: 'methanmond-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'diamantschauer-3-huster', npcId: 'npc-diamantschauer', planet: 'diamantschauer', stationId: 'diamantschauer-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'eisfontaenen-3-forscherin', npcId: 'npc-eisfontaenen', planet: 'eisfontaenen', stationId: 'eisfontaenen-3', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  { id: 'sturmzonen-4-wolkenbote', npcId: 'npc-sturmzonen', planet: 'sturmzonen', stationId: 'sturmzonen-4', zeitpunkt: 'station', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } },
  // Overnight 01 (Teil 03): 8 Beispielbegegnungen + 2 Zweitplatzierungen, jede Platzierung einzeln de-/aktivierbar
  ...(OVERNIGHT_BEGEGNUNG_STANDARD as unknown as NpcBegegnung[])
]);

/** deterministischer Würfel 0..1 aus Seed + Text (stabil über Läufe/Neuladen) */
export function npcWurf01(seed: number, text: string): number {
  let h = (2166136261 ^ Math.trunc(seed || 0)) >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489909) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Chance 0..100: 0 nie, 100 immer, sonst deterministisch aus Seed und Besuchsschlüssel */
export function npcChanceTrifft(chance: number, seed: number, visitKey: string): boolean {
  if (chance <= 0) return false;
  if (chance >= 100) return true;
  return npcWurf01(seed, visitKey) * 100 < chance;
}
