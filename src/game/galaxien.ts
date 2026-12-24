/** Overnight 01 (Lowkey): Galaxien, Planetensterne, Schwierigkeitsgrade und Meilensteine – Daten und Logik ohne DOM/three.
 *
 * Drei aktive Galaxien ordnen die vorhandenen 15 Planeten über stabile IDs ein:
 *   Genesis  (Moosmond, Zuckerfrost, Glutklumpen, Kristallgarten, Sturmriese)
 *   Extremis (Ewigschein, Eis-VII-Mond, Eisenregen, Glaswind, Methanmond)
 *   Pulsaris (Quasarnarbe, Pulsartakt, Diamantschauer, Eisfontänen, Sturmzonen)
 * Später folgen drei inaktive Vorlagen mit 65 / 100 / 145 Sternen; sie sind im GM ein- und bearbeitbar.
 *
 * Sterne: je Planet drei Schwierigkeitsgrade (Leicht / Mittel / Schwer) mit je drei unabhängigen Zielen
 * (Sieg, Zeit, Zusatz) → höchstens 9 Sterne je Planet, 45 je Galaxie, 135 insgesamt. Der Fortschritt liegt
 * dauerhaft im bestehenden Freischalt-Satz (`planetenSterne`, `galaxienOffen`, `galaxienMeilensteine`) und
 * wird zusammen mit dem Shop-Guthaben (`punkte`) in EINEM Schreibvorgang gespeichert. Das Guthaben bleibt
 * das bestehende Shopkonto; Einkäufe reduzieren nur `punkte`, Sterne erhöhen nur `punkte` einmal je Ziel.
 *
 * Versuch: ein laufender vollständiger Planetversuch wird getrennt gespeichert (`ab.planetenversuch.v1`):
 * Planet, Grad, Pflichtstationen (ohne reine NPC-Stationen), erledigte Stationen, aktive Kampfzeit und
 * Zielzähler. Nur ein aktiver Versuch mit allen Pflichtstationen kann Sterne vergeben – ein isoliert
 * gefarmter Boss gibt keine. Pausen, Shops, Dialoge und Kamerafahrten werden nie mitgezählt: die Sim
 * liefert die Kampfzeit; 2× Spielgeschwindigkeit ändert nur die Bildrate, nicht die Sim-Zeit.
 *
 * GM: `ab.galaxien.v1` speichert die bearbeitbare Einordnung (Name, Reihenfolge, aktiv, Schwelle,
 * beitragende Galaxien, Planeten, Meilensteine). Alte Stände ohne diesen Schlüssel bekommen die
 * Standardordnung; erneutes Laden erzeugt keine Duplikate. */
import { aendereFreischalt, freischalt, sterneKonto, type FreischaltSet } from './freischalt.ts';
import { ALLE_PLANET_IDS, planetAbgeschlossen, planetenListe, stationKonfigById, stationenVon } from './stationen.ts';

export type PlanetGrad = 'leicht' | 'mittel' | 'schwer';
export type ZielId = 'sieg' | 'zeit' | 'zusatz';
export type GalaxieId = string;

export const GRAD_IDS: readonly PlanetGrad[] = ['leicht', 'mittel', 'schwer'];
export const ZIEL_IDS: readonly ZielId[] = ['sieg', 'zeit', 'zusatz'];
export const GRAD_INFO: Readonly<Record<PlanetGrad, { name: string; text: string; kurz: string; farbe: string }>> = {
  leicht: { name: 'Leicht', kurz: 'Leicht', text: 'Der Einstieg: die Pflichtstationen sind gut machbar, die Zeit ist großzügig.', farbe: '#7affd8' },
  mittel: { name: 'Mittel', kurz: 'Mittel', text: 'Mehr Gegenwehr und ein engeres Zeitziel für geübte Blobs.', farbe: '#ffd35a' },
  schwer: { name: 'Schwer', kurz: 'Schwer', text: 'Die härteste Stufe: nur für ausgebildete Blobs mit guter Route.', farbe: '#ff7a5a' },
};
export const ZIEL_INFO: Readonly<Record<ZielId, { name: string; text: string }>> = {
  sieg: { name: 'Sieg', text: 'Besiege den Planetenboss nach allen Pflichtstationen desselben Versuchs.' },
  zeit: { name: 'Zeit', text: 'Schaffe denselben Abschluss innerhalb der Zeitvorgabe (nur aktive Kampfzeit).' },
  zusatz: { name: 'Zusatz', text: 'Erfülle die zusätzliche Bedingung dieses Schwierigkeitsgrads.' },
};
export const ZEIT_PRO_KAMPF = 90;
export const ZEIT_BOSS_ZUSATZ = 60;

/** Zusätzliches Sternziel je Planet (Abschnitt 06). Die Zahlen sind editierbare Startwerte; fehlt eine Mechanik
 * (z. B. Wiederbelebung) oder ist ein Gegner nicht garantiert, steht `ersatz` als dokumentierte Ersatzbedingung bereit. */
export type ZusatzArt =
  | 'bossOhneHeilung' | 'bossRestHp' | 'bossZeit' | 'bossOhneArtefakt' | 'bossMaxMutationen'
  | 'eliteTagNacht' | 'alleKaempfeRestHp' | 'bossOhneWiederbelebungRestHp' | 'bossMaxArtefakte'
  | 'impulszyklen' | 'markierteKills' | 'ohneWiederbelebungRestHp' | 'wetterphase' | 'gesamtOhneHeilung';
export interface ZusatzZielDef { planet: string; text: string; art: ZusatzArt; wert?: number; ersatz?: string; }
export const ZUSATZ_ZIELE: Readonly<Record<string, ZusatzZielDef>> = {
  moosmond: { planet: 'moosmond', text: 'Boss ohne aktive Heilung besiegen', art: 'bossOhneHeilung' },
  zuckerfrost: { planet: 'zuckerfrost', text: 'Boss mit mindestens 50 % Restleben besiegen', art: 'bossRestHp', wert: 0.5 },
  glutklumpen: { planet: 'glutklumpen', text: 'Boss in höchstens 60 Kampfsekunden besiegen', art: 'bossZeit', wert: 60 },
  kristallgarten: { planet: 'kristallgarten', text: 'Boss ohne aktives Artefakt besiegen', art: 'bossOhneArtefakt' },
  sturmriese: { planet: 'sturmriese', text: 'Sieg mit höchstens drei ausgerüsteten Mutationen während des Bosskampfs', art: 'bossMaxMutationen', wert: 3 },
  ewigschein: { planet: 'ewigschein', text: 'Auf Tag- und Nachtseite jeweils mindestens einen Elitegegner besiegen', art: 'eliteTagNacht', wert: 1, ersatz: 'Ersatz, weil markierte Elitegegner fehlen: Boss mit mindestens 50 % Restleben besiegen' },
  eisvii: { planet: 'eisvii', text: 'Alle Pflichtkämpfe mit mindestens 25 % Restleben beenden', art: 'alleKaempfeRestHp', wert: 0.25 },
  eisenregen: { planet: 'eisenregen', text: 'Boss ohne Wiederbelebung und mit mindestens 40 % Restleben besiegen', art: 'bossOhneWiederbelebungRestHp', wert: 0.4, ersatz: 'Ersatz, weil es keine Wiederbelebung gibt: Boss mit mindestens 40 % Restleben besiegen' },
  glaswind: { planet: 'glaswind', text: 'Beide markierten Glasjäger vor dem Boss töten', art: 'markierteKills', wert: 2, ersatz: 'Ersatz, weil markierte Glasjäger fehlen: Boss mit mindestens 50 % Restleben besiegen' },
  methanmond: { planet: 'methanmond', text: 'Gesamten Planeten ohne aktive Heilung abschließen', art: 'gesamtOhneHeilung' },
  quasarnarbe: { planet: 'quasarnarbe', text: 'Boss mit höchstens zwei aktiven Artefakten besiegen', art: 'bossMaxArtefakte', wert: 2 },
  pulsartakt: { planet: 'pulsartakt', text: 'Boss innerhalb von sechs vollständigen Impulszyklen besiegen', art: 'impulszyklen', wert: 6, ersatz: 'Ersatz, weil Impulszyklen fehlen: Boss mit mindestens 50 % Restleben besiegen' },
  diamantschauer: { planet: 'diamantschauer', text: 'Drei markierte Panzerträger im Versuch besiegen', art: 'markierteKills', wert: 3, ersatz: 'Ersatz, weil markierte Panzerträger fehlen: Boss mit mindestens 50 % Restleben besiegen' },
  eisfontaenen: { planet: 'eisfontaenen', text: 'Ohne Wiederbelebung abschließen', art: 'ohneWiederbelebungRestHp', wert: 0.4, ersatz: 'Ersatz, weil es keine Wiederbelebung gibt: Boss mit mindestens 40 % Restleben besiegen' },
  sturmzonen: { planet: 'sturmzonen', text: 'Boss besiegen, bevor die vierte Wetterphase beginnt', art: 'wetterphase', wert: 3, ersatz: 'Ersatz, weil keine vier Wetterphasen im Bosskampf laufen: Boss mit mindestens 40 % Restleben besiegen' },
};
export function zusatzZielFuer(planetId: string): ZusatzZielDef {
  return ZUSATZ_ZIELE[planetId] ?? { planet: planetId, text: 'Boss mit mindestens 40 % Restleben besiegen', art: 'bossRestHp', wert: 0.4 };
}
export interface ZusatzWerte {
  heilungen?: number; bossHeilungen?: number; bossKampfzeit?: number; bossHpPct?: number; minStationHpPct?: number;
  artefakteBoss?: number; mutationenBoss?: number; eliteTag?: number; eliteNacht?: number; markierteKills?: number;
  impulszyklen?: number; bossPhase?: number;
}
/** Prüft das Planeten-Zusatzziel gegen die im Versuch gesammelten Werte (100 = volles Leben). */
export function zusatzErfuellt(planetId: string, w: ZusatzWerte): boolean {
  const z = zusatzZielFuer(planetId);
  const val = (k: keyof ZusatzWerte, def = 0) => (typeof w[k] === 'number' && Number.isFinite(w[k]) ? w[k]! : def);
  switch (z.art) {
    case 'bossOhneHeilung': return val('bossHeilungen') <= 0;
    case 'gesamtOhneHeilung': return val('heilungen') <= 0;
    case 'bossRestHp': return val('bossHpPct', 100) >= (z.wert ?? 0.5) * 100;
    case 'bossOhneWiederbelebungRestHp':
    case 'ohneWiederbelebungRestHp': return val('bossHpPct', 100) >= (z.wert ?? 0.4) * 100;
    case 'bossZeit': return val('bossKampfzeit') <= (z.wert ?? 60) + 1e-6;
    case 'bossOhneArtefakt': return val('artefakteBoss') <= 0;
    case 'bossMaxArtefakte': return val('artefakteBoss') <= (z.wert ?? 2);
    case 'bossMaxMutationen': return val('mutationenBoss') <= (z.wert ?? 3);
    case 'alleKaempfeRestHp': { const grenze = (z.wert ?? 0.25) * 100; return val('minStationHpPct', 100) >= grenze && val('bossHpPct', 100) >= grenze; }
    case 'eliteTagNacht': return val('eliteTag') >= (z.wert ?? 1) && val('eliteNacht') >= (z.wert ?? 1);
    case 'markierteKills': return val('markierteKills') >= (z.wert ?? 2);
    case 'impulszyklen': return val('impulszyklen') <= (z.wert ?? 6);
    case 'wetterphase': return val('bossPhase') < (z.wert ?? 3);
    default: return true;
  }
}
/** Ersatzprüfung für dokumentierte Ersatzziele (nur wo die Mechanik fehlt) */
export function zusatzErsatzErfuellt(planetId: string, w: ZusatzWerte): boolean {
  const z = zusatzZielFuer(planetId);
  if (!z.ersatz) return false;
  const wert = /40 %/.test(z.ersatz) ? 0.4 : 0.5;
  return (w.bossHpPct ?? 100) >= wert * 100;
}
/** alte gradweise Regel – nur noch für Anzeigen/Tests, die keine Planet-ID haben */
export interface ZusatzRegel { text: string; zaehler: string; max: number; }
export const ZUSATZ_REGELN: Readonly<Record<PlanetGrad, ZusatzRegel>> = {
  leicht: { text: 'Kein Blob fällt aus', zaehler: 'ausfaelle', max: 0 },
  mittel: { text: 'Ohne Heilung', zaehler: 'heilungen', max: 0 },
  schwer: { text: 'Ohne Spezialfähigkeit', zaehler: 'speziale', max: 0 },
};

export type MeilensteinArt = 'artefakt' | 'startmutation' | 'sondermutation' | 'boss' | 'blob';
export interface MeilensteinDef { schwelle: number; art: MeilensteinArt; belohnung: string; }
export interface GalaxieFarben { staub: string; riss: string; bogen: string; hintergrund: string; }
export interface GalaxieDef {
  id: GalaxieId;
  nummer: number;
  name: string;
  thema: string;
  farben: GalaxieFarben;
  /** true = im Spiel sichtbar; Vorlagen sind false */
  aktiv: boolean;
  /** Sternschwelle zum Öffnen (0 = offen) */
  schwelle: number;
  /** welche Galaxien zu dieser Schwelle beitragen (Summe ihrer Sterne) */
  beitragende: GalaxieId[];
  planeten: string[];
  meilensteine: MeilensteinDef[];
}

export interface GalaxienKonfig {
  version: 1;
  galaxien: GalaxieDef[];
}
export const GALAXIEN_KEY = 'ab.galaxien.v1';

const ms = (schwelle: number, art: MeilensteinArt, belohnung: string): MeilensteinDef => ({ schwelle, art, belohnung });
const meilensteine = (a: string, b: string, c: string, d: string, e: string): MeilensteinDef[] => [
  ms(15, 'artefakt', a), ms(25, 'startmutation', b), ms(35, 'sondermutation', c), ms(40, 'boss', d), ms(45, 'blob', e),
];
export const GALAXIEN_STANDARD: readonly GalaxieDef[] = Object.freeze([
  {
    id: 'genesis', nummer: 1, name: 'Genesis', thema: 'Grüner Sporenstaub', aktiv: true, schwelle: 0, beitragende: [],
    farben: { staub: '#7dff8a', riss: '#c8ff9a', bogen: '#9dff70', hintergrund: '#071b12' },
    planeten: ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'],
    meilensteine: meilensteine('Torfkompass', 'Fächerkiemen', 'Wirbelschuppen', 'Moorkönigin', 'Farnblob'),
  },
  {
    id: 'extremis', nummer: 2, name: 'Extremis', thema: 'Eisblauer Nebel mit kupferfarbenen Rissen', aktiv: true, schwelle: 12, beitragende: ['genesis'],
    farben: { staub: '#8fdcff', riss: '#d17a4a', bogen: '#bfefff', hintergrund: '#0b1828' },
    planeten: ['ewigschein', 'eisvii', 'eisenregen', 'glaswind', 'methanmond'],
    meilensteine: meilensteine('Dämmerlinse', 'Druckblase', 'Magnetmagen', 'Rostkoloss', 'Dämmerblob'),
  },
  {
    id: 'pulsaris', nummer: 3, name: 'Pulsaris', thema: 'Violette Lichtbögen', aktiv: true, schwelle: 35, beitragende: ['genesis', 'extremis'],
    farben: { staub: '#b46cff', riss: '#e5a6ff', bogen: '#c77dff', hintergrund: '#170b2b' },
    planeten: ['quasarnarbe', 'pulsartakt', 'diamantschauer', 'eisfontaenen', 'sturmzonen'],
    meilensteine: meilensteine('Echoschale', 'Pulsorgan', 'Impulshaut', 'Echokern', 'Pulsblob'),
  },
  {
    id: 'vorlage-65', nummer: 4, name: 'Vorlage 65', thema: 'Goldener Staub (Vorlage)', aktiv: false, schwelle: 65, beitragende: ['genesis', 'extremis', 'pulsaris'],
    farben: { staub: '#ffd58a', riss: '#ffb04a', bogen: '#ffe9b0', hintergrund: '#1c1408' }, planeten: [],
    meilensteine: meilensteine('Lichtsaat', 'Sonnenkieme', 'Goldschuppe', 'Sonnenschmied', 'Aurorablob'),
  },
  {
    id: 'vorlage-100', nummer: 5, name: 'Vorlage 100', thema: 'Roter Nebel (Vorlage)', aktiv: false, schwelle: 100, beitragende: ['genesis', 'extremis', 'pulsaris'],
    farben: { staub: '#ff8a8a', riss: '#ff5a5a', bogen: '#ffb0b0', hintergrund: '#1d080c' }, planeten: [],
    meilensteine: meilensteine('Glutkern', 'Flammlunge', 'Ascheschuppe', 'Glutriese', 'Flammenblob'),
  },
  {
    id: 'vorlage-145', nummer: 6, name: 'Vorlage 145', thema: 'Schwarzer Stern (Vorlage)', aktiv: false, schwelle: 145, beitragende: ['genesis', 'extremis', 'pulsaris'],
    farben: { staub: '#9a8aff', riss: '#6a5aff', bogen: '#c8c0ff', hintergrund: '#0d0a1c' }, planeten: [],
    meilensteine: meilensteine('Leerstern', 'Nachtkieme', 'Schattenschuppe', 'Schwarzkern', 'Nachtblob'),
  },
]);

export const standardKonfig = (): GalaxienKonfig => JSON.parse(JSON.stringify({ version: 1, galaxien: GALAXIEN_STANDARD })) as GalaxienKonfig;

// ---------------------------------------------------------------- bereinigen
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const cleanText = (v: unknown, max: number, def: string): string => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s || def;
};
const cleanId = (v: unknown, max = 48): string => (typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,47}$/.test(v.trim()) ? v.trim().slice(0, max) : '');
const cleanNum = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
const cleanColor = (v: unknown, def: string): string => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);
const ARTEN: readonly MeilensteinArt[] = ['artefakt', 'startmutation', 'sondermutation', 'boss', 'blob'];
function cleanMeilensteine(raw: unknown, def: readonly MeilensteinDef[]): MeilensteinDef[] {
  if (!Array.isArray(raw)) return def.map((m) => ({ ...m }));
  const out: MeilensteinDef[] = [];
  for (const s of [15, 25, 35, 40, 45]) {
    const r = raw.find((x) => obj(x) && cleanNum(x.schwelle, 1, 999, -1) === s);
    const base = def.find((m) => m.schwelle === s) ?? { schwelle: s, art: 'artefakt' as MeilensteinArt, belohnung: `Meilenstein ${s}` };
    if (obj(r)) out.push({ schwelle: s, art: ARTEN.includes(r.art as MeilensteinArt) ? r.art as MeilensteinArt : base.art, belohnung: cleanText(r.belohnung, 40, base.belohnung) });
    else out.push({ ...base });
  }
  return out;
}
function cleanGalaxie(raw: unknown, index: number, fallback?: GalaxieDef): GalaxieDef | null {
  if (!obj(raw)) return null;
  const id = cleanId(raw.id) || fallback?.id || `galaxie-${index + 1}`;
  const nummer = cleanNum(raw.nummer, 1, 99, fallback?.nummer ?? index + 1);
  const farbenRaw = obj(raw.farben) ? raw.farben : {};
  const farben: GalaxieFarben = {
    staub: cleanColor(farbenRaw.staub, fallback?.farben.staub ?? '#7dff8a'),
    riss: cleanColor(farbenRaw.riss, fallback?.farben.riss ?? '#c8ff9a'),
    bogen: cleanColor(farbenRaw.bogen, fallback?.farben.bogen ?? '#9dff70'),
    hintergrund: cleanColor(farbenRaw.hintergrund, fallback?.farben.hintergrund ?? '#071b12'),
  };
  const planeten = Array.isArray(raw.planeten)
    ? [...new Set(raw.planeten.map((p) => (typeof p === 'string' ? p.trim().toLowerCase() : '')).filter((p) => cleanId(p) !== ''))]
    : [...(fallback?.planeten ?? [])];
  const beitragende = Array.isArray(raw.beitragende)
    ? [...new Set(raw.beitragende.map((p) => cleanId(p)).filter(Boolean).filter((p) => p !== id))]
    : [...(fallback?.beitragende ?? [])];
  const standard = GALAXIEN_STANDARD.find((g) => g.id === id) ?? fallback;
  return {
    id, nummer,
    name: cleanText(raw.name, 32, standard?.name ?? `Galaxie ${index + 1}`),
    thema: cleanText(raw.thema, 80, standard?.thema ?? 'Eigene Galaxie'),
    farben,
    aktiv: raw.aktiv !== false,
    schwelle: cleanNum(raw.schwelle, 0, 999, standard?.schwelle ?? 0),
    beitragende,
    planeten,
    meilensteine: cleanMeilensteine(raw.meilensteine, standard?.meilensteine ?? meilensteine('Artefakt', 'Startmutation', 'Sondermutation', 'Boss', 'Blob')),
  };
}
/** jede Eingabe (kaputt, alt, fremd, JSON) → eine gültige Konfiguration; wirft nie. Erneutes Laden ergänzt keine Duplikate. */
export function sanitizeGalaxien(raw: unknown): GalaxienKonfig {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return standardKonfig(); } }
    if (!obj(d) || !Array.isArray(d.galaxien)) return standardKonfig();
    const gesehen = new Set<string>();
    const galaxien: GalaxieDef[] = [];
    d.galaxien.forEach((g, i) => {
      const def = standardKonfig().galaxien.find((x) => obj(g) && x.id === (g as Raw).id);
      const c = cleanGalaxie(g, i, def);
      if (!c || gesehen.has(c.id)) return;
      gesehen.add(c.id); galaxien.push(c);
    });
    // alte kaputte/leere Stände fallen auf den Standard zurück
    if (!galaxien.length) return standardKonfig();
    // doppelte Planeten: erste Zuordnung gewinnt (keine doppelten Welten)
    const planetSeen = new Set<string>();
    for (const g of galaxien) g.planeten = g.planeten.filter((p) => { if (planetSeen.has(p)) return false; planetSeen.add(p); return true; });
    galaxien.sort((a, b) => a.nummer - b.nummer || a.id.localeCompare(b.id));
    galaxien.forEach((g, i) => { g.nummer = i + 1; });
    return { version: 1, galaxien };
  } catch { return standardKonfig(); }
}

// ---------------------------------------------------------------- Speicher (Galaxie-Konfiguration)
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let gStore: Store | null = null;
let gGeladen = false;
let gCurrent: GalaxienKonfig = standardKonfig();
let gText: string | null = null;
const gListeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const gSync = () => {
  if (!gStore) return;
  let t: string | null = null;
  try { t = gStore.getItem(GALAXIEN_KEY); } catch { return; }
  if (t !== gText) { gCurrent = t ? sanitizeGalaxien(t) : standardKonfig(); gText = t; }
};
export function ladeGalaxien(storage: Store | null = defaultStore()): GalaxienKonfig {
  gStore = storage; gGeladen = true;
  try { gText = gStore?.getItem(GALAXIEN_KEY) ?? null; } catch { gText = null; }
  gCurrent = gText ? sanitizeGalaxien(gText) : standardKonfig();
  return JSON.parse(JSON.stringify(gCurrent)) as GalaxienKonfig;
}
export function galaxienKonfig(): GalaxienKonfig { if (!gGeladen) ladeGalaxien(); else gSync(); return JSON.parse(JSON.stringify(gCurrent)) as GalaxienKonfig; }
export function galaxienListe(): GalaxieDef[] { return galaxienKonfig().galaxien; }
export const galaxienSichtbar = (): GalaxieDef[] => galaxienListe().filter((g) => g.aktiv);
export const galaxieById = (id: string): GalaxieDef | undefined => galaxienListe().find((g) => g.id === id);
export const planetGehoertZu = (planetId: string): GalaxieDef | undefined => galaxienListe().find((g) => g.planeten.includes(planetId));
/** Darf der Spieler diesen Planeten jetzt öffnen? Galaxie offen + erste Welt der Galaxie frei; weitere Welten nach der vorigen Welt.
 * Ausdrückliche GM-Freischaltungen (`freischalt().planeten`) gehen vor. Alte Sperren zwischen Galaxien gelten nicht mehr. */
export function planetInGalaxieOffen(planetId: string): boolean {
  const g = planetGehoertZu(planetId); if (!g || !g.aktiv || !galaxieOffen(g.id)) return false;
  const set = freischalt();
  const override = set.planeten[planetId];
  if (override === true) return true;
  if (override === false) return false;
  const idx = g.planeten.indexOf(planetId);
  if (idx <= 0) return true;
  return planetAbgeschlossen(g.planeten[idx - 1]);
}
/** kurzer Grund, warum ein Planet gesperrt ist (für Galaxie-Übersicht) */
export function planetSperrText(planetId: string): string {
  const g = planetGehoertZu(planetId);
  if (!g) return 'Keiner Galaxie zugeordnet';
  if (!g.aktiv) return 'Galaxie ist inaktiv';
  if (!galaxieOffen(g.id)) return galaxieSchwelleText(g.id);
  const idx = g.planeten.indexOf(planetId);
  if (idx > 0 && !planetAbgeschlossen(g.planeten[idx - 1])) {
    const prev = planetenListe().find((p) => p.id === g.planeten[idx - 1]);
    return `Schließe zuerst ${prev?.name ?? g.planeten[idx - 1]} ab`;
  }
  return '';
}
export function speichereGalaxien(raw: unknown): GalaxienKonfig {
  if (!gGeladen) ladeGalaxien();
  gCurrent = sanitizeGalaxien(raw);
  gText = JSON.stringify(gCurrent);
  try { gStore?.setItem(GALAXIEN_KEY, gText); } catch { /* Speicher voll/gesperrt: gilt bis zum Neuladen */ }
  gListeners.forEach((fn) => { try { fn(); } catch { /* Zuhörer */ } });
  return JSON.parse(JSON.stringify(gCurrent)) as GalaxienKonfig;
}
export function aendereGalaxien(fn: (draft: GalaxienKonfig) => GalaxienKonfig | void): GalaxienKonfig {
  const d = galaxienKonfig();
  try { return speichereGalaxien(fn(d) ?? d); } catch { return galaxienKonfig(); }
}
export function galaxienZurueck(): GalaxienKonfig { return speichereGalaxien(standardKonfig()); }
export function onGalaxien(fn: () => void) { gListeners.add(fn); return () => { gListeners.delete(fn); }; }

// ---------------------------------------------------------------- Sterne (dauerhaft im Freischalt-Satz)
const schluessel = (planet: string, grad: PlanetGrad) => `${planet}:${grad}`;
const leerZiele = (): Record<ZielId, boolean> => ({ sieg: false, zeit: false, zusatz: false });
export function planetZiele(planetId: string, grad: PlanetGrad, set: FreischaltSet = freischalt()): Record<ZielId, boolean> {
  const z = set.planetenSterne?.[schluessel(planetId, grad)];
  return { sieg: z?.sieg === true, zeit: z?.zeit === true, zusatz: z?.zusatz === true };
}
export function gradSterne(planetId: string, grad: PlanetGrad, set: FreischaltSet = freischalt()): number {
  const z = planetZiele(planetId, grad, set); return ZIEL_IDS.reduce((n, id) => n + (z[id] ? 1 : 0), 0);
}
export function planetSterne(planetId: string, set: FreischaltSet = freischalt()): number {
  return GRAD_IDS.reduce((n, g) => n + gradSterne(planetId, g, set), 0);
}
export function planetMaxSterne(): number { return 9; }
export const galaxieMaxSterne = (gid: string, konfig: GalaxienKonfig = galaxienKonfig()): number => {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return 0;
  const aktive = new Set(planetenListe().filter((p) => p.aktiv).map((p) => p.id));
  return g.planeten.filter((p) => aktive.has(p)).length * 9;
};
export function galaxieSterne(gid: string, set: FreischaltSet = freischalt(), konfig: GalaxienKonfig = galaxienKonfig()): number {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return 0;
  const aktive = new Set(planetenListe().filter((p) => p.aktiv).map((p) => p.id));
  return g.planeten.filter((p) => aktive.has(p)).reduce((n, p) => n + planetSterne(p, set), 0);
}
export const galaxieBeitrag = (gid: string, set: FreischaltSet = freischalt(), konfig: GalaxienKonfig = galaxienKonfig()): { id: string; name: string; sterne: number; max: number }[] => {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return [];
  return g.beitragende.map((id) => {
    const b = konfig.galaxien.find((x) => x.id === id);
    return { id, name: b?.name ?? id, sterne: b ? galaxieSterne(id, set, konfig) : 0, max: b ? galaxieMaxSterne(id, konfig) : 0 };
  });
};
export function galaxieSchwelleText(gid: string, set: FreischaltSet = freischalt(), konfig: GalaxienKonfig = galaxienKonfig()): string {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return '';
  if (g.schwelle <= 0) return 'Offen';
  const beitrag = galaxieBeitrag(gid, set, konfig);
  const summe = beitrag.reduce((n, b) => n + b.sterne, 0);
  if (summe >= g.schwelle) return 'Offen';
  const fehlt = g.schwelle - summe;
  const namen = beitrag.map((b) => b.name);
  const aus = namen.length === 0 ? 'keiner Galaxie' : namen.length === 1 ? namen[0] : `${namen.slice(0, -1).join(', ')} und ${namen[namen.length - 1]}`;
  return `Noch ${fehlt} ${fehlt === 1 ? 'Stern' : 'Sterne'} aus ${aus}`;
}
export function galaxieSchwelleErreicht(gid: string, set: FreischaltSet = freischalt(), konfig: GalaxienKonfig = galaxienKonfig()): boolean {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return false;
  if (g.schwelle <= 0) return true;
  return galaxieBeitrag(gid, set, konfig).reduce((n, b) => n + b.sterne, 0) >= g.schwelle;
}
/** einmal regulär geöffnet bleibt offen; sonst entscheidet die aktuelle Summe der beitragenden Galaxien */
export function galaxieOffen(gid: string, set: FreischaltSet = freischalt(), konfig: GalaxienKonfig = galaxienKonfig()): boolean {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g || !g.aktiv) return false;
  if (g.schwelle <= 0 || set.galaxienOffen?.[gid] === true) return true;
  return galaxieSchwelleErreicht(gid, set, konfig);
}
/** neu erfüllte Schwellen dauerhaft öffnen; gibt die neu geöffneten Galaxien zurück */
export function pruefeGalaxienFreischaltung(): GalaxieDef[] {
  const konfig = galaxienKonfig(); const set = freischalt();
  const neu = konfig.galaxien.filter((g) => g.aktiv && galaxieOffen(g.id, set, konfig) && g.schwelle > 0 && set.galaxienOffen?.[g.id] !== true);
  if (neu.length) aendereFreischalt((d) => { d.galaxienOffen = { ...(d.galaxienOffen ?? {}) }; for (const g of neu) d.galaxienOffen[g.id] = true; });
  return neu;
}

export interface SternBuchung { neueZiele: string[]; neueSterne: number; konto: number; sterne: Record<ZielId, boolean>; }
/** Ziele eines Grades buchen: jedes Ziel höchstens einmal, Sterne und Fortschritt in EINEM Schreibvorgang. */
export function bucheVersuchsergebnis(planetId: string, grad: PlanetGrad, ergebnis: { sieg?: boolean; zeit?: boolean; zusatz?: boolean }): SternBuchung {
  if (!GRAD_IDS.includes(grad) || !ergebnis.sieg) return { neueZiele: [], neueSterne: 0, konto: sterneKonto(), sterne: planetZiele(planetId, grad) };
  let neueSterne = 0; const neueZiele: string[] = [];
  aendereFreischalt((d) => {
    const key = schluessel(planetId, grad);
    const alt = { ...leerZiele(), ...(d.planetenSterne?.[key] ?? {}) };
    const neu = { ...alt, sieg: true };
    if (ergebnis.zeit) neu.zeit = true;
    if (ergebnis.zusatz) neu.zusatz = true;
    for (const z of ZIEL_IDS) if (neu[z] && !alt[z]) { neueSterne++; neueZiele.push(z); }
    if (neueSterne > 0) {
      d.planetenSterne = { ...(d.planetenSterne ?? {}), [key]: neu };
      d.punkte = Math.min(999999, Math.max(0, (d.punkte ?? 0) + neueSterne));
    }
  });
  if (neueSterne > 0) { pruefeGalaxienFreischaltung(); pruefeMeilensteine(); }
  return { neueZiele, neueSterne, konto: sterneKonto(), sterne: planetZiele(planetId, grad) };
}

// ---------------------------------------------------------------- Versuch (voller Planetendurchlauf)
export interface VersuchStand {
  planet: string; grad: PlanetGrad;
  pflicht: string[];
  erledigt: string[];
  /** aktive Kampfzeit in Sekunden (nur Sim-Zeit; Pausen/Shops/Dialoge/Kamerafahrten zählen nie) */
  kampfzeit: number;
  zielZaehler: Record<string, number>;
  zeitlimit: number;
  laeuft: boolean;
  ergebnis?: { neueSterne: number; ziele: string[]; zeit: boolean; zusatz: boolean; kampfzeit: number };
}
export interface VersuchBuch {
  version: 1;
  versuche: Record<string, VersuchStand>;
}
export const VERSUCH_KEY = 'ab.planetenversuch.v1';
const vDefaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let vStore: Store | null = null, vGeladen = false, vCurrent: VersuchBuch = { version: 1, versuche: {} };

export function pflichtStationen(planetId: string): string[] {
  return stationenVon(planetId).filter((s) => (stationKonfigById(s.id)?.typ ?? s.werk.typ) !== 'npc').map((s) => s.id);
}
export function zeitlimitFuer(planetId: string): number {
  const defs = stationenVon(planetId);
  const aktive = defs.filter((s) => (stationKonfigById(s.id)?.typ ?? s.werk.typ) !== 'npc');
  const boss = aktive.some((s) => (stationKonfigById(s.id)?.typ ?? s.werk.typ) === 'boss');
  return Math.max(0, aktive.length * ZEIT_PRO_KAMPF + (boss ? ZEIT_BOSS_ZUSATZ : 0));
}
export function versuchZiele(planetId: string, _grad?: PlanetGrad): { id: ZielId; text: string; erreicht: (v: VersuchStand) => boolean }[] {
  const z = zusatzZielFuer(planetId);
  return [
    { id: 'sieg', text: ZIEL_INFO.sieg.text, erreicht: (v) => v.erledigt.length >= v.pflicht.length && v.pflicht.length > 0 },
    { id: 'zeit', text: 'Innerhalb der Zeitvorgabe (nur Kampfzeit)', erreicht: (v) => v.kampfzeit <= v.zeitlimit },
    { id: 'zusatz', text: z.text + (z.ersatz ? ` (${z.ersatz})` : ''), erreicht: (v) => zusatzErfuellt(planetId, v.zielZaehler) || zusatzErsatzErfuellt(planetId, v.zielZaehler) },
  ];
}
export function versuchKey(planet: string, grad: PlanetGrad): string { return schluessel(planet, grad); }
export function sanitizeVersuche(raw: unknown): VersuchBuch {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return { version: 1, versuche: {} }; } }
    if (!obj(d) || !obj(d.versuche)) return { version: 1, versuche: {} };
    const versuche: Record<string, VersuchStand> = {};
    for (const [k, v] of Object.entries(d.versuche)) {
      if (!obj(v)) continue;
      const planet = cleanId(v.planet); const grad = GRAD_IDS.includes(v.grad as PlanetGrad) ? v.grad as PlanetGrad : null;
      if (!planet || !grad) continue;
      const pflicht = Array.isArray(v.pflicht) ? [...new Set(v.pflicht.filter((x): x is string => typeof x === 'string'))] : [];
      const erledigt = Array.isArray(v.erledigt) ? [...new Set(v.erledigt.filter((x): x is string => typeof x === 'string' && pflicht.includes(x)))] : [];
      // Auch Bosskampfzeit und Restleben liegen hier. Rundung würde Grenzfälle anders werten.
      const zaehler: Record<string, number> = {};
      if (obj(v.zielZaehler)) for (const [z, n] of Object.entries(v.zielZaehler)) if (typeof n === 'number' && Number.isFinite(n)) zaehler[z] = Math.max(0, n);
      const stand: VersuchStand = {
        planet, grad, pflicht, erledigt,
        kampfzeit: Math.max(0, typeof v.kampfzeit === 'number' && Number.isFinite(v.kampfzeit) ? v.kampfzeit : 0),
        zielZaehler: zaehler,
        zeitlimit: Math.max(0, typeof v.zeitlimit === 'number' && Number.isFinite(v.zeitlimit) ? Math.round(v.zeitlimit) : zeitlimitFuer(planet)),
        laeuft: v.laeuft === true,
      };
      if (obj(v.ergebnis)) stand.ergebnis = { neueSterne: Math.max(0, Math.round(Number(v.ergebnis.neueSterne) || 0)), ziele: Array.isArray(v.ergebnis.ziele) ? v.ergebnis.ziele.filter((x): x is string => typeof x === 'string') : [], zeit: v.ergebnis.zeit === true, zusatz: v.ergebnis.zusatz === true, kampfzeit: Math.max(0, Number(v.ergebnis.kampfzeit) || 0) };
      versuche[k] = stand;
    }
    return { version: 1, versuche };
  } catch { return { version: 1, versuche: {} }; }
}
export function ladeVersuche(storage: Store | null = vDefaultStore()): VersuchBuch {
  vStore = storage; vGeladen = true;
  let t: string | null = null; try { t = vStore?.getItem(VERSUCH_KEY) ?? null; } catch { t = null; }
  vCurrent = t ? sanitizeVersuche(t) : { version: 1, versuche: {} };
  return JSON.parse(JSON.stringify(vCurrent)) as VersuchBuch;
}
export function versuchBuch(): VersuchBuch {
  if (!vGeladen) ladeVersuche();
  else if (vStore) { try { const t = vStore.getItem(VERSUCH_KEY); if (t !== null && t !== JSON.stringify(vCurrent)) vCurrent = sanitizeVersuche(t); } catch { /* egal */ } }
  return JSON.parse(JSON.stringify(vCurrent)) as VersuchBuch;
}
function speichereVersuche(b: VersuchBuch): void {
  vCurrent = sanitizeVersuche(b);
  try { vStore?.setItem(VERSUCH_KEY, JSON.stringify(vCurrent)); } catch { /* Speicher voll/gesperrt */ }
}
export function versuchAktuell(planet?: string, grad?: PlanetGrad): VersuchStand | null {
  const b = versuchBuch();
  if (planet && grad) return b.versuche[versuchKey(planet, grad)] ?? null;
  return Object.values(b.versuche).find((v) => v.laeuft) ?? null;
}
export function versuchStarten(planetId: string, grad: PlanetGrad): VersuchStand {
  if (!GRAD_IDS.includes(grad)) grad = 'leicht';
  const pflicht = pflichtStationen(planetId);
  const b = versuchBuch();
  const stand: VersuchStand = { planet: planetId, grad, pflicht, erledigt: [], kampfzeit: 0, zielZaehler: {}, zeitlimit: zeitlimitFuer(planetId), laeuft: true };
  b.versuche[versuchKey(planetId, grad)] = stand;
  speichereVersuche(b);
  return JSON.parse(JSON.stringify(stand)) as VersuchStand;
}
export function versuchStationErledigt(planetId: string, grad: PlanetGrad, stationId: string): VersuchStand | null {
  const b = versuchBuch(); const key = versuchKey(planetId, grad); const v = b.versuche[key];
  if (!v || !v.laeuft || !v.pflicht.includes(stationId)) return v ?? null;
  if (!v.erledigt.includes(stationId)) v.erledigt.push(stationId);
  speichereVersuche(b); return JSON.parse(JSON.stringify(v)) as VersuchStand;
}
/** nur aktive Kampfzeit addieren (negative/ungültige Werte werden ignoriert); gibt den Stand zurück */
export function versuchZeitAdd(planetId: string, grad: PlanetGrad, sekunden: number): VersuchStand | null {
  const b = versuchBuch(); const v = b.versuche[versuchKey(planetId, grad)];
  if (!v || !v.laeuft || !(sekunden > 0) || !Number.isFinite(sekunden)) return v ?? null;
  v.kampfzeit += sekunden; speichereVersuche(b); return JSON.parse(JSON.stringify(v)) as VersuchStand;
}
export function versuchZaehlerAdd(planetId: string, grad: PlanetGrad, zaehler: string, delta = 1): VersuchStand | null {
  const b = versuchBuch(); const v = b.versuche[versuchKey(planetId, grad)];
  if (!v || !v.laeuft || !(delta > 0)) return v ?? null;
  v.zielZaehler[zaehler] = (v.zielZaehler[zaehler] ?? 0) + delta; speichereVersuche(b); return JSON.parse(JSON.stringify(v)) as VersuchStand;
}
/** vollständiger Planetversuch abgeschlossen: nur mit aktivem Versuch und allen Pflichtstationen werden Sterne gebucht. */
export function versuchAbschliessen(planetId: string, grad: PlanetGrad, daten: { kampfzeit?: number; zielZaehler?: Record<string, number>; erledigt?: string[] } = {}):
  { ok: boolean; grund: string; neueSterne: number; ziele: string[]; ergebnis: VersuchStand['ergebnis'] | null; stand: VersuchStand | null } {
  const b = versuchBuch(); const key = versuchKey(planetId, grad); const v = b.versuche[key];
  if (!v) return { ok: false, grund: 'kein-versuch', neueSterne: 0, ziele: [], ergebnis: null, stand: null };
  if (!v.laeuft) return { ok: false, grund: 'beendet', neueSterne: 0, ziele: [], ergebnis: v.ergebnis ?? null, stand: v };
  if (typeof daten.kampfzeit === 'number' && Number.isFinite(daten.kampfzeit) && daten.kampfzeit >= 0) v.kampfzeit = daten.kampfzeit;
  if (daten.zielZaehler) for (const [z, n] of Object.entries(daten.zielZaehler)) if (Number.isFinite(n) && n >= 0) v.zielZaehler[z] = n;
  if (Array.isArray(daten.erledigt)) for (const id of daten.erledigt) if (v.pflicht.includes(id) && !v.erledigt.includes(id)) v.erledigt.push(id);
  if (v.pflicht.length === 0 || v.erledigt.length < v.pflicht.length) {
    v.laeuft = false; speichereVersuche(b);
    return { ok: false, grund: 'pflicht-offen', neueSterne: 0, ziele: [], ergebnis: null, stand: JSON.parse(JSON.stringify(v)) as VersuchStand };
  }
  const zeit = v.kampfzeit <= v.zeitlimit;
  const zusatz = zusatzErfuellt(planetId, v.zielZaehler) || zusatzErsatzErfuellt(planetId, v.zielZaehler);
  const buchung = bucheVersuchsergebnis(planetId, grad, { sieg: true, zeit, zusatz });
  v.laeuft = false;
  v.ergebnis = { neueSterne: buchung.neueSterne, ziele: buchung.neueZiele, zeit, zusatz, kampfzeit: v.kampfzeit };
  speichereVersuche(b);
  return { ok: true, grund: 'sieg', neueSterne: buchung.neueSterne, ziele: buchung.neueZiele, ergebnis: v.ergebnis, stand: JSON.parse(JSON.stringify(v)) as VersuchStand };
}
/** gescheiterter Versuch: löscht keine dauerhaften Freischaltungen/Sterne */
export function versuchFehlgeschlagen(planetId: string, grad: PlanetGrad): void {
  const b = versuchBuch(); const v = b.versuche[versuchKey(planetId, grad)];
  if (!v || !v.laeuft) return;
  v.laeuft = false; speichereVersuche(b);
}
export function versuchAbbrechen(planetId: string, grad: PlanetGrad): void { versuchFehlgeschlagen(planetId, grad); }
export function versucheZurueck(): void { speichereVersuche({ version: 1, versuche: {} }); }

// ---------------------------------------------------------------- Meilensteine
export interface MeilensteinStand { galaxie: string; schwelle: number; art: MeilensteinArt; belohnung: string; erreicht: boolean; gewaehrt: boolean; }
export function meilensteineStand(gid: string, set: FreischaltSet = freischalt(), konfig: GalaxienKonfig = galaxienKonfig()): MeilensteinStand[] {
  const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return [];
  const sterne = galaxieSterne(gid, set, konfig);
  return g.meilensteine.slice().sort((a, b) => a.schwelle - b.schwelle).map((m) => ({
    galaxie: gid, schwelle: m.schwelle, art: m.art, belohnung: m.belohnung,
    erreicht: sterne >= m.schwelle, gewaehrt: set.galaxienMeilensteine?.[`${gid}:${m.schwelle}`] === true,
  }));
}
/** neue Meilensteine dauerhaft als gewährt merken (einmalig); gibt die neu gewährten zurück */
export function pruefeMeilensteine(): MeilensteinStand[] {
  const konfig = galaxienKonfig(); const set = freischalt(); const neu: MeilensteinStand[] = [];
  for (const g of konfig.galaxien) for (const m of meilensteineStand(g.id, set, konfig)) if (m.erreicht && !m.gewaehrt) neu.push(m);
  if (neu.length) aendereFreischalt((d) => {
    const f = { ...(d.galaxienMeilensteine ?? {}) };
    for (const m of neu) f[`${m.galaxie}:${m.schwelle}`] = true;
    d.galaxienMeilensteine = f;
  });
  return neu;
}
export const meilensteinGewaehrt = (gid: string, schwelle: number): boolean => freischalt().galaxienMeilensteine?.[`${gid}:${schwelle}`] === true;
/** 35-Sterne-Mutation dauerhaft als Startoption verfügbar? */
export const sonderMutationFrei = (gid: string): boolean => meilensteinGewaehrt(gid, 35);

// ---------------------------------------------------------------- GM: Warnungen & Fortschrittsrechner
export interface GalaxieWarnung { art: 'schwelle' | 'planet' | 'beitrag' | 'leer'; text: string; }
export function galaxienWarnungen(konfig: GalaxienKonfig = galaxienKonfig(), weltPlaneten: readonly { id: string; aktiv?: boolean }[] = planetenListe()): GalaxieWarnung[] {
  const out: GalaxieWarnung[] = [];
  const ids = new Set(konfig.galaxien.map((g) => g.id));
  const vorhanden = new Set(weltPlaneten.map((p) => p.id));
  const zugeordnet = new Map<string, string>();
  for (const g of konfig.galaxien) for (const p of g.planeten) {
    if (!vorhanden.has(p)) out.push({ art: 'planet', text: `${g.name}: Planet „${p}“ gibt es nicht (mehr) – Eintrag entfernen oder Planeten anlegen.` });
    const alt = zugeordnet.get(p); if (alt) out.push({ art: 'planet', text: `Planet „${p}“ ist doppelt zugeordnet (${alt} und ${g.name}).` }); else zugeordnet.set(p, g.name);
  }
  for (const p of weltPlaneten) if (!zugeordnet.has(p.id)) out.push({ art: 'planet', text: `Planet „${p.id}“ ist keiner Galaxie zugeordnet.` });
  const maxVon = (gid: string): number => {
    const g = konfig.galaxien.find((x) => x.id === gid); if (!g) return 0;
    return g.planeten.filter((p) => vorhanden.has(p) && (weltPlaneten.find((x) => x.id === p)?.aktiv !== false)).length * 9;
  };
  for (const g of konfig.galaxien) {
    if (!g.aktiv || g.schwelle <= 0) continue;
    const beitrag = g.beitragende.filter((id) => ids.has(id));
    if (g.beitragende.length !== beitrag.length) out.push({ art: 'beitrag', text: `${g.name}: beitragende Galaxie fehlt (${g.beitragende.filter((id) => !ids.has(id)).join(', ')}).` });
    const max = beitrag.reduce((n, id) => n + maxVon(id), 0);
    if (max < g.schwelle) out.push({ art: 'schwelle', text: `${g.name}: Schwelle ${g.schwelle} Sterne ist nicht erreichbar – beitragende Galaxien haben zusammen höchstens ${max} Sterne.` });
  }
  return out;
}
export function fortschrittsRechner(konfig: GalaxienKonfig = galaxienKonfig()): { galaxien: { id: string; name: string; sterne: number; max: number; schwelle: number; offen: boolean; beitrag: string[]; bedingung: string }[]; gesamt: number; max: number; naechsteGrenze: string } {
  const set = freischalt();
  const galaxien = konfig.galaxien.filter((g) => g.aktiv).map((g) => ({
    id: g.id, name: g.name, sterne: galaxieSterne(g.id, set, konfig), max: galaxieMaxSterne(g.id, konfig), schwelle: g.schwelle,
    offen: galaxieOffen(g.id, set, konfig),
    beitrag: galaxieBeitrag(g.id, set, konfig).map((b) => `${b.name} ${b.sterne}/${b.max}`),
    bedingung: galaxieSchwelleText(g.id, set, konfig),
  }));
  const gesamt = galaxien.reduce((n, g) => n + g.sterne, 0), max = galaxien.reduce((n, g) => n + g.max, 0);
  const naechste = galaxien.find((g) => !g.offen);
  return { galaxien, gesamt, max, naechsteGrenze: naechste ? `${naechste.name}: ${naechste.bedingung}` : 'Alle sichtbaren Galaxien sind offen.' };
}
export function standardPlanetIds(): readonly string[] { return ALLE_PLANET_IDS; }
/** GM: neue Galaxie anlegen (eigene ID, Vorlage oder aktiv) */
export function galaxieHinzufuegen(name = 'Neue Galaxie'): GalaxieDef {
  let neu: GalaxieDef | null = null;
  aendereGalaxien((d) => {
    let n = 1; while (d.galaxien.some((g) => g.id === `galaxie-${n}`)) n++;
    neu = {
      id: `galaxie-${n}`, nummer: d.galaxien.length + 1, name: name.trim().slice(0, 32) || `Galaxie ${n}`, thema: 'Eigene Galaxie',
      farben: { staub: '#8fdcff', riss: '#d17a4a', bogen: '#bfefff', hintergrund: '#0b1828' }, aktiv: true, schwelle: 0, beitragende: [], planeten: [],
      meilensteine: meilensteine('Artefakt', 'Startmutation', 'Sondermutation', 'Boss', 'Blob'),
    };
    d.galaxien.push(neu);
  });
  return neu!;
}
export function galaxieEntfernen(id: string): GalaxienKonfig {
  return aendereGalaxien((d) => { d.galaxien = d.galaxien.filter((g) => g.id !== id); for (const g of d.galaxien) g.beitragende = g.beitragende.filter((x) => x !== id); });
}
export function galaxieVerschieben(id: string, dir: -1 | 1): GalaxienKonfig {
  return aendereGalaxien((d) => {
    const i = d.galaxien.findIndex((g) => g.id === id); const j = i + dir;
    if (i < 0 || j < 0 || j >= d.galaxien.length) return;
    [d.galaxien[i], d.galaxien[j]] = [d.galaxien[j], d.galaxien[i]];
    d.galaxien.forEach((g, n) => { g.nummer = n + 1; });
  });
}
export function planetGalaxieZuweisen(planetId: string, galaxieId: string | null): GalaxienKonfig {
  return aendereGalaxien((d) => {
    for (const g of d.galaxien) g.planeten = g.planeten.filter((p) => p !== planetId);
    if (galaxieId) { const g = d.galaxien.find((x) => x.id === galaxieId); if (g) g.planeten.push(planetId); }
  });
}
/** GM: Fortschritt für Testprofile setzen (z.B. Schieber im Fortschrittsrechner); Sterne werden wie im Spiel gebucht. */
export function setzeTestSterne(planetId: string, grad: PlanetGrad, anzahl: number): SternBuchung {
  const ziel = Math.max(0, Math.min(3, Math.round(anzahl)));
  return bucheVersuchsergebnis(planetId, grad, { sieg: ziel >= 1, zeit: ziel >= 2, zusatz: ziel >= 3 });
}
