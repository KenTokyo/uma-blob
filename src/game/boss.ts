/** Der Boss am Ende eines Planeten (Gespräch 1, Schritt 9; erweitert um Boss-Sammlung, Phänotyp und Adds): Werte, Phasen,
 * Fähigkeiten, Brut, Heilung, Phänotyp (sechs Plätze), Adds, Planeten-Zuordnung und Anzahl als Daten, die der GM im Bosseditor
 * (src/ui/gmboss.ts) bearbeitet. Reine Daten und Logik – kein DOM, kein three. Die Sim (src/game/sim.ts) spielt sie.
 *
 * ## Das Modell (ein `BossSet`, als Ganzes gespeichert; die Sammlung ist eine Liste davon)
 * - Grundwerte: `name`, `text` (Zeile im Auftritts-Banner), `leben` (Lebenspunkte bei Stärke 1), `schaden` (sein einfacher Hieb aus der Nähe),
 *   `tempo` (Laufen m/s), `groesse` (Radius in m, das Bild folgt), `erfahrung` (was er beim Sieg gibt).
 * - `phasen` (2–5, feste Reihenfolge). Phase 1 beginnt beim Auftritt; jede weitere hat einen `ausloeser`:
 *   - `leben`: sein Leben fällt auf `wert` % oder darunter;
 *   - `zeit`: `wert` s nach Beginn der vorigen Phase;
 *   - `brut`: alle Brut ist tot (und die vorige Phase hat mindestens einmal Brut ausgestoßen – oder hat keine), frühestens `wert` s nach
 *     Beginn der vorigen Phase.
 *   Sicherheit: Fiele sein Leben vorher auf 0, beginnt sofort die nächste Phase (Leben bleibt bei `REST` des Maximums) – er stirbt erst in der
 *   letzten Phase, jede Phase wird also erreicht. Während der Verwandlung (`WANDEL` s) nimmt er keinen Schaden.
 *   Je Phase: `tempo` und `schaden` (Faktoren), `faehigkeiten` (aus `FAEHIGKEIT_IDS`, jede höchstens einmal, in Vorrang-Reihenfolge, je mit
 *   `schaden`, `pause` (Abklingzeit s) und `wert` – was `wert` heißt, steht in `FAEHIGKEITEN`), `brut` (an, Art aus den Gegnerarten, Stufe,
 *   `anzahl` je Ausstoß, `abstand` s, höchstens `max` gleichzeitig) und `heilung` (an, `menge` % des Lebens je Puls alle `HEIL_TAKT` s,
 *   `bedingung`: immer | unter `wert` % Leben | je lebender Brut).
 * - `mods`: Phänotyp – dieselben sechs Plätze wie bei den Aliens (src/game/aliens.ts: Kopf, Körper, Hand, Rücken, Füße, Spezial), je Platz
 *   höchstens eine Veränderung (`ModId`). Sie ist in der 3D-Vorschau am Boss zu sehen und wirkt im Kampf (Leben, Schaden, Tempo, Abwehr,
 *   Status, Regeneration, Wut, Teilen, Explosion, Hilfe). Leer = der schlichte Boss.
 * - `adds`: Begleiter, die mit ihm am Auftritt erscheinen: `an`, `sp` (Art), `level` (1–3), `anzahl` (1–6). Sie zerfallen mit ihm.
 * - `planeten[id]`: `an` (Boss auf diesem Planeten), `staerke` (Faktor auf Leben und Schaden) und `anzahl` (1–3: so viele Ausgaben dieses
 *   Bosses erscheinen dort nacheinander). Mehrere verschiedene Bosse dürfen auf demselben Planeten stehen; sie kommen in der Reihenfolge
 *   der Sammlung. Werk: eine Brutmutter Krustula, überall an, Stärke wie gehabt, Anzahl 1.
 *
 * ## API
 * - `FACTORY_BOSS` (eingefroren) / `factoryBoss()` (Kopie); `blankPhase(n)`, `blankFaehigkeit(id)`.
 * - `sanitizeBoss(raw)` – JEDE Eingabe (kaputt, alt, fremd, JSON-Text) → ein gültiges Set; wirft nie.
 * - Einzel-Boss (Kompatibilität): `loadBoss(storage?)`, `currentBoss()`, `saveBoss(set)`, `updateBoss(fn)`, `resetBoss()`, `onBoss(fn)`,
 *   `isFactoryBoss(set?)`, `exportBoss()` / `importBoss(text)`.
 * - Sammlung: `FACTORY_BOSSE`, `factoryBosse()`, `sanitizeBosse(raw)`, `loadBosse(storage?)`, `currentBosse()`, `saveBosse(list)`,
 *   `updateBosse(fn)`, `resetBosse()`, `onBosse(fn)`, `isFactoryBosse()`, `exportBosse()` / `importBosse(text)`, `bosseFuerPlanet(planetId)`.
 * - `bossFor(set, planetId)` → `{ on, staerke, anzahl }` für einen Planeten (unbekannte Planeten wie Moosmond).
 *
 * Speicher: localStorage `ab.bosse.v1` (`{ v: 1, bosse: [...] }`) für die Sammlung; `ab.boss.v1` (ein Boss) bleibt als alter Speicher lesbar
 * und wird beim Speichern einer Sammlung mitgeschrieben (erster Boss). Nichts gespeichert, solange die Sammlung dem Werk gleicht. */
import { BASE_SPECIES, type Species } from './data.ts';
import { PLANET_IDS, DEFAULT_PLANET } from './planetprofile.ts';
import { MODS, SLOT_IDS, type ModId, type SlotId } from './aliens.ts';
import { ERW_PLANET_IDS, NEUE_BOSSE } from './erweiterungDaten.ts';

// ---------------------------------------------------------------- Typen
export type FaehigkeitId = 'stampf' | 'salve' | 'ansturm' | 'wirbel' | 'schild';
export type AusloeserArt = 'leben' | 'zeit' | 'brut';
export type HeilBedingung = 'immer' | 'unter' | 'brut';
export type Lvl = number;

export interface Faehigkeit { id: FaehigkeitId; schaden: number; pause: number; wert: number }
export interface Brut { an: boolean; sp: Species; level: Lvl; anzahl: number; abstand: number; max: number }
export interface Heilung { an: boolean; menge: number; bedingung: HeilBedingung; wert: number }
export interface Phase {
  name: string;
  /** für Phase 1 ohne Bedeutung (sie beginnt beim Auftritt) */
  ausloeser: { art: AusloeserArt; wert: number };
  tempo: number; schaden: number;
  faehigkeiten: Faehigkeit[];
  brut: Brut;
  heilung: Heilung;
}
export interface BossPlanet { an: boolean; staerke: number; anzahl: number }
/** Begleiter, die mit dem Boss am Auftritt erscheinen */
export interface BossAdds { an: boolean; sp: Species; level: Lvl; anzahl: number }
export interface BossSet {
  version: 1;
  name: string; text: string;
  leben: number; schaden: number; tempo: number; groesse: number; erfahrung: number;
  phasen: Phase[];
  planeten: Record<string, BossPlanet>;
  /** Phänotyp: je Platz höchstens eine Veränderung, in Platz-Reihenfolge */
  mods: ModId[];
  adds: BossAdds;
}

// ---------------------------------------------------------------- Grenzen und Texte
export const BOSS_LIMITS = {
  leben: [50, 20000], schaden: [0, 120], tempo: [0.3, 4], groesse: [0.8, 2.4], erfahrung: [0, 1000],
  phasen: [2, 5], phaseTempo: [0.4, 3], phaseSchaden: [0.25, 4],
  leben_pct: [1, 99], zeit: [2, 600], brut_s: [0, 300],
  anzahl: [1, 8], abstand: [2, 120], max: [1, 16], menge: [0.1, 20], unter: [1, 99], staerke: [0.25, 4],
  /** Ausgaben desselben Bosses nacheinander auf einem Planeten */
  ausgaben: [1, 3],
  /** Adds (Begleiter am Auftritt) */
  addsAnzahl: [1, 6],
  /** Bosse in der Sammlung (Gespräch 2: Werk hat 11 – Krustula + ein eigener Boss je neuem Planeten) */
  bosse: [1, 32],
  name: 32, text: 120,
} as const;

/** Verwandlung beim Phasenwechsel (s, er nimmt keinen Schaden); Rest-Leben (Anteil), wenn ein tödlicher Treffer die nächste Phase erzwingt;
 * Heilpuls alle `HEIL_TAKT` s; der Schild hält `SCHILD_DAUER` s; der Auftritt dauert `AUFTRITT` s (Banner, Beben), dann bricht er hervor.
 * Sicherheit gegen einen Kampf ohne Ende (z. B. starke Heilung + Schild): nach `MUEDE` s auf dem Feld ist er erschöpft – keine Heilung, kein Schild,
 * keine neue Brut mehr. Der Sieg kommt `NACHHALL` s nach seinem Tod (die Todesanimation, ein letztes Level-up davor) */
export const BOSS_TIMES = { WANDEL: 1.8, REST: 0.12, HEIL_TAKT: 2, SCHILD_DAUER: 3.5, AUFTRITT: 3.2, MUEDE: 180, NACHHALL: 1.6 } as const;

export interface FaehigkeitDef {
  name: string; text: string;
  /** null: diese Fähigkeit macht keinen Schaden (der Schild) */
  schaden: readonly [number, number, number] | null;
  pause: readonly [number, number, number];
  wert: { name: string; einheit: string; min: number; max: number; step: number; def: number };
}
/** die feste Liste: nur was die Sim wirklich spielt. [min, max, Werk] */
export const FAEHIGKEITEN: Record<FaehigkeitId, FaehigkeitDef> = {
  stampf: { name: 'Stampfwelle', text: 'Hebt sich, kracht nieder: ein Ring um ihn trifft und stößt weg', schaden: [1, 120, 14], pause: [2, 60, 6], wert: { name: 'Radius', einheit: 'm', min: 1.5, max: 7, step: 0.1, def: 3.4 } },
  salve: { name: 'Spuck-Salve', text: 'Spuckt Glutklumpen im Fächer auf den Blob', schaden: [1, 60, 6], pause: [2, 60, 5], wert: { name: 'Schüsse', einheit: '', min: 1, max: 12, step: 1, def: 5 } },
  ansturm: { name: 'Ansturm', text: 'Senkt den Kopf, zielt (Linie am Boden) und rennt geradeaus durch', schaden: [1, 120, 16], pause: [3, 60, 7], wert: { name: 'Weite', einheit: 'm', min: 3, max: 14, step: 0.5, def: 8 } },
  wirbel: { name: 'Wirbel', text: 'Dreht sich mit ausgestreckten Hämmern und trifft alles nah um ihn', schaden: [1, 60, 5], pause: [3, 60, 9], wert: { name: 'Dauer', einheit: 's', min: 1, max: 6, step: 0.5, def: 2.5 } },
  schild: { name: 'Schild', text: 'Zieht den Panzer zu: hält einen Teil jedes Treffers ab', schaden: null, pause: [4, 60, 12], wert: { name: 'Abwehr', einheit: '%', min: 10, max: 95, step: 5, def: 70 } },
};
export const FAEHIGKEIT_IDS = Object.keys(FAEHIGKEITEN) as FaehigkeitId[];
export const AUSLOESER_NAMES: Record<AusloeserArt, string> = { leben: 'Leben unter', zeit: 'Nach Zeit', brut: 'Alle Brut tot' };
export const HEIL_NAMES: Record<HeilBedingung, string> = { immer: 'Immer', unter: 'Unter Leben', brut: 'Je lebender Brut' };
const AUSLOESER: readonly AusloeserArt[] = ['leben', 'zeit', 'brut'];
const HEIL: readonly HeilBedingung[] = ['immer', 'unter', 'brut'];
export const SPECIES_IDS = Object.keys(BASE_SPECIES) as Species[];

// ---------------------------------------------------------------- Werk
const f = (id: FaehigkeitId, schaden: number, pause: number, wert: number): Faehigkeit => ({ id, schaden, pause, wert });
const FACTORY_SET: BossSet = {
  version: 1,
  name: 'Krustula',
  text: 'Die Brutmutter erwacht – ihr Panzer bebt',
  leben: 1000, schaden: 13, tempo: 1.3, groesse: 1.45, erfahrung: 150,
  phasen: [
    {
      name: 'Panzer', ausloeser: { art: 'leben', wert: 99 }, tempo: 1, schaden: 1,
      faehigkeiten: [f('stampf', 14, 6.5, 3.2), f('salve', 6, 5.5, 4)],
      brut: { an: true, sp: 'zwick', level: 1, anzahl: 2, abstand: 14, max: 4 },
      heilung: { an: false, menge: 1, bedingung: 'immer', wert: 50 },
    },
    {
      name: 'Aufgebrochen', ausloeser: { art: 'leben', wert: 65 }, tempo: 1.15, schaden: 1.15,
      faehigkeiten: [f('ansturm', 18, 7, 8), f('stampf', 15, 6, 3.6), f('salve', 6, 5, 6)],
      brut: { an: true, sp: 'falter', level: 2, anzahl: 3, abstand: 13, max: 6 },
      heilung: { an: true, menge: 0.5, bedingung: 'brut', wert: 50 },
    },
    {
      name: 'Glutkern', ausloeser: { art: 'leben', wert: 30 }, tempo: 1.3, schaden: 1.3,
      faehigkeiten: [f('schild', 0, 13, 60), f('wirbel', 6, 9, 2.5), f('ansturm', 19, 6.5, 9), f('stampf', 16, 5.5, 4)],
      brut: { an: true, sp: 'heiler', level: 2, anzahl: 2, abstand: 16, max: 3 },
      heilung: { an: true, menge: 1.2, bedingung: 'unter', wert: 15 },
    },
  ],
  planeten: {
    moosmond: { an: true, staerke: 1, anzahl: 1 },
    zuckerfrost: { an: true, staerke: 1.11, anzahl: 1 },
    glutklumpen: { an: true, staerke: 1.12, anzahl: 1 },
    kristallgarten: { an: true, staerke: 1.13, anzahl: 1 },
    sturmriese: { an: true, staerke: 1.14, anzahl: 1 },
    ewigschein: { an: true, staerke: 1.15, anzahl: 1 },
    eisvii: { an: true, staerke: 1.16, anzahl: 1 },
    quasarnarbe: { an: true, staerke: 1.17, anzahl: 1 },
    pulsartakt: { an: true, staerke: 1.18, anzahl: 1 },
    eisenregen: { an: true, staerke: 1.19, anzahl: 1 },
    glaswind: { an: true, staerke: 1.2, anzahl: 1 },
    methanmond: { an: true, staerke: 1.21, anzahl: 1 },
    diamantschauer: { an: true, staerke: 1.22, anzahl: 1 },
    eisfontaenen: { an: true, staerke: 1.23, anzahl: 1 },
    sturmzonen: { an: true, staerke: 1.24, anzahl: 1 },
  },
  mods: [],
  adds: { an: false, sp: 'zwick', level: 1, anzahl: 2 },
};
for (const id of PLANET_IDS) FACTORY_SET.planeten[id] ??= { an: true, staerke: 1, anzahl: 1 };
// Gespräch 2: die zehn neuen Planeten haben je einen eigenen Boss; Krustula bewacht nur noch die fünf alten Planeten
for (const id of ERW_PLANET_IDS) FACTORY_SET.planeten[id] = { an: false, staerke: 1, anzahl: 1 };
/** die eigenen Bosse der neuen Planeten (volle Planetenliste: nur der eigene Planet ist an) */
const ERW_BOSSE: BossSet[] = NEUE_BOSSE.map((raw) => {
  const b = { ...(raw as object), planeten: {} } as BossSet;
  const own = (Object.keys((raw as { planeten?: Record<string, unknown> }).planeten ?? {})[0]) ?? 'moosmond';
  b.planeten = Object.fromEntries(PLANET_IDS.map((id) => [id, id === own ? { an: true, staerke: 1, anzahl: 1 } : { an: false, staerke: 1, anzahl: 1 }]));
  return b;
});

const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object') { for (const v of Object.values(o)) deepFreeze(v); Object.freeze(o); } return o; };
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
export const FACTORY_BOSS: Readonly<BossSet> = deepFreeze(copy(FACTORY_SET));
/** die Werk-Sammlung: eine Brutmutter Krustula */
export const FACTORY_BOSSE: readonly BossSet[] = deepFreeze([copy(FACTORY_SET), ...ERW_BOSSE.map((b) => copy(b))]);
export const factoryBoss = (): BossSet => copy(FACTORY_SET);
export const factoryBosse = (): BossSet[] => [factoryBoss(), ...ERW_BOSSE.map((b) => copy(b))];

export const blankFaehigkeit = (id: FaehigkeitId): Faehigkeit => {
  const d = FAEHIGKEITEN[id];
  return { id, schaden: d.schaden ? d.schaden[2] : 0, pause: d.pause[2], wert: d.wert.def };
};
export const blankPhase = (n = 2): Phase => ({
  name: `Phase ${n}`, ausloeser: { art: 'leben', wert: Math.max(5, 100 - n * 25) }, tempo: 1, schaden: 1,
  faehigkeiten: [blankFaehigkeit('stampf')],
  brut: { an: false, sp: 'zwick', level: 1, anzahl: 2, abstand: 15, max: 4 },
  heilung: { an: false, menge: 1, bedingung: 'immer', wert: 50 },
});

// ---------------------------------------------------------------- Bereinigen
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, def: number, int = false): number => {
  let n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) n = def;
  n = Math.min(hi, Math.max(lo, n));
  return int ? Math.round(n) : Math.round(n * 1000) / 1000;
};
const text = (v: unknown, max: number, def: string, empty = false): string => {
  if (typeof v !== 'string') return def;
  const s = v.replace(/[\u0000-\u001f\u007f<>&"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  return s || (empty ? '' : def);
};
const pick = <T extends string>(v: unknown, list: readonly T[], def: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : def);
const isSpecies = (v: unknown): v is Species => typeof v === 'string' && Object.hasOwn(BASE_SPECIES, v);
/** Phänotyp bereinigen: bekannte Veränderungen, je Platz höchstens eine (die erste in der Eingabe gewinnt), in Platz-Reihenfolge */
export function cleanBossMods(v: unknown): ModId[] {
  if (!Array.isArray(v)) return [];
  const by = new Map<SlotId, ModId>();
  for (const id of v) {
    if (typeof id !== 'string') continue;
    const m = MODS.find((x) => x.id === id);
    if (m && !by.has(m.slot)) by.set(m.slot, m.id);
  }
  return SLOT_IDS.map((s) => by.get(s)).filter((x): x is ModId => !!x);
}
const cleanAdds = (raw: unknown, def: BossAdds): BossAdds => {
  if (!obj(raw)) return { ...def };
  return {
    an: typeof raw.an === 'boolean' ? raw.an : def.an,
    sp: isSpecies(raw.sp) ? raw.sp : def.sp,
    level: num(raw.level, 1, 3, def.level, true) as Lvl,
    anzahl: num(raw.anzahl, BOSS_LIMITS.addsAnzahl[0], BOSS_LIMITS.addsAnzahl[1], def.anzahl, true),
  };
};

function cleanFaehigkeit(raw: unknown): Faehigkeit | null {
  if (!obj(raw) || typeof raw.id !== 'string' || !Object.hasOwn(FAEHIGKEITEN, raw.id)) return null;
  const id = raw.id as FaehigkeitId, d = FAEHIGKEITEN[id];
  const w = d.wert;
  let wert = num(raw.wert, w.min, w.max, w.def);
  if (w.step >= 1) wert = Math.round(wert);
  return { id, schaden: d.schaden ? num(raw.schaden, d.schaden[0], d.schaden[1], d.schaden[2]) : 0, pause: num(raw.pause, d.pause[0], d.pause[1], d.pause[2]), wert };
}

function cleanPhase(raw: unknown, i: number, fac: Phase | undefined): Phase {
  const def = fac ?? blankPhase(i + 1);
  const r: Raw = obj(raw) ? raw : {};
  const a: Raw = obj(r.ausloeser) ? r.ausloeser : {};
  const art = pick(a.art, AUSLOESER, def.ausloeser.art);
  const lim = art === 'leben' ? BOSS_LIMITS.leben_pct : art === 'zeit' ? BOSS_LIMITS.zeit : BOSS_LIMITS.brut_s;
  const wertDef = art === def.ausloeser.art ? def.ausloeser.wert : art === 'leben' ? 50 : art === 'zeit' ? 30 : 0;
  const seen = new Set<FaehigkeitId>();
  const list = Array.isArray(r.faehigkeiten) ? r.faehigkeiten : def.faehigkeiten;
  const faehigkeiten: Faehigkeit[] = [];
  for (const q of list.slice(0, 20)) {
    const c = cleanFaehigkeit(q);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id); faehigkeiten.push(c);
  }
  const b: Raw = obj(r.brut) ? r.brut : {};
  const h: Raw = obj(r.heilung) ? r.heilung : {};
  return {
    name: text(r.name, BOSS_LIMITS.name, def.name),
    ausloeser: { art, wert: num(a.wert, lim[0], lim[1], Math.min(lim[1], Math.max(lim[0], wertDef))) },
    tempo: num(r.tempo, BOSS_LIMITS.phaseTempo[0], BOSS_LIMITS.phaseTempo[1], def.tempo),
    schaden: num(r.schaden, BOSS_LIMITS.phaseSchaden[0], BOSS_LIMITS.phaseSchaden[1], def.schaden),
    faehigkeiten,
    brut: {
      an: typeof b.an === 'boolean' ? b.an : def.brut.an,
      sp: isSpecies(b.sp) ? b.sp : def.brut.sp,
      level: num(b.level, 1, 3, def.brut.level, true) as Lvl,
      anzahl: num(b.anzahl, BOSS_LIMITS.anzahl[0], BOSS_LIMITS.anzahl[1], def.brut.anzahl, true),
      abstand: num(b.abstand, BOSS_LIMITS.abstand[0], BOSS_LIMITS.abstand[1], def.brut.abstand),
      max: num(b.max, BOSS_LIMITS.max[0], BOSS_LIMITS.max[1], def.brut.max, true),
    },
    heilung: {
      an: typeof h.an === 'boolean' ? h.an : def.heilung.an,
      menge: num(h.menge, BOSS_LIMITS.menge[0], BOSS_LIMITS.menge[1], def.heilung.menge),
      bedingung: pick(h.bedingung, HEIL, def.heilung.bedingung),
      wert: num(h.wert, BOSS_LIMITS.unter[0], BOSS_LIMITS.unter[1], def.heilung.wert),
    },
  };
}

/** DAS Sicherheitsnetz: alles → ein gültiges Set. Zahlen in ihren Grenzen, 2–5 Phasen (fehlende nach dem Werk oder leer ergänzt), jede
 * Fähigkeit höchstens einmal je Phase, unbekannte Arten/Fähigkeiten/Veränderungen fallen weg, jeder Planet der Lobby hat einen Eintrag.
 * Wirft nie. */
export function sanitizeBoss(raw: unknown): BossSet {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return factoryBoss(); } }
    if (!obj(data)) return factoryBoss();
    const F = FACTORY_BOSS, L = BOSS_LIMITS;
    const rawPh = Array.isArray(data.phasen) ? data.phasen.slice(0, L.phasen[1]) : F.phasen;
    const phasen = rawPh.map((p, i) => cleanPhase(p, i, Array.isArray(data.phasen) ? undefined : F.phasen[i]));
    while (phasen.length < L.phasen[0]) phasen.push(cleanPhase(F.phasen[phasen.length] ?? blankPhase(phasen.length + 1), phasen.length, undefined));
    const pr: Raw = obj(data.planeten) ? data.planeten : {};
    const planeten: Record<string, BossPlanet> = {};
    for (const id of PLANET_IDS) {
      const p: Raw = obj(pr[id]) ? (pr[id] as Raw) : {};
      const fp = F.planeten[id] ?? { an: true, staerke: 1, anzahl: 1 };
      planeten[id] = {
        an: typeof p.an === 'boolean' ? p.an : fp.an,
        staerke: num(p.staerke, L.staerke[0], L.staerke[1], fp.staerke),
        anzahl: num(p.anzahl, L.ausgaben[0], L.ausgaben[1], fp.anzahl ?? 1, true),
      };
    }
    return {
      version: 1,
      name: text(data.name, L.name, F.name),
      text: text(data.text, L.text, F.text, true),
      leben: num(data.leben, L.leben[0], L.leben[1], F.leben, true),
      schaden: num(data.schaden, L.schaden[0], L.schaden[1], F.schaden),
      tempo: num(data.tempo, L.tempo[0], L.tempo[1], F.tempo),
      groesse: num(data.groesse, L.groesse[0], L.groesse[1], F.groesse),
      erfahrung: num(data.erfahrung, L.erfahrung[0], L.erfahrung[1], F.erfahrung, true),
      phasen,
      planeten,
      mods: cleanBossMods(data.mods),
      adds: cleanAdds(data.adds, F.adds),
    };
  } catch {
    return factoryBoss();
  }
}

/** die Sammlung aus beliebigem Text/Objekt: Liste, `{ bosse: [...] }` oder ein einzelner Boss; immer 1–8 gültige Sets */
export function sanitizeBosse(raw: unknown): BossSet[] {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return factoryBosse(); } }
    let list: unknown[] | null = null;
    if (Array.isArray(data)) list = data;
    else if (obj(data) && Array.isArray(data.bosse)) list = data.bosse;
    else if (obj(data) && ('phasen' in data || 'name' in data || 'planeten' in data || 'leben' in data)) return [sanitizeBoss(data)];
    if (!list) return factoryBosse();
    const out = list.slice(0, BOSS_LIMITS.bosse[1]).map((x) => sanitizeBoss(x));
    return out.length ? out : factoryBosse();
  } catch {
    return factoryBosse();
  }
}

/** der Boss auf einem Planeten: an/aus, Stärke und Anzahl (unbekannte Planeten wie Moosmond) */
export function bossFor(set: BossSet, planetId: string): BossPlanet {
  const p = set.planeten[planetId] ?? set.planeten[DEFAULT_PLANET] ?? { an: true, staerke: 1, anzahl: 1 };
  return { an: !!p.an, staerke: p.staerke, anzahl: Math.max(1, Math.round(p.anzahl ?? 1)) };
}

// ---------------------------------------------------------------- Speicher
export const BOSS_KEY = 'ab.boss.v1';
export const BOSSE_KEY = 'ab.bosse.v1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let bosses: BossSet[] = factoryBosse();
const listeners = new Set<() => void>();
const FACTORY_TEXT = JSON.stringify(sanitizeBoss(FACTORY_SET));
const FACTORY_ROSTER_TEXT = JSON.stringify(sanitizeBosse(factoryBosse()));
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export const isFactoryBoss = (set: BossSet = bosses[0]): boolean => JSON.stringify(sanitizeBoss(set)) === FACTORY_TEXT;
export const isFactoryBosse = (): boolean => JSON.stringify(sanitizeBosse(bosses)) === FACTORY_ROSTER_TEXT;

function notify() {
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer darf das Speichern nicht brechen */ } });
}
function persist() {
  const fac = isFactoryBosse();
  try {
    if (fac) {
      store?.removeItem(BOSSE_KEY);
      store?.removeItem(BOSS_KEY);
    } else {
      store?.setItem(BOSSE_KEY, JSON.stringify({ v: 1, bosse: bosses }));
      store?.setItem(BOSS_KEY, JSON.stringify(bosses[0]));
    }
  } catch { /* Speicher voll oder gesperrt: die Sammlung gilt bis die Seite schließt */ }
  notify();
}

/** die Sammlung laden: neue Sammlung, sonst alten Einzel-Boss übernehmen, sonst Werk; einmal beim Start */
export function loadBosse(storage: Store | null = defaultStore()): BossSet[] {
  store = storage;
  let rawR: string | null = null, rawS: string | null = null;
  try { rawR = store?.getItem(BOSSE_KEY) ?? null; rawS = store?.getItem(BOSS_KEY) ?? null; } catch { rawR = rawS = null; }
  if (rawR) bosses = sanitizeBosse(rawR);
  else if (rawS) bosses = [sanitizeBoss(rawS)];
  else bosses = factoryBosse();
  return bosses;
}
/** alter Name: lädt die Sammlung und gibt den ersten Boss zurück */
export const loadBoss = (storage: Store | null = defaultStore()): BossSet => loadBosse(storage)[0];
/** die Sammlung, die jetzt gilt (nicht direkt ändern: `updateBosse`/`saveBosse`) */
export const currentBosse = (): readonly BossSet[] => bosses;
/** der erste Boss (Kompatibilität Einzel-Boss-API) */
export const currentBoss = (): BossSet => bosses[0];
export function saveBosse(list: unknown): BossSet[] { bosses = sanitizeBosse(list); persist(); return bosses; }
/** die Sammlung in `fn` ändern (Kopie), dann bereinigen und speichern */
export function updateBosse(fn: (draft: BossSet[]) => unknown): BossSet[] {
  const draft = copy(bosses);
  let next: unknown = draft;
  try { const r = fn(draft); if (r !== undefined) next = r; } catch { return bosses; }
  return saveBosse(Array.isArray(next) ? next : draft);
}
export function resetBosse(): BossSet[] { bosses = factoryBosse(); persist(); return bosses; }
export function onBosse(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export const exportBosse = (): string => JSON.stringify({ v: 1, bosse: bosses }, null, 2);
export const importBosse = (raw: string): BossSet[] => saveBosse(sanitizeBosse(raw));

/** Einzel-Boss-API (bestehende Aufrufer/Prüfungen): ändert den ersten Boss der Sammlung */
export function saveBoss(set: unknown): BossSet { bosses = [sanitizeBoss(set)]; persist(); return bosses[0]; }
export function updateBoss(fn: (draft: BossSet) => BossSet | void): BossSet {
  const draft = copy(bosses);
  const first = draft[0] ?? factoryBoss();
  draft[0] = first;
  let next: unknown = draft;
  try { const r = fn(first); if (r !== undefined) draft[0] = r; } catch { return bosses[0]; }
  return saveBosse(next)[0];
}
export function resetBoss(): BossSet { bosses = factoryBosse(); persist(); return bosses[0]; }
export function onBoss(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export const exportBoss = (): string => JSON.stringify(bosses[0], null, 2);
export const importBoss = (raw: string): BossSet => saveBoss(sanitizeBoss(raw));

/** die Bosse, die auf einem Planeten kommen: alle mit `an` dort, in Sammlungs-Reihenfolge; `anzahl` = Ausgaben nacheinander */
export function bosseFuerPlanet(planetId: string, list: readonly BossSet[] = bosses): { set: BossSet; staerke: number; anzahl: number }[] {
  const out: { set: BossSet; staerke: number; anzahl: number }[] = [];
  for (const raw of list) {
    const set = sanitizeBoss(raw);
    const p = bossFor(set, planetId);
    if (p.an) out.push({ set, staerke: p.staerke, anzahl: p.anzahl });
  }
  return out;
}
