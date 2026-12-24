/** Karten: the battlefield of a planet as a grid of cells, drawn by the Game Master in the map editor (src/ui/gmkarte.ts). Pure data and logic – no DOM, no three.
 *
 * Gespräch 8, Schritt 1: the editor and the data. Schritt 2: a run plays `aktiveKarte(planetId)` – src/game/kartenspiel.ts turns it into the level of
 * src/game/layout.ts (live values; `werkskarte()` reads the frozen `WERK_LAYOUT`), the Sim plays its ground and spawns; step 3 lets the blob find the secrets.
 *
 * ## The model (one `KartenSet`, saved as a whole)
 * - `karten[planetId]` → `Karte | null` for every planet of the lobby (`PLANETS`, src/ui/lobbydata.ts). `null` = that planet plays the factory map (layout.ts).
 * - `Karte`:
 *   - `an`: true = the planet plays this map; false = it is kept (the drawing is not lost) but the factory map plays. `aktiveKarte` honours it.
 *   - `breite` × `hoehe` in cells (`LIMITS.breite` 12–48, `LIMITS.hoehe` 14–60); one cell is `ZELLE` = 1.95 world units (Gespräch 7: 1.5 × layout.ts
 *     `WEITE`, every drawn map plays 30 % wider), so the field is `breite·ZELLE` × `hoehe·ZELLE` units, centred on 0,0 (the factory field is 42.9 × 53.3). Column `cx` runs from the left (x−) to the right (x+), row `cz`
 *     from the far edge (z−) to the near edge (z+, towards the player / the bottom of the screen).
 *   - `boden`: `hoehe` strings of `breite` characters, one per cell (`BODEN_ZEICHEN`): g Gras, s Sand, f Fels, w Wasser, e Eis, m Moor, l Gift/Lava, t Schnellboden, z Zähboden.
 *     What each does in a run (step 2): `BODEN_INFO` – `begehbar` (water: walkers go round, fliers cross), `tempo` (factor on walking), `rutsch`
 *     (0–1 grip lost, like the planet's ice), `dps` (damage per second standing on it).
 *   - `objekte`: at most one per cell, each `{ typ, cx, cz, … }`:
 *     - `sporenpflanze`, `stengel`, `strahlstein`, `fangpflanze`, `deko` (`art` busch | blume), `felsen` (`groesse` klein | mittel | gross), `raupe` (the giant caterpillar, at most one;
 *       its cell is its middle, it lies along x like the factory one), `meteor` (`artefakt` sterne | glut | zeit, data.ts `ARTEFACTS`),
 *     - `landeplatz` – exactly one (sanitize adds one near the bottom centre when it is missing, keeps the first of many, and its cell is never water/poison),
 *     - `spawn` – an enemy group: `arten` (1–4 species of `BASE_SPECIES`), `anzahl` 1–8 (members, the kinds taken in turn), `stufe` 1–10 (their level),
 *     - `geheimnis` – a secret: `id` (unique), `aussehen` kristall | truhe | pilz | stein | leuchtpunkt, `sichtbarkeit` sichtbar | halb | unsichtbar,
 *       `text` (≤ `LIMITS.text` characters, shown when found), `belohnung` keine | erfahrung | heilung | artefakt | kristalle, `menge` (0–999; for
 *       artefakt the artefact is `artefakt`).
 * - Weather and world rules are NOT here: they live in the planet's profile (src/game/planetprofile.ts `klima` / `welt`), the editor changes them there.
 *
 * ## API
 * - Cells and world: `ZELLE`, `halfOf(karte)` → {halfX, halfZ}, `weltPos(karte, cx, cz)` → {x, z} (the cell's centre), `zelleAt(karte, x, z)` → {cx, cz} | null,
 *   `bodenAt(karte, x, z)` → Boden | null (outside), `bodenOf(karte, cx, cz)`, `BODEN_INFO`, `objektAt(karte, cx, cz)`, `objekteVom(karte, typ)` (typed),
 *   `landeplatzOf(karte)`, `zaehle(karte)` → counts for the editor.
 * - Playing: `aktiveKarte(planetId, set?)` → the map to play or null (= factory map).
 * - Factory: `werkskarte()` – today's layout.ts level in the grid (pond → water, boulders, plants, stalks, caterpillar, meteors, landing, the group places of
 *   src/game/encounters.ts `FACTORY` → spawns); `leereKarte(breite?, hoehe?)` – grass and a landing.
 * - Editing (pure, they change the given map in place and say whether anything changed): `malen(k, cx, cz, boden, groesse)`, `fuellen(k, cx, cz, boden)`,
 *   `setzeObjekt(k, obj)`, `entferneObjekt(k, cx, cz, groesse?)`, `verschiebeObjekt(k, von, nach)`; `groesseAendern(k, breite, hoehe)` → a new map, content
 *   anchored in the middle (what no longer fits falls away); `neuesGeheimnis(k, cx, cz)` / `neuerSpawn(cx, cz)` etc. via `neuesObjekt(typ, cx, cz, k?)`.
 * - Safety: `sanitizeKarte(raw)` → Karte | null, `sanitizeKarten(raw)` – ANY input (broken, foreign, JSON text) → a valid set; never throws.
 * - Store: `loadKarten(storage?)` (once at start, src/main.ts), `currentKarten()`, `saveKarten(set)`, `updateKarte(planetId, fn)` (fn gets a copy of the map or
 *   null and returns the new one, or changes the copy), `setKarte(planetId, karte)`, `resetKarte(planetId)` (→ null), `onKarten(fn)` (returns the way to stop),
 *   `isLeer(set?)`, `exportKarten()` / `importKarten(text)` (null and nothing changed when the text is no map set).
 *
 * Storage: localStorage key `ab.karte.v1`, the set as JSON; nothing is stored while every planet is null. */
import { ARTEFACTS, BASE_SPECIES, type ArtefactId, type Species } from './data.ts';
import { WERK_LAYOUT } from './layout.ts';
import { PLANETS } from '../ui/lobbydata.ts';
import { FACTORY, cleanText } from './encounters.ts';

// ---------------------------------------------------------------- types
export type Boden = 'gras' | 'sand' | 'fels' | 'wasser' | 'eis' | 'moor' | 'gift' | 'schnell' | 'zaeh';
export type ObjektTyp = 'sporenpflanze' | 'stengel' | 'deko' | 'felsen' | 'raupe' | 'meteor' | 'strahlstein' | 'fangpflanze' | 'landeplatz' | 'spawn' | 'geheimnis';
export type DekoArt = 'busch' | 'blume';
export type FelsGroesse = 'klein' | 'mittel' | 'gross';
export type Aussehen = 'kristall' | 'truhe' | 'pilz' | 'stein' | 'leuchtpunkt';
export type Sichtbarkeit = 'sichtbar' | 'halb' | 'unsichtbar';
export type Belohnung = 'keine' | 'erfahrung' | 'heilung' | 'artefakt' | 'kristalle';
export type Stufe = number;

interface At { cx: number; cz: number }
export interface Sporenpflanze extends At { typ: 'sporenpflanze' }
export interface Stengel extends At { typ: 'stengel' }
export interface Deko extends At { typ: 'deko'; art: DekoArt }
export interface Felsen extends At { typ: 'felsen'; groesse: FelsGroesse }
export interface Raupe extends At { typ: 'raupe' }
export interface Meteor extends At { typ: 'meteor'; artefakt: ArtefactId }
export interface Strahlstein extends At { typ: 'strahlstein' }
export interface Fangpflanze extends At { typ: 'fangpflanze' }
export interface Landeplatz extends At { typ: 'landeplatz' }
export interface Spawn extends At { typ: 'spawn'; arten: Species[]; anzahl: number; stufe: Stufe }
export interface Geheimnis extends At {
  typ: 'geheimnis'; id: string; aussehen: Aussehen; sichtbarkeit: Sichtbarkeit; text: string;
  belohnung: Belohnung; menge: number; artefakt: ArtefactId;
}
export type KartenObjekt = Sporenpflanze | Stengel | Deko | Felsen | Raupe | Meteor | Strahlstein | Fangpflanze | Landeplatz | Spawn | Geheimnis;
export type ObjektVon<T extends ObjektTyp> = Extract<KartenObjekt, { typ: T }>;

export interface Karte { an: boolean; breite: number; hoehe: number; boden: string[]; objekte: KartenObjekt[] }
export interface KartenSet { version: 1; karten: Record<string, Karte | null> }

// ---------------------------------------------------------------- limits and names
/** one cell in world units (Gespräch 7: 1.5 × `WEITE` – the same drawing, 30 % more ground; the editor still shows the same cells) */
export const ZELLE = 1.95;
export const LIMITS = {
  breite: [12, 48], hoehe: [14, 60], objekte: 600, strahlsteine: 24, fangpflanzen: 24, spawns: 24, geheimnisse: 60, text: 140, id: 24,
  anzahl: [1, 8], arten: 4, menge: [0, 999],
} as const;

/** Fixed for all maps. Only the cell is saved, never damage, radii or running cooldowns. */
export const STRAHLSTEIN = { radius: 3, schaden: 3, farbe: '#e2ff36' } as const;
export const FANGPFLANZE = { radius: 1.6, dauer: 1.2, tempo: 0.2, pause: 4, farbe: '#ff77b5' } as const;

export const BODEN_LIST: readonly Boden[] = ['gras', 'sand', 'fels', 'wasser', 'eis', 'moor', 'gift', 'schnell', 'zaeh'];
export const BODEN_ZEICHEN: Readonly<Record<Boden, string>> = { gras: 'g', sand: 's', fels: 'f', wasser: 'w', eis: 'e', moor: 'm', gift: 'l', schnell: 't', zaeh: 'z' };
const ZEICHEN_BODEN: Readonly<Record<string, Boden>> = Object.fromEntries(BODEN_LIST.map((b) => [BODEN_ZEICHEN[b], b]));
export interface BodenInfo { name: string; farbe: string; glyph?: string; begehbar: boolean; tempo: number; rutsch: number; dps: number; text: string }
/** what a ground does (step 2 plays these numbers) and how the editor paints it */
export const BODEN_INFO: Readonly<Record<Boden, BodenInfo>> = {
  gras: { name: 'Gras', farbe: '#5fc24a', begehbar: true, tempo: 1, rutsch: 0, dps: 0, text: 'Normaler Boden' },
  sand: { name: 'Sand', farbe: '#e4c67a', begehbar: true, tempo: 0.9, rutsch: 0, dps: 0, text: 'Etwas langsamer' },
  fels: { name: 'Fels', farbe: '#8f8a9e', begehbar: true, tempo: 1, rutsch: 0, dps: 0, text: 'Harter, grauer Boden' },
  wasser: { name: 'Wasser', farbe: '#2f8fd6', begehbar: false, tempo: 1, rutsch: 0, dps: 0, text: 'Nicht begehbar, Fliegen geht' },
  eis: { name: 'Eis', farbe: '#bfeeff', begehbar: true, tempo: 1, rutsch: 0.85, dps: 0, text: 'Rutschig' },
  moor: { name: 'Moor', farbe: '#5a4a3a', begehbar: true, tempo: 0.55, rutsch: 0, dps: 0, text: 'Langsam' },
  gift: { name: 'Gift / Lava', farbe: '#ff5a2a', begehbar: true, tempo: 1, rutsch: 0, dps: 6, text: 'Schaden pro Sekunde' },
  schnell: { name: 'Schnellboden', farbe: '#25e6d1', glyph: '»', begehbar: true, tempo: 1.5, rutsch: 0, dps: 0, text: 'Blob und Gegner laufen 50 % schneller' },
  zaeh: { name: 'Zähboden', farbe: '#cf89ef', glyph: '≈', begehbar: true, tempo: 0.35, rutsch: 0, dps: 0, text: 'Blob und Gegner laufen 65 % langsamer' },
};

export const OBJEKT_TYPEN: readonly ObjektTyp[] = ['sporenpflanze', 'stengel', 'deko', 'felsen', 'raupe', 'meteor', 'strahlstein', 'fangpflanze', 'landeplatz', 'spawn', 'geheimnis'];
export const OBJEKT_NAMEN: Readonly<Record<ObjektTyp, string>> = {
  sporenpflanze: 'Sporenpflanze', stengel: 'Stängel', deko: 'Busch / Blume', felsen: 'Felsen', raupe: 'Riesenraupe', meteor: 'Meteor',
  strahlstein: 'Strahlstein', fangpflanze: 'Fangpflanze', landeplatz: 'Landeplatz', spawn: 'Gegner-Spawn', geheimnis: 'Geheimnis',
};
export const DEKO_ARTEN: readonly DekoArt[] = ['busch', 'blume'];
export const DEKO_NAMEN: Readonly<Record<DekoArt, string>> = { busch: 'Busch', blume: 'Blume' };
export const FELS_GROESSEN: readonly FelsGroesse[] = ['klein', 'mittel', 'gross'];
export const FELS_NAMEN: Readonly<Record<FelsGroesse, string>> = { klein: 'Klein', mittel: 'Mittel', gross: 'Groß' };
/** a boulder's size in layout.ts terms (the `s` of `BOULDERS`) for step 2 */
export const FELS_MASS: Readonly<Record<FelsGroesse, number>> = { klein: 0.5, mittel: 0.7, gross: 0.9 };
export const AUSSEHEN: readonly Aussehen[] = ['kristall', 'truhe', 'pilz', 'stein', 'leuchtpunkt'];
export const AUSSEHEN_NAMEN: Readonly<Record<Aussehen, string>> = { kristall: 'Kristall', truhe: 'Truhe', pilz: 'Pilz', stein: 'Stein', leuchtpunkt: 'Leuchtpunkt' };
export const SICHTBARKEITEN: readonly Sichtbarkeit[] = ['sichtbar', 'halb', 'unsichtbar'];
export const SICHTBARKEIT_NAMEN: Readonly<Record<Sichtbarkeit, string>> = { sichtbar: 'Sichtbar', halb: 'Halb versteckt', unsichtbar: 'Unsichtbar' };
export const BELOHNUNGEN: readonly Belohnung[] = ['keine', 'erfahrung', 'heilung', 'artefakt', 'kristalle'];
export const BELOHNUNG_NAMEN: Readonly<Record<Belohnung, string>> = { keine: 'Keine', erfahrung: 'Erfahrung', heilung: 'Heilung', artefakt: 'Artefakt', kristalle: 'Kristalle' };
export const ARTEFAKT_IDS = Object.keys(ARTEFACTS) as ArtefactId[];
export const ARTEN = Object.keys(BASE_SPECIES) as Species[];
export const KARTEN_PLANETEN: readonly string[] = PLANETS.map((p) => p.id);
export const WERK = { breite: 22, hoehe: 27 } as const;

// ---------------------------------------------------------------- small helpers
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const int = (v: unknown, lo: number, hi: number, def: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  return Math.min(hi, Math.max(lo, Math.round(v)));
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? v as T : def);
const cleanId = (v: unknown): string => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.id) : '');
const freshId = (taken: Set<string>, prefix = 'geheimnis'): string => {
  if (!taken.has(prefix)) return prefix;
  for (let i = 2; ; i++) if (!taken.has(`${prefix}-${i}`)) return `${prefix}-${i}`;
};
const inside = (k: Pick<Karte, 'breite' | 'hoehe'>, cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < k.breite && cz < k.hoehe;
const reihe = (n: number, z: string) => z.repeat(n);

// ---------------------------------------------------------------- cells and world
export const halfOf = (k: Pick<Karte, 'breite' | 'hoehe'>) => ({ halfX: (k.breite * ZELLE) / 2, halfZ: (k.hoehe * ZELLE) / 2 });
/** the centre of a cell in world units */
export function weltPos(k: Pick<Karte, 'breite' | 'hoehe'>, cx: number, cz: number): { x: number; z: number } {
  const { halfX, halfZ } = halfOf(k);
  return { x: (cx + 0.5) * ZELLE - halfX, z: (cz + 0.5) * ZELLE - halfZ };
}
/** the cell under a world point (null outside the field) */
export function zelleAt(k: Pick<Karte, 'breite' | 'hoehe'>, x: number, z: number): { cx: number; cz: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const { halfX, halfZ } = halfOf(k);
  const cx = Math.floor((x + halfX) / ZELLE), cz = Math.floor((z + halfZ) / ZELLE);
  return inside(k, cx, cz) ? { cx, cz } : null;
}
export const bodenOf = (k: Karte, cx: number, cz: number): Boden | null => (inside(k, cx, cz) ? ZEICHEN_BODEN[k.boden[cz][cx]] ?? 'gras' : null);
/** the ground under a world point (null outside the field) */
export function bodenAt(k: Karte, x: number, z: number): Boden | null {
  const c = zelleAt(k, x, z);
  return c ? bodenOf(k, c.cx, c.cz) : null;
}
export const objektAt = (k: Karte, cx: number, cz: number): KartenObjekt | null => k.objekte.find((o) => o.cx === cx && o.cz === cz) ?? null;
export const objekteVom = <T extends ObjektTyp>(k: Karte, typ: T): ObjektVon<T>[] => k.objekte.filter((o): o is ObjektVon<T> => o.typ === typ);
export const landeplatzOf = (k: Karte): Landeplatz => objekteVom(k, 'landeplatz')[0] ?? { typ: 'landeplatz', cx: Math.floor(k.breite / 2), cz: k.hoehe - 4 };
/** counts for the editor's line */
export function zaehle(k: Karte | null) {
  const n = { geheimnisse: 0, spawns: 0, gegner: 0, pflanzen: 0, felsen: 0, meteore: 0 };
  if (!k) return n;
  for (const o of k.objekte) {
    if (o.typ === 'geheimnis') n.geheimnisse++;
    else if (o.typ === 'spawn') { n.spawns++; n.gegner += o.anzahl; }
    else if (o.typ === 'sporenpflanze' || o.typ === 'fangpflanze' || o.typ === 'stengel' || o.typ === 'deko') n.pflanzen++;
    else if (o.typ === 'felsen' || o.typ === 'strahlstein') n.felsen++;
    else if (o.typ === 'meteor') n.meteore++;
  }
  return n;
}

// ---------------------------------------------------------------- new things
export function neuesObjekt(typ: ObjektTyp, cx: number, cz: number, k?: Karte): KartenObjekt {
  switch (typ) {
    case 'deko': return { typ, cx, cz, art: 'busch' };
    case 'felsen': return { typ, cx, cz, groesse: 'mittel' };
    case 'meteor': return { typ, cx, cz, artefakt: 'sterne' };
    case 'spawn': return { typ, cx, cz, arten: ['zwick'], anzahl: 2, stufe: 1 };
    case 'geheimnis': {
      const taken = new Set(k ? objekteVom(k, 'geheimnis').map((g) => g.id) : []);
      return { typ, cx, cz, id: freshId(taken), aussehen: 'kristall', sichtbarkeit: 'halb', text: 'Du hast ein Geheimnis gefunden!', belohnung: 'erfahrung', menge: 20, artefakt: 'sterne' };
    }
    default: return { typ, cx, cz } as KartenObjekt;
  }
}

/** grass everywhere and the landing near the bottom centre */
export function leereKarte(breite: number = WERK.breite, hoehe: number = WERK.hoehe): Karte {
  const b = int(breite, LIMITS.breite[0], LIMITS.breite[1], WERK.breite), h = int(hoehe, LIMITS.hoehe[0], LIMITS.hoehe[1], WERK.hoehe);
  return { an: true, breite: b, hoehe: h, boden: Array.from({ length: h }, () => reihe(b, 'g')), objekte: [{ typ: 'landeplatz', cx: Math.floor(b / 2), cz: h - 4 }] };
}

/** the nearest cell without an object (spiral search), or null when the map is full */
function freieZelle(k: Karte, cx: number, cz: number, wasserOk = true): At | null {
  const used = new Set(k.objekte.map((o) => `${o.cx},${o.cz}`));
  const frei = (x: number, z: number) => inside(k, x, z) && !used.has(`${x},${z}`) && (wasserOk || k.boden[z][x] !== 'w');
  const max = Math.max(k.breite, k.hoehe);
  for (let r = 0; r <= max; r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      if (frei(cx + dx, cz + dz)) return { cx: cx + dx, cz: cz + dz };
    }
  }
  return null;
}

/** today's level of layout.ts as a grid (the factory map every planet plays while it has none of its own) */
export function werkskarte(): Karte {
  // always the factory values (layout.ts is live while a map plays, WERK_LAYOUT never changes)
  const W = WERK_LAYOUT, POND = W.pond!, LANDING = W.landing, CATERPILLAR = W.caterpillar!, METEORS = W.meteors, SPORE_PLANTS = W.plants, BOULDERS = W.boulders, STALKS = W.stalks;
  const pondRadius = (a: number) => POND.r * (1 + 0.14 * Math.sin(a * 2 + 0.6) + 0.08 * Math.sin(a * 5 + 2) - 0.04 * Math.sin(a * 3));
  const k = leereKarte(WERK.breite, WERK.hoehe);
  k.objekte = [];
  // the pond: every cell whose centre lies inside its wobbly outline
  k.boden = k.boden.map((row, cz) => [...row].map((c, cx) => {
    const p = weltPos(k, cx, cz), dx = p.x - POND.x, dz = p.z - POND.z;
    return Math.hypot(dx, dz) < pondRadius(Math.atan2(dz, dx)) ? 'w' : c;
  }).join(''));
  const put = (o: KartenObjekt, x: number, z: number, wasserOk = false) => {
    const c = zelleAt(k, x, z) ?? { cx: Math.floor(k.breite / 2), cz: Math.floor(k.hoehe / 2) };
    const at = freieZelle(k, c.cx, c.cz, wasserOk);
    if (at) k.objekte.push({ ...o, cx: at.cx, cz: at.cz } as KartenObjekt);
  };
  put({ typ: 'landeplatz', cx: 0, cz: 0 }, LANDING.x, LANDING.z);
  put({ typ: 'raupe', cx: 0, cz: 0 }, CATERPILLAR.x + 1, CATERPILLAR.z - 0.4);
  for (const m of METEORS) put({ typ: 'meteor', cx: 0, cz: 0, artefakt: m.artefact }, m.x, m.z);
  for (const p of SPORE_PLANTS) put({ typ: 'sporenpflanze', cx: 0, cz: 0 }, p.x, p.z);
  for (const [x, z, s] of BOULDERS) put({ typ: 'felsen', cx: 0, cz: 0, groesse: s < 0.6 ? 'klein' : s < 0.8 ? 'mittel' : 'gross' }, x, z);
  for (const [x, z] of STALKS) put({ typ: 'stengel', cx: 0, cz: 0 }, x, z);
  const map = FACTORY.maps.moosmond ?? Object.values(FACTORY.maps)[0];
  for (const st of map?.stages ?? []) for (const g of st.groups) {
    const arten = [...new Set(g.list)].slice(0, LIMITS.arten);
    if (arten.length) put({ typ: 'spawn', cx: 0, cz: 0, arten, anzahl: Math.min(LIMITS.anzahl[1], Math.max(1, g.list.length)), stufe: g.level }, g.x, g.z);
  }
  return sanitizeKarte(k) ?? k;
}

// ---------------------------------------------------------------- cleaning
function cleanObjekt(raw: unknown, k: Pick<Karte, 'breite' | 'hoehe'>): KartenObjekt | null {
  if (!obj(raw)) return null;
  const typ = raw.typ;
  if (typeof typ !== 'string' || !(OBJEKT_TYPEN as readonly string[]).includes(typ)) return null;
  if (typeof raw.cx !== 'number' || typeof raw.cz !== 'number' || !Number.isFinite(raw.cx) || !Number.isFinite(raw.cz)) return null;
  const cx = Math.round(raw.cx), cz = Math.round(raw.cz);
  if (!inside(k, cx, cz)) return null;
  switch (typ as ObjektTyp) {
    case 'deko': return { typ: 'deko', cx, cz, art: oneOf(raw.art, DEKO_ARTEN, 'busch') };
    case 'felsen': return { typ: 'felsen', cx, cz, groesse: oneOf(raw.groesse, FELS_GROESSEN, 'mittel') };
    case 'meteor': return { typ: 'meteor', cx, cz, artefakt: oneOf(raw.artefakt, ARTEFAKT_IDS, 'sterne') };
    case 'spawn': {
      const list = Array.isArray(raw.arten) ? raw.arten.slice(0, 40) : [];
      const arten = [...new Set(list.filter((a): a is Species => typeof a === 'string' && (ARTEN as string[]).includes(a)))].slice(0, LIMITS.arten);
      return { typ: 'spawn', cx, cz, arten: arten.length ? arten : ['zwick'], anzahl: int(raw.anzahl, LIMITS.anzahl[0], LIMITS.anzahl[1], 2), stufe: int(raw.stufe, 1, 10, 1) as Stufe };
    }
    case 'geheimnis': return {
      typ: 'geheimnis', cx, cz, id: cleanId(raw.id),
      aussehen: oneOf(raw.aussehen, AUSSEHEN, 'kristall'), sichtbarkeit: oneOf(raw.sichtbarkeit, SICHTBARKEITEN, 'sichtbar'),
      text: cleanText(raw.text, LIMITS.text, '', true), belohnung: oneOf(raw.belohnung, BELOHNUNGEN, 'keine'),
      menge: int(raw.menge, LIMITS.menge[0], LIMITS.menge[1], 0), artefakt: oneOf(raw.artefakt, ARTEFAKT_IDS, 'sterne'),
    };
    default: return { typ, cx, cz } as KartenObjekt;
  }
}

/** one map, cleaned: sizes inside the limits, one known character per cell, objects inside and one per cell, unknown types out, exactly one landing (on
 * walkable ground), at most one caterpillar, unique secret ids, texts tidied and short. null for anything that is no map. Never throws. */
export function sanitizeKarte(raw: unknown): Karte | null {
  try {
    if (!obj(raw)) return null;
    const breite = int(raw.breite, LIMITS.breite[0], LIMITS.breite[1], WERK.breite), hoehe = int(raw.hoehe, LIMITS.hoehe[0], LIMITS.hoehe[1], WERK.hoehe);
    const rows = Array.isArray(raw.boden) ? raw.boden : typeof raw.boden === 'string' ? raw.boden.split(/\r?\n|\|/) : [];
    const boden: string[] = [];
    for (let z = 0; z < hoehe; z++) {
      const r = typeof rows[z] === 'string' ? (rows[z] as string).toLowerCase() : '';
      let s = '';
      for (let x = 0; x < breite; x++) s += ZEICHEN_BODEN[r[x]] ? r[x] : 'g';
      boden.push(s);
    }
    const k: Karte = { an: typeof raw.an === 'boolean' ? raw.an : true, breite, hoehe, boden, objekte: [] };
    const used = new Set<string>(), ids = new Set<string>();
    let raupe = false, spawns = 0, geheimnisse = 0, strahlsteine = 0, fangpflanzen = 0;
    const list = Array.isArray(raw.objekte) ? raw.objekte.slice(0, LIMITS.objekte * 4) : [];
    for (const r of list) {
      if (k.objekte.length >= LIMITS.objekte) break;
      const o = cleanObjekt(r, k);
      if (!o) continue;
      const key = `${o.cx},${o.cz}`;
      if (used.has(key)) continue;
      if (o.typ === 'landeplatz' && k.objekte.some((x) => x.typ === 'landeplatz')) continue;
      if (o.typ === 'raupe') { if (raupe) continue; raupe = true; }
      if (o.typ === 'strahlstein') { if (strahlsteine >= LIMITS.strahlsteine) continue; strahlsteine++; }
      if (o.typ === 'fangpflanze') { if (fangpflanzen >= LIMITS.fangpflanzen) continue; fangpflanzen++; }
      if (o.typ === 'spawn') { if (spawns >= LIMITS.spawns) continue; spawns++; }
      if (o.typ === 'geheimnis') {
        if (geheimnisse >= LIMITS.geheimnisse) continue;
        geheimnisse++;
        o.id = o.id && !ids.has(o.id) ? o.id : freshId(ids, o.id || 'geheimnis');
        ids.add(o.id);
      }
      used.add(key);
      k.objekte.push(o);
    }
    let land = k.objekte.find((o) => o.typ === 'landeplatz');
    if (!land) {
      if (k.objekte.length === LIMITS.objekte) k.objekte.pop(); // reserve a slot for the required landing
      const at = freieZelle(k, Math.floor(breite / 2), hoehe - 4, false) ?? freieZelle(k, Math.floor(breite / 2), hoehe - 4);
      if (at) { land = { typ: 'landeplatz', ...at }; k.objekte.push(land); }
      else { // the map is full: the landing takes the place of the object nearest the bottom centre
        const at2 = { cx: Math.floor(breite / 2), cz: hoehe - 4 };
        k.objekte = k.objekte.filter((o) => o.cx !== at2.cx || o.cz !== at2.cz);
        land = { typ: 'landeplatz', ...at2 };
        k.objekte.push(land);
      }
    }
    // the landing stands on walkable, harmless ground
    const lc = k.boden[land.cz][land.cx];
    if (lc === 'w' || lc === 'l') k.boden[land.cz] = k.boden[land.cz].slice(0, land.cx) + 'g' + k.boden[land.cz].slice(land.cx + 1);
    return k;
  } catch {
    return null;
  }
}

const leeresSet = (): KartenSet => ({ version: 1, karten: Object.fromEntries(KARTEN_PLANETEN.map((id) => [id, null])) });

/** THE safety net: any data → a valid set (every planet of the lobby has a map or null, unknown planets fall away). Never throws. */
export function sanitizeKarten(raw: unknown): KartenSet {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return leeresSet(); } }
    const set = leeresSet();
    if (!obj(data)) return set;
    const rk = obj(data.karten) ? data.karten : {};
    for (const id of KARTEN_PLANETEN) set.karten[id] = rk[id] == null ? null : sanitizeKarte(rk[id]);
    // Gespräch 2: eigene Stationskarten unter `planet::station` (gleiche Prüfung; nur bekannte Planeten als Präfix)
    for (const [key, val] of Object.entries(rk)) {
      if (!key.includes('::')) continue;
      const planet = key.split('::')[0];
      if (!KARTEN_PLANETEN.includes(planet) || val == null) continue;
      const k = sanitizeKarte(val);
      if (k) set.karten[key] = k;
    }
    return set;
  } catch {
    return leeresSet();
  }
}

// ---------------------------------------------------------------- editing (pure; they change the given map and say whether anything changed)
const setZeichen = (k: Karte, cx: number, cz: number, z: string): boolean => {
  if (!inside(k, cx, cz) || k.boden[cz][cx] === z) return false;
  k.boden[cz] = k.boden[cz].slice(0, cx) + z + k.boden[cz].slice(cx + 1);
  return true;
};
/** the cells of a square brush of `groesse` (1, 3, 5 …) round a cell */
export function pinselZellen(k: Pick<Karte, 'breite' | 'hoehe'>, cx: number, cz: number, groesse = 1): At[] {
  const r = Math.max(0, Math.floor((Math.max(1, Math.round(groesse)) - 1) / 2)), out: At[] = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (inside(k, cx + dx, cz + dz)) out.push({ cx: cx + dx, cz: cz + dz });
  return out;
}
/** paint ground with a brush; the landing's cell never becomes water or poison */
export function malen(k: Karte, cx: number, cz: number, boden: Boden, groesse = 1): boolean {
  const z = BODEN_ZEICHEN[boden];
  if (!z) return false;
  const land = landeplatzOf(k);
  let changed = false;
  for (const c of pinselZellen(k, cx, cz, groesse)) {
    if ((z === 'w' || z === 'l') && c.cx === land.cx && c.cz === land.cz) continue;
    changed = setZeichen(k, c.cx, c.cz, z) || changed;
  }
  return changed;
}
/** fill the connected area of the same ground (4 neighbours) */
export function fuellen(k: Karte, cx: number, cz: number, boden: Boden): boolean {
  const z = BODEN_ZEICHEN[boden];
  if (!z || !inside(k, cx, cz)) return false;
  const von = k.boden[cz][cx];
  if (von === z) return false;
  const land = landeplatzOf(k), schuetzen = z === 'w' || z === 'l';
  const rows = k.boden.map((r) => [...r]);
  const stack: At[] = [{ cx, cz }];
  let changed = false;
  while (stack.length) {
    const c = stack.pop()!;
    if (!inside(k, c.cx, c.cz) || rows[c.cz][c.cx] !== von) continue;
    if (schuetzen && c.cx === land.cx && c.cz === land.cz) { rows[c.cz][c.cx] = '\u0000'; continue; }
    rows[c.cz][c.cx] = z;
    changed = true;
    stack.push({ cx: c.cx + 1, cz: c.cz }, { cx: c.cx - 1, cz: c.cz }, { cx: c.cx, cz: c.cz + 1 }, { cx: c.cx, cz: c.cz - 1 });
  }
  k.boden = rows.map((r) => r.map((c) => (c === '\u0000' ? von : c)).join(''));
  return changed;
}
/** put an object on its cell (it replaces what stood there). A landing or a caterpillar moves the one there was. Limits are kept (false = not placed). */
export function setzeObjekt(k: Karte, o: KartenObjekt): boolean {
  const c = cleanObjekt(o, k);
  if (!c) return false;
  const old = objektAt(k, c.cx, c.cz);
  if (old?.typ === 'landeplatz' && c.typ !== 'landeplatz') return false;
  if (c.typ === 'strahlstein' && old?.typ !== c.typ && objekteVom(k, c.typ).length >= LIMITS.strahlsteine) return false;
  if (c.typ === 'fangpflanze' && old?.typ !== c.typ && objekteVom(k, c.typ).length >= LIMITS.fangpflanzen) return false;
  if (c.typ === 'spawn' && objekteVom(k, 'spawn').length >= LIMITS.spawns && old?.typ !== 'spawn') return false;
  if (c.typ === 'geheimnis') {
    if (objekteVom(k, 'geheimnis').length >= LIMITS.geheimnisse && old?.typ !== 'geheimnis') return false;
    const taken = new Set(objekteVom(k, 'geheimnis').filter((g) => g !== old).map((g) => g.id));
    if (!c.id || taken.has(c.id)) c.id = freshId(taken, c.id || 'geheimnis');
  }
  if (k.objekte.length >= LIMITS.objekte && !old) return false;
  k.objekte = k.objekte.filter((x) => x !== old && !(c.typ === 'landeplatz' && x.typ === 'landeplatz') && !(c.typ === 'raupe' && x.typ === 'raupe'));
  k.objekte.push(c);
  if (c.typ === 'landeplatz') { const z = k.boden[c.cz][c.cx]; if (z === 'w' || z === 'l') setZeichen(k, c.cx, c.cz, 'g'); }
  return true;
}
/** take away the objects under a brush; the landing stays */
export function entferneObjekt(k: Karte, cx: number, cz: number, groesse = 1): boolean {
  const cells = new Set(pinselZellen(k, cx, cz, groesse).map((c) => `${c.cx},${c.cz}`));
  const n = k.objekte.length;
  k.objekte = k.objekte.filter((o) => o.typ === 'landeplatz' || !cells.has(`${o.cx},${o.cz}`));
  return k.objekte.length !== n;
}
/** move the object of one cell onto another free cell */
export function verschiebeObjekt(k: Karte, von: At, nach: At): boolean {
  const o = objektAt(k, von.cx, von.cz);
  if (!o || !inside(k, nach.cx, nach.cz) || objektAt(k, nach.cx, nach.cz)) return false;
  o.cx = nach.cx; o.cz = nach.cz;
  if (o.typ === 'landeplatz') { const z = k.boden[o.cz][o.cx]; if (z === 'w' || z === 'l') setZeichen(k, o.cx, o.cz, 'g'); }
  return true;
}
/** a new size, the content anchored in the middle (new cells are grass; what no longer fits falls away; the landing comes back if it fell away) */
export function groesseAendern(k: Karte, breite: number, hoehe: number): Karte {
  const b = int(breite, LIMITS.breite[0], LIMITS.breite[1], k.breite), h = int(hoehe, LIMITS.hoehe[0], LIMITS.hoehe[1], k.hoehe);
  const dx = Math.floor((b - k.breite) / 2), dz = Math.floor((h - k.hoehe) / 2);
  const boden: string[] = [];
  for (let z = 0; z < h; z++) {
    let s = '';
    for (let x = 0; x < b; x++) { const ox = x - dx, oz = z - dz; s += inside(k, ox, oz) ? k.boden[oz][ox] : 'g'; }
    boden.push(s);
  }
  const objekte = k.objekte.map((o) => ({ ...o, cx: o.cx + dx, cz: o.cz + dz })).filter((o) => inside({ breite: b, hoehe: h }, o.cx, o.cz));
  return sanitizeKarte({ ...k, breite: b, hoehe: h, boden, objekte }) ?? leereKarte(b, h);
}

// ---------------------------------------------------------------- storage
export const KARTE_KEY = 'ab.karte.v1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let current: KartenSet = leeresSet();
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** true while no planet has a map of its own */
export const isLeer = (set: KartenSet = current): boolean => Object.values(set.karten).every((k) => k == null);

function persist() {
  try {
    if (isLeer(current)) store?.removeItem(KARTE_KEY);
    else store?.setItem(KARTE_KEY, JSON.stringify(current));
  } catch { /* storage full or blocked: the set still counts until the page closes */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener must not break saving */ } });
}

/** read the saved set (cleaned) and make it the current one; call once at start. Without storage (checks) every planet is null. */
export function loadKarten(storage: Store | null = defaultStore()): KartenSet {
  store = storage;
  let text: string | null = null;
  try { text = store?.getItem(KARTE_KEY) ?? null; } catch { text = null; }
  current = text ? sanitizeKarten(text) : leeresSet();
  return current;
}
/** the set that counts now (do not change it in place) */
export const currentKarten = (): KartenSet => current;
export function saveKarten(set: unknown): KartenSet { current = sanitizeKarten(set); persist(); return current; }
/** change one planet's map: `fn` gets a copy (or null) and changes it or returns the new one (null = back to the factory map); cleaned and saved */
export function updateKarte(planetId: string, fn: (draft: Karte | null) => Karte | null | void): KartenSet {
  // Gespräch 2: auch eigene Stationskarten unter `planet::station` (wie in sanitizeKarten und kartenspiel.ts)
  const stationKey = planetId.includes('::') ? planetId.split('::') : null;
  const okKey = KARTEN_PLANETEN.includes(planetId) || (!!stationKey && KARTEN_PLANETEN.includes(stationKey[0]) && /^[a-z0-9_-]{1,60}$/i.test(stationKey[1] ?? ''));
  if (!okKey) return current;
  const draft = current.karten[planetId] ? copy(current.karten[planetId]) : null;
  let next: Karte | null;
  try { const r = fn(draft); next = r === undefined ? draft : r; } catch { return current; }
  const set = copy(current);
  set.karten[planetId] = next;
  return saveKarten(set);
}
export const setKarte = (planetId: string, karte: Karte | null): KartenSet => updateKarte(planetId, () => (karte ? copy(karte) : null));
/** the planet plays the factory map again (its own map is gone) */
export const resetKarte = (planetId: string): KartenSet => updateKarte(planetId, () => null);
/** call `fn` after every change; returns the way to stop */
export function onKarten(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export const exportKarten = (): string => JSON.stringify(current, null, 2);
/** take a set from text (cleaned). Text that is no map set (no JSON, no `karten`) changes nothing and gives null. */
export function importKarten(text: string): KartenSet | null {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  if (!obj(data) || !obj(data.karten)) return null;
  return saveKarten(data);
}

// ---------------------------------------------------------------- playing (step 2)
/** the map a planet plays, or null = the factory map (layout.ts). Unknown planets: null. */
export function aktiveKarte(planetId: string, set: KartenSet = current): Karte | null {
  const k = set.karten[planetId];
  return k && k.an ? k : null;
}
