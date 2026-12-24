/** Die GM-Seite „Testprofile & Seed“ (Gespräch 1, Welle 2): der Seed für die nächsten Läufe, benannte Testprofile (alles, was der GM eingestellt
 * hat, unter einem Namen) speichern, laden, umbenennen, löschen, als Text weitergeben – und zwei Profile vergleichen.
 *
 * Der Weg hinein: Lobby → Marke halten → Code → GM-Bereich → Kachel „Testprofile & Seed“ (`Hud.gmPage('profile')`). „Zurück“, Esc und ein Tipp
 * daneben führen in den Bereich zurück. Gebaut mit dem Baukasten (src/ui/gmseite.ts) und den Bauteilen aus gmbegegnungen.css; eigenes Aussehen in
 * gmprofile.css (Klassen `gq-…`).
 *
 * Zwei Reiter:
 *  1. „Seed und Profile“: Seed zufällig oder fest (Zahlenfeld, Würfel), Speichern unter einem Namen, die Liste der Profile (Laden mit Rückfrage,
 *     Umbenennen, Als Text, Löschen mit Rückfrage).
 *  2. „Vergleichen“: zwei Profile (oder „Aktuell“) als A und B wählen (je eine Auswahlliste, src/ui/gmregler.ts); die Unterschiede aus `diffSnapshots` in Alltagsdeutsch, nach Bereich.
 * Unten: alle als Text, Text übernehmen (ein Profil oder eine Liste; immer bereinigt; Müll ändert nichts und sagt das).
 *
 * Ein Testprofil ist `snapshotAll(name)` aus src/game/planetprofile.ts (Planeten, Artefakte, Seed, Begegnungen, Werkstatt). Die Liste liegt im
 * localStorage unter `ab.testprofile.v1` (höchstens 20; beim Laden jedes bereinigt, Unsinn fällt weg, doppelte Namen bekommen „(2)“). Die kleinen
 * reinen Funktionen dafür (`ladeProfile`, `speichereProfile`, `sanitizeProfilListe`, `freierName`) und die Beschriftung der Unterschiede
 * (`beschrifte`, `wertText`, `unterschiede`) sind exportiert und geprüft von tools/gmseiten/profile.mts. */
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import { ARTEFACTS, BASE_SPECIES, type ArtefactId, type Species } from '../game/data.ts';
import { PLANETS } from './lobbydata.ts';
import { FARBEN, FIELDS, SLOT_NAMES, VARIANTS, modDef, type FarbeId, type FieldId, type SlotId, type VariantChoice } from '../game/aliens.ts';
import { cleanText, isFactorySet } from '../game/encounters.ts';
import {
  FACTORY_PLANETS, LIMITS, PLANET_IDS, SELTENHEIT_NAMES, TAGNACHT_NAMES, TEILCHEN_NAMES, applySnapshot, diffSnapshots, onPlanets, sanitizeSnapshot,
  seedNow, setSeed, snapshotAll, type Seltenheit, type TagNacht, type Teilchen, type TestProfile,
} from '../game/planetprofile.ts';
import type { GmDeps } from './gm.ts';
import { choice, esc, de, liste as auswahlListe, seite, textField, type AuswahlEintrag, type Seite } from './gmseite.ts';
import './gmprofile.css';

export interface GmProfileDeps extends GmDeps {
  art?: Pick<Portraits, 'species'>;
}

// ---------------------------------------------------------------- die Liste im Speicher (reine Funktionen)
export const PROFIL_KEY = 'ab.testprofile.v1';
export const PROFIL_MAX = 20;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
/** sieht es wie ein Testprofil aus? (ein Objekt mit Planeten, Begegnungen oder Werkstatt) */
const istProfil = (v: unknown): v is Raw => obj(v) && (obj(v.planets) || obj(v.encounters) || obj(v.aliens));

/** ein Name, den es in `taken` noch nicht gibt: „Name“, sonst „Name (2)“, „Name (3)“ … (immer bereinigt und höchstens LIMITS.name lang) */
export function freierName(name: unknown, taken: Iterable<string>): string {
  const t = new Set(taken);
  const base = cleanText(name, LIMITS.name, 'Testprofil');
  if (!t.has(base)) return base;
  const stamm = base.replace(/\s*\(\d+\)$/, '') || 'Testprofil';
  for (let i = 2; ; i++) {
    const zu = ` (${i})`;
    const n = `${stamm.slice(0, LIMITS.name - zu.length).trim()}${zu}`;
    if (!t.has(n)) return n;
  }
}

/** JEDE Eingabe (Text, Liste, ein einzelnes Profil, Müll) → eine saubere Liste: nur, was wie ein Profil aussieht, jedes mit `sanitizeSnapshot`
 * bereinigt, Namen eindeutig, höchstens `PROFIL_MAX`. Wirft nie. */
export function sanitizeProfilListe(raw: unknown): TestProfile[] {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return []; } }
    const items: unknown[] = Array.isArray(data) ? data : istProfil(data) ? [data] : [];
    const out: TestProfile[] = [], names: string[] = [];
    for (const it of items.slice(0, PROFIL_MAX * 10)) {
      if (!istProfil(it)) continue;
      const p = sanitizeSnapshot(it);
      p.name = freierName(p.name, names);
      names.push(p.name);
      out.push(p);
      if (out.length >= PROFIL_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** die gespeicherte Liste lesen (bereinigt); stand dort Kaputtes, steht danach der bereinigte Stand im Speicher */
export function ladeProfile(storage: Store | null = defaultStore()): TestProfile[] {
  let text: string | null = null;
  try { text = storage?.getItem(PROFIL_KEY) ?? null; } catch { text = null; }
  if (!text) return [];
  const list = sanitizeProfilListe(text);
  const clean = list.length ? JSON.stringify(list) : null;
  if (clean !== text) { try { if (clean) storage?.setItem(PROFIL_KEY, clean); else storage?.removeItem(PROFIL_KEY); } catch { /* Speicher voll oder gesperrt */ } }
  return list;
}

/** eine Liste bereinigt speichern (leer: der Eintrag verschwindet); gibt zurück, was gespeichert ist */
export function speichereProfile(list: unknown, storage: Store | null = defaultStore()): TestProfile[] {
  const clean = sanitizeProfilListe(list);
  try { if (clean.length) storage?.setItem(PROFIL_KEY, JSON.stringify(clean)); else storage?.removeItem(PROFIL_KEY); } catch { /* Speicher voll oder gesperrt: die Liste gilt bis zum Schließen */ }
  return clean;
}

/** „15.12.2026, 14:03 Uhr“ ('' → „ohne Datum“) */
export function datum(at: string): string {
  const t = Date.parse(at);
  if (!at || Number.isNaN(t)) return 'ohne Datum';
  return `${new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} Uhr`;
}

/** kurz, was in einem Profil steckt: Seed, geänderte Planeten, Artefakte, Begegnungen, Werkstatt */
export function zusammenfassung(p: TestProfile): string {
  const teile = [`Seed ${p.planets.seed ?? 'zufällig'}`];
  const n = PLANET_IDS.filter((id) => JSON.stringify(p.planets.planets[id]) !== JSON.stringify(FACTORY_PLANETS.planets[id])).length;
  teile.push(n ? `${n} ${n === 1 ? 'Planet' : 'Planeten'} geändert` : 'Planeten ab Werk');
  if (JSON.stringify(p.planets.artefacts) !== JSON.stringify(FACTORY_PLANETS.artefacts)) teile.push('Artefakte geändert');
  if (!isFactorySet(p.encounters)) teile.push('Begegnungen geändert');
  const k = Object.keys(p.aliens).length;
  if (k) teile.push(`Werkstatt: ${k} ${k === 1 ? 'Art' : 'Arten'}`);
  return teile.join(' · ');
}

// ---------------------------------------------------------------- die Unterschiede in Alltagsdeutsch
export type Bereich = 'Planeten' | 'Artefakte' | 'Seed' | 'Begegnungen' | 'Werkstatt' | 'Sonstiges';
export const BEREICHE: readonly Bereich[] = ['Planeten', 'Artefakte', 'Seed', 'Begegnungen', 'Werkstatt', 'Sonstiges'];

/** die Wörter für alle Schlüssel aus PlanetProfile, ArtefactSetting, den Begegnungen und der Werkstatt (Ids von Planeten, Arten, Artefakten und
 * Plätzen bekommen ihren Namen aus den Daten) */
export const WORT: Readonly<Record<string, string>> = {
  version: 'Version', seed: 'Seed', id: 'Kennung', name: 'Name', text: 'Text', planets: 'Planeten', artefacts: 'Artefakte',
  // Planet: Klima
  klima: 'Klima', boden: 'Bodenfarbe', bodenK: 'Bodenfarbe Stärke', licht: 'Licht', nebel: 'Nebel', nebelK: 'Nebel Stärke', himmel: 'Himmel', teilchen: 'Teilchen',
  // Planet: Welt
  welt: 'Welt', wind: 'Wind', staerke: 'Stärke', richtung: 'Richtung', boeen: 'Böen', schwerkraft: 'Schwerkraft', strahlung: 'Strahlung', dps: 'Schaden je Sekunde',
  ueberall: 'Überall', zonen: 'Zonen', x: 'Ort links/rechts', z: 'Ort vorn/hinten', r: 'Radius', eis: 'Eis', tagNacht: 'Tag und Nacht', modus: 'Modus', dauer: 'Dauer',
  // Planet: Schwierigkeit, Gegner, Wellen
  schwierigkeit: 'Schwierigkeit', leben: 'Leben', schaden: 'Schaden', tempo: 'Tempo',
  gegner: 'Gegner', an: 'An', faktor: 'Faktor', zahl: 'Feste Zahl',
  wellen: 'Wellen', anzahl: 'Anzahl', abstand: 'Abstand', spawnrate: 'Spawnrate', gegnerJeWelle: 'Gegner je Welle',
  // Artefakt
  chance: 'Dropchance', seltenheit: 'Seltenheit', planeten: 'Planeten',
  // Begegnungen
  maps: 'Karten', stages: 'Stufen', groups: 'Gruppen', guardians: 'Wächter', after: 'Danach', on: 'An', pool: 'Auswahl', finale: 'Finale', swarm: 'Schwarm',
  level: 'Level', list: 'Arten', encounters: 'Begegnungen', weight: 'Gewicht', enemies: 'Gegner', mutations: 'Mutationen', perEnemy: 'Mutationen je Gegner',
  guardian: 'Anführer', sp: 'Art', mods: 'Mutationen', variant: 'Variante', hpMul: 'Faktor Leben', dmgMul: 'Faktor Schaden', sizeMul: 'Faktor Größe',
  xpMul: 'Faktor Erfahrung', n: 'Anzahl',
  // Gespräch 5: der seltene Set-Mutant einer Begegnung (`chance` heißt dort wie beim Artefakt)
  setMutant: 'Set-Mutant', sets: 'Mögliche Sets',
  // Werkstatt
  slots: 'Plätze', farbe: 'Farbe', ranged: 'Fernkampf', healer: 'Heiler', flies: 'Fliegt',
  ...Object.fromEntries(Object.entries(FIELDS).filter(([k]) => k !== 'r').map(([k, f]) => [k, f.label])),
};
/** ein Eintrag einer Liste (`stages[0]` → „Stufe 1“) */
const EINZAHL: Readonly<Record<string, string>> = {
  stages: 'Stufe', groups: 'Gruppe', guardians: 'Wächter', encounters: 'Begegnung', enemies: 'Gegner', zonen: 'Zone', list: 'Art', swarm: 'Schwarm-Platz',
  mods: 'Mutation', mutations: 'Mutation', pool: 'Auswahl', planeten: 'Planet',
};
/** Schlüssel, die nur Behälter sind und im Text nichts sagen */
const LEER = new Set(['welt', 'maps']);

/** Unbekanntes lesbar machen: „gegnerJeWelle“ → „Gegner je welle“, „foo_bar“ → „Foo bar“ */
export const lesbar = (k: string): string => {
  const s = k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : '?';
};
const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name;
const isSpecies = (v: string): v is Species => Object.hasOwn(BASE_SPECIES, v);
const isArtefact = (v: string): v is ArtefactId => Object.hasOwn(ARTEFACTS, v);
const isSlot = (v: string): v is SlotId => Object.hasOwn(SLOT_NAMES, v);

type Tok = string | number;
/** „a.b[2].c“ → ['a', 'b', 2, 'c'] */
export const zerlege = (path: string): Tok[] => [...path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)].map((m) => (m[2] !== undefined ? Number(m[2]) : m[1]));
const holen = (root: unknown, toks: readonly Tok[]): unknown => toks.reduce<unknown>((o, t) => (o && typeof o === 'object' ? (o as Record<string | number, unknown>)[t] : undefined), root);

function wort(k: string, bereich: Bereich, vorher: Tok | undefined): string {
  if (bereich === 'Werkstatt' && Object.hasOwn(FIELDS, k)) return FIELDS[k as FieldId].label;
  if (vorher === 'slots' && isSlot(k)) return SLOT_NAMES[k];
  if (k === 'staerke' && bereich === 'Artefakte') return 'Effektstärke';
  const p = planetName(k);
  if (p) return p;
  if (isSpecies(k)) return BASE_SPECIES[k].name;
  if (isArtefact(k)) return ARTEFACTS[k].name;
  return WORT[k] ?? lesbar(k);
}

/** ein Pfad aus `diffSnapshots` in Alltagsdeutsch, mit seinem Bereich. `ra`/`rb`: die beiden Profile (für Namen von Stufen, Wächtern …).
 * `planets.planets.glutklumpen.welt.wind.staerke` → Planeten: „Glutklumpen · Wind · Stärke“; `aliens.zwick.hp` → Werkstatt: „Zwickkäfer · Leben“ */
export function beschrifte(path: string, ra?: unknown, rb?: unknown): { bereich: Bereich; text: string } {
  const toks = zerlege(path);
  let bereich: Bereich = 'Sonstiges', start = 0;
  if (toks[0] === 'planets') {
    if (toks[1] === 'planets') { bereich = 'Planeten'; start = 2; }
    else if (toks[1] === 'artefacts') { bereich = 'Artefakte'; start = 2; }
    else if (toks[1] === 'seed') return { bereich: 'Seed', text: 'Seed' };
    else start = 1;
  } else if (toks[0] === 'encounters') { bereich = 'Begegnungen'; start = 1; }
  else if (toks[0] === 'aliens') { bereich = 'Werkstatt'; start = 1; }
  const teile: string[] = [];
  for (let j = start; j < toks.length; j++) {
    const t = toks[j], vorher = toks[j - 1];
    if (typeof t === 'number') {
      const node = holen(ra, toks.slice(0, j + 1)) ?? holen(rb, toks.slice(0, j + 1));
      const nr = obj(node) && typeof node.name === 'string' && node.name ? `„${node.name}“` : String(t + 1);
      const was = typeof vorher === 'string' ? EINZAHL[vorher] ?? lesbar(vorher) : 'Eintrag';
      // „Stufen“ + [0] wird zu „Stufe „Landung““
      if (j > start && typeof vorher === 'string' && !LEER.has(vorher)) teile.pop();
      teile.push(`${was} ${nr}`);
      continue;
    }
    if (LEER.has(t)) continue;
    teile.push(wort(t, bereich, vorher));
  }
  return { bereich, text: teile.join(' · ') || bereich };
}

const MAL = new Set(['faktor', 'hpMul', 'dmgMul', 'sizeMul', 'xpMul', 'schwerkraft', 'leben', 'schaden', 'tempo']);
const SEKUNDEN = new Set(['dauer', 'abstand', 'spawnrate', 'cd']);
const kurz = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const istFarbe = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** ein Text-Wert in Worten: Ids als Namen, sonst in „…“ */
function textWert(v: string, key: string): string {
  if (!v) return '(leer)';
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (key === 'mods' || key === 'mutations' || isSlot(key)) { const m = modDef(v); if (m) return m.name; }
  if (key === 'modus') { if (v === 'faktor') return 'Faktor'; if (v === 'fest') return 'Feste Zahl'; }
  const p = planetName(v);
  if (p) return p;
  if (isSpecies(v)) return BASE_SPECIES[v].name;
  if (isArtefact(v)) return ARTEFACTS[v].name;
  if (Object.hasOwn(SELTENHEIT_NAMES, v)) return SELTENHEIT_NAMES[v as Seltenheit];
  if (Object.hasOwn(TEILCHEN_NAMES, v)) return TEILCHEN_NAMES[v as Teilchen];
  if (Object.hasOwn(TAGNACHT_NAMES, v)) return TAGNACHT_NAMES[v as TagNacht];
  if (key === 'variant' && Object.hasOwn(VARIANTS, v)) return VARIANTS[v as VariantChoice].name;
  if (key === 'farbe' && Object.hasOwn(FARBEN, v)) return FARBEN[v as FarbeId].name;
  const m = modDef(v);
  if (m) return m.name;
  return `„${kurz(v)}“`;
}

/** ein Wert in Worten: Zahlen deutsch (mit Einheit, wo sie klar ist), an/aus, Namen statt Ids, Listen kurz. `key`: der letzte Schlüssel des Pfads. */
export function wertText(v: unknown, key = '', bereich: Bereich | '' = ''): string {
  if (v === undefined) return bereich === 'Werkstatt' ? 'wie Werk' : '—';
  if (v === null) return key === 'seed' ? 'zufällig' : key === 'guardian' ? 'keiner' : key === 'variant' ? 'Standard' : 'leer';
  if (typeof v === 'boolean') return v ? 'an' : 'aus';
  if (typeof v === 'number') {
    if (key === 'seed') return String(v);
    if (key === 'chance') return `${de(v)} %`;
    if (key === 'richtung') return `${de(v)}°`;
    if (SEKUNDEN.has(key)) return `${de(v)} s`;
    if (MAL.has(key) || (key === 'staerke' && bereich === 'Artefakte')) return `×${de(v)}`;
    return de(v);
  }
  if (typeof v === 'string') return textWert(v, key);
  if (Array.isArray(v)) {
    if (!v.length) return 'keine';
    if (v.every((x) => x === null || typeof x !== 'object')) {
      const zeig = v.slice(0, 4).map((x) => wertText(x, key, bereich));
      return v.length > 4 ? `${zeig.join(', ')} … (+${v.length - 4})` : zeig.join(', ');
    }
    return `${v.length} ${v.length === 1 ? 'Eintrag' : 'Einträge'}`;
  }
  if (obj(v)) {
    const e = Object.entries(v);
    if (!e.length) return 'nichts';
    if (e.length <= 3 && e.every(([, x]) => x === null || typeof x !== 'object')) return e.map(([k, x]) => `${wort(k, bereich || 'Sonstiges', key)} ${wertText(x, k, bereich)}`).join(', ');
    return `${e.length} Werte`;
  }
  return kurz(String(v));
}

export interface Unterschied { path: string; bereich: Bereich; text: string; key: string; a: unknown; b: unknown }
const einfacheListe = (v: unknown): v is unknown[] => Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object');

/** die Unterschiede zweier Profile, beschriftet und nach Bereich geordnet. Ein Unterschied in einer einfachen Liste (Planeten eines Artefakts,
 * Arten einer Gruppe) steht als EINE Zeile mit beiden ganzen Listen da. */
export function unterschiede(a: TestProfile, b: TestProfile): Unterschied[] {
  const out: Unterschied[] = [], schon = new Set<string>();
  for (const r of diffSnapshots(a, b)) {
    let { path, a: va, b: vb } = r;
    const m = /^(.*)\[\d+\]$/.exec(path);
    if (m) {
      const toks = zerlege(m[1]);
      const la = holen(a, toks), lb = holen(b, toks);
      if (einfacheListe(la) && einfacheListe(lb)) {
        if (schon.has(m[1])) continue;
        schon.add(m[1]);
        path = m[1]; va = la; vb = lb;
      }
    }
    const { bereich, text } = beschrifte(path, a, b);
    const toks = zerlege(path), last = [...toks].reverse().find((t): t is string => typeof t === 'string') ?? '';
    out.push({ path, bereich, text, key: last, a: va, b: vb });
  }
  const rang = (x: Unterschied) => BEREICHE.indexOf(x.bereich);
  return out.map((x, i) => ({ x, i })).sort((p, q) => rang(p.x) - rang(q.x) || p.i - q.i).map((p) => p.x);
}

// ---------------------------------------------------------------- die Seite
type Reiter = 'profile' | 'vergleich';
/** der Reiter des letzten Besuchs (solange die Seite in diesem Browser-Tab offen ist) */
let letzterReiter: Reiter = 'profile';
const VIOLETT = '#b89aff';
const MINT = '#7affd8';
/** so viele Unterschiede stehen höchstens da */
export const ZEIG_MAX = 120;
const AKTUELL = 'aktuell';
const wuerfeln = (alt: number | null) => { for (;;) { const n = Math.floor(Math.random() * 999999) + 1; if (n !== alt) return n; } };
const WUERFEL = '<svg class="gq-dice" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4.5" fill="#fff" stroke="#2a0c38" stroke-width="1.6"/><circle cx="8" cy="8" r="1.7" fill="#2a0c38"/><circle cx="16" cy="8" r="1.7" fill="#2a0c38"/><circle cx="12" cy="12" r="1.7" fill="#2a0c38"/><circle cx="8" cy="16" r="1.7" fill="#2a0c38"/><circle cx="16" cy="16" r="1.7" fill="#2a0c38"/></svg>';

/** Baut die Seite in `root` (das Overlay der HUD) und gibt zurück, was alles beendet. */
export function mountGmProfile(root: HTMLElement, d: GmProfileDeps): () => void {
  const { audio } = d;
  let S: Seite | null = null, own = false;
  let liste = ladeProfile();
  const ui = {
    /** das Namensfeld zum Speichern */
    name: '',
    /** welches Profil gerade umbenannt wird (Index) und der getippte Name */
    rename: null as number | null,
    renameText: '',
    /** Text im Export-/Import-Feld */
    io: '',
    /** Vergleich: 'aktuell' oder 'p:<Name>' */
    a: '', b: AKTUELL,
  };
  const ask = (key: string, q: string, yes: string) => S?.ask(key, q, yes) ?? '';
  const say: Seite['say'] = (t, tone) => S?.say(t, tone);
  const refuse: Seite['refuse'] = (t, el) => S?.refuse(t, el);
  const render = () => S?.render();
  const sichern = (neu: TestProfile[]) => { liste = speichereProfile(neu); waehlenPruefen(); };
  /** A und B zeigen nur auf Profile, die es gibt */
  const waehlenPruefen = () => {
    const da = (v: string) => v === AKTUELL || liste.some((p) => `p:${p.name}` === v);
    if (!ui.a || !da(ui.a)) ui.a = liste[0] ? `p:${liste[0].name}` : AKTUELL;
    if (!da(ui.b)) ui.b = AKTUELL;
  };
  waehlenPruefen();
  const profilVon = (v: string): TestProfile => liste.find((p) => `p:${p.name}` === v) ?? snapshotAll('Aktuell');
  const nameVon = (v: string) => (v === AKTUELL ? 'Aktuell' : v.slice(2));

  // ------------------------------------------------------------ Reiter 1: Seed, Speichern, Liste
  const seedHtml = () => {
    const seed = seedNow(), fest = seed !== null;
    return `<article class="gb-card gq-seed"><div class="gb-in">
      <h3 class="gq-title">Seed</h3>
      <p class="gb-hint"><b>Gleicher Seed + gleicher Planet + gleiche Einstellungen = gleicher Kampf.</b> Zufällig: jeder Lauf würfelt neu.</p>
      ${choice('seed-modus', 'seed', fest ? 'fest' : 'zufall', [['zufall', 'Zufällig'], ['fest', 'Fest']], 'Seed', 'gq-modus')}
      ${fest ? `<div class="gq-seedrow">${textField('seed', String(seed), `Fester Seed <small>1 – ${LIMITS.seed[1]}</small>`, 10, 'z. B. 4711', 'numeric')}<button type="button" class="gb-btn gq-roll" data-act="wuerfel" aria-label="Neuen Seed würfeln">${WUERFEL}<span>Würfeln</span></button></div>` : ''}
    </div></article>`;
  };
  const speichernHtml = () => `<article class="gb-card gq-save"><div class="gb-in">
      <h3 class="gq-title">Speichern <small>${liste.length} / ${PROFIL_MAX}</small></h3>
      ${textField('name', ui.name, 'Name des Profils', LIMITS.name, `Testprofil ${liste.length + 1}`)}
      <button type="button" class="gb-btn gb-big gb-wide" data-act="speichern">Aktuelle Einstellungen als Profil speichern</button>
      <p class="gb-hint">Darin stehen: alle Planeten-Profile, die Artefakte, der Seed, die Begegnungen und die Werkstatt.</p>
    </div></article>`;
  const profilHtml = (p: TestProfile, i: number) => {
    const offen = ui.rename === i;
    return `<article class="gb-card gq-prof${offen ? ' open' : ''}">
      <div class="gq-phead"><span class="gq-nr" aria-hidden="true">${i + 1}</span><span class="gb-htxt"><b>${esc(p.name)}</b><small>${datum(p.at)}</small><small class="gq-sum">${esc(zusammenfassung(p))}</small></span></div>
      <div class="gb-in">
        ${offen ? `<div class="gq-rename">${textField('rename', ui.renameText, 'Neuer Name', LIMITS.name)}<button type="button" class="gb-btn" data-act="umbenennen-ok" data-t="${i}">Übernehmen</button></div>` : ''}
        <div class="gb-row gb-tools-row">
          <button type="button" class="gb-btn gq-load" data-act="ask" data-v="laden:${i}">Laden</button>
          <button type="button" class="gb-btn" data-act="umbenennen" data-t="${i}" aria-expanded="${offen}">Umbenennen</button>
          <button type="button" class="gb-btn" data-act="export1" data-t="${i}">Als Text</button>
          <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="loeschen:${i}">Löschen</button>
        </div>
        ${ask(`laden:${i}`, `„${esc(p.name)}“ laden? <b>Aktuelle Einstellungen werden ersetzt</b> (Planeten, Artefakte, Seed, Begegnungen, Werkstatt).`, 'Ja, laden')}
        ${ask(`loeschen:${i}`, `Profil „${esc(p.name)}“ löschen?`, 'Ja, löschen')}
      </div>
    </article>`;
  };
  const profileHtml = () => `${seedHtml()}${speichernHtml()}
    <section class="gb-sec gq-list"><h4>Profile <small>${liste.length} / ${PROFIL_MAX}</small></h4>
      ${liste.map(profilHtml).join('') || '<p class="gb-hint">Noch kein Profil gespeichert.</p>'}
    </section>`;

  // ------------------------------------------------------------ Reiter 2: Vergleichen
  const wertHtml = (v: unknown, key: string, bereich: Bereich) =>
    istFarbe(v) ? `<i class="gq-swatch" style="--f:${v.toLowerCase()}" aria-hidden="true"></i>${esc(v.toLowerCase())}` : esc(wertText(v, key, bereich));
  const vergleichHtml = () => {
    /** die Stände als Auswahlliste: „Aktuell“ und jedes Profil mit Datum und Kurzfassung */
    const opts: AuswahlEintrag[] = [
      { v: AKTUELL, name: 'Aktuell', text: 'Was gerade eingestellt ist', farbe: '#ffe27a' },
      ...liste.map((p, i) => ({ v: `p:${p.name}`, name: esc(p.name), text: `${i + 1}. Profil · ${datum(p.at)} · ${esc(zusammenfassung(p))}`, farbe: '#b89aff' })),
    ];
    const wahl = `<section class="gb-card gq-pick"><div class="gb-in">
      <p class="gb-hint">Wähle zwei Stände. „Aktuell“ ist, was gerade eingestellt ist.</p>
      <h4 class="gq-side gq-a">A</h4>${auswahlListe('wahl-a', 'a', ui.a, opts, 'Stand A', 'gq-wahl gq-a')}
      <h4 class="gq-side gq-b">B</h4>${auswahlListe('wahl-b', 'b', ui.b, opts, 'Stand B', 'gq-wahl gq-b')}
      <button type="button" class="gb-btn gb-wide" data-act="tauschen">A und B tauschen</button>
    </div></section>`;
    const A = profilVon(ui.a), B = profilVon(ui.b);
    const alle = unterschiede(A, B);
    const zeig = alle.slice(0, ZEIG_MAX);
    const gruppen = BEREICHE.map((b) => {
      const z = zeig.filter((x) => x.bereich === b);
      if (!z.length) return '';
      return `<section class="gq-group"><h5 class="gq-gtitle">${b} <small>${z.length}</small></h5>${z.map((x) => `<div class="gq-row" data-path="${esc(x.path)}">
        <span class="gq-path">${esc(x.text)}</span>
        <span class="gq-vals"><span class="gq-val gq-a">${wertHtml(x.a, x.key, x.bereich)}</span><span class="gq-arrow" aria-hidden="true">→</span><span class="gq-val gq-b">${wertHtml(x.b, x.key, x.bereich)}</span></span>
      </div>`).join('')}</section>`;
    }).join('');
    const gleich = ui.a === ui.b ? '<p class="gb-warn">A und B sind derselbe Stand.</p>' : '';
    const kopf = alle.length ? `${alle.length} ${alle.length === 1 ? 'Unterschied' : 'Unterschiede'}` : 'Keine Unterschiede';
    return `${wahl}<section class="gb-card gq-diffs"><div class="gb-in">
      <h3 class="gq-title" data-count="${alle.length}">${kopf}</h3>
      <p class="gq-legend"><span class="gq-val gq-a">A: ${esc(nameVon(ui.a))}</span><span class="gq-val gq-b">B: ${esc(nameVon(ui.b))}</span></p>
      ${gleich}
      ${alle.length ? gruppen : '<p class="gb-hint">Beide spielen gleich: Planeten, Artefakte, Seed, Begegnungen und Werkstatt stimmen überein.</p>'}
      ${alle.length > ZEIG_MAX ? `<p class="gb-warn">Nur die ersten ${ZEIG_MAX} stehen da – ${alle.length - ZEIG_MAX} weitere nicht.</p>` : ''}
    </div></section>`;
  };

  const tools = () => `<h3>Als Text</h3>
    <p class="gb-hint">${liste.length} von ${PROFIL_MAX} Profilen gespeichert (nur in diesem Browser). Ein Profil („Als Text“ an ihm) oder alle zum Aufheben oder Weitergeben. „Text übernehmen“ fügt die Profile der Liste hinzu – geprüft und bereinigt; gilt erst nach „Laden“.</p>
    <div class="gb-row"><button type="button" class="gb-btn" data-act="export-alle"${liste.length ? '' : ' disabled'}>Alle als Text</button><button type="button" class="gb-btn" data-act="kopieren">Kopieren</button><button type="button" class="gb-btn" data-act="import">Text übernehmen</button></div>
    <textarea class="gb-io" data-io rows="6" spellcheck="false" autocomplete="off" aria-label="Testprofile als Text" placeholder="Hier erscheint der Text – oder füge einen ein und tippe „Text übernehmen“.">${esc(ui.io)}</textarea>`;

  // ------------------------------------------------------------ Handlungen
  const neuerSeed = (n: number | null, text: string) => {
    own = true; try { setSeed(n); } finally { own = false; }
    say(text, 'good');
    render();
  };
  const seedGetippt = (el: HTMLInputElement) => {
    const raw = el.value.trim();
    const n = /^\d{1,10}$/.test(raw) ? Number(raw) : NaN;
    if (!(n >= LIMITS.seed[0] && n <= LIMITS.seed[1])) {
      refuse(`${raw ? `„${kurz(raw, 14)}“ ist kein gültiger Seed` : 'Kein Seed eingetragen'} – erlaubt sind ganze Zahlen von 1 bis ${LIMITS.seed[1]}. Nichts geändert.`, el);
      el.value = String(seedNow() ?? '');
      return;
    }
    if (n === seedNow()) return;
    audio.play('pick', 0.5, 1.1);
    neuerSeed(n, `Seed ${n} gilt ab dem nächsten Lauf.`);
  };
  const speichern = (el: Element) => {
    if (liste.length >= PROFIL_MAX) { refuse(`Höchstens ${PROFIL_MAX} Profile – lösche erst eins.`, el); return; }
    const name = freierName(cleanText(ui.name, LIMITS.name, '') || `Testprofil ${liste.length + 1}`, liste.map((p) => p.name));
    sichern([snapshotAll(name), ...liste]);
    ui.name = '';
    audio.play('reveal', 0.45, 1.15);
    S?.spark(el, MINT);
    say(`Gespeichert als „${name}“.`, 'good');
    render();
  };
  const umbenennen = (el: Element | null) => {
    const i = ui.rename;
    if (i === null || !liste[i]) return;
    const neu = cleanText(ui.renameText, LIMITS.name, '');
    if (!neu) { refuse('Ein Name braucht mindestens ein Zeichen.', el); return; }
    const alt = liste[i].name;
    if (neu === alt) { ui.rename = null; render(); return; }
    if (liste.some((p, j) => j !== i && p.name === neu)) { refuse(`„${neu}“ gibt es schon – nimm einen anderen Namen.`, el); return; }
    sichern(liste.map((p, j) => (j === i ? { ...p, name: neu } : p)));
    if (ui.a === `p:${alt}`) ui.a = `p:${neu}`;
    if (ui.b === `p:${alt}`) ui.b = `p:${neu}`;
    ui.rename = null;
    audio.play('pick', 0.5, 1.1);
    say(`Umbenannt in „${neu}“.`, 'good');
    render();
  };
  const importieren = (el: Element) => {
    const area = root.querySelector('[data-io]');
    const text = ui.io.trim();
    if (!text) { refuse('Erst einen Text ins Feld einfügen.', area ?? el); return; }
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { refuse('Das ist kein gültiger Profil-Text – nichts geändert.', area ?? el); return; }
    const neu = sanitizeProfilListe(parsed);
    if (!neu.length) { refuse('Darin steht kein Testprofil – nichts geändert.', area ?? el); return; }
    const platz = PROFIL_MAX - liste.length;
    if (platz <= 0) { refuse(`Die Liste ist voll (${PROFIL_MAX}) – lösche erst eins. Nichts geändert.`, area ?? el); return; }
    const namen = liste.map((p) => p.name);
    const rein = neu.slice(0, platz).map((p) => { const n = freierName(p.name, namen); namen.push(n); return { ...p, name: n }; });
    sichern([...rein, ...liste]);
    audio.play('reveal', 0.5, 1.1);
    const rest = neu.length - rein.length;
    say(`${rein.length} ${rein.length === 1 ? 'Profil' : 'Profile'} übernommen (bereinigt)${rest ? ` – ${rest} passten nicht mehr hinein` : ''}. Laden mit „Laden“.`, rest ? 'warn' : 'good');
    render();
  };

  S = seite(root, d, {
    colour: VIOLETT,
    icon: ICON.dna(),
    title: 'Testprofile & Seed',
    lead: 'Den Seed festhalten, alles Eingestellte unter einem Namen speichern, wieder laden und zwei Stände vergleichen.',
    line: 'Game Master · Testprofile & Seed',
    tabs: [['profile', 'Seed und Profile'], ['vergleich', 'Vergleichen']],
    tab: letzterReiter,
  }, {
    draw: (tab) => (tab === 'vergleich' ? vergleichHtml() : profileHtml()),
    tools,
    tabbed(tab) { letzterReiter = tab === 'vergleich' ? 'vergleich' : 'profile'; ui.rename = null; },
    act(a, el) {
      const t = el.dataset.t ?? '', v = el.dataset.v ?? '';
      switch (a) {
        case 'seed-modus':
          if (v === 'zufall' && seedNow() !== null) { audio.play('tap', 0.7, 0.95); neuerSeed(null, 'Seed zufällig: jeder Lauf würfelt neu.'); }
          if (v === 'fest' && seedNow() === null) { const n = wuerfeln(null); audio.play('pick', 0.6, 1.1); neuerSeed(n, `Seed fest: ${n}. Gleiche Einstellungen spielen jetzt gleich.`); }
          return;
        case 'wuerfel': {
          const n = wuerfeln(seedNow());
          audio.play('pick', 0.6, 0.9 + Math.random() * 0.4);
          S?.spark(el, MINT);
          neuerSeed(n, `Neuer Seed: ${n}.`);
          return;
        }
        case 'speichern': speichern(el); return;
        case 'umbenennen': {
          const i = Number(t);
          audio.play('tap', 0.6, 1.1);
          ui.rename = ui.rename === i ? null : i;
          ui.renameText = liste[i]?.name ?? '';
          render();
          return;
        }
        case 'umbenennen-ok': umbenennen(el); return;
        case 'export1': {
          const p = liste[Number(t)];
          if (!p) return;
          audio.play('tap', 0.7);
          ui.io = JSON.stringify(p, null, 2);
          render();
          say(`„${p.name}“ steht als Text unten im Feld.`, 'good');
          return;
        }
        case 'export-alle':
          audio.play('tap', 0.7);
          ui.io = JSON.stringify(liste, null, 2);
          render();
          say(`${liste.length} ${liste.length === 1 ? 'Profil steht' : 'Profile stehen'} als Text unten im Feld.`, 'good');
          return;
        case 'kopieren': {
          audio.play('tap', 0.7);
          if (!ui.io.trim()) ui.io = JSON.stringify(liste, null, 2);
          render();
          const clip = (globalThis.navigator as Navigator | undefined)?.clipboard;
          if (!clip?.writeText) { say('Kopieren geht hier nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); return; }
          clip.writeText(ui.io).then(() => { if (S && !S.stopped) say('Kopiert.', 'good'); }, () => { if (S && !S.stopped) say('Kopieren ging nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); });
          return;
        }
        case 'import': importieren(el); return;
        case 'wahl-a': case 'wahl-b':
          audio.play('tap', 0.6, a === 'wahl-a' ? 0.95 : 1.1);
          if (a === 'wahl-a') ui.a = v; else ui.b = v;
          waehlenPruefen();
          render();
          return;
        case 'tauschen':
          audio.play('tap', 0.6, 1.05);
          [ui.a, ui.b] = [ui.b, ui.a];
          render();
          return;
      }
    },
    answer(key, el) {
      const [was, nr] = key.split(':');
      const i = Number(nr), p = liste[i];
      if (!p) return;
      if (was === 'laden') {
        own = true; try { applySnapshot(p); } finally { own = false; }
        audio.play('artefact', 0.45, 1);
        S?.spark(el, MINT);
        say(`„${p.name}“ geladen – gilt ab dem nächsten Lauf.`, 'good');
        return;
      }
      if (was === 'loeschen') {
        audio.play('crack', 0.35, 0.9);
        if (ui.rename === i) ui.rename = null;
        sichern(liste.filter((_, j) => j !== i));
        say(`„${p.name}“ gelöscht.`, 'good');
      }
    },
    input(el) {
      if (el.matches('[data-io]')) { ui.io = el.value; return; }
      const k = el.dataset.text;
      if (k === 'name') ui.name = el.value;
      else if (k === 'rename') ui.renameText = el.value;
    },
    change(el) {
      const k = el.dataset.text;
      if (k === 'seed') seedGetippt(el as HTMLInputElement);
      else if (k === 'rename') { ui.renameText = el.value; if (ui.rename !== null) umbenennen(el); }
    },
    escape() {
      if (ui.rename === null) return false;
      ui.rename = null;
      return true;
    },
  });

  // eine Änderung von woanders (Planeten-Seite in einem anderen Overlay gibt es nicht gleichzeitig, aber sicher ist sicher): neu zeichnen
  const stopListen = onPlanets(() => { if (!own && S && !S.stopped) S.render(); });
  const page = S;
  return () => { stopListen(); page.stop(); };
}
