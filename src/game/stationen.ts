/** Auftrag 005 + 006 (Gespräch 9): Stationen, Fortschritt, GM-Welt und NPC-Begegnungen – Daten/Logik ohne DOM/three.
 *
 * ## Stabile IDs und variable Listen
 * - Planeten (`PlanetEintrag`): `id` (stabil), `name`, `aktiv`, `stationen` (geordnete Stations-IDs inkl. deaktivierter).
 * - Stationen (`StationEintrag`): `id` (stabil, z. B. `moosmond-4`), `planet`, `name`, `aktiv`, `werk` (Ursprungswerte) und `config`
 *   (geltende GM-Werte). Deaktivierte Stationen bleiben mit Daten erhalten und werden in Karte/Ablauf übersprungen.
 * - Die fünf vorhandenen Planeten und 35 Stationen behalten ihre IDs, Namen und Werte. Neue Planeten/Stationen bekommen eigene IDs;
 *   beim Verschieben bleiben alle Werte an der ID. Bosskampf-Stationen bleiben am Ende; neue Stationen landen vor dem Boss.
 * - Fortschritt (`ab.stationen.v1`) hängt an der Stations-ID (`jeStation`), nicht an Position/Index; `stationen` bleibt als
 *   Kompatibilitäts-Spiegel der Freigaben in der aktiven Reihenfolge erhalten. 005-Stände (nur `stationen`-Array) werden verlustfrei
 *   übernommen. Deaktivieren/Umsortieren verschiebt keine Freischaltungen; neue Stationen starten gesperrt (erste aktive Station
 *   eines Planeten ist offen).
 * - GM-Welt (`ab.stationen.gm.v1`, version 2) speichert Planeten-/Stationsliste, Werk + aktuelle Werte, NPC-Katalog und Begegnungen
 *   getrennt vom Fortschritt. Alte 005-GM-Stände (version 1: `planeten[planet][nr]`-Overrides) werden beim Laden verlustfrei übernommen.
 * ## Stationstypen und Werte
 * `kampf` | `boss` (vorhandener Planeten-Endboss; Sieg schließt Planeten ab) | `npc` (reine NPC-Station; kein Kampf). Die geplanten
 * Typen `shop`/`blob`/`artefakt` aus 005 sind in `npc` + NPC-Begegnung aufgegangen (Moosmond 4 Händler, Zuckerfrost 5 Blob,
 * Kristallgarten 4 Artefaktsammler). Kämpfe: `gegner` (Art, Level, Anteil, optional `anzahl` je Art), `anzahl` je Welle, `wellen`
 * (Anzahl; optional `wellenInhalte` je Welle), `schwierigkeit`, `drop` in Prozent, `mutationen` (13 vorhandene), `artefakte`.
 * ## NPCs/Begegnungen
 * Katalog + Daten in src/game/npcs.ts; Auflösung/Chance/Kauf/Belohnung in src/game/npcbegegnungen.ts. Hier: GM-Speicher, CRUD,
 * Vorschau/Warnungen und Löschinfos. */
import { ARTEFACTS, PARTS, type ArtefactId, type PartId } from './data.ts';
import { ERW_ARTEFAKTE_JE_PLANET, ERW_GEGNER_JE_PLANET } from './erweiterungDaten.ts';
import { OVERNIGHT_BEGEGNUNG_STANDARD, OVERNIGHT_SETS } from './overnightInhalte.ts';
import { GEGNER_TYP_IDS, GEGNER_TYPEN, isGegnerTyp, type GegnerTypId } from './gegnertypen.ts';
import { HALF_X, HALF_Z } from './layout.ts';
import { standardWellen } from './wellen.ts';
import {
  STANDARD_BEGEGNUNGEN, STANDARD_NPCS, npcEffektiv, sanitizeBegegnungen, sanitizeBegegnung, sanitizeNpc, sanitizeNpcs, sanitizeNpcVoraussetzung,
  type NpcBegegnung, type NpcDef, type NpcFreischaltung, type NpcHaeufigkeit, type NpcVoraussetzung, type NpcWare, type NpcZeitpunkt,
  NPC_FUNKTIONEN, NPC_HAEUFIGKEITEN, NPC_ZEITPUNKTE, NPC_FUNKTION_NAMEN, NPC_HAEUFIGKEIT_NAMEN, NPC_ZEITPUNKT_NAMEN, NPC_WAEHRUNG_NAMEN,
  istNpcFunktion, istNpcVoraussetzungArt, voraussetzungText, keineVoraussetzung, keineFreischaltung, leereBelohnung,
} from './npcs.ts';
export * from './npcs.ts';

export type StationPlanetId = string;
export const STATIONEN_PRO_PLANET = 7;
export const STATION_PLANET_IDS = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'] as const;
export const STATION_PLANET_NAMES: Record<string, string> = {
  moosmond: 'Moosmond', zuckerfrost: 'Zuckerfrost', glutklumpen: 'Glutklumpen', kristallgarten: 'Kristallgarten', sturmriese: 'Sturmriese',
};

/** Gespräch 2 (Planeten-Erweiterung): die zehn neueren Planeten mit ihren eigenen Stationen.
 * Unterschiedliche Stationsanzahl ist Absicht (6–9); die letzte Station ist der Boss, die Station `npc` (0-basiert) eine NPC-Begegnung. */
export interface NeuePlanetDef {
  id: string; name: string; stationen: readonly string[]; npc: number;
  schwierigkeit: StationSchwierigkeit; gegner: readonly GegnerTypId[];
}
export const ERWEITERUNG_PLANETEN: readonly NeuePlanetDef[] = [
  { id: 'ewigschein', name: 'Ewigschein', npc: 2, schwierigkeit: { leben: 1.25, schaden: 1.15, tempo: 1.05 }, gegner: ['flitzkebo', 'gweep', 'fwuop', 'kebo', 'hopsbock'],
    stationen: ['Dämmerungsküste', 'Sonnensteppe', 'Lichtwüste', 'Verbrannte Ebene', 'Die ewige Grenze', 'Schattenwald', 'Nachtkrater', 'Das geteilte Herz'] },
  { id: 'eisvii', name: 'Eis-VII-Mond', npc: 3, schwierigkeit: { leben: 1.3, schaden: 1.15, tempo: 0.95 }, gegner: ['peckmo', 'helmpeckmo', 'trisdy', 'fwuop', 'gweep'],
    stationen: ['Druckfeld', 'Gefrorener Ozean', 'Eissäulen', 'Die versunkene Kolonie', 'Kompressionsgraben', 'Hochdruckkern'] },
  { id: 'quasarnarbe', name: 'Quasarnarbe', npc: 2, schwierigkeit: { leben: 1.35, schaden: 1.25, tempo: 1.1 }, gegner: ['brutrufer', 'trisdy', 'flitzkebo', 'gribber', 'kebo'],
    stationen: ['Strahlungswüste', 'Verbrannte Silhouetten', 'Photonenfeld', 'Die zerfallene Kolonie', 'Mutationsgrube', 'Plasmastrom', 'Der Strahlungsschatten', 'Die offene Narbe'] },
  { id: 'pulsartakt', name: 'Pulsartakt', npc: 2, schwierigkeit: { leben: 1.4, schaden: 1.2, tempo: 1.2 }, gegner: ['flitzkebo', 'gweep', 'fwuop', 'brutrufer', 'helmpeckmo'],
    stationen: ['Stille Ebene', 'Magnetfeld', 'Impulswald', 'Das Echo', 'Resonanzgraben', 'Der letzte Takt'] },
  { id: 'eisenregen', name: 'Eisenregen', npc: 2, schwierigkeit: { leben: 1.45, schaden: 1.3, tempo: 1.05 }, gegner: ['peckmo', 'helmpeckmo', 'gribber', 'trisdy', 'hopsbock'],
    stationen: ['Rostküste', 'Metallfluss', 'Eisenwald', 'Magnetische Senke', 'Schmelzgebiet', 'Der fallende Himmel', 'Flüssiges Herz'] },
  { id: 'glaswind', name: 'Glaswind', npc: 2, schwierigkeit: { leben: 1.5, schaden: 1.25, tempo: 1.15 }, gegner: ['fwuop', 'flitzkebo', 'trisdy', 'gweep', 'hopsbock'],
    stationen: ['Azurstrand', 'Silikatdünen', 'Scherbenfeld', 'Transparenter Wald', 'Schneidende Böen', 'Der gläserne Horizont'] },
  { id: 'methanmond', name: 'Methanmond', npc: 2, schwierigkeit: { leben: 1.55, schaden: 1.3, tempo: 1.1 }, gegner: ['gweep', 'brutrufer', 'peckmo', 'fwuop', 'hopsbock'],
    stationen: ['Nebelküste', 'Methansee', 'Orangener Sumpf', 'Gasblasenfeld', 'Die schwimmende Kolonie', 'Kohlenwasserstoffdelta', 'Der atmende See'] },
  { id: 'diamantschauer', name: 'Diamantschauer', npc: 2, schwierigkeit: { leben: 1.6, schaden: 1.35, tempo: 1.15 }, gegner: ['peckmo', 'helmpeckmo', 'hopsbock', 'gribber', 'trisdy'],
    stationen: ['Kohlenstoffebene', 'Schwarze Dünen', 'Druckkammer', 'Rohdiamantfeld', 'Der fallende Schatz', 'Diamantenschlund'] },
  { id: 'eisfontaenen', name: 'Eisfontänen', npc: 2, schwierigkeit: { leben: 1.65, schaden: 1.35, tempo: 1.2 }, gegner: ['trisdy', 'fwuop', 'gweep', 'flitzkebo', 'peckmo'],
    stationen: ['Weiße Küste', 'Tigerspalten', 'Untereissee', 'Dampfgrotten', 'Fontänenwald', 'Hydrothermalfeld', 'Der verborgene Ozean'] },
  { id: 'sturmzonen', name: 'Sturmzonen', npc: 3, schwierigkeit: { leben: 1.7, schaden: 1.4, tempo: 1.25 }, gegner: ['flitzkebo', 'fwuop', 'hopsbock', 'brutrufer', 'helmpeckmo'],
    stationen: ['Windstille', 'Morgenfront', 'Wolkenbruch', 'Wechselstrom', 'Abendfront', 'Turbulenzfeld', 'Die wandernde Grenze', 'Atmosphärenriss', 'Der ewige Orkan'] },
];
export const ERWEITERUNG_PLANET_IDS: readonly string[] = ERWEITERUNG_PLANETEN.map((p) => p.id);
// Gespräch 2: die neuen Planeten spielen ihre eigenen neuen UMA-Arten (5 normal + Elite) statt der alten Arten
for (const p of ERWEITERUNG_PLANETEN) { const neu = ERW_GEGNER_JE_PLANET[p.id]; if (neu) (p as { gegner: readonly GegenTyp[] }).gegner = [...neu]; }
type GegenTyp = (typeof ERWEITERUNG_PLANETEN)[number]['gegner'][number];
export const ALLE_PLANET_IDS: readonly string[] = [...STATION_PLANET_IDS, ...ERWEITERUNG_PLANET_IDS];
for (const p of ERWEITERUNG_PLANETEN) STATION_PLANET_NAMES[p.id] = p.name;
export const STATION_TYPEN = ['kampf', 'boss', 'npc'] as const;
export type StationTyp = (typeof STATION_TYPEN)[number];
export const STATION_TYP_NAMEN: Readonly<Record<StationTyp, string>> = {
  kampf: 'Kampf', boss: 'Bosskampf', npc: 'NPC-Begegnung',
};
/** was ein Typ spielt: Kampfstationen (kampf/boss) kämpfen, NPC-Stationen öffnen ihre Begegnung (Dialog/Shop in Schritt 3) */
export const spielTyp = (typ: StationTyp): 'kampf' | 'npc' => (typ === 'npc' ? 'npc' : 'kampf');
export const STATION_TYP_HINWEIS: Readonly<Partial<Record<StationTyp, string>>> = {
  kampf: 'Kampfstation: alle Wellen besiegen.', boss: 'Bosskampf: Sieg schließt den Planeten ab.',
  npc: 'NPC-Station: kein Kampf, die Begegnung öffnet sich beim Betreten.',
};
export const STATION_ARTEFAKTE: readonly ArtefactId[] = ['sterne', 'glut', 'zeit'];
/** Gespräch 2: alle Artefakte (3 alte + 20 neue) für die GM-Werkzeuge */
export const ALLE_ARTEFAKTE: readonly ArtefactId[] = Object.keys(ARTEFACTS) as ArtefactId[];
export const MUTATION_LISTS: readonly PartId[] = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle');
export const STATION_LIMITS = {
  name: 40, gegner: 10, anzahl: [1, 12] as readonly [number, number], anteil: [0, 100] as readonly [number, number],
  level: [1, 10] as readonly [number, number], leben: [0.25, 4] as readonly [number, number], schaden: [0.25, 4] as readonly [number, number],
  tempo: [0.5, 2] as readonly [number, number], drop: [0, 100] as readonly [number, number],
  wellen: [1, 10] as readonly [number, number], gegnerAnzahl: [0, 20] as readonly [number, number], planetenName: 40, stationsName: 40,
} as const;

export type StationRolle = 'schwarm' | 'nah' | 'fern' | 'tank' | 'assassine' | 'heiler' | 'unterstuetzer' | 'kontrolle' | 'elite' | 'boss';
export const STATION_ROLLEN: readonly StationRolle[] = ['schwarm', 'nah', 'fern', 'tank', 'assassine', 'heiler', 'unterstuetzer', 'kontrolle', 'elite', 'boss'];
export const STATION_ROLLEN_NAMEN: Readonly<Record<StationRolle, string>> = {
  schwarm: 'Schwarm', nah: 'Nahkämpfer', fern: 'Fernkämpfer', tank: 'Tank', assassine: 'Assassine',
  heiler: 'Heiler', unterstuetzer: 'Unterstützer', kontrolle: 'Kontrollgegner', elite: 'Elite', boss: 'Boss',
};
export interface StationGegner { typ: GegnerTypId; level: number; anteil: number; /** optionale feste Anzahl je Welle für diese Art (positive Werte = fest; keine positiven = nach Anteil/Wellen-Anzahl) */ anzahl?: number;
  /** Gespräch 14: Rolle für Aufstellung/Übersicht (Kampfverhalten bleibt am Gegnertyp) */ rolle?: StationRolle;
  /** Gespräch 14: als Elite-Variante (stärker, mehr Erfahrung) spawnen */ elite?: boolean }
export interface StationSchwierigkeit { leben: number; schaden: number; tempo: number }
export interface StationWelle { anzahl: number; gegner: StationGegner[];
  /** Gespräch 14: fester Spawn-Mittelpunkt (fehlt = Ring um den Blob) */
  spawn?: { x: number; z: number };
  /** Gespräch 14: Spawn-Ring um den Blob, wenn kein fester Punkt gesetzt ist */
  ring?: [number, number];
  /** Gespräch 14: Sekunden zwischen zwei Gegnern dieser Welle (fehlt = ABLAUF.spawn.abstand) */
  abstand?: number;
  /** Gespräch 14: Chance 0–100 %, dass ein Gegner der Welle als Elite-Variante kommt */
  eliteChance?: number }
export interface StationConfig {
  name: string;
  typ: StationTyp;
  gegner: StationGegner[];
  /** Gegner je Welle (Basis; gilt auch für Wellen ohne eigenen Eintrag in `wellenInhalte`) */
  anzahl: number;
  /** Anzahl der Wellen (Standard 3) */
  wellen: number;
  /** optionale eigene Gegnerarten/Anzahl je Welle (Index 0 = Welle 1); fehlt = Basiswerte */
  wellenInhalte?: StationWelle[];
  schwierigkeit: StationSchwierigkeit;
  /** Dropchance je Artefakt in Prozent (Standard 100 %) */
  drop: Record<ArtefactId, number>;
  /** verfügbare Mutationen (Standard alle 13) */
  mutationen: PartId[];
  /** verfügbare/erlaubte Artefakte (Standard alle drei) */
  artefakte: ArtefactId[];
  /** Gespräch 11 (Fassung 62): geografische Lage auf dem Globus (Breite −90…90, Länge −180…180); fehlt = Standard aus Nummer/Anzahl */
  lat?: number;
  lon?: number;
  /** Gespräch 14: Wellen wurden im GM von Hand bearbeitet (Vorschläge überschreiben sie nur nach Rückfrage) */
  wellenManuell?: boolean;
}
export interface StationDef { id: string; planet: string; planetNr: number; nr: number; name: string; typ: StationTyp; werk: StationConfig; aktiv?: boolean; lat?: number; lon?: number }
export interface StationLauf extends StationConfig { id: string; planet: string; planetNr: number; nr: number; boss: boolean; spielTyp: 'kampf' | 'npc' }

const ART_IDS: readonly ArtefactId[] = ALLE_ARTEFAKTE;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const dropWerk = (): Record<ArtefactId, number> => Object.fromEntries(ALLE_ARTEFAKTE.map((a) => [a, 100])) as Record<ArtefactId, number>;
const allMutationen = (): PartId[] => [...MUTATION_LISTS];
const allArtefakte = (): ArtefactId[] => [...STATION_ARTEFAKTE];

const NAMES: Record<string, readonly string[]> = {
  moosmond: ['Einschlagstelle', 'Farnwald', 'Sporenmoor', 'Vergessene Lichtung', 'Wurzelgrab', 'Die Brutstätte', 'Herz des Urwalds'],
  zuckerfrost: ['Frostküste', 'Sirupfelder', 'Kristallhain', 'Splitterhöhle', 'Eingefrorene Kolonie', 'Geysirschlucht', 'Der siebte Frost'],
  glutklumpen: ['Ascheebene', 'Schwefelfelder', 'Glühendes Kohlenmoor', 'Basaltgarten', 'Schlackengrube', 'Magmakammer', 'Der erwachte Kern'],
  kristallgarten: ['Splitterstrand', 'Quecksilberauen', 'Prismenhain', 'Der Sammler', 'Diamantenfeld', 'Spiegelkaverne', 'Die Kristallmatrix'],
  sturmriese: ['Wolkenriff', 'Windkanal', 'Donnerweide', 'Schwebende Kolonie', 'Das Hexagon', 'Die Sturmwand', 'Auge des Sturms'],
};
const NPC_STATION_IDS = new Set(['moosmond-4', 'zuckerfrost-5', 'kristallgarten-4']);
const SCHWIERIGKEIT: Record<string, StationSchwierigkeit> = {
  moosmond: { leben: 1, schaden: 1, tempo: 1 },
  zuckerfrost: { leben: 0.92, schaden: 0.97, tempo: 1 },
  glutklumpen: { leben: 0.93, schaden: 0.99, tempo: 1.01 },
  kristallgarten: { leben: 0.94, schaden: 1.01, tempo: 1.01 },
  sturmriese: { leben: 0.95, schaden: 1.03, tempo: 1.02 },
};
type Lvl = number;
const pool = (list: readonly (readonly [GegnerTypId, Lvl])[]): StationGegner[] => {
  const base = Math.floor(100 / Math.max(1, list.length)), rest = 100 - base * list.length;
  return list.map(([typ, level], i) => ({ typ, level, anteil: base + (i === list.length - 1 ? rest : 0) }));
};
const WERK_POOLS: Record<string, readonly (readonly (readonly [GegnerTypId, Lvl])[])[]> = {
  moosmond: [
    [['kebo', 1], ['fwuop', 1]], [['kebo', 1], ['flitzkebo', 1], ['fwuop', 1]], [['kebo', 1], ['trisdy', 1], ['flitzkebo', 1]],
    [['fwuop', 1], ['hopsbock', 1], ['kebo', 1]], [['peckmo', 2], ['hopsbock', 2], ['kebo', 1]], [['gribber', 2], ['brutrufer', 2], ['kebo', 1]],
    [['peckmo', 2], ['gribber', 2], ['trisdy', 2], ['helmpeckmo', 2]],
  ],
  zuckerfrost: [
    [['fwuop', 1], ['kebo', 1]], [['fwuop', 1], ['flitzkebo', 1], ['peckmo', 1]], [['trisdy', 1], ['flitzkebo', 1], ['fwuop', 1]],
    [['fwuop', 1], ['peckmo', 1], ['hopsbock', 1]], [['fwuop', 2], ['trisdy', 2], ['peckmo', 1]], [['helmpeckmo', 2], ['trisdy', 2], ['gribber', 2]],
    [['peckmo', 2], ['helmpeckmo', 2], ['trisdy', 2], ['fwuop', 2]],
  ],
  glutklumpen: [
    [['peckmo', 1], ['kebo', 1]], [['trisdy', 1], ['flitzkebo', 1], ['peckmo', 1]], [['peckmo', 1], ['trisdy', 1], ['hopsbock', 1]],
    [['hopsbock', 1], ['trisdy', 1], ['peckmo', 1]], [['helmpeckmo', 2], ['trisdy', 2], ['brutrufer', 2]], [['brutrufer', 2], ['helmpeckmo', 2], ['flitzkebo', 2]],
    [['peckmo', 2], ['helmpeckmo', 2], ['trisdy', 2], ['brutrufer', 2]],
  ],
  kristallgarten: [
    [['gweep', 1], ['fwuop', 1]], [['fwuop', 1], ['flitzkebo', 1], ['gweep', 1]], [['gribber', 1], ['fwuop', 1], ['trisdy', 1]],
    [['gweep', 1], ['fwuop', 1], ['gribber', 1]], [['gribber', 2], ['gweep', 2], ['peckmo', 2]], [['gribber', 2], ['flitzkebo', 2], ['trisdy', 2]],
    [['gweep', 2], ['gribber', 2], ['helmpeckmo', 2], ['fwuop', 2]],
  ],
  sturmriese: [
    [['fwuop', 1], ['kebo', 1]], [['fwuop', 1], ['flitzkebo', 1], ['trisdy', 1]], [['trisdy', 1], ['fwuop', 1], ['hopsbock', 1]],
    [['fwuop', 1], ['trisdy', 1], ['brutrufer', 1]], [['fwuop', 2], ['trisdy', 2], ['brutrufer', 2]], [['brutrufer', 2], ['helmpeckmo', 2], ['fwuop', 2]],
    [['fwuop', 2], ['trisdy', 2], ['brutrufer', 2], ['peckmo', 2]],
  ],
};
const WERK_ANZAHL: Record<string, readonly number[]> = {
  moosmond: [4, 4, 4, 5, 4, 5, 5], zuckerfrost: [4, 4, 4, 5, 5, 5, 5], glutklumpen: [4, 4, 4, 5, 5, 5, 5],
  kristallgarten: [4, 4, 4, 5, 5, 5, 5], sturmriese: [4, 4, 4, 5, 5, 5, 5],
};
export const stationId = (planet: string, nr: number): string => `${planet}-${nr}`;
const werkConfig = (planet: string, index: number, name: string, typ: StationTyp): StationConfig => ({
  name, typ,
  gegner: pool(WERK_POOLS[planet]?.[index] ?? WERK_POOLS.moosmond[index] ?? WERK_POOLS.moosmond[0]),
  anzahl: WERK_ANZAHL[planet]?.[index] ?? 4,
  wellen: 3,
  schwierigkeit: { ...(SCHWIERIGKEIT[planet] ?? SCHWIERIGKEIT.moosmond) },
  drop: dropWerk(),
  mutationen: allMutationen(),
  artefakte: allArtefakte(),
  wellenInhalte: standardWellen(planet, index, STATIONEN_PRO_PLANET, 'mittel'),
});

/** Standard-Gegner einer neuen Station: drei Arten aus dem Planetenpool, später härter */
function neuPool(planet: string, index: number): StationGegner[] {
  const def = ERWEITERUNG_PLANETEN.find((p) => p.id === planet);
  const list = def ? def.gegner : (['kebo', 'fwuop', 'trisdy'] as readonly GegnerTypId[]);
  const n = list.length;
  const lvl = index < 2 ? 1 : index < 4 ? 2 : 3;
  return [0, 1, 2].map((k) => { const typ = list[(index + k) % n]; return { typ, level: lvl, anteil: k === 2 ? 34 : 33 }; });
}
function neuWerkConfig(planet: string, index: number, anzahl: number, name: string, typ: StationTyp): StationConfig {
  const def = ERWEITERUNG_PLANETEN.find((p) => p.id === planet);
  return {
    name, typ, gegner: neuPool(planet, index), anzahl: index < 2 ? 4 : 5, wellen: 3,
    schwierigkeit: { ...(def?.schwierigkeit ?? SCHWIERIGKEIT.moosmond) },
    drop: dropWerk(), mutationen: allMutationen(),
    artefakte: ALLE_ARTEFAKTE.filter((a) => STATION_ARTEFAKTE.includes(a) || (ERW_ARTEFAKTE_JE_PLANET[planet] ?? []).includes(a)),
    wellenInhalte: standardWellen(planet, index, def?.stationen.length ?? 7, 'mittel'),
  };
}
function baueNeueStationen(): StationDef[] {
  const out: StationDef[] = [];
  for (const p of ERWEITERUNG_PLANETEN) {
    const n = p.stationen.length;
    p.stationen.forEach((name, i) => {
      const id = stationId(p.id, i + 1);
      const typ: StationTyp = i === n - 1 ? 'boss' : i === p.npc ? 'npc' : 'kampf';
      out.push({ id, planet: p.id, planetNr: STATION_PLANET_IDS.length + ERWEITERUNG_PLANETEN.indexOf(p) + 1, nr: i + 1, name, typ,
        werk: neuWerkConfig(p.id, i, p.stationen.length, name, typ), aktiv: true });
    });
  }
  return out;
}
function baueFabrikStationen(): StationDef[] {
  const out: StationDef[] = [];
  STATION_PLANET_IDS.forEach((planet, pi) => {
    for (let nr = 1; nr <= STATIONEN_PRO_PLANET; nr++) {
      const id = stationId(planet, nr), name = NAMES[planet][nr - 1];
      const typ: StationTyp = nr === STATIONEN_PRO_PLANET ? 'boss' : NPC_STATION_IDS.has(id) ? 'npc' : 'kampf';
      out.push({ id, planet, planetNr: pi + 1, nr, name, typ, werk: werkConfig(planet, nr - 1, name, typ), aktiv: true });
    }
  });
  return out;
}
/** die Fabrik-Standardstationen (5 × 7) – für Kompatibilität und als Vorlage; die geltende Liste kommt aus der GM-Welt */
export const STATIONEN: readonly StationDef[] = Object.freeze(baueFabrikStationen());
/** alle Werk-Standardstationen: die fünf alten (5×7) und die neuen zehn (6–9 je Planet) */
export const WERK_STATIONEN: readonly StationDef[] = Object.freeze([...STATIONEN, ...baueNeueStationen()]);
export const STATION_KETTE: readonly { von: number; nach: number }[] = Object.freeze(
  Array.from({ length: STATIONEN_PRO_PLANET - 1 }, (_, i) => ({ von: i + 1, nach: i + 2 })),
);

// ================================================================ GM-Welt (ab.stationen.gm.v1, version 2)
export interface PlanetEintrag { id: string; name: string; werkName?: string; aktiv: boolean; stationen: string[] }
export interface StationEintrag { id: string; planet: string; name: string; aktiv: boolean; werk: StationConfig; config: StationConfig }
export interface GmWelt {
  version: 2;
  /** Gespräch 2: Welt enthält die zehn neueren Planeten (fehlt bei alten Ständen = beim Laden einmal ergänzen) */
  erweiterung?: 1;
  /** Overnight 01: Welt enthält die 8 Overnight-NPCs, 10 Platzierungen und die Set-Mutationen an ihren Quellenstationen (fehlt = einmalig ergänzen) */
  overnight?: 1;
  planeten: PlanetEintrag[];
  stationen: Record<string, StationEintrag>;
  npcs: NpcDef[];
  begegnungen: NpcBegegnung[];
}
/** alte/neue Namen: die GM-Welt heißt nach außen auch StationenGm */
export type StationenGm = GmWelt;
export const STATIONEN_GM_KEY = 'ab.stationen.gm.v1';

function fabrikPlanetName(id: string): string { return STATION_PLANET_NAMES[id] ?? id; }
function frischWelt(): GmWelt {
  const planeten: PlanetEintrag[] = ALLE_PLANET_IDS.map((id) => ({
    id, name: fabrikPlanetName(id), werkName: fabrikPlanetName(id), aktiv: true, stationen: [],
  }));
  const stationen: Record<string, StationEintrag> = {};
  for (const s of WERK_STATIONEN) {
    const p = planeten.find((x) => x.id === s.planet)!;
    p.stationen.push(s.id);
    const werk = copy(s.werk);
    stationen[s.id] = { id: s.id, planet: s.planet, name: s.name, aktiv: true, werk, config: copy(werk) };
  }
  return { version: 2, erweiterung: 1, overnight: 1, planeten, stationen, npcs: sanitizeNpcs(STANDARD_NPCS), begegnungen: sanitizeBegegnungen(STANDARD_BEGEGNUNGEN) };
}

const deep = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const int = (v: unknown, lo: number, hi: number, def: number): number => Math.round(num(v, lo, hi, def));
const r2 = (n: number): number => Math.round(n * 100) / 100;
const cleanText = (v: unknown, max: number, def: string): string => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s || def;
};
const cleanId = (v: unknown, max = 80): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(s) ? s.slice(0, max) : '';
};
export const istStationTyp = (v: unknown): v is StationTyp => typeof v === 'string' && (STATION_TYPEN as readonly string[]).includes(v);
export const istStationTypWert = istStationTyp;

function cleanGegner(raw: unknown, fallback: readonly StationGegner[]): StationGegner[] {
  if (!Array.isArray(raw)) return copy([...fallback]);
  const out: StationGegner[] = [], seen = new Set<string>();
  for (const x of raw) {
    if (!obj(x) || !isGegnerTyp(x.typ)) continue;
    const level = int(x.level, STATION_LIMITS.level[0], STATION_LIMITS.level[1], 1);
    const anteil = r2(num(x.anteil, STATION_LIMITS.anteil[0], STATION_LIMITS.anteil[1], 100));
    const key = `${x.typ}:${level}`;
    if (seen.has(key) || out.length >= STATION_LIMITS.gegner) continue;
    seen.add(key);
    const g: StationGegner = { typ: x.typ, level, anteil };
    if (typeof x.anzahl === 'number' && Number.isFinite(x.anzahl)) g.anzahl = int(x.anzahl, STATION_LIMITS.gegnerAnzahl[0], STATION_LIMITS.gegnerAnzahl[1], 0);
    if (typeof x.rolle === 'string' && (STATION_ROLLEN as readonly string[]).includes(x.rolle)) g.rolle = x.rolle as StationRolle;
    if (x.elite === true) g.elite = true;
    out.push(g);
  }
  if (!out.length || !out.some((g) => g.anteil > 0 || (g.anzahl ?? 0) > 0)) return copy([...fallback]);
  return out;
}
function cleanMutationen(raw: unknown, fallback: readonly PartId[]): PartId[] {
  if (!Array.isArray(raw)) return copy([...fallback]);
  const set = new Set(raw.filter((x): x is PartId => typeof x === 'string' && (MUTATION_LISTS as readonly string[]).includes(x)));
  return MUTATION_LISTS.filter((m) => set.has(m));
}
function cleanArtefakte(raw: unknown, fallback: readonly ArtefactId[]): ArtefactId[] {
  if (!Array.isArray(raw)) return copy([...fallback]);
  const set = new Set(raw.filter((x): x is ArtefactId => typeof x === 'string' && (ART_IDS as readonly string[]).includes(x)));
  return ART_IDS.filter((a) => set.has(a));
}
function cleanWelle(raw: unknown, fallback: StationWelle): StationWelle {
  const r = obj(raw) ? raw : {};
  const gegner = cleanGegner(r.gegner, fallback.gegner);
  const w: StationWelle = { anzahl: int(r.anzahl, STATION_LIMITS.anzahl[0], STATION_LIMITS.anzahl[1], fallback.anzahl), gegner };
  const sp = obj(r.spawn) ? r.spawn : null;
  if (sp && typeof sp.x === 'number' && Number.isFinite(sp.x) && typeof sp.z === 'number' && Number.isFinite(sp.z)) {
    w.spawn = { x: r2(num(sp.x, -HALF_X, HALF_X, 0)), z: r2(num(sp.z, -HALF_Z, HALF_Z, 0)) };
  } else if (fallback.spawn) w.spawn = { ...fallback.spawn };
  if (Array.isArray(r.ring) && r.ring.length === 2 && Number.isFinite(r.ring[0]) && Number.isFinite(r.ring[1])) {
    const a = r2(num(r.ring[0], 0.5, 14, 4.6)), b = r2(num(r.ring[1], 0.5, 14, 6.4));
    w.ring = a <= b ? [a, b] : [b, a];
  } else if (fallback.ring) w.ring = [fallback.ring[0], fallback.ring[1]];
  if (typeof r.abstand === 'number' && Number.isFinite(r.abstand)) w.abstand = r2(num(r.abstand, 0.05, 3, 0.32));
  else if (typeof fallback.abstand === 'number') w.abstand = fallback.abstand;
  if (typeof r.eliteChance === 'number' && Number.isFinite(r.eliteChance)) w.eliteChance = r2(num(r.eliteChance, 0, 100, 0));
  else if (typeof fallback.eliteChance === 'number') w.eliteChance = fallback.eliteChance;
  return w;
}

/** Gespräch 14: eine einzelne Welle bereinigen (für Vorlagen und GM-Welleneditor) */
export function sanitizeWelle(raw: unknown, fallback?: StationWelle): StationWelle {
  const fb = fallback ?? { anzahl: 4, gegner: [{ typ: 'kebo', level: 1, anteil: 100, anzahl: 4 }] };
  return cleanWelle(raw, fb);
}

export function sanitizeStationKonfig(raw: unknown, fallback: StationConfig): StationConfig {
  const r = obj(raw) ? raw : {};
  const sch = obj(r.schwierigkeit) ? r.schwierigkeit : {};
  const dr = obj(r.drop) ? r.drop : {};
  const drop = Object.fromEntries(ART_IDS.map((a) => [a, r2(num(dr[a], STATION_LIMITS.drop[0], STATION_LIMITS.drop[1], fallback.drop[a]))])) as Record<ArtefactId, number>;
  const wellen = int(r.wellen, STATION_LIMITS.wellen[0], STATION_LIMITS.wellen[1], fallback.wellen ?? 3);
  const basisGegner = cleanGegner(r.gegner, fallback.gegner);
  const basisAnzahl = int(r.anzahl, STATION_LIMITS.anzahl[0], STATION_LIMITS.anzahl[1], fallback.anzahl);
  const basisWelle: StationWelle = { anzahl: basisAnzahl, gegner: basisGegner };
  let wellenInhalte: StationWelle[] | undefined;
  if (Array.isArray(r.wellenInhalte)) {
    const rawW = r.wellenInhalte as unknown[];
    wellenInhalte = Array.from({ length: wellen }, (_, i) => rawW[i] === undefined || rawW[i] === null ? copy(basisWelle) : cleanWelle(rawW[i], fallback.wellenInhalte?.[i] ? { anzahl: fallback.wellenInhalte[i].anzahl, gegner: fallback.wellenInhalte[i].gegner } : basisWelle));
  } else if (fallback.wellenInhalte?.length) {
    wellenInhalte = Array.from({ length: wellen }, (_, i) => copy(fallback.wellenInhalte![i] ?? basisWelle));
  }
  const cfg: StationConfig = {
    name: cleanText(r.name, STATION_LIMITS.name, fallback.name),
    typ: istStationTyp(r.typ) ? r.typ : fallback.typ,
    gegner: basisGegner,
    anzahl: basisAnzahl,
    wellen,
    schwierigkeit: {
      leben: r2(num(sch.leben, STATION_LIMITS.leben[0], STATION_LIMITS.leben[1], fallback.schwierigkeit.leben)),
      schaden: r2(num(sch.schaden, STATION_LIMITS.schaden[0], STATION_LIMITS.schaden[1], fallback.schwierigkeit.schaden)),
      tempo: r2(num(sch.tempo, STATION_LIMITS.tempo[0], STATION_LIMITS.tempo[1], fallback.schwierigkeit.tempo)),
    },
    drop,
    mutationen: cleanMutationen(r.mutationen, fallback.mutationen ?? allMutationen()),
    artefakte: cleanArtefakte(r.artefakte, fallback.artefakte ?? allArtefakte()),
  };
  if (wellenInhalte) cfg.wellenInhalte = wellenInhalte;
  else if (fallback.wellenInhalte) cfg.wellenInhalte = copy(fallback.wellenInhalte);
  if (r.wellenManuell === true) cfg.wellenManuell = true;
  if (typeof r.lat === 'number' && Number.isFinite(r.lat) && typeof r.lon === 'number' && Number.isFinite(r.lon)) {
    cfg.lat = r2(num(r.lat, -90, 90, 0)); cfg.lon = r2(num(r.lon, -180, 180, 0));
  } else if (typeof fallback.lat === 'number' && Number.isFinite(fallback.lat) && typeof fallback.lon === 'number' && Number.isFinite(fallback.lon)) {
    cfg.lat = r2(num(fallback.lat, -90, 90, 0)); cfg.lon = r2(num(fallback.lon, -180, 180, 0));
  }
  return cfg;
}

function werkFallback(): StationConfig {
  return copy(STATIONEN[0]?.werk ?? werkConfig('moosmond', 0, 'Einschlagstelle', 'kampf'));
}

/** alte 005-Typen in das neue Modell: shop/blob/artefakt → npc, alte Station 7 (Boss) bleibt boss */
function typMigration(v: unknown, stationIsLast: boolean): StationTyp | undefined {
  // 005 kannte noch keinen Boss-Typ: die letzte Station war dort als Kampf gespeichert und kämpfte gegen den Endboss
  if (v === 'kampf' && stationIsLast) return 'boss';
  if (istStationTyp(v)) return v;
  if (v === 'shop' || v === 'blob' || v === 'artefakt') return 'npc';
  return undefined;
}

function stationOrderIndex(planet: PlanetEintrag, id: string): number { return planet.stationen.indexOf(id); }
function aktiveStationIds(planetId: string): string[] {
  const p = gmCurrent?.planeten.find((x) => x.id === planetId);
  if (!p) return [];
  return p.stationen.filter((id) => { const e = gmCurrent.stationen[id]; return !!e && e.aktiv; });
}
function aktivePlanetIds(): string[] { return gmCurrent.planeten.filter((p) => p.aktiv).map((p) => p.id); }
function planetEintrag(id: string): PlanetEintrag | undefined { return gmCurrent.planeten.find((p) => p.id === id); }
function stationEintrag(id: string): StationEintrag | undefined { return gmCurrent.stationen[id]; }
function entryCfg(entry: StationEintrag): StationConfig { return sanitizeStationKonfig(entry.config, entry.werk); }

// ================================================================ GM-Speicher lesen/schreiben
let gmCurrent: GmWelt = frischWelt();
let gmStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = null;
let gmGeladen = false;
const gmListeners = new Set<() => void>();
const defaultStore = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const gmEnsure = () => { if (!gmGeladen) ladeStationenGm(); };
const FRISCH_JSON = JSON.stringify(frischWelt());

export function istWerkGm(gm: unknown = gmCurrent): boolean {
  try { return JSON.stringify(gm) === FRISCH_JSON; } catch { return false; }
}
export const istWerkStationenGm = istWerkGm;

export function sanitizeGm(raw: unknown): GmWelt {
  try {
    let data: unknown = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return frischWelt(); } }
    if (!obj(data)) return frischWelt();
    const version = data.version;
    // 005-GM-Stand (version 1, planeten[planet][nr|id] = StationConfig) verlustfrei übernehmen
    if ((version === 1 || (version !== 2 && obj(data.planeten))) && obj(data.planeten) && !Array.isArray(data.planeten)) {
      const welt = frischWelt();
      for (const [planet, ps] of Object.entries(data.planeten)) {
        if (!obj(ps)) continue;
        const p = welt.planeten.find((x) => x.id === planet); if (!p) continue;
        const defs = STATIONEN.filter((s) => s.planet === planet);
        for (const [key, rawCfg] of Object.entries(ps)) {
          if (!obj(rawCfg)) continue;
          const def = /^\d+$/.test(key) ? defs[Number(key) - 1] : defs.find((s) => s.id === key);
          const entry = def ? welt.stationen[def.id] : undefined; if (!def || !entry) continue;
          const mapped = { ...rawCfg, typ: typMigration(rawCfg.typ, def.nr === defs.length) ?? entry.werk.typ };
          entry.config = sanitizeStationKonfig(mapped, entry.werk);
          entry.name = entry.config.name;
        }
      }
      return welt;
    }
    if (version !== 2 && !Array.isArray(data.planeten) && !obj(data.stationen)) return frischWelt();
    const welt: GmWelt = { version: 2, erweiterung: 1, overnight: 1, planeten: [], stationen: {}, npcs: [], begegnungen: [] };
    const rawPlanets = Array.isArray(data.planeten) ? data.planeten : [];
    const rawStations = obj(data.stationen) ? data.stationen : {};
    const seenPlanets = new Set<string>();
    // Stationen zuerst bereinigen (sie brauchen ihre Werk-Werte)
    const rawEntries: { id: string; planet: string; raw: Record<string, unknown> }[] = [];
    for (const [idKey, val] of Object.entries(rawStations)) {
      if (!obj(val)) continue;
      const id = cleanId(val.id ?? idKey) || idKey; if (!id) continue;
      const planet = cleanId(val.planet) || '';
      rawEntries.push({ id, planet, raw: val });
    }
    const rawPlanetByName = new Map<string, Record<string, unknown>>();
    for (const rp of rawPlanets) if (obj(rp)) { const id = cleanId(rp.id); if (id) rawPlanetByName.set(id, rp); }
    // Planeten in Reihenfolge anlegen (auch solche, deren Stationen erst aus der Liste bekannt sind)
    for (const rp of rawPlanets) {
      if (!obj(rp)) continue;
      let id = cleanId(rp.id); if (!id || seenPlanets.has(id)) continue;
      seenPlanets.add(id);
      const name = cleanText(rp.name, STATION_LIMITS.planetenName, fabrikPlanetName(id));
      const werkName = cleanText(rp.werkName, STATION_LIMITS.planetenName, fabrikPlanetName(id));
      welt.planeten.push({ id, name, werkName, aktiv: rp.aktiv !== false, stationen: [] });
    }
    // Stationsliste je Planet (falls Planet in rawPlanets fehlt: aus Stationen ableiten? nur vorhandene Planeten)
    for (const re of rawEntries) {
      const id = re.id;
      const rawPlan = rawPlanetByName.get(re.planet);
      const pid = cleanId(rawPlan?.id) || cleanId(re.raw.planet) || '';
      if (!pid) continue;
      let planet = welt.planeten.find((p) => p.id === pid);
      if (!planet) {
        // Planet nur in Stationen referenziert: als neuen Planeten anlegen (nur wenn Stationsdaten da sind)
        planet = { id: pid, name: fabrikPlanetName(pid), werkName: fabrikPlanetName(pid), aktiv: true, stationen: [] };
        welt.planeten.push(planet);
      }
      const raw = re.raw;
      const fallback = (STATIONEN.find((s) => s.id === id) ?? WERK_STATIONEN.find((s) => s.id === id))?.werk && stationEntryBase(pid, id, String(raw.name ?? '')) || werkFallback();
      const werk = sanitizeStationKonfig(raw.werk ?? raw.werkWerte ?? raw, fallback);
      const mergedRaw = raw.config ?? raw.cfg ?? raw;
      const cfg = sanitizeStationKonfig(mergedRaw, werk);
      const entry: StationEintrag = {
        id, planet: pid, name: cleanText(cfg.name, STATION_LIMITS.name, werk.name), aktiv: raw.aktiv !== false, werk, config: cfg,
      };
      welt.stationen[id] = entry;
    }
    // Reihenfolge der Stationen aus den Planetenlisten (stationen: string[] oder stationIds)
    for (const rp of rawPlanets) {
      if (!obj(rp)) continue;
      const pid = cleanId(rp.id); if (!pid) continue;
      const planet = welt.planeten.find((p) => p.id === pid); if (!planet) continue;
      const listRaw = Array.isArray(rp.stationen) ? rp.stationen : Array.isArray(rp.stationIds) ? rp.stationIds : [];
      const seen = new Set<string>();
      for (const v of listRaw) {
        const sid = typeof v === 'string' ? cleanId(v) : obj(v) ? cleanId(v.id) : '';
        if (!sid || seen.has(sid)) continue;
        const entry = welt.stationen[sid];
        if (!entry || entry.planet !== pid) continue;
        seen.add(sid); planet.stationen.push(sid);
      }
    }
    // verwaiste Stationen (nicht in der Planetenliste) hinten an ihren Planeten hängen
    for (const entry of Object.values(welt.stationen)) {
      const planet = welt.planeten.find((p) => p.id === entry.planet);
      if (!planet) continue;
      if (!planet.stationen.includes(entry.id)) planet.stationen.push(entry.id);
    }
    // Stationsnamen mit Config synchronisieren
    for (const entry of Object.values(welt.stationen)) entry.name = entry.config.name;
    if (!Array.isArray(data.planeten) && rawPlanets.length === 0) return frischWelt();
    worldwide: {
      // neue Felder: NPCs/Begegnungen; fehlende Felder bei einem version-2-Stand = leer (bewusst gelöscht), kein Zurückfüllen
      welt.npcs = Array.isArray(data.npcs) ? sanitizeNpcs(data.npcs) : [];
      welt.begegnungen = Array.isArray(data.begegnungen) ? sanitizeBegegnungen(data.begegnungen) : [];
    }
    // Referenzen der Begegnungen auf vorhandene NPCs/Stationen prüfen (unbekannte fallen weg)
    const npcIds = new Set(welt.npcs.map((n) => n.id));
    const stationIds = new Set(Object.keys(welt.stationen));
    welt.begegnungen = welt.begegnungen.filter((b) => npcIds.has(b.npcId) && stationIds.has(b.stationId) && (() => { const e = welt.stationen[b.stationId]; return e && e.planet === b.planet; })());
    // Falls ein neuer Stand gar keine Planeten hat: frisch (kaputte Daten sollen keinen leeren Zustand erzwingen)
    if (!welt.planeten.length && rawPlanets.length === 0) return frischWelt();
    // Gespräch 2: alte Stände (ohne Erweiterung) bekommen die zehn neueren Planeten samt Stationen, NPCs und Begegnungen dazu,
    // ohne etwas an den vorhandenen fünf Planeten zu überschreiben. Später bewusst Gelöschtes bleibt gelöscht (erweiterung = 1).
    if (data.erweiterung !== 1) {
      const frisch = frischWelt();
      for (const p of frisch.planeten) {
        if (!ERWEITERUNG_PLANET_IDS.includes(p.id)) continue;
        if (welt.planeten.some((x) => x.id === p.id)) continue;
        welt.planeten.push(p);
        for (const sid of p.stationen) { const e = frisch.stationen[sid]; if (e) welt.stationen[sid] = e; }
      }
      const npcIds = new Set(welt.npcs.map((n) => n.id));
      for (const n of frisch.npcs) if (!npcIds.has(n.id)) welt.npcs.push(n);
      const encIds = new Set(welt.begegnungen.map((b) => b.id));
      for (const b of frisch.begegnungen) if (!encIds.has(b.id) && welt.stationen[b.stationId]) welt.begegnungen.push(b);
      welt.erweiterung = 1;
    }
    // Overnight 01: alte GM-Stände bekommen die 8 NPCs, 10 Platzierungen und die Set-Mutationen an ihren Quellenstationen einmalig dazu,
    // ohne vorhandene Einträge zu überschreiben oder zu entfernen. Später bewusst Gelöschtes bleibt gelöscht (overnight = 1).
    if (data.overnight !== 1) {
      const npcIds = new Set(welt.npcs.map((n) => n.id));
      for (const n of STANDARD_NPCS) if (n.id.startsWith('ov-npc-') && !npcIds.has(n.id)) welt.npcs.push(sanitizeNpc(n));
      const encIds = new Set(welt.begegnungen.map((b) => b.id));
      for (const b of OVERNIGHT_BEGEGNUNG_STANDARD) if (!encIds.has(b.id) && welt.npcs.some((n) => n.id === b.npcId) && welt.stationen[b.stationId]?.planet === b.planet) welt.begegnungen.push(b);
      for (const st of OVERNIGHT_SETS) for (const sid of st.quellenStationen) {
        const e = welt.stationen[sid]; if (!e) continue;
        for (const m of [st.mutationen[0].id, st.mutationen[1].id]) if (!e.config.mutationen.includes(m as never)) e.config.mutationen.push(m as never);
      }
      welt.overnight = 1;
    }
    return welt;
  } catch { return frischWelt(); }
}

function stationEntryBase(planet: string, id: string, name: string): StationConfig {
  const orig = WERK_STATIONEN.find((s) => s.id === id) ?? STATIONEN.find((s) => s.id === id);
  if (orig) return copy(orig.werk);
  const nrRaw = Number(id.match(/-(\d+)$/)?.[1] ?? 1);
  const idx = Math.max(0, nrRaw - 1);
  const neu = ERWEITERUNG_PLANETEN.find((p) => p.id === planet);
  if (neu) return neuWerkConfig(planet, Math.min(idx, neu.stationen.length), idx === neu.stationen.length - 1 ? 4 : 4, name || `Station ${idx + 1}`, idx === neu.stationen.length - 1 ? 'boss' : 'kampf');
  return werkConfig(planet, Math.min(STATIONEN_PRO_PLANET - 1, idx), name || `Station ${idx + 1}`, idx === STATIONEN_PRO_PLANET - 1 ? 'boss' : 'kampf');
}

function persistGm() {
  try {
    if (istWerkGm()) gmStore?.removeItem(STATIONEN_GM_KEY);
    else gmStore?.setItem(STATIONEN_GM_KEY, JSON.stringify(gmCurrent));
  } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  gmListeners.forEach((fn) => { try { fn(); } catch { /* Zuhörer */ } });
}
export function ladeStationenGm(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = defaultStore()): GmWelt {
  gmStore = storage; gmGeladen = true;
  let text: string | null = null;
  try { text = gmStore?.getItem(STATIONEN_GM_KEY) ?? null; } catch { text = null; }
  gmCurrent = text ? sanitizeGm(text) : frischWelt();
  progressWeltGewechselt();
  // Fortschritt im Speicher nicht anfassen; die Sichtbarkeit wird beim nächsten Lesen bereinigt.
  return copy(gmCurrent);
}
/** nach dem Laden einer GM-Welt (z. B. mit eigenen Planeten) den bereits geladenen Fortschritt frisch aus dem Speicher lesen,
 * damit Fortschritte eigener Planeten nicht gegen die alte Standardwelt verloren gehen. */
function progressWeltGewechselt() {
  if (!geladen || !store) return;
  let text: string | null = null;
  try { text = store.getItem(STATIONEN_KEY); } catch { return; }
  current = text ? sanitizeFortschritt(text) : frischerFortschritt();
  letzterText = text;
}
/** Fabrik-Standardwelt (5 Planeten × 7 Stationen, Standard-NPCs/Begegnungen) als Kopie – für den GM-Entwurf „Alles zurücksetzen“ */
export function fabrikGmWelt(): GmWelt { return frischWelt(); }
export function stationenGm(): GmWelt { gmEnsure(); return copy(gmCurrent); }
export function speichereStationenGm(raw: unknown): GmWelt {
  gmEnsure();
  const alt = gmCurrent;
  const neu = sanitizeGm(raw);
  gmCurrent = neu;
  progressAnWeltAnpassen(alt, neu);
  persistGm();
  return copy(gmCurrent);
}
/** setzt nach einer GM-Weltänderung Fortschritt nur für hinzugekommene/entfallene/aktive Stationen und Planeten instand
 * (bestehende Stations-IDs behalten ihren Stand; neue Stationen starten gesperrt; entfallene Station/Planet verliert seinen Eintrag;
 * eine deaktivierte/entfernte offene Station gibt die nächste aktive Station nach der letzten abgeschlossenen frei). */
function progressAnWeltAnpassen(alt: GmWelt, neu: GmWelt) {
  ensure(); sync();
  const vorherProg = copy(sanitizeFortschritt(current, alt));
  const altSt = new Set(Object.keys(alt.stationen));
  const neuSt = new Set(Object.keys(neu.stationen));
  const altPl = new Set(alt.planeten.map((p) => p.id));
  const neuPl = new Set(neu.planeten.map((p) => p.id));
  let changed = [...neuSt].some((id) => !altSt.has(id)) || [...altSt].some((id) => !neuSt.has(id))
    || [...neuPl].some((id) => !altPl.has(id)) || [...altPl].some((id) => !neuPl.has(id));
  if (!changed) {
    for (const id of neuSt) {
      if (!altSt.has(id)) continue;
      if (!!alt.stationen[id]?.aktiv !== !!neu.stationen[id]?.aktiv) { changed = true; break; }
    }
  }
  if (!changed) return;
  normalisiereFortschrittAm(neu, () => {});
  // Wegfall (deaktiviert/entfernt): nächste aktive Station nach der letzten abgeschlossenen Vorgängerstation öffnen
  const draft = copy(current);
  let extra = false;
  for (const planet of neu.planeten) {
    const oldP = alt.planeten.find((p) => p.id === planet.id); if (!oldP) continue;
    const oldActive = oldP.stationen.filter((id) => alt.stationen[id]?.aktiv);
    const newActive = planet.stationen.filter((id) => neu.stationen[id]?.aktiv);
    if (!oldActive.length || !newActive.length) continue;
    const goneOpen = oldActive.some((id) => {
      if (neu.stationen[id]?.aktiv) return false;
      const rec = vorherProg.planeten[planet.id]?.jeStation[id];
      return rec?.freigeschaltet === true || rec?.abgeschlossen === true;
    });
    if (!goneOpen) continue;
    const dp = draft.planeten[planet.id]; if (!dp) continue;
    const anyAvail = newActive.some((id) => { const r = dp.jeStation[id]; return !!r && r.freigeschaltet && !r.abgeschlossen; });
    if (anyAvail) continue;
    const next = newActive.find((id) => !dp.jeStation[id]?.abgeschlossen);
    if (!next) continue;
    const rec = dp.jeStation[next] ?? (dp.jeStation[next] = { freigeschaltet: false, abgeschlossen: false });
    if (!rec.freigeschaltet) { rec.freigeschaltet = true; extra = true; }
  }
  if (extra) { current = sanitizeFortschritt(draft, neu); persistProgress(); }
}
export function aendereStationenGm(fn: (draft: GmWelt) => GmWelt | void): GmWelt {
  gmEnsure();
  const draft = copy(gmCurrent);
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return copy(gmCurrent); }
  return speichereStationenGm(next);
}
export function stationenGmZurueck(): GmWelt {
  gmEnsure();
  const old = gmCurrent;
  gmCurrent = frischWelt();
  // entfernte/neue Stationen: Fortschritt der gelöschten IDs bereinigen, bestehende IDs behalten ihren Stand
  progressAnWeltAnpassen(old, gmCurrent);
  persistGm();
  return copy(gmCurrent);
}
function resetStationEntry(entry: StationEintrag) {
  entry.werk = sanitizeStationKonfig(entry.werk, entry.werk);
  entry.config = copy(entry.werk);
  entry.name = entry.config.name;
}
export function stationGmZurueckById(id: string): GmWelt {
  return aendereStationenGm((d) => { const e = d.stationen[id]; if (e) resetStationEntry(e); });
}
export function stationGmZurueck(planet: string, nr: number): GmWelt {
  const def = stationenVon(planet)[nr - 1]; if (!def) return stationenGm();
  return stationGmZurueckById(def.id);
}
export function planetGmZurueck(planet: string): GmWelt {
  return aendereStationenGm((d) => {
    const p = d.planeten.find((x) => x.id === planet); if (!p) return;
    if (p.werkName) p.name = p.werkName;
    for (const id of p.stationen) { const e = d.stationen[id]; if (e) resetStationEntry(e); }
  });
}
export function npcKatalogZurueck(): GmWelt {
  return aendereStationenGm((d) => { d.npcs = sanitizeNpcs(STANDARD_NPCS); d.begegnungen = sanitizeBegegnungen(STANDARD_BEGEGNUNGEN); });
}
export function onStationenGm(fn: () => void) { gmListeners.add(fn); return () => { gmListeners.delete(fn); }; }

// ================================================================ dynamische Stations-/Planetenliste
function defFromEntry(entry: StationEintrag, planetNr: number, nr: number): StationDef {
  const cfg = entryCfg(entry);
  return { id: entry.id, planet: entry.planet, planetNr, nr, name: cfg.name, typ: cfg.typ, werk: copy(entry.werk), aktiv: entry.aktiv, ...(cfg.lat !== undefined && cfg.lon !== undefined ? { lat: cfg.lat, lon: cfg.lon } : {}) };
}
function planetNrOf(id: string): number { const i = gmCurrent.planeten.findIndex((p) => p.id === id); return i < 0 ? 0 : i + 1; }
export function planetenListe(): PlanetEintrag[] { gmEnsure(); return copy(gmCurrent.planeten); }
export function planetEintragKopie(id: string): PlanetEintrag | undefined { gmEnsure(); const p = planetEintrag(id); return p ? copy(p) : undefined; }
export function planetName(id: string): string { gmEnsure(); return planetEintrag(id)?.name ?? fabrikPlanetName(id); }
export function planetAktiv(id: string): boolean { gmEnsure(); return planetEintrag(id)?.aktiv === true; }
export function planetenAktiv(): string[] { gmEnsure(); return aktivePlanetIds(); }
/** aktive Stationen eines Planeten in Reihenfolge; `nr` = Platz in der aktiven Liste (1 … n) */
export function stationenVon(planet: string): StationDef[] {
  gmEnsure();
  const p = planetEintrag(planet); if (!p) return [];
  const out: StationDef[] = [];
  for (const id of p.stationen) { const e = gmCurrent.stationen[id]; if (e?.aktiv) out.push(defFromEntry(e, planetNrOf(planet), out.length + 1)); }
  return out;
}
/** alle Stationen eines Planeten in Listenreihenfolge, auch deaktivierte (für GM/Oberfläche) */
export function stationenAlle(planet: string): StationDef[] {
  gmEnsure();
  const p = planetEintrag(planet); if (!p) return [];
  let activeNr = 0;
  return p.stationen.map((id, i) => {
    const e = gmCurrent.stationen[id]; if (!e) return null;
    const nr = e.aktiv ? ++activeNr : i + 1;
    return defFromEntry(e, planetNrOf(planet), nr);
  }).filter((d): d is StationDef => !!d);
}
export function alleStationenAktiv(): StationDef[] { gmEnsure(); return gmCurrent.planeten.flatMap((p) => stationenVon(p.id)); }
export function stationVon(planet: string, nr: number): StationDef | undefined { return stationenVon(planet)[nr - 1]; }
export function stationById(id: string): StationDef | undefined {
  gmEnsure();
  const e = gmCurrent.stationen[id]; if (!e) return undefined;
  const p = planetEintrag(e.planet); const idx = p ? p.stationen.indexOf(id) : 0;
  const active = e.aktiv ? (p ? aktiveStationIds(e.planet).indexOf(id) + 1 : 1) : Math.max(1, idx + 1);
  return defFromEntry(e, planetNrOf(e.planet), active);
}
export function stationEintragKopie(id: string): StationEintrag | undefined { gmEnsure(); const e = gmCurrent.stationen[id]; return e ? copy(e) : undefined; }
export function verbindungen(planet: string): readonly { von: number; nach: number }[] {
  const n = stationenVon(planet).length;
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ von: i + 1, nach: i + 2 }));
}
export const istStationPlanet = (planet: string): boolean => { gmEnsure(); return gmCurrent.planeten.some((p) => p.id === planet); };

function cfgAusWelt(welt: GmWelt, entry: StationEintrag): StationConfig {
  return sanitizeStationKonfig(entry.config, entry.werk);
}
export function stationKonfigById(id: string, gm?: GmWelt): StationConfig | null {
  const welt = gm ?? (gmEnsure(), gmCurrent);
  const entry = welt.stationen[id]; if (!entry) return null;
  return cfgAusWelt(welt, entry);
}
export function werkStationById(id: string, gm?: GmWelt): StationConfig | null {
  const welt = gm ?? (gmEnsure(), gmCurrent);
  const entry = welt.stationen[id]; if (!entry) return null;
  return copy(entry.werk);
}
export function stationKonfig(planet: string, nr: number, gm?: StationenGm): StationConfig | null {
  const def = stationenVon(planet)[nr - 1]; if (!def) return null;
  return stationKonfigById(def.id, gm);
}
export function werkStation(planet: string, nr: number, gm?: StationenGm): StationConfig | null {
  const def = stationenVon(planet)[nr - 1]; if (!def) return null;
  return werkStationById(def.id, gm);
}
/** die fertigen Lauf-Werte einer Station: aktuelle Konfiguration + Kennung + Boss-Flag (Typ boss) */
export function stationLaufById(id: string, gm?: GmWelt): StationLauf | null {
  const welt = gm ?? (gmEnsure(), gmCurrent);
  const entry = welt.stationen[id]; if (!entry || !entry.aktiv) return null;
  const planet = welt.planeten.find((p) => p.id === entry.planet);
  const active = planet ? planet.stationen.filter((x) => welt.stationen[x]?.aktiv) : [];
  const nr = active.indexOf(id) + 1;
  if (nr < 1) return null;
  const cfg = cfgAusWelt(welt, entry);
  if (!cfg) return null;
  return { ...cfg, id: entry.id, planet: entry.planet, planetNr: welt.planeten.findIndex((p) => p.id === entry.planet) + 1, nr, boss: cfg.typ === 'boss', spielTyp: spielTyp(cfg.typ), wellen: cfg.wellen };
}
/** ist die Station gegenüber ihrem Werkstand geändert (Name, Typ, Werte, Filter)? */
export function stationGeaendert(id: string): boolean {
  gmEnsure(); const e = gmCurrent.stationen[id]; if (!e) return false;
  return !deep(entryCfg(e), e.werk) || e.name !== e.werk.name;
}
export function planetGeaendert(planet: string): boolean {
  gmEnsure(); const p = planetEintrag(planet); if (!p) return false;
  if (p.werkName && p.name !== p.werkName) return true;
  return p.stationen.some((id) => stationGeaendert(id));
}
export function stationLauf(planet: string, nr: number, gm?: StationenGm): StationLauf | null {
  const def = stationenVon(planet)[nr - 1]; if (!def) return null;
  return stationLaufById(def.id, gm);
}
/** Wellen-Daten einer Welle (1-basiert): eigener Eintrag in wellenInhalte oder Basiswerte */
export function welleDaten(cfg: Pick<StationConfig, 'gegner' | 'anzahl' | 'wellenInhalte'>, nr = 1): StationWelle {
  const w = cfg.wellenInhalte?.[Math.max(0, nr - 1)];
  if (!w) return { anzahl: cfg.anzahl, gegner: copy(cfg.gegner) };
  return {
    anzahl: w.anzahl, gegner: copy(w.gegner),
    ...(w.spawn ? { spawn: { ...w.spawn } } : {}),
    ...(w.ring ? { ring: [w.ring[0], w.ring[1]] as [number, number] } : {}),
    ...(typeof w.abstand === 'number' ? { abstand: w.abstand } : {}),
    ...(typeof w.eliteChance === 'number' ? { eliteChance: w.eliteChance } : {}),
  };
}
/** gewichtete Auswahl der Gegner einer Welle; optionale feste Anzahl je Art (`gegner[i].anzahl > 0`) hat Vorrang */
export function welleGegner(cfg: Pick<StationConfig, 'gegner' | 'anzahl' | 'wellenInhalte'>, rnd: () => number, wellenNr = 1): StationGegner[] {
  const w = welleDaten(cfg, wellenNr);
  const list = w.gegner.filter((g) => isGegnerTyp(g.typ));
  if (!list.length) return [];
  const explicit = list.filter((g) => (g.anzahl ?? 0) > 0);
  if (explicit.length) {
    const out: StationGegner[] = [];
    for (const g of list) for (let i = 0; i < Math.min(20, Math.floor(g.anzahl ?? 0)); i++) out.push({ ...g });
    if (out.length) return out;
  }
  const weighted = list.filter((g) => g.anteil > 0);
  if (!weighted.length) return [];
  const sum = weighted.reduce((n, g) => n + g.anteil, 0);
  const out: StationGegner[] = [];
  for (let i = 0; i < w.anzahl; i++) {
    let r = Math.max(0, Math.min(0.999999, rnd())) * sum;
    let pick = weighted[weighted.length - 1];
    for (const g of weighted) { r -= g.anteil; if (r < 0) { pick = g; break; } }
    out.push({ ...pick });
  }
  return out;
}
export function welleGegnerAnzahl(cfg: Pick<StationConfig, 'gegner' | 'anzahl' | 'wellenInhalte'>, nr = 1): number {
  const w = welleDaten(cfg, nr);
  const explicit = w.gegner.filter((g) => isGegnerTyp(g.typ) && (g.anzahl ?? 0) > 0);
  if (explicit.length) return explicit.reduce((n, g) => n + Math.min(20, Math.floor(g.anzahl ?? 0)), 0);
  return w.anzahl;
}
export const stationWellenAnzahl = (cfg: Pick<StationConfig, 'wellen'>): number => Math.max(1, Math.min(10, Math.round(cfg.wellen ?? 3)));
export function stationGesamtGegner(cfg: Pick<StationConfig, 'gegner' | 'anzahl' | 'wellen' | 'wellenInhalte'>): number {
  let n = 0; for (let i = 1; i <= stationWellenAnzahl(cfg); i++) n += welleGegnerAnzahl(cfg, i);
  return n;
}
export const GEGNER_AUSWAHL: readonly GegnerTypId[] = GEGNER_TYP_IDS;
export const gegnerName = (typ: GegnerTypId): string => GEGNER_TYPEN[typ]?.name ?? typ;

// ================================================================ Fortschritt (ab.stationen.v1, an Stations-IDs)
export const STATIONEN_KEY = 'ab.stationen.v1';
export interface StationIdFortschritt { freigeschaltet: boolean; abgeschlossen: boolean }
export interface PlanetFortschritt { abgeschlossen: boolean; /** Kompatibilitäts-Spiegel: Freigaben der aktiven Stationen in Reihenfolge */ stationen: boolean[]; /** kanonisch je stabiler Stations-ID */ jeStation: Record<string, StationIdFortschritt> }
export interface StationFortschritt { version: 1; planeten: Record<string, PlanetFortschritt> }
export interface StationAbschluss { neu: boolean; planetNeu: boolean; naechsteStation: number | null; naechsterPlanet: string | null }

function defaultPlanetProgress(planetId: string, welt: GmWelt = gmCurrent): PlanetFortschritt {
  const p = welt.planeten.find((x) => x.id === planetId);
  const ids = p ? p.stationen.filter((id) => welt.stationen[id]?.aktiv) : [];
  const jeStation: Record<string, StationIdFortschritt> = {};
  ids.forEach((id, i) => { jeStation[id] = { freigeschaltet: i === 0, abgeschlossen: false }; });
  return { abgeschlossen: false, stationen: ids.map((_, i) => i === 0), jeStation };
}
export function frischerFortschritt(): StationFortschritt {
  return { version: 1, planeten: Object.fromEntries(gmCurrent.planeten.map((p) => [p.id, defaultPlanetProgress(p.id)])) };
}
function syncMirror(dp: PlanetFortschritt, planetId: string, welt: GmWelt = gmCurrent) {
  const p = welt.planeten.find((x) => x.id === planetId);
  const ids = p ? p.stationen.filter((id) => welt.stationen[id]?.aktiv) : [];
  dp.stationen = ids.map((id) => dp.jeStation[id]?.freigeschaltet === true);
}

/** jede Eingabe (kaputt, alt 005, JSON, fremd) → gültiger Fortschritt; wirft nie. 005-Arrays werden an die Fabrik-IDs gebunden:
 * `stationen[i] = true` (005-Freigabe) → Station i+1 frei; geschafft = Folgestation frei bzw. Planet abgeschlossen. */
export function sanitizeFortschritt(raw: unknown, welt: GmWelt = gmCurrent): StationFortschritt {
  try {
    let data: unknown = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return frischerFortschritt(); } }
    const out: StationFortschritt = { version: 1, planeten: {} };
    const rawPlanets = obj(data) && obj(data.planeten) ? data.planeten as Record<string, unknown> : {};
    for (const planet of welt.planeten) {
      const pRaw = obj(rawPlanets[planet.id]) ? rawPlanets[planet.id] as Record<string, unknown> : null;
      const idsAll = planet.stationen.filter((id) => !!welt.stationen[id]);
      const idsActive = planet.stationen.filter((id) => welt.stationen[id]?.aktiv);
      const base = defaultPlanetProgress(planet.id, welt);
      if (!pRaw) { out.planeten[planet.id] = base; continue; }
      const abgeschlossen = pRaw.abgeschlossen === true;
      const jeStation: Record<string, StationIdFortschritt> = {};
      let legacy = false;
      if (obj(pRaw.jeStation)) {
        for (const id of idsAll) {
          const rec = pRaw.jeStation[id];
          jeStation[id] = obj(rec)
            ? { freigeschaltet: rec.freigeschaltet === true, abgeschlossen: rec.abgeschlossen === true }
            : { freigeschaltet: false, abgeschlossen: false };
        }
      } else {
        legacy = true;
        const arr = Array.isArray(pRaw.stationen) ? pRaw.stationen : [];
        // 005: Array flags = Freigaben in Reihenfolge der Fabrik-Stationen (planet-1..planet-7)
        const legacyIds = Array.from({ length: Math.max(arr.length, STATIONEN_PRO_PLANET) }, (_, i) => stationId(planet.id, i + 1));
        const freiArr: boolean[] = [];
        let offen = true;
        for (let i = 0; i < legacyIds.length; i++) {
          const ok = abgeschlossen ? true : offen && arr[i] === true;
          freiArr.push(ok);
          if (!ok) offen = false;
        }
        for (const id of idsAll) {
          const idx = legacyIds.indexOf(id);
          const freigeschaltet = idx >= 0 ? freiArr[idx] === true : false;
          const nextFrei = idx >= 0 && idx + 1 < legacyIds.length ? freiArr[idx + 1] === true : false;
          const typeBoss = sanitizeStationKonfig(welt.stationen[id].config, welt.stationen[id].werk).typ === 'boss';
          const fertig = abgeschlossen || (!typeBoss && nextFrei);
          jeStation[id] = { freigeschaltet: abgeschlossen || freigeschaltet, abgeschlossen: fertig };
        }
        // Alle übrigen Fabrik-IDs für Eventualitäten nicht nötig
      }
      // Kanonische Regeln: erste aktive Station ist offen; abgeschlossene Stationen sind auch frei
      const first = idsActive[0];
      if (first) {
        if (!jeStation[first]) jeStation[first] = { freigeschaltet: false, abgeschlossen: false };
        const anyOpen = idsActive.some((id) => jeStation[id]?.freigeschaltet === true || jeStation[id]?.abgeschlossen === true);
        if (!anyOpen) jeStation[first].freigeschaltet = true;
      }
      for (const id of idsAll) {
        const rec = jeStation[id] ?? { freigeschaltet: false, abgeschlossen: false };
        if (rec.abgeschlossen) rec.freigeschaltet = true;
        jeStation[id] = rec;
      }
      // Falls Planet abgeschlossen, aber (alter Stand) keine Stationen fertig: alle aktiven bestehenden als fertig/frei behandeln
      const pf: PlanetFortschritt = { abgeschlossen, stationen: [], jeStation };
      if (legacy && abgeschlossen) for (const id of idsAll) { jeStation[id] = { freigeschaltet: true, abgeschlossen: true }; }
      syncMirror(pf, planet.id, welt);
      out.planeten[planet.id] = pf;
    }
    return out;
  } catch {
    return frischerFortschritt();
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null, current: StationFortschritt = { version: 1, planeten: {} }, geladen = false, letzterText: string | null = null;
const listeners = new Set<() => void>();
const ensure = () => { if (!geladen) ladeStationen(); };
function sync() {
  if (!store) return;
  let text: string | null = null;
  try { text = store.getItem(STATIONEN_KEY); } catch { return; }
  if (text !== letzterText) { current = text ? sanitizeFortschritt(text) : frischerFortschritt(); letzterText = text; }
}
export function ladeStationen(storage: Store | null = defaultStore()): StationFortschritt {
  // Zuerst die GM-Welt laden, damit eigene Planeten/Stationen im Fortschritt bekannt sind (Standardaufruf main.ts: erst Stationen, dann GM)
  if (!gmGeladen) ladeStationenGm(storage);
  store = storage; geladen = true;
  let text: string | null = null;
  try { text = store?.getItem(STATIONEN_KEY) ?? null; } catch { text = null; }
  letzterText = text;
  current = text ? sanitizeFortschritt(text) : frischerFortschritt();
  return copy(current);
}
export const stationenFortschritt = (): StationFortschritt => { ensure(); sync(); current = sanitizeFortschritt(current); return current; };
function persistProgress() {
  letzterText = JSON.stringify(current);
  try { store?.setItem(STATIONEN_KEY, letzterText); } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer darf das Speichern nicht brechen */ } });
}
export function speichereStationen(raw: unknown): StationFortschritt { ensure(); sync(); current = sanitizeFortschritt(raw); persistProgress(); return copy(current); }
export function aendereStationen(fn: (d: StationFortschritt) => StationFortschritt | void): StationFortschritt {
  ensure(); sync(); current = sanitizeFortschritt(current);
  const vorher = copy(current);
  const draft = copy(current);
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return copy(current); }
  // Kompatibilität mit altem Code (z.B. spielmodi.schliesseExpeditionAb): direktes Ändern des stationen-Arrays
  if (obj(next) && obj(next.planeten)) {
    for (const [pid, pr] of Object.entries(next.planeten as Record<string, PlanetFortschritt>)) {
      if (!obj(pr) || !Array.isArray(pr.stationen)) continue;
      const oldP = vorher.planeten[pid];
      if (!oldP || !Array.isArray(oldP.stationen)) continue;
      if (pr.stationen.length === oldP.stationen.length && pr.stationen.some((v, i) => v !== oldP.stationen[i])) {
        const ids = aktiveStationIds(pid);
        if (pr.abgeschlossen === true || pr.stationen.every(Boolean)) {
          pr.abgeschlossen = true;
          for (const id of Object.keys(pr.jeStation ?? {})) pr.jeStation[id] = { freigeschaltet: true, abgeschlossen: true };
        } else if (pr.jeStation) {
          ids.forEach((id, i) => { if (pr.jeStation![id]) { pr.jeStation![id].freigeschaltet = !!pr.stationen[i]; if (!pr.jeStation![id].freigeschaltet) pr.jeStation![id].abgeschlossen = false; } });
        }
      }
    }
  }
  return speichereStationen(next);
}
export function stationenZurueck(): StationFortschritt { return speichereStationen(frischerFortschritt()); }
export function onStationen(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

function aktuelleWelt(): GmWelt { gmEnsure(); return gmCurrent; }
function defaultRec(planetId: string, id: string, p?: PlanetFortschritt): StationIdFortschritt {
  const rec = p?.jeStation[id];
  if (rec) return rec;
  const first = aktiveStationIds(planetId)[0] === id;
  return { freigeschaltet: first, abgeschlossen: false };
}
export function stationGeschafftById(id: string): boolean {
  const e = stationEintrag(id); if (!e || !e.aktiv) return false;
  const p = stationenFortschritt().planeten[e.planet];
  return defaultRec(e.planet, id, p).abgeschlossen;
}
export function stationOffenById(id: string): boolean {
  const e = stationEintrag(id); if (!e || !e.aktiv) return false;
  const p = stationenFortschritt().planeten[e.planet]; const rec = defaultRec(e.planet, id, p);
  return rec.abgeschlossen || rec.freigeschaltet;
}
export function stationStatusById(id: string): 'gesperrt' | 'verfuegbar' | 'abgeschlossen' {
  const e = stationEintrag(id); if (!e || !e.aktiv) return 'gesperrt';
  const p = stationenFortschritt().planeten[e.planet]; const rec = defaultRec(e.planet, id, p);
  if (rec.abgeschlossen) return 'abgeschlossen';
  if (rec.freigeschaltet) return 'verfuegbar';
  return 'gesperrt';
}
export function stationGeschafft(planet: string, nr: number): boolean { const def = stationenVon(planet)[nr - 1]; return !!def && stationGeschafftById(def.id); }
export const planetAbgeschlossen = (planet: string): boolean => !!stationenFortschritt().planeten[planet]?.abgeschlossen;
export function stationStatus(planet: string, nr: number): 'gesperrt' | 'verfuegbar' | 'abgeschlossen' { const def = stationenVon(planet)[nr - 1]; return def ? stationStatusById(def.id) : 'gesperrt'; }
export const stationOffen = (planet: string, nr: number): boolean => stationStatus(planet, nr) !== 'gesperrt';
/** Gespräch 11 (Fassung 62): Standard-Globuskoordinaten für Station `nr` von `anzahl` (Moosmond 7 wie im Entwurf: Äquator, Süden, Westen, Rückseite, Nordpol) */
export function standardGlobusPos(nr: number, anzahl: number): { lat: number; lon: number } {
  const i = Math.max(0, Math.min(Math.max(1, anzahl) - 1, Math.round(nr) - 1));
  const n = Math.max(1, anzahl);
  // Moosmond wie vorgegeben: über die ganze Kugel verteilt (Äquator, Süden, Westen, Rückseite, Nordpol)
  if (n === 7) {
    const KOORD: readonly (readonly [number, number])[] = [[0, 0], [-35, 35], [-60, 100], [-15, 145], [25, -155], [45, -80], [80, 10]];
    const k = KOORD[i];
    return { lat: k[0], lon: k[1] };
  }
  let lat: number;
  if (n <= 12) lat = [-28, 6, -16, 24, -4, 42, -38, 16, 34, -22, 52, -48][i % 12];
  else lat = (((i % 2 === 0 ? 1 : -1) * (16 + ((i * 7) % 5) * 14)));
  const lon = ((i * 360 / n + 540) % 360) - 180;
  return { lat: Math.max(-78, Math.min(78, Math.round(lat * 10) / 10)), lon };
}
/** die Lage einer Station auf dem Globus: eigene GM-Koordinate, sonst Standard aus Nummer und Anzahl */
export function stationGlobusPos(def: Pick<StationDef, 'nr' | 'lat' | 'lon'>, anzahl: number): { lat: number; lon: number } {
  if (typeof def.lat === 'number' && Number.isFinite(def.lat) && typeof def.lon === 'number' && Number.isFinite(def.lon)) {
    return { lat: Math.max(-90, Math.min(90, def.lat)), lon: ((def.lon + 540) % 360) - 180 };
  }
  return standardGlobusPos(def.nr, anzahl);
}
/** Fassung 64: GM-Einstellungen für die Nahansicht (Zoomfaktor, Drehtempo, Markergröße, Reiseroute) – dauerhaft in `ab.globus.v1` */
export interface GlobusEinstellungen { zoom: number; rotation: number; marker: number; route: boolean }
export const GLOBUS_KEY = 'ab.globus.v1';
const GLOBUS_WERK: GlobusEinstellungen = { zoom: 1, rotation: 1, marker: 1, route: true };
let gStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = null;
let gLoaded = false;
let gCur: GlobusEinstellungen = { ...GLOBUS_WERK };
export function sanitizeGlobus(raw: unknown): GlobusEinstellungen {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') d = JSON.parse(d);
    const r = obj(d) ? d : {};
    return {
      zoom: Math.min(2, Math.max(0.8, num(r.zoom, 0.8, 2, 1))),
      rotation: Math.min(3, Math.max(0.3, num(r.rotation, 0.3, 3, 1))),
      marker: Math.min(1.8, Math.max(0.6, num(r.marker, 0.6, 1.8, 1))),
      route: r.route !== false,
    };
  } catch { return { ...GLOBUS_WERK }; }
}
export function ladeGlobus(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = defaultStore()): GlobusEinstellungen {
  gStore = storage; gLoaded = true;
  let text: string | null = null;
  try { text = gStore?.getItem(GLOBUS_KEY) ?? null; } catch { text = null; }
  gCur = text ? sanitizeGlobus(text) : { ...GLOBUS_WERK };
  return { ...gCur };
}
export function globusEinstellungen(): GlobusEinstellungen { if (!gLoaded) ladeGlobus(); return { ...gCur }; }
export function setGlobusEinstellungen(patch: Partial<GlobusEinstellungen>): GlobusEinstellungen {
  if (!gLoaded) ladeGlobus();
  gCur = sanitizeGlobus({ ...gCur, ...patch });
  try {
    if (JSON.stringify(gCur) === JSON.stringify(GLOBUS_WERK)) gStore?.removeItem(GLOBUS_KEY);
    else gStore?.setItem(GLOBUS_KEY, JSON.stringify(gCur));
  } catch { /* Speicher voll/gesperrt: gilt bis zum Neuladen */ }
  return { ...gCur };
}
export function resetGlobusEinstellungen(): GlobusEinstellungen { if (!gLoaded) ladeGlobus(); gCur = { ...GLOBUS_WERK }; try { gStore?.removeItem(GLOBUS_KEY); } catch { /* egal */ } return { ...gCur }; }

/** GM: eine Station auf dem Globus verschieben (Breite/Länge) und speichern; false bei unbekannter Station */
export function setzeStationGlobus(id: string, lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  const la = Math.max(-90, Math.min(90, Math.round(lat * 10) / 10)), lo = Math.max(-180, Math.min(180, Math.round(lon * 10) / 10));
  return stationAendernById(id, (c) => { c.lat = la; c.lon = lo; });
}

/** Planet offen? erster aktiver Planet immer; weitere, sobald der vorige aktive Planet abgeschlossen ist; unbekannt/deaktiviert = nein */
export function stationenPlanetOffen(planet: string): boolean {
  gmEnsure();
  const p = planetEintrag(planet); if (!p || !p.aktiv) return false;
  const order = aktivePlanetIds(); const i = order.indexOf(planet); if (i < 0) return false;
  if (i === 0) return true;
  return planetAbgeschlossen(order[i - 1]);
}
export function ersteSpielbareStationById(planet: string): number {
  const defs = stationenVon(planet); const prog = stationenFortschritt().planeten[planet];
  const idx = defs.findIndex((d) => { const rec = defaultRec(planet, d.id, prog); return rec.freigeschaltet && !rec.abgeschlossen; });
  return idx >= 0 ? idx + 1 : 1;
}
export const ersteSpielbareStation = (planet: string): number => ersteSpielbareStationById(planet);

function normalisiereFortschrittAm(welt: GmWelt, fn: (draft: StationFortschritt) => void) {
  // nur für strukturelle Änderungen (Hinzufügen/Entfernen): bestehende ID-Stände bleiben, neue IDs starten gesperrt
  ensure(); sync();
  const before = sanitizeFortschritt(current, welt);
  const draft = copy(before);
  fn(draft);
  // Planeten/Stationen der Welt abgleichen: IDs, die es nicht mehr gibt, entfernen; neue IDs mit Default (gesperrt, außer erste aktive)
  for (const planet of welt.planeten) {
    const p = draft.planeten[planet.id] ?? defaultPlanetProgress(planet.id, welt);
    for (const id of Object.keys(p.jeStation)) if (!welt.stationen[id] || welt.stationen[id].planet !== planet.id) delete p.jeStation[id];
    for (const id of planet.stationen) if (!p.jeStation[id]) p.jeStation[id] = { freigeschaltet: false, abgeschlossen: false };
    const first = planet.stationen.find((id) => welt.stationen[id]?.aktiv);
    if (first && !p.jeStation[first].abgeschlossen) p.jeStation[first].freigeschaltet = true;
    syncMirror(p, planet.id, welt);
    draft.planeten[planet.id] = p;
  }
  for (const pid of Object.keys(draft.planeten)) if (!welt.planeten.some((p) => p.id === pid)) delete draft.planeten[pid];
  current = sanitizeFortschritt(draft, welt);
  try { store?.setItem(STATIONEN_KEY, JSON.stringify(current)); } catch { /* egal */ }
  letzterText = JSON.stringify(current);
  listeners.forEach((fn) => { try { fn(); } catch { /* Zuhörer */ } });
}
function reconcileProgressWithWorld(old: GmWelt, next: GmWelt) {
  const changed = old.planeten.some((p) => !next.planeten.some((n) => n.id === p.id)) || Object.keys(old.stationen).some((id) => !next.stationen[id]);
  if (!changed) return;
  normalisiereFortschrittAm(next, () => {});
}
function stationByWorldId(welt: GmWelt, id: string): { entry: StationEintrag; planet: PlanetEintrag; activeIds: string[]; index: number } | null {
  const entry = welt.stationen[id]; if (!entry) return null;
  const planet = welt.planeten.find((p) => p.id === entry.planet) ?? { id: entry.planet, name: entry.planet, aktiv: true, stationen: [] };
  const activeIds = planet.stationen.filter((x) => welt.stationen[x]?.aktiv);
  const index = activeIds.indexOf(id);
  return { entry, planet, activeIds, index };
}
export function stationAbschliessenById(id: string): StationAbschluss {
  const none: StationAbschluss = { neu: false, planetNeu: false, naechsteStation: null, naechsterPlanet: null };
  gmEnsure(); ensure(); sync(); current = sanitizeFortschritt(current);
  const ctx = stationByWorldId(gmCurrent, id); if (!ctx || !ctx.entry.aktiv || ctx.index < 0) return none;
  const { entry, planet, activeIds, index } = ctx;
  const p = current.planeten[planet.id] ?? defaultPlanetProgress(planet.id);
  const before = defaultRec(planet.id, id, p);
  if (before.abgeschlossen) return none;
  const cfg = entryCfg(entry), isBoss = cfg.typ === 'boss';
  const draft = copy(current); const dp = draft.planeten[planet.id] ?? defaultPlanetProgress(planet.id);
  let planetNeu = false;
  if (isBoss) {
    for (const sid of activeIds) {
      dp.jeStation[sid] = { freigeschaltet: true, abgeschlossen: true };
    }
    // auch deaktivierte Stationen dieses Planeten gelten als zugänglich? Deaktivierte bleiben gesperrt/erhalten; aktive abschließen
    dp.abgeschlossen = true; planetNeu = true;
  } else {
    for (let i = 0; i <= index; i++) {
      const sid = activeIds[i];
      dp.jeStation[sid] = { freigeschaltet: true, abgeschlossen: true };
    }
    if (activeIds[index + 1]) {
      const next = activeIds[index + 1];
      dp.jeStation[next] = { ...(dp.jeStation[next] ?? { freigeschaltet: false, abgeschlossen: false }), freigeschaltet: true };
    }
  }
  syncMirror(dp, planet.id);
  draft.planeten[planet.id] = dp;
  const order = aktivePlanetIds(); const pi = order.indexOf(planet.id);
  const naechsterPlanet = planetNeu && pi >= 0 && pi + 1 < order.length ? order[pi + 1] : null;
  current = sanitizeFortschritt(draft);
  persistProgress();
  return { neu: true, planetNeu, naechsteStation: !isBoss && activeIds[index + 1] ? index + 2 : null, naechsterPlanet };
}
export function stationAbschliessen(planet: string, nr: number): StationAbschluss {
  const def = stationenVon(planet)[nr - 1]; if (!def) return { neu: false, planetNeu: false, naechsteStation: null, naechsterPlanet: null };
  return stationAbschliessenById(def.id);
}
export function stationVorschauById(id: string): StationAbschluss {
  const none: StationAbschluss = { neu: false, planetNeu: false, naechsteStation: null, naechsterPlanet: null };
  const ctx = stationByWorldId(gmCurrent, id); if (!ctx || ctx.index < 0) return none;
  const { entry, planet, activeIds, index } = ctx;
  const p = stationenFortschritt().planeten[planet.id];
  if (defaultRec(planet.id, id, p).abgeschlossen) return none;
  const isBoss = entryCfg(entry).typ === 'boss';
  const order = aktivePlanetIds(); const pi = order.indexOf(planet.id);
  return { neu: true, planetNeu: isBoss, naechsteStation: !isBoss && activeIds[index + 1] ? index + 2 : null, naechsterPlanet: isBoss && pi >= 0 && pi + 1 < order.length ? order[pi + 1] : null };
}
export function stationVorschau(planet: string, nr: number): StationAbschluss {
  const def = stationenVon(planet)[nr - 1]; return def ? stationVorschauById(def.id) : { neu: false, planetNeu: false, naechsteStation: null, naechsterPlanet: null };
}
export function fortschrittHinweis(planet: string, e: StationAbschluss): string {
  if (!e.neu) return '';
  if (e.planetNeu) return e.naechsterPlanet ? `Planet abgeschlossen – ${planetName(e.naechsterPlanet)} ist offen!` : 'Planet abgeschlossen!';
  return e.naechsteStation ? `Station ${e.naechsteStation} freigeschaltet!` : '';
}

// ================================================================ CRUD: Stationen
function neueId(welt: GmWelt, prefix: string, vorhandene: Iterable<string>, start = 1): string {
  const set = new Set(vorhandene);
  let n = start;
  while (set.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}
function stationInsertsBeforeBoss(planet: PlanetEintrag, welt: GmWelt): number {
  const bossIdx = planet.stationen.findIndex((id) => {
    const e = welt.stationen[id]; if (!e?.aktiv) return false;
    return entryCfg(e).typ === 'boss';
  });
  return bossIdx >= 0 ? bossIdx : planet.stationen.length;
}
function ensurePlanet(planet: string): PlanetEintrag | null { gmEnsure(); const p = planetEintrag(planet); return p ?? null; }
function updateWorldWithProgress(fn: (draft: GmWelt) => void): GmWelt {
  gmEnsure();
  const draft = copy(gmCurrent);
  try { fn(draft); } catch { return copy(gmCurrent); }
  const old = gmCurrent;
  const clean = sanitizeGm(draft);
  gmCurrent = clean;
  progressAnWeltAnpassen(old, clean);
  persistGm();
  return copy(gmCurrent);
}
export function stationHinzufuegen(planet: string, input: Partial<StationConfig> & { name?: string; typ?: StationTyp } = {}): StationDef | null {
  const p0 = ensurePlanet(planet); if (!p0) return null;
  let neuId = '';
  const welt = updateWorldWithProgress((d) => {
    const p = d.planeten.find((x) => x.id === planet); if (!p) return;
    const typ: StationTyp = input.typ && istStationTyp(input.typ) ? input.typ : 'kampf';
    const base = stationEntryBase(planet, `${planet}-${p.stationen.length + 1}`, input.name ?? `Neue Station`);
    const werk = sanitizeStationKonfig({ ...base, name: input.name ?? 'Neue Station', typ }, base);
    neuId = neueId(d, planet, Object.keys(d.stationen));
    const cfg = sanitizeStationKonfig(input, werk);
    const entry: StationEintrag = { id: neuId, planet, name: cfg.name, aktiv: true, werk, config: cfg };
    d.stationen[neuId] = entry;
    if (cfg.typ === 'boss') {
      // neue Bossstation wird der Endboss: bisherige aktive Bossstationen werden Kampfstationen, die neue steht am Ende
      for (const sid of p.stationen) {
        const other = d.stationen[sid];
        if (!other?.aktiv) continue;
        const oc = entryCfg(other);
        if (oc.typ === 'boss') { other.config = sanitizeStationKonfig({ ...oc, typ: 'kampf' }, other.werk); }
      }
      p.stationen.push(neuId);
    } else {
      const at = stationInsertsBeforeBoss(p, d);
      p.stationen.splice(at, 0, neuId);
    }
  });
  return welt.stationen[neuId] ? stationById(neuId) ?? null : null;
}
export function stationDuplizieren(id: string): StationDef | null {
  let neuId = '';
  updateWorldWithProgress((d) => {
    const src = d.stationen[id]; if (!src) return;
    const p = d.planeten.find((x) => x.id === src.planet); if (!p) return;
    const srcCfg = entryCfg(src);
    neuId = neueId(d, src.planet, Object.keys(d.stationen));
    const werk = copy(src.werk);
    const cfg = copy(src.config);
    // Kopie trägt einen eigenen Namen; Boss bleibt am Ende: Kopie einer Bossstation wird Kampf
    cfg.name = `${srcCfg.name} (Kopie)`; werk.name = cfg.name;
    if (srcCfg.typ === 'boss') { werk.typ = 'kampf'; cfg.typ = 'kampf'; }
    const entry: StationEintrag = { id: neuId, planet: src.planet, name: cfg.name, aktiv: true, werk, config: cfg };
    d.stationen[neuId] = entry;
    let at = p.stationen.indexOf(id) + 1;
    if (src.aktiv) {
      const bossIdx = stationInsertsBeforeBoss(p, d);
      const srcActiveIdx = p.stationen.indexOf(id);
      if (cfg.typ !== 'boss') at = srcActiveIdx < bossIdx ? srcActiveIdx + 1 : bossIdx;
      else at = bossIdx;
    } else at = stationInsertsBeforeBoss(p, d);
    p.stationen.splice(Math.max(0, Math.min(p.stationen.length, at)), 0, neuId);
  });
  return neuId ? stationById(neuId) ?? null : null;
}
export function stationAendernById(id: string, fn: (cfg: StationConfig, entry: StationEintrag) => void): boolean {
  let ok = false;
  updateWorldWithProgress((d) => {
    const e = d.stationen[id]; if (!e) return;
    const vorher = entryCfg(e);
    const cfg = copy(vorher);
    fn(cfg, e);
    // Gespräch 14: Wer die alten Basiswerte (Gegnerarten/Anzahl je Welle) ändert und die eigenen Wellen nicht anfasst,
    // bekommt die Basis wieder für alle Wellen (wie früher, als es noch keine eigenen Welleninhalte gab).
    const basisGeaendert = JSON.stringify(cfg.gegner) !== JSON.stringify(vorher.gegner) || cfg.anzahl !== vorher.anzahl;
    const wellenUnberuehrt = JSON.stringify(cfg.wellenInhalte) === JSON.stringify(vorher.wellenInhalte);
    if (basisGeaendert && wellenUnberuehrt) {
      cfg.wellenInhalte = Array.from({ length: Math.max(1, Math.min(10, Math.round(cfg.wellen ?? 3))) }, () => ({ anzahl: cfg.anzahl, gegner: copy(cfg.gegner) }));
    }
    const clean = sanitizeStationKonfig(cfg, e.werk);
    e.config = clean; e.name = clean.name;
    ok = true;
    if (clean.typ === 'boss' && e.aktiv) {
      const p = d.planeten.find((x) => x.id === e.planet);
      if (p) {
        // nur ein aktiver Endboss: bisherige Bossstationen werden Kampfstationen (Einstellungen bleiben sonst)
        for (const sid of p.stationen) {
          if (sid === id) continue;
          const other = d.stationen[sid];
          if (!other?.aktiv) continue;
          const oc = entryCfg(other);
          if (oc.typ === 'boss') other.config = sanitizeStationKonfig({ ...oc, typ: 'kampf' }, other.werk);
        }
        const active = p.stationen.filter((x) => d.stationen[x]?.aktiv);
        if (active[active.length - 1] !== id) {
          const newActive = active.filter((x) => x !== id); newActive.push(id);
          let ai = 0;
          p.stationen = p.stationen.map((x) => (d.stationen[x]?.aktiv ? newActive[ai++] : x));
        }
      }
    }
  });
  return ok;
}
export function stationAendern(planet: string, nr: number, fn: (cfg: StationConfig) => void): boolean {
  const def = stationenVon(planet)[nr - 1]; return def ? stationAendernById(def.id, fn) : false;
}
export function stationUmbenennen(id: string, name: string): boolean {
  const def = stationById(id); if (!def) return false;
  const clean = cleanText(name, STATION_LIMITS.name, def.name);
  return stationAendernById(id, (cfg, e) => { cfg.name = clean; e.name = clean; });
}
export function stationVerschieben(id: string, zielIndex: number): boolean {
  let ok = false;
  updateWorldWithProgress((d) => {
    const e = d.stationen[id]; if (!e || !e.aktiv) return;
    const p = d.planeten.find((x) => x.id === e.planet); if (!p) return;
    const active = p.stationen.filter((x) => d.stationen[x]?.aktiv);
    const from = active.indexOf(id); if (from < 0) return;
    const cfg = entryCfg(e), isBoss = cfg.typ === 'boss';
    const target = Math.max(0, Math.min(active.length - 1, Math.trunc(zielIndex)));
    const bossIdx = active.findIndex((x) => entryCfg(d.stationen[x]!).typ === 'boss');
    if (isBoss) {
      if (target !== active.length - 1) return; // Boss bleibt am Ende, lässt sich nicht davor setzen
      ok = true; return;
    }
    let to = target;
    if (bossIdx >= 0 && to > bossIdx) to = Math.max(0, bossIdx - (from < bossIdx ? 0 : 1));
    if (bossIdx >= 0 && to > bossIdx - (from < bossIdx ? 1 : 0)) to = Math.max(0, bossIdx - (from < bossIdx ? 1 : 0));
    // Zielposition in der aktiven Liste ohne den Boss überschreiten
    if (bossIdx >= 0) to = Math.min(to, bossIdx - (from < bossIdx ? 1 : 0));
    to = Math.max(0, Math.min(active.length - 1, to));
    const nextActive = active.filter((x) => x !== id);
    nextActive.splice(Math.min(to, nextActive.length), 0, id);
    let ai = 0;
    p.stationen = p.stationen.map((x) => (d.stationen[x]?.aktiv ? nextActive[ai++] : x));
    ok = true;
  });
  return ok;
}
export function stationDeaktivieren(id: string, aus = true): boolean {
  let ok = false;
  updateWorldWithProgress((d) => {
    const e = d.stationen[id]; if (!e) return;
    e.aktiv = !aus; ok = true;
  });
  return ok;
}
export interface LoeschBegegnungInfo { id: string; npcId: string; npcName: string; planet: string; stationId: string; zeitpunkt: NpcZeitpunkt; chance: number; haeufigkeit: NpcHaeufigkeit }
export interface LoeschInfo {
  art: 'station' | 'planet' | 'npc';
  id: string;
  name: string;
  begegnungen: LoeschBegegnungInfo[];
  fortschritt: { planet: string; abgeschlossen: boolean; stationen: Record<string, StationIdFortschritt> }[];
  stationen?: { id: string; name: string; typ: StationTyp; aktiv: boolean }[];
  einsaetze?: string[];
  hinweise: string[];
}
function begegnungInfo(welt: GmWelt, b: NpcBegegnung): LoeschBegegnungInfo {
  const n = welt.npcs.find((x) => x.id === b.npcId);
  return { id: b.id, npcId: b.npcId, npcName: n?.name ?? b.npcId, planet: b.planet, stationId: b.stationId, zeitpunkt: b.zeitpunkt, chance: b.chance, haeufigkeit: b.haeufigkeit };
}
export function stationLoeschInfo(id: string): LoeschInfo | null {
  gmEnsure();
  const ctx = stationByWorldId(gmCurrent, id); if (!ctx) return null;
  const { entry, planet } = ctx;
  const cfg = entryCfg(entry);
  const prog = stationenFortschritt().planeten[planet.id];
  const rec = prog?.jeStation[id];
  const begegnungen = gmCurrent.begegnungen.filter((b) => b.stationId === id).map((b) => begegnungInfo(gmCurrent, b));
  const hinweise: string[] = [];
  if (begegnungen.length) hinweise.push(`${begegnungen.length} NPC-Begegnung(en) hängen an dieser Station und werden mit entfernt.`);
  if (rec && (rec.freigeschaltet || rec.abgeschlossen)) hinweise.push('Der Stationsfortschritt dieser Station geht verloren; andere Stationen behalten ihren Stand.');
  if (cfg.typ === 'boss') hinweise.push('Es ist eine Bosskampf-Station; der Planet braucht am Ende wieder einen Boss (sonst Warnung „kein Endboss“).');
  return {
    art: 'station', id, name: cfg.name,
    begegnungen, fortschritt: [{ planet: planet.id, abgeschlossen: prog?.abgeschlossen === true, stationen: rec ? { [id]: copy(rec) } : {} }],
    hinweise,
  };
}
export function stationEntfernen(id: string, bestaetigt = false): { ok: boolean; info: LoeschInfo | null } {
  const info = stationLoeschInfo(id);
  if (!info) return { ok: false, info: null };
  if (!bestaetigt) return { ok: false, info };
  const cfg = gmCurrent.stationen[id] ? entryCfg(gmCurrent.stationen[id]) : null;
  if (cfg?.typ === 'boss') {
    info.hinweise.push('Bossstation entfernt.');
  }
  updateWorldWithProgress((d) => {
    const e = d.stationen[id]; if (!e) return;
    const p = d.planeten.find((x) => x.id === e.planet);
    if (p) p.stationen = p.stationen.filter((x) => x !== id);
    delete d.stationen[id];
    d.begegnungen = d.begegnungen.filter((b) => b.stationId !== id);
  });
  return { ok: true, info };
}

// ================================================================ CRUD: Planeten
function newPlanetId(welt: GmWelt, base = 'planet'): string {
  let n = 1; while (welt.planeten.some((p) => p.id === `${base}-${n}`)) n++; return `${base}-${n}`;
}
function addStandardStations(welt: GmWelt, planetId: string, templatePlanet = 'moosmond'): void {
  const p = welt.planeten.find((x) => x.id === planetId)!;
  const templateDefs = STATIONEN.filter((s) => s.planet === templatePlanet);
  for (let nr = 1; nr <= STATIONEN_PRO_PLANET; nr++) {
    const src = templateDefs[nr - 1];
    const id = neueId(welt, planetId, Object.keys(welt.stationen));
    const typ: StationTyp = nr === STATIONEN_PRO_PLANET ? 'boss' : 'kampf';
    const base = src ? copy(src.werk) : werkConfig(templatePlanet, nr - 1, `Station ${nr}`, typ);
    if (src) { base.name = src.name; } else base.name = `Station ${nr}`;
    base.typ = typ;
    const werk = sanitizeStationKonfig(base, base);
    const entry: StationEintrag = { id, planet: planetId, name: werk.name, aktiv: true, werk, config: copy(werk) };
    welt.stationen[id] = entry; p.stationen.push(id);
  }
}
export function planetHinzufuegen(input: { id?: string; name?: string } = {}): PlanetEintrag | null {
  let created: PlanetEintrag | null = null;
  updateWorldWithProgress((d) => {
    let id = cleanId(input.id) || newPlanetId(d);
    if (d.planeten.some((p) => p.id === id)) id = newPlanetId(d);
    const name = cleanText(input.name, STATION_LIMITS.planetenName, `Neuer Planet ${d.planeten.length + 1}`);
    const p: PlanetEintrag = { id, name, werkName: name, aktiv: true, stationen: [] };
    d.planeten.push(p);
    addStandardStations(d, id);
    created = copy(p);
  });
  return created ? planetEintragKopie((created as PlanetEintrag).id) ?? null : null;
}
export function planetDuplizieren(id: string, input: { id?: string; name?: string } = {}): PlanetEintrag | null {
  let created: PlanetEintrag | null = null;
  updateWorldWithProgress((d) => {
    const src = d.planeten.find((p) => p.id === id); if (!src) return;
    let nid = cleanId(input.id) || newPlanetId(d, src.id.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'planet');
    if (d.planeten.some((p) => p.id === nid)) nid = newPlanetId(d);
    const name = cleanText(input.name, STATION_LIMITS.planetenName, `${src.name} (Kopie)`);
    const p: PlanetEintrag = { id: nid, name, werkName: name, aktiv: true, stationen: [] };
    const mapIdx = src.stationen.length;
    const stationMap = new Map<string, string>();
    for (const sid of src.stationen) {
      const se = d.stationen[sid]; if (!se) continue;
      const newId = neueId(d, nid, Object.keys(d.stationen));
      stationMap.set(sid, newId);
      d.stationen[newId] = { id: newId, planet: nid, name: se.name, aktiv: se.aktiv, werk: copy(se.werk), config: copy(se.config) };
      p.stationen.push(newId);
    }
    // Begegnungen des Quellplaneten kopieren (neue IDs, neue Station-IDs; NPC bleibt geteilt)
    const encs = d.begegnungen.filter((b) => b.planet === src.id);
    for (const b of encs) {
      const nStation = stationMap.get(b.stationId); if (!nStation) continue;
      const newEncId = neueId(d, nid, d.begegnungen.map((x) => x.id));
      d.begegnungen.push({ ...copy(b), id: newEncId, planet: nid, stationId: nStation });
    }
    const at = d.planeten.findIndex((p0) => p0.id === id) + 1;
    d.planeten.splice(at, 0, p);
    created = copy(p);
  });
  return created ? planetEintragKopie((created as PlanetEintrag).id) ?? null : null;
}
export function planetUmbenennen(id: string, name: string): boolean {
  let ok = false;
  updateWorldWithProgress((d) => {
    const p = d.planeten.find((x) => x.id === id); if (!p) return;
    p.name = cleanText(name, STATION_LIMITS.planetenName, p.name); ok = true;
  });
  return ok;
}
export function planetVerschieben(id: string, zielIndex: number): boolean {
  let ok = false;
  updateWorldWithProgress((d) => {
    const from = d.planeten.findIndex((p) => p.id === id); if (from < 0) return;
    const to = Math.max(0, Math.min(d.planeten.length - 1, Math.trunc(zielIndex)));
    const [p] = d.planeten.splice(from, 1); d.planeten.splice(to, 0, p); ok = true;
  });
  return ok;
}
export function planetDeaktivieren(id: string, aus = true): boolean {
  let ok = false;
  updateWorldWithProgress((d) => { const p = d.planeten.find((x) => x.id === id); if (!p) return; p.aktiv = !aus; ok = true; });
  return ok;
}
export function planetLoeschInfo(id: string): LoeschInfo | null {
  gmEnsure();
  const p = planetEintrag(id); if (!p) return null;
  const defs = stationenAlle(id);
  const begegnungen = gmCurrent.begegnungen.filter((b) => b.planet === id || p.stationen.includes(b.stationId)).map((b) => begegnungInfo(gmCurrent, b));
  const prog = stationenFortschritt().planeten[id];
  const hinweise: string[] = [];
  if (defs.length) hinweise.push(`${defs.length} Station(en) werden mit dem Planeten entfernt.`);
  if (begegnungen.length) hinweise.push(`${begegnungen.length} NPC-Begegnung(en) werden entfernt (NPCs im Katalog bleiben).`);
  if (prog && (prog.abgeschlossen || Object.values(prog.jeStation).some((r) => r.abgeschlossen))) hinweise.push('Der Fortschritt dieses Planeten geht verloren.');
  return {
    art: 'planet', id, name: p.name, begegnungen,
    fortschritt: prog ? [{ planet: id, abgeschlossen: prog.abgeschlossen, stationen: copy(prog.jeStation) }] : [],
    stationen: defs.map((d) => ({ id: d.id, name: d.name, typ: d.typ, aktiv: d.aktiv !== false })),
    hinweise,
  };
}
export function planetEntfernen(id: string, bestaetigt = false): { ok: boolean; info: LoeschInfo | null } {
  const info = planetLoeschInfo(id); if (!info) return { ok: false, info: null };
  if (!bestaetigt) return { ok: false, info };
  updateWorldWithProgress((d) => {
    const pIdx = d.planeten.findIndex((x) => x.id === id); if (pIdx < 0) return;
    const p = d.planeten[pIdx];
    for (const sid of p.stationen) delete d.stationen[sid];
    d.planeten.splice(pIdx, 1);
    d.begegnungen = d.begegnungen.filter((b) => b.planet !== id && !p.stationen.includes(b.stationId));
  });
  return { ok: true, info };
}

// ================================================================ CRUD: NPCs und Begegnungen
export function npcKatalog(gm?: GmWelt): NpcDef[] { const welt = gm ?? (gmEnsure(), gmCurrent); return copy(welt.npcs); }
export function npcById(id: string, gm?: GmWelt): NpcDef | undefined { const welt = gm ?? (gmEnsure(), gmCurrent); const n = welt.npcs.find((x) => x.id === id); return n ? copy(n) : undefined; }
export function npcHinzufuegen(raw: Partial<NpcDef> & { id?: string } = {}): NpcDef | null {
  let created: NpcDef | null = null;
  updateWorldWithProgress((d) => {
    const basis = sanitizeNpc({ ...raw, id: cleanId(raw.id) || neueId(d, 'npc', d.npcs.map((n) => n.id)) }, undefined);
    // Funktion aus raw muss gültig sein; sanitizeNpc nimmt sonst haendler
    const npc = sanitizeNpc({ ...basis, funktion: istNpcFunktion(raw.funktion) ? raw.funktion : basis.funktion });
    let id = npc.id, k = 2; const seen = new Set(d.npcs.map((n) => n.id));
    while (seen.has(id)) id = `${npc.id}-${k++}`;
    created = { ...npc, id }; d.npcs.push(created);
  });
  return created ? copy(created) : null;
}
export function npcAendern(id: string, fn: (npc: NpcDef) => void): NpcDef | null {
  let out: NpcDef | null = null;
  updateWorldWithProgress((d) => {
    const i = d.npcs.findIndex((n) => n.id === id); if (i < 0) return;
    const old = d.npcs[i];
    const draft = copy(old);
    try { fn(draft); } catch { return; }
    // Funktion ist fest: sie bleibt die Funktion des Katalog-NPCs
    const clean = sanitizeNpc({ ...draft, id, funktion: old.funktion }, old);
    d.npcs[i] = clean; out = copy(clean);
  });
  return out;
}
export function npcLoeschInfo(npcId: string): LoeschInfo | null {
  gmEnsure();
  const n = gmCurrent.npcs.find((x) => x.id === npcId); if (!n) return null;
  const begegnungen = gmCurrent.begegnungen.filter((b) => b.npcId === npcId).map((b) => begegnungInfo(gmCurrent, b));
  return {
    art: 'npc', id: npcId, name: n.name, begegnungen, fortschritt: [],
    einsaetze: begegnungen.map((b) => `${b.planet} · ${b.stationId} · ${b.zeitpunkt}`),
    hinweise: begegnungen.length ? [`${begegnungen.length} Einsatz/Einsätze dieses NPCs werden mit entfernt; andere NPCs und deren Einsätze bleiben.`] : [],
  };
}
export function npcEntfernen(npcId: string, bestaetigt = false): { ok: boolean; info: LoeschInfo | null } {
  const info = npcLoeschInfo(npcId); if (!info) return { ok: false, info: null };
  if (!bestaetigt) return { ok: false, info };
  updateWorldWithProgress((d) => {
    d.npcs = d.npcs.filter((n) => n.id !== npcId);
    d.begegnungen = d.begegnungen.filter((b) => b.npcId !== npcId);
  });
  return { ok: true, info };
}
export function begegnungen(): NpcBegegnung[] { gmEnsure(); return copy(gmCurrent.begegnungen); }
export function begegnungById(id: string): NpcBegegnung | undefined { gmEnsure(); const b = gmCurrent.begegnungen.find((x) => x.id === id); return b ? copy(b) : undefined; }
export function begegnungenFuerStation(stationId: string, zeitpunkt?: NpcZeitpunkt): NpcBegegnung[] {
  gmEnsure();
  return copy(gmCurrent.begegnungen.filter((b) => b.stationId === stationId && (zeitpunkt === undefined || b.zeitpunkt === zeitpunkt)));
}
export function begegnungenFuerNpc(npcId: string): NpcBegegnung[] { gmEnsure(); return copy(gmCurrent.begegnungen.filter((b) => b.npcId === npcId)); }
export function begegnungFuerStationAktiv(stationId: string, zeitpunkt?: NpcZeitpunkt, welt: GmWelt = (gmEnsure(), gmCurrent)): NpcBegegnung[] {
  const e = welt.stationen[stationId]; if (!e || !e.aktiv) return [];
  return copy(welt.begegnungen.filter((b) => b.stationId === stationId && (zeitpunkt === undefined || b.zeitpunkt === zeitpunkt)));
}
export function begegnungHinzufuegen(raw: Partial<NpcBegegnung> & { npcId: string; planet: string; stationId: string }): NpcBegegnung | null {
  let created: NpcBegegnung | null = null;
  updateWorldWithProgress((d) => {
    if (!d.npcs.some((n) => n.id === raw.npcId)) return;
    const station = d.stationen[raw.stationId]; if (!station || station.planet !== raw.planet) return;
    const id = cleanId(raw.id) || neueId(d, raw.stationId, d.begegnungen.map((b) => b.id));
    const enc = sanitizeBegegnung({ ...raw, id });
    if (!enc) return;
    let eid = id, k = 2; const seen = new Set(d.begegnungen.map((b) => b.id));
    while (seen.has(eid)) eid = `${id}-${k++}`;
    created = { ...enc, id: eid }; d.begegnungen.push(created);
  });
  return created ? copy(created) : null;
}
export function begegnungAendern(id: string, fn: (b: NpcBegegnung) => void): NpcBegegnung | null {
  let out: NpcBegegnung | null = null;
  updateWorldWithProgress((d) => {
    const i = d.begegnungen.findIndex((b) => b.id === id); if (i < 0) return;
    const old = d.begegnungen[i]; const draft = copy(old);
    try { fn(draft); } catch { return; }
    draft.id = id;
    if (!d.npcs.some((n) => n.id === draft.npcId)) return;
    const st = d.stationen[draft.stationId]; if (!st || st.planet !== draft.planet) return;
    const clean = sanitizeBegegnung(draft, old); if (!clean) return;
    d.begegnungen[i] = clean; out = copy(clean);
  });
  return out;
}
export function begegnungEntfernen(id: string): boolean {
  let ok = false;
  updateWorldWithProgress((d) => {
    const before = d.begegnungen.length;
    d.begegnungen = d.begegnungen.filter((b) => b.id !== id);
    ok = d.begegnungen.length !== before;
  });
  return ok;
}

// ================================================================ Vorschau, Warnungen, Löschinfos
export interface VorschauBegegnungInfo {
  id: string; npcId: string; npcName: string; npcFunktion: string; planet: string; stationId: string;
  zeitpunkt: NpcZeitpunkt; chance: number; haeufigkeit: NpcHaeufigkeit;
  voraussetzung: NpcVoraussetzung; voraussetzungText: string;
  dialog: string; effektiv: NpcDef; weiter: true;
}
export interface VorschauStation { id: string; nr: number; anzahl: number; name: string; typ: StationTyp; boss: boolean; aktiv: boolean; geaendert: boolean; begegnungen: VorschauBegegnungInfo[] }
export interface VorschauPlanet { id: string; name: string; nr: number; aktiv: boolean; stationen: VorschauStation[] }
export interface Warnung { code: string; text: string; schwer: 'warnung' | 'fehler'; planet?: string; stationId?: string; begegnungId?: string }
export interface GmVorschau { planeten: VorschauPlanet[]; warnungen: Warnung[]; gueltig: boolean }

function vorschauBegegnung(welt: GmWelt, b: NpcBegegnung): VorschauBegegnungInfo | null {
  const npc = welt.npcs.find((n) => n.id === b.npcId); if (!npc) return null;
  const eff = npcEffektiv(npc, b);
  return {
    id: b.id, npcId: b.npcId, npcName: eff.name, npcFunktion: eff.funktion, planet: b.planet, stationId: b.stationId,
    zeitpunkt: b.zeitpunkt, chance: b.chance, haeufigkeit: b.haeufigkeit, voraussetzung: copy(b.voraussetzung), voraussetzungText: voraussetzungText(b.voraussetzung),
    dialog: eff.dialog, effektiv: eff, weiter: true,
  };
}
/** Warnungen zu einem Entwurf (roh oder aktueller GM-Welt): fehlender Endboss, ungültige Chancen, unerreichbare Stationen */
export function pruefeGm(raw?: unknown): Warnung[] {
  gmEnsure();
  const warnungen: Warnung[] = [];
  let welt: GmWelt = gmCurrent;
  let rawObj: Record<string, unknown> | null = null;
  if (raw !== undefined) {
    let data: unknown = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = null; } }
    if (obj(data)) rawObj = data;
    welt = sanitizeGm(raw);
  } else rawObj = null;
  // ungültige Chancen im Roh-Entwurf (vor dem Bereinigen)
  if (rawObj && Array.isArray(rawObj.begegnungen)) {
    for (const b of rawObj.begegnungen) {
      if (!obj(b)) continue;
      const rawCh = b.chance;
      if (typeof rawCh !== 'number' || !Number.isFinite(rawCh) || rawCh < 0 || rawCh > 100) {
        warnungen.push({
          code: 'ungueltige-chance',
          text: `Ungültige Chance bei Begegnung „${String(b.id ?? '?')}“: ${String(rawCh)} (muss eine Zahl von 0 bis 100 sein).`,
          schwer: 'fehler', begegnungId: typeof b.id === 'string' ? b.id : undefined,
        });
      }
      if (Array.isArray(b.sortiment)) {
        for (const w of b.sortiment) if (obj(w)) {
          const preis = w.preis;
          if (typeof preis !== 'number' || !Number.isFinite(preis) || preis < 0 || preis > 99999) {
            warnungen.push({ code: 'ungueltiger-preis', text: `Ungültiger Preis bei Begegnung „${String(b.id ?? '?')}“.`, schwer: 'fehler', begegnungId: typeof b.id === 'string' ? b.id : undefined });
          }
        }
      }
    }
  }
  for (const planet of welt.planeten) {
    const active = planet.stationen.filter((id) => welt.stationen[id]?.aktiv);
    if (!active.length) {
      warnungen.push({ code: 'keine-stationen', text: `Keine aktiven Stationen auf ${planet.name}: der Planet ist nicht erreichbar.`, schwer: 'warnung', planet: planet.id });
      continue;
    }
    const bossIdx = active.findIndex((id) => entryCfg(welt.stationen[id]).typ === 'boss');
    const lastId = active[active.length - 1];
    if (bossIdx < 0 || entryCfg(welt.stationen[lastId]).typ !== 'boss') {
      warnungen.push({
        code: 'kein-endboss', text: `Kein Endboss auf ${planet.name}: Die letzte aktive Station „${entryCfg(welt.stationen[lastId]).name}“ ist kein Bosskampf.`,
        schwer: 'warnung', planet: planet.id, stationId: lastId,
      });
    }
    if (bossIdx >= 0 && bossIdx < active.length - 1) {
      const unreachable = active.slice(bossIdx + 1);
      warnungen.push({
        code: 'unerreichbare-station',
        text: `Stationen nach dem Boss auf ${planet.name} sind nicht erreichbar: ${unreachable.map((id) => entryCfg(welt.stationen[id]).name).join(', ')}.`,
        schwer: 'fehler', planet: planet.id, stationId: unreachable[0],
      });
    }
    // Begegnungen an deaktivierten/fehlenden Stationen
    for (const b of welt.begegnungen.filter((x) => x.planet === planet.id)) {
      const st = welt.stationen[b.stationId];
      if (!st || !st.aktiv || st.planet !== planet.id) {
        warnungen.push({ code: 'begegnung-unerreichbar', text: `Begegnung „${b.id}“ hängt an einer deaktivierten oder fehlenden Station (${b.stationId}).`, schwer: 'warnung', planet: planet.id, stationId: b.stationId, begegnungId: b.id });
      }
    }
  }
  return warnungen;
}
export const pruefeGmEntwurf = pruefeGm;
export function vorschauGm(raw?: unknown): GmVorschau {
  gmEnsure();
  const welt = raw === undefined ? gmCurrent : sanitizeGm(raw);
  const planeten: VorschauPlanet[] = welt.planeten.map((p, pi) => {
    const activeIds = p.stationen.filter((id) => welt.stationen[id]?.aktiv);
    const stationen: VorschauStation[] = activeIds.map((id, i) => {
      const entry = welt.stationen[id]; const cfg = entryCfg(entry);
      const begegnungen = welt.begegnungen.filter((b) => b.stationId === id).map((b) => vorschauBegegnung(welt, b)).filter((b): b is VorschauBegegnungInfo => !!b);
      return {
        id, nr: i + 1, anzahl: activeIds.length, name: cfg.name, typ: cfg.typ, boss: cfg.typ === 'boss', aktiv: true,
        geaendert: !deep(cfg, entry.werk), begegnungen,
      };
    });
    return { id: p.id, name: p.name, nr: pi + 1, aktiv: p.aktiv, stationen };
  });
  const warnungen = pruefeGm(raw);
  return { planeten, warnungen, gueltig: warnungen.every((w) => w.schwer !== 'fehler') };
}
export const vorschau = vorschauGm;
export const gmKernVorschau = vorschauGm;

/** aktuelle NPC-Begegnungen einer Station samt wirksamem NPC (für Schritt 3 / Spiel) */
export function begegnungenFuerStationEffektiv(stationId: string, zeitpunkt?: NpcZeitpunkt): { begegnung: NpcBegegnung; npc: NpcDef }[] {
  gmEnsure();
  const station = gmCurrent.stationen[stationId]; if (!station || !station.aktiv) return [];
  const out: { begegnung: NpcBegegnung; npc: NpcDef }[] = [];
  for (const b of gmCurrent.begegnungen) {
    if (b.aktiv === false) continue;
    if (b.stationId !== stationId || (zeitpunkt && b.zeitpunkt !== zeitpunkt)) continue;
    const n = gmCurrent.npcs.find((x) => x.id === b.npcId); if (!n) continue;
    out.push({ begegnung: copy(b), npc: npcEffektiv(n, b) });
  }
  return out;
}
