/** Die Game-Master-Seite „Planeten“ (Gespräch 1, Welle 2): was jeden der fünf Planeten anders spielen lässt, am Handy bearbeitet.
 *
 * Der Weg hinein: GM-Bereich → Kachel „Planeten“ (`Hud.gmPlaneten`). „Zurück“, Esc und ein Tipp daneben führen in den Bereich zurück.
 * Aus der Alien-Werkstatt („Werte bearbeiten“) kommt man mit `planet` gleich wieder auf dieses Profil.
 *
 * Zwei Ansichten im Rahmen des gemeinsamen Baukastens (src/ui/gmseite.ts):
 *  1. Übersicht: die fünf Planeten als Karten (Farbball aus `PLANETS[].look`, offen/gesperrt, Schwierigkeit, Gegnerzahl im Lauf, Wetter,
 *     Artefakte, „geändert“). Antippen öffnet das Profil.
 *  2. Profil eines Planeten mit vier Reitern:
 *     - Klima: Text, Teilchen, vier Farben (Vorlagen + eigene Farbe), Stärke von Boden-Umfärbung und Nebel.
 *     - Welt: Wind (Stärke, Böen, Richtung mit Rad), Schwerkraft, Strahlung (Schaden/s, überall, Zonen auf der Feldkarte), Eis, Tag/Nacht.
 *     - Gegner: Schwierigkeit (Leben, Schaden, Tempo) und je Art an/aus, Faktor oder feste Zahl, mit der TATSÄCHLICHEN Zahl im Lauf
 *       (gerechnet wie sim.ts: `shapeMap` + `waveList` × Wellen; Brüche würfelt der Lauf, hier „etwa“), „Werte bearbeiten“ → Werkstatt.
 *     - Wellen & Artefakte: der Schwarm am Ende (Wellen, Abstand, Nachschub, Gegner je Welle) und welche Artefakte hier fallen.
 *     Darunter immer: Testlauf (Seed-Feld, Würfel, Start – auch auf gesperrten Planeten) und „Zurücksetzen“ nur dieses Planeten.
 *  Unten der Kasten für das ganze Planeten-Set: Werk/geändert und „Alle Planeten zurücksetzen“.
 *
 * Bedienung (src/ui/gmregler.ts): jede Zahl ist ein Regler (Schiene zum Ziehen, Zahlenfeld zum Eintippen, − / + mit Halten, Werk-Strich und
 * Doppeltipp = Werk; Tabelle `ZAHLEN` + `zahlDef`), Teilchen und Tag/Nacht sind Auswahllisten, Faktor/Feste Zahl bleibt eine Zweierwahl.
 * Unter dem Finger schreibt der Regler gleich (`setze`), die gerechneten Gegnerzahlen ziehen mit; neu gezeichnet wird beim Loslassen.
 *
 * Jede Änderung läuft über `updatePlanets` (bereinigt und gespeichert); die Seite zeigt danach den bereinigten Stand. Änderungen von außen
 * (`onPlanets`) zeichnen die Seite neu. Getippter Text wird beim Verlassen des Felds gespeichert, sonst beim Schließen.
 * Aussehen: src/ui/gmplaneten.css auf gmbegegnungen.css. Geprüft von tools/gmseiten/planeten.mts. */
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import { TAU } from '../core/math.ts';
import { ARTEFACTS, BASE_SPECIES, type ArtefactId, type Species } from '../game/data.ts';
import { BOULDERS, CATERPILLAR, HALF_X, HALF_Z, LANDING, METEORS, OBSTACLES, POND, SPORE_PLANTS, STALKS, pondRadius } from '../game/layout.ts';
import { DEFAULT_MAP, EDGE, LANDING_GAP, currentSet, mapOf } from '../game/encounters.ts';
import {
  ARTEFACT_IDS, FACTORY_PLANETS, LIMITS, PLANET_IDS, TAGNACHT, TAGNACHT_NAMES, TEILCHEN, TEILCHEN_NAMES, WORLD, artefactsOn, cleanColour,
  cleanProfile, currentPlanets, dropChance, factoryProfile, isFactoryPlanets, onPlanets, resetPlanet, resetPlanets, seedNow, setTestRun,
  shapeMap, updatePlanets, waveList, type PlanetProfile, type PlanetSet, type TagNacht, type Teilchen,
} from '../game/planetprofile.ts';
import { PLANETS } from './lobbydata.ts';
import type { GmDeps } from './gm.ts';
import { chev, choice, de, esc, liste, pct, regler, round2, seite, state, sw, check, textField, type AuswahlEintrag, type ReglerWert, type Seite } from './gmseite.ts';
import './gmplaneten.css';

export interface GmPlanetenDeps extends GmDeps {
  /** die Artbilder (die Porträts der HUD); ohne sie ein farbiger Punkt */
  art?: Pick<Portraits, 'species'>;
  /** gleich dieses Profil offen zeigen (der Rückweg aus der Werkstatt) */
  planet?: string;
  /** „Werte bearbeiten“: die Alien-Werkstatt auf dieser Art; ihr „Zurück“ kommt zu diesem Planeten zurück */
  werte(sp: Species, planet: string): void;
  /** nach `setTestRun`: die HUD schließt die Seite und startet das Spiel */
  testlauf(): void;
}

type Tab = 'klima' | 'welt' | 'gegner' | 'wellen';
const TABS: readonly (readonly [Tab, string])[] = [['klima', 'Klima'], ['welt', 'Welt'], ['gegner', 'Gegner'], ['wellen', 'Wellen & Artefakte']];
/** was zuletzt offen war (bleibt, solange das Spiel in diesem Tab läuft) */
let lastPlanet: string | null = null;
let lastTab: Tab = 'klima';
let lastSeed = '';

const LILA = '#c89aff';
const ARTEN = Object.keys(BASE_SPECIES) as Species[];
const W = HALF_X * 2, H = HALF_Z * 2;
const spName = (sp: Species) => BASE_SPECIES[sp].name;
const spColour = (sp: Species) => BASE_SPECIES[sp].colour;
const planetDef = (id: string) => PLANETS.find((p) => p.id === id);
const isTab = (v: string): v is Tab => TABS.some(([t]) => t === v);

// ---------------------------------------------------------------- die Zahlen (Regler, src/ui/gmregler.ts)
type Prof = PlanetProfile;
/** wie eine Zahl aussieht (Teil des ReglerWerts): Einheit, Faktor-Zeichen, Wort für besondere Werte, Kreis, Kurve */
type Zeig = Pick<ReglerWert, 'mal' | 'einheit' | 'vor' | 'wort' | 'rund' | 'kurve' | 'stellen'>;
interface ZahlDef {
  get(p: Prof): number | undefined;
  set(p: Prof, v: number): void;
  /** Grenzen (aus LIMITS) */
  lim: readonly [number, number];
  /** Schritt für Plus/Minus */
  s: number;
  /** Raster für Ziehen und Eintippen: die Bereinigung (planetprofile.ts `num`) rundet auf 2 Stellen, ganze Zahlen (`int`) bleiben ganz */
  fein: number;
  zeig: Zeig;
  /** der Werkswert (Standard: `get` auf dem Werks-Profil; undefined = keine Werk-Marke) */
  werk?(p: Prof, fac: Prof): number | undefined;
  /** gesperrt, wenn die Einstellung gerade nichts tut */
  aktiv?(p: Prof): boolean;
}
const prozent = (v: number) => `${Math.round(v * 100)} %`;
const mal = (v: number) => `×${de(v)}`;
const lim = (k: keyof typeof LIMITS) => LIMITS[k] as readonly [number, number];
const aus0 = (v: number) => (v ? '' : 'aus');
/** Anteile 0–1 als Prozent */
const ANTEIL: Zeig = { mal: 100, einheit: '%' };
const FAKTOR: Zeig = { vor: '×' };
const ZAHLEN: Record<string, ZahlDef> = {
  bodenK: { get: (p) => p.klima.bodenK, set: (p, v) => { p.klima.bodenK = v; }, lim: lim('bodenK'), s: 0.05, fein: 0.01, zeig: ANTEIL },
  nebelK: { get: (p) => p.klima.nebelK, set: (p, v) => { p.klima.nebelK = v; }, lim: lim('nebelK'), s: 0.05, fein: 0.01, zeig: ANTEIL },
  wind: { get: (p) => p.welt.wind.staerke, set: (p, v) => { p.welt.wind.staerke = v; }, lim: lim('wind'), s: 0.05, fein: 0.01, zeig: { ...ANTEIL, wort: aus0 } },
  boeen: { get: (p) => p.welt.wind.boeen, set: (p, v) => { p.welt.wind.boeen = v; }, lim: lim('boeen'), s: 0.05, fein: 0.01, zeig: ANTEIL },
  // die Richtung läuft im Kreis: nach 345° kommt 0° (die Bereinigung hält ganze Grad)
  richtung: { get: (p) => p.welt.wind.richtung, set: (p, v) => { p.welt.wind.richtung = v; }, lim: lim('richtung'), s: 15, fein: 1, zeig: { einheit: '°', rund: 360 } },
  schwerkraft: { get: (p) => p.welt.schwerkraft, set: (p, v) => { p.welt.schwerkraft = v; }, lim: lim('schwerkraft'), s: 0.05, fein: 0.01, zeig: FAKTOR },
  dps: { get: (p) => p.welt.strahlung.dps, set: (p, v) => { p.welt.strahlung.dps = v; }, lim: lim('dps'), s: 0.5, fein: 0.1, zeig: { einheit: '/s', wort: aus0 } },
  eis: { get: (p) => p.welt.eis, set: (p, v) => { p.welt.eis = v; }, lim: lim('eis'), s: 0.05, fein: 0.01, zeig: { ...ANTEIL, wort: aus0 } },
  dauer: { get: (p) => p.welt.tagNacht.dauer, set: (p, v) => { p.welt.tagNacht.dauer = v; }, lim: lim('dauer'), s: 10, fein: 1, zeig: { einheit: 's', kurve: 1.6 }, aktiv: (p) => p.welt.tagNacht.modus === 'wechsel' },
  leben: { get: (p) => p.schwierigkeit.leben, set: (p, v) => { p.schwierigkeit.leben = v; }, lim: lim('leben'), s: 0.05, fein: 0.01, zeig: FAKTOR },
  schaden: { get: (p) => p.schwierigkeit.schaden, set: (p, v) => { p.schwierigkeit.schaden = v; }, lim: lim('schaden'), s: 0.05, fein: 0.01, zeig: FAKTOR },
  tempo: { get: (p) => p.schwierigkeit.tempo, set: (p, v) => { p.schwierigkeit.tempo = v; }, lim: lim('tempo'), s: 0.05, fein: 0.01, zeig: FAKTOR },
  anzahl: { get: (p) => p.wellen.anzahl, set: (p, v) => { p.wellen.anzahl = v; }, lim: lim('anzahl'), s: 1, fein: 1, zeig: {} },
  abstand: { get: (p) => p.wellen.abstand, set: (p, v) => { p.wellen.abstand = v; }, lim: lim('abstand'), s: 1, fein: 1, zeig: { einheit: 's', kurve: 1.6 } },
  spawnrate: { get: (p) => p.wellen.spawnrate, set: (p, v) => { p.wellen.spawnrate = v; }, lim: lim('spawnrate'), s: 0.05, fein: 0.01, zeig: { einheit: 's', kurve: 1.6 } },
  gegnerJeWelle: { get: (p) => p.wellen.gegnerJeWelle, set: (p, v) => { p.wellen.gegnerJeWelle = v; }, lim: lim('gegnerJeWelle'), s: 1, fein: 1, zeig: { wort: (v) => (v ? '' : 'wie Liste') } },
};
/** die Regler je Art (`faktor:zwick`, `zahl:zwick`) und je Strahlungszone (`zoneR:0`) */
function zahlDef(key: string): ZahlDef | null {
  if (Object.hasOwn(ZAHLEN, key)) return ZAHLEN[key];
  const [k, arg] = key.split(':');
  if (k === 'faktor' && ARTEN.includes(arg as Species)) {
    const sp = arg as Species;
    return { get: (p) => p.gegner[sp]?.faktor, set: (p, v) => { p.gegner[sp].faktor = v; }, lim: lim('faktor'), s: 0.1, fein: 0.01, zeig: FAKTOR };
  }
  if (k === 'zahl' && ARTEN.includes(arg as Species)) {
    const sp = arg as Species;
    return { get: (p) => p.gegner[sp]?.zahl, set: (p, v) => { p.gegner[sp].zahl = v; }, lim: lim('zahl'), s: 1, fein: 1, zeig: {} };
  }
  if (k === 'zoneR') {
    const i = Number(arg);
    if (!Number.isInteger(i) || i < 0) return null;
    return {
      get: (p) => p.welt.strahlung.zonen[i]?.r, set: (p, v) => { const z = p.welt.strahlung.zonen[i]; if (z) z.r = v; }, lim: lim('zoneR'), s: 0.5, fein: 0.1, zeig: { einheit: 'm' },
      // ein Werk nur für eine Zone, die genau dort ab Werk liegt (neu gesetzte Zonen haben keins)
      werk: (p, fac) => { const z = p.welt.strahlung.zonen[i]; return z ? fac.welt.strahlung.zonen.find((f) => f.x === z.x && f.z === z.z)?.r : undefined; },
    };
  }
  return null;
}
/** das Werks-Profil (eingefroren, nur lesen) */
const werkProfil = (id: string): Prof => (FACTORY_PLANETS.planets[id] as Prof | undefined) ?? factoryProfile(id);

// ---------------------------------------------------------------- Auswahllisten: Teilchen und Tag/Nacht
const TEILCHEN_TEXT: Record<Teilchen, [string, string]> = {
  keine: ['klare Luft, nichts fliegt', '#8f7fb0'],
  schnee: ['weiße Flocken treiben übers Feld', '#e8f6ff'],
  asche: ['graue Asche rieselt herab', '#b9a49a'],
  leuchten: ['leuchtende Funken schweben', '#e0a8ff'],
  staub: ['Staub fegt in Böen übers Feld', '#ffb27a'],
};

// ---------------------------------------------------------------- die Gegner im Lauf, gerechnet wie sim.ts
interface Zaehlung {
  je: Record<Species, { stufen: number; schwarm: number; gesamt: number }>;
  stufen: number; schwarmJeWelle: number; wellen: number; summe: number;
  /** ein Faktor ergab Brüche: der Lauf würfelt sie mit dem Seed, hier mit 0,5 */
  etwa: boolean;
  /** Stufen, nach denen eine Zufalls-Begegnung kommt (nicht mitgezählt) */
  begegnungen: number;
  /** die Schwarmliste der Karte, ehe der Planet sie formt */
  liste: number;
}
/** wie `new Sim`: `shapeMap` auf der Moosmond-Karte (alle Planeten spielen heute dort), Schwarm `waveList` × Wellen (nur wenn er nicht leer ist) */
function zaehle(p: PlanetProfile): Zaehlung {
  let etwa = false;
  const rnd = () => { etwa = true; return 0.5; };
  const set = currentSet(), karte = mapOf(set, DEFAULT_MAP);
  const form = shapeMap(karte, p, rnd);
  const schwarm = waveList(form.finale.swarm, p);
  const wellen = schwarm.length ? p.wellen.anzahl : 0;
  const je = Object.fromEntries(ARTEN.map((sp) => [sp, { stufen: 0, schwarm: 0, gesamt: 0 }])) as Zaehlung['je'];
  for (const st of form.stages) {
    for (const g of st.groups) for (const sp of g.list) if (je[sp]) je[sp].stufen++;
    for (const gd of st.guardians) if (je[gd.sp]) je[gd.sp].stufen++;
  }
  for (const sp of schwarm) if (je[sp]) je[sp].schwarm++;
  let stufen = 0, summe = 0;
  for (const sp of ARTEN) { const j = je[sp]; j.gesamt = j.stufen + j.schwarm * wellen; stufen += j.stufen; summe += j.gesamt; }
  return { je, stufen, schwarmJeWelle: schwarm.length, wellen, summe, etwa, begegnungen: karte.stages.filter((s) => s.after.on).length, liste: karte.finale.swarm.length };
}

/** die Texte, die beim Ziehen gleich mitlaufen (die Seite baut erst beim Loslassen neu) */
const teileText = (p: PlanetProfile, z: Zaehlung, sp: Species) => {
  const j = z.je[sp];
  return p.gegner[sp]?.an ? `Stufen ${j.stufen} · Schwarm ${j.schwarm}${z.wellen > 1 ? ` × ${z.wellen} Wellen` : ''}` : 'kommt hier nicht vor';
};
const gesamtText = (p: PlanetProfile, z: Zaehlung, sp: Species) => {
  const g = p.gegner[sp];
  if (!g?.an) return '0';
  const etwa = g.modus === 'faktor' && Math.abs(g.faktor - Math.round(g.faktor)) > 1e-6;
  return `${etwa ? '~' : ''}${z.je[sp].gesamt}`;
};
const summeInner = (z: Zaehlung) => `Im Lauf: <b data-summe>${z.etwa ? 'etwa ' : ''}${z.summe}</b> Gegner <small>(Stufen ${z.stufen} + Schwarm ${z.schwarmJeWelle}${z.wellen > 1 ? ` × ${z.wellen} Wellen` : ''})</small>`;
const schwarmInner = (z: Zaehlung) => `Schwarm hier: <b>${z.schwarmJeWelle}</b> je Welle × ${z.wellen} = <b data-schwarm>${z.schwarmJeWelle * z.wellen}</b>${z.etwa ? ' (etwa)' : ''}`;

/** weicht der Planet vom Werk ab (Profil oder wo die Artefakte fallen)? */
const facText = new Map<string, string>();
/** nur das Profil (das setzt „Zurücksetzen“ dieses Planeten zurück) */
function profilGeaendert(id: string, set: PlanetSet): boolean {
  if (!facText.has(id)) facText.set(id, JSON.stringify(cleanProfile(factoryProfile(id), id)));
  return JSON.stringify(set.planets[id]) !== facText.get(id);
}
function geaendert(id: string, set: PlanetSet): boolean {
  return profilGeaendert(id, set) || artefactsOn(id, set).join() !== artefactsOn(id, FACTORY_PLANETS as PlanetSet).join();
}

// ---------------------------------------------------------------- kleine Bilder
const ico = (inner: string) => `<svg class="gp-ico" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const WX = {
  wind: ico('<path d="M3 8h11a3 3 0 1 0-3-3M3 12.5h15a3 3 0 1 1-3 3M3 17h7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  eis: ico('<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.5 4l2.5 2.5L14.5 4M9.5 20l2.5-2.5 2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  strahlung: ico('<path d="M12 12L7 3.34A10 10 0 0 1 17 3.34ZM12 12L22 12A10 10 0 0 1 17 20.66ZM12 12L7 20.66A10 10 0 0 1 2 12Z" fill="currentColor"/><circle cx="12" cy="12" r="2.6" fill="#2a0c38"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  nacht: ico('<path d="M15.5 3.2a9 9 0 1 0 5.6 13.6A7.2 7.2 0 0 1 15.5 3.2Z" fill="currentColor"/>'),
  tag: ico('<circle cx="12" cy="12" r="4.6" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  wechsel: ico('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor"/>'),
  aus: ico('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.5 17.5l11-11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  teilchen: ico('<circle cx="6" cy="7" r="2.2" fill="currentColor"/><circle cx="16" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="13" r="2.4" fill="currentColor"/><circle cx="19" cy="15" r="1.8" fill="currentColor"/><circle cx="6" cy="18" r="1.6" fill="currentColor"/>'),
  schwer: ico('<path d="M12 3v13M6.5 11l5.5 6 5.5-6M5 21h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  wuerfel: ico('<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.3" cy="8.3" r="1.6" fill="currentColor"/><circle cx="15.7" cy="15.7" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="15.7" cy="8.3" r="1.6" fill="currentColor"/><circle cx="8.3" cy="15.7" r="1.6" fill="currentColor"/>'),
};
const chip = (icon: string, text: string, colour: string) => `<i class="gp-chip" style="--w:${colour}">${icon}<span>${text}</span></i>`;
/** die Wetter-Zeichen eines Profils (nur, was wirkt) */
function wetter(p: PlanetProfile): string {
  const w = p.welt, out: string[] = [];
  if (w.wind.staerke > 0) out.push(chip(WX.wind, `Wind ${prozent(w.wind.staerke)}`, '#bfe8ff'));
  if (w.eis > 0) out.push(chip(WX.eis, `Eis ${prozent(w.eis)}`, '#d8f2ff'));
  if (w.strahlung.dps > 0) out.push(chip(WX.strahlung, `Strahlung ${de(w.strahlung.dps)}/s${w.strahlung.ueberall ? ' überall' : ` · ${w.strahlung.zonen.length} ${w.strahlung.zonen.length === 1 ? 'Zone' : 'Zonen'}`}`, '#ffb04a'));
  if (w.tagNacht.modus === 'nacht') out.push(chip(WX.nacht, 'Nacht', '#cfc0ff'));
  else if (w.tagNacht.modus === 'wechsel') out.push(chip(WX.wechsel, `Tag/Nacht ${w.tagNacht.dauer} s`, '#ffe9a8'));
  else if (w.tagNacht.modus === 'tag') out.push(chip(WX.tag, 'Tag', '#ffe27a'));
  if (p.klima.teilchen !== 'keine') out.push(chip(WX.teilchen, TEILCHEN_NAMES[p.klima.teilchen], '#ffffff'));
  if (w.schwerkraft !== 1) out.push(chip(WX.schwer, `Schwerkraft ${mal(w.schwerkraft)}`, '#aaffea'));
  return out.join('');
}
const schwierigkeitText = (p: PlanetProfile) => {
  const s = p.schwierigkeit;
  const t = ([['Leben', s.leben], ['Schaden', s.schaden], ['Tempo', s.tempo]] as const).filter(([, v]) => v !== 1).map(([l, v]) => `${l} ${mal(v)}`);
  return t.length ? t.join(' · ') : 'Schwierigkeit normal';
};
const artDot = (a: ArtefactId) => `<i class="gp-dot" style="--m:${ARTEFACTS[a].colour}" aria-hidden="true"></i>`;
const ball = (id: string, big = false) => {
  const l = planetDef(id)?.look;
  return `<span class="gp-ball${big ? ' gp-ball-big' : ''}" style="--l:${l?.light ?? '#fff'};--m:${l?.mid ?? '#888'};--d:${l?.dark ?? '#222'};--g:${l?.glow ?? '#fff'}" aria-hidden="true"></span>`;
};
const titel = (id: string) => { const pd = planetDef(id); return `Planet ${pd?.nr ?? '?'} · ${esc(pd?.name ?? id)}`; };
/** die Auswahlliste der Teilchen (Farbpunkt + was man sieht) */
const teilchenListe = (): AuswahlEintrag[] => TEILCHEN.map((t) => ({ v: t, name: TEILCHEN_NAMES[t], text: TEILCHEN_TEXT[t][0], farbe: TEILCHEN_TEXT[t][1] }));
const TAGNACHT_FARBE: Record<TagNacht, string> = { aus: '#8f7fb0', tag: '#ffe27a', nacht: '#cfc0ff', wechsel: '#ffe9a8' };
/** die Auswahlliste Tag/Nacht (Zeichen + was es im Kampf tut) */
const tagNachtListe = (dauer: number): AuswahlEintrag[] => TAGNACHT.map((t) => ({
  v: t, name: TAGNACHT_NAMES[t], symbol: WX[t], farbe: TAGNACHT_FARBE[t],
  text: t === 'aus' ? 'kein Tageslauf, hell wie auf Moosmond'
    : t === 'tag' ? 'immer hell – spielt wie „Aus“'
    : t === 'nacht' ? `dunkler, Gegner sehen bis zu ${Math.round(WORLD.nightSight * 100)} % weniger weit`
    : `ein Tag dauert ${dauer} s, beginnt hell`,
}));

// ---------------------------------------------------------------- das Feld von oben (wie gmbegegnungen.ts: Welt-x nach rechts, Welt-z nach unten)
const METEOR_COLOUR: Record<string, string> = { sterne: '#ffe27a', glut: '#ff7a2a', zeit: '#8fd8ff' };
let terrainCache = '';
function terrain(): string {
  if (terrainCache) return terrainCache;
  const pond = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * TAU, r = pondRadius(a); return `${round2(POND.x + Math.cos(a) * r)},${round2(POND.z + Math.sin(a) * r)}`; }).join(' ');
  const plants = new Set(SPORE_PLANTS.map((p) => `${p.x},${p.z}`));
  const cat = OBSTACLES.filter((o) => !o.low && !plants.has(`${o.x},${o.z}`));
  const c = (cls: string, x: number, z: number, r: number, extra = '') => `<circle class="${cls}" cx="${x}" cy="${z}" r="${round2(r)}"${extra}/>`;
  terrainCache = `<rect class="gb-m-ground" x="${-HALF_X}" y="${-HALF_Z}" width="${W}" height="${H}" rx="1.6"/>`
    + `<rect class="gb-m-edge" x="${-(HALF_X - EDGE)}" y="${-(HALF_Z - EDGE)}" width="${W - 2 * EDGE}" height="${H - 2 * EDGE}" rx="0.8"/>`
    + `<polygon class="gb-m-pond" points="${pond}"/>`
    + STALKS.map(([x, z, s]) => c('gb-m-stalk', x, z, Math.max(0.3, s * 0.22))).join('')
    + BOULDERS.map(([x, z, s]) => c('gb-m-rock', x, z, s * 0.85)).join('')
    + SPORE_PLANTS.map((p) => c('gb-m-plant', p.x, p.z, p.r)).join('')
    + cat.map((o) => c('gb-m-cat', o.x, o.z, o.r)).join('')
    + METEORS.map((m) => c('gb-m-met', m.x, m.z, 0.85, ` style="fill:${METEOR_COLOUR[m.artefact] ?? '#ffe27a'}"`)).join('')
    + c('gb-m-land', LANDING.x, LANDING.z, LANDING_GAP) + c('gb-m-blob', LANDING.x, LANDING.z, 0.8)
    + `<text class="gb-m-label" x="${POND.x}" y="${POND.z + 0.5}">Teich</text>`
    + `<text class="gb-m-label" x="${CATERPILLAR.x + 1}" y="${CATERPILLAR.z + 3.2}">Raupe</text>`
    + `<text class="gb-m-label" x="${LANDING.x}" y="${LANDING.z + LANDING_GAP + 1.5}">Landung</text>`;
  return terrainCache;
}
/** die Strahlungszonen auf dem Feld; ein Tipp setzt eine Zone oder nimmt die getroffene weg */
function zonenSvg(p: PlanetProfile): string {
  const s = p.welt.strahlung;
  const zonen = s.zonen.map((z, i) => `<g class="gp-zone"><circle class="gp-zone-area" cx="${z.x}" cy="${z.z}" r="${z.r}"/><text class="gp-zone-num" x="${z.x}" y="${round2(z.z + 0.45)}">${i + 1}</text></g>`).join('');
  const all = s.ueberall ? `<rect class="gp-zall" x="${-HALF_X}" y="${-HALF_Z}" width="${W}" height="${H}" rx="1.6"/>` : '';
  return `<svg class="gb-map live gp-zmap" viewBox="${-HALF_X} ${-HALF_Z} ${W} ${H}" preserveAspectRatio="xMidYMid meet" data-map data-t="zonen" role="img" aria-label="Das Feld von oben: antippen setzt eine Strahlungszone, Tipp in eine Zone nimmt sie weg">${terrain()}${all}${zonen}</svg>`;
}
/** wo ein Tipp auf die Karte im Feld landet (das Bild behält seine Seiten: `meet`) */
function mapPoint(svg: Element, cx: number, cy: number): { x: number; z: number } | null {
  const r = svg.getBoundingClientRect();
  if (!(r.width > 0) || !(r.height > 0)) return null;
  const s = Math.min(r.width / W, r.height / H);
  const ox = r.left + (r.width - W * s) / 2, oy = r.top + (r.height - H * s) / 2;
  const x = -HALF_X + (cx - ox) / s, z = -HALF_Z + (cy - oy) / s;
  return Number.isFinite(x) && Number.isFinite(z) ? { x: round2(x), z: round2(z) } : null;
}
/** das Richtungs-Rad: der Pfeil zeigt, wohin der Wind weht (0° = +z = zum Spieler = nach unten, 90° = +x = nach rechts) */
function roseSvg(p: PlanetProfile): string {
  const w = p.welt.wind, a = (w.richtung * Math.PI) / 180, dx = Math.sin(a), dy = Math.cos(a);
  const tip = [dx * 0.8, dy * 0.8], tail = [-dx * 0.62, -dy * 0.62], base = [dx * 0.42, dy * 0.42], px = -dy * 0.24, py = dx * 0.24;
  const ticks = Array.from({ length: 24 }, (_, i) => { const b = (i * 15 * Math.PI) / 180, r0 = i % 6 ? 0.92 : 0.84; return `<line x1="${round2(Math.sin(b) * r0)}" y1="${round2(Math.cos(b) * r0)}" x2="${round2(Math.sin(b))}" y2="${round2(Math.cos(b))}"/>`; }).join('');
  return `<svg class="gp-rose${w.staerke > 0 ? '' : ' gp-rose-calm'}" viewBox="-1.25 -1.25 2.5 2.5" data-map data-t="wind" role="img" aria-label="Windrichtung ${w.richtung} Grad: antippen setzt die Richtung">
    <circle class="gp-rose-ring" r="1"/><g class="gp-rose-tick">${ticks}</g>
    <text class="gp-rose-lab" x="0" y="1.2">zu dir</text>
    <line class="gp-rose-arrow" x1="${round2(tail[0])}" y1="${round2(tail[1])}" x2="${round2(base[0])}" y2="${round2(base[1])}"/>
    <polygon class="gp-rose-head" points="${round2(tip[0])},${round2(tip[1])} ${round2(base[0] + px)},${round2(base[1] + py)} ${round2(base[0] - px)},${round2(base[1] - py)}"/>
  </svg>`;
}

// ---------------------------------------------------------------- Farb-Vorlagen
type FarbFeld = 'boden' | 'licht' | 'nebel' | 'himmel';
const FARB_FELDER: readonly FarbFeld[] = ['boden', 'licht', 'nebel', 'himmel'];
const VORLAGEN: Record<FarbFeld, readonly string[]> = {
  boden: ['#6fd04a', '#d8f2ff', '#ff6a2a', '#c060e0', '#ff9a5a', '#3aa8b8', '#e6d4bc'],
  licht: ['#ffffff', '#e4f4ff', '#ffe2cc', '#cfc0ff', '#fff0e2', '#d8ffe0', '#ffd8f0'],
  nebel: ['#8affc8', '#bfe8ff', '#ff7a3a', '#3a1a7a', '#b88aff', '#ffd35a', '#2a2a3a'],
  himmel: ['#1c0f2a', '#14284a', '#2a0c14', '#0c0620', '#241a40', '#06201c', '#000000'],
};
const FARB_NAMEN: Record<FarbFeld, [string, string]> = {
  boden: ['Boden', 'färbt den Boden um (Stärke darunter)'],
  licht: ['Licht', 'tönt das ganze Bild; Weiß = keine Tönung'],
  nebel: ['Nebel', 'Dunst in der Ferne (Stärke darunter)'],
  himmel: ['Himmel', 'die Farbe hinter allem'],
};

// ---------------------------------------------------------------- die Seite
/** Baut die Seite in `root` (das Overlay der HUD) und gibt zurück, was alles beendet. */
export function mountGmPlaneten(root: HTMLElement, d: GmPlanetenDeps): () => void {
  const { audio } = d;
  const ui = {
    planet: d.planet && PLANET_IDS.includes(d.planet) ? d.planet : lastPlanet && PLANET_IDS.includes(lastPlanet) ? lastPlanet : null as string | null,
    seed: lastSeed,
  };
  lastPlanet = ui.planet;
  let S: Seite | null = null;
  let own = false;
  /** getippter Klima-Text, noch nicht gespeichert (beim Verlassen des Felds, mit der nächsten Änderung oder beim Schließen) */
  let pending: { id: string; v: string } | null = null;

  const profil = (): PlanetProfile | null => (ui.planet ? currentPlanets().planets[ui.planet] ?? null : null);
  const ask = (key: string, q: string, yes: string) => (S ? S.ask(key, q, yes) : '');
  const pic = (sp: Species) => {
    const url = d.art?.species?.[sp];
    return url ? `<img class="gb-face" src="${esc(url)}" alt="" style="--c:${spColour(sp)}">` : `<i class="gb-face gb-nopic" style="--c:${spColour(sp)}" aria-hidden="true"></i>`;
  };
  /** der Regler-Wert einer Zahl jetzt (gesperrt, wenn die Einstellung gerade nichts tut) */
  const reglerWert = (key: string): ReglerWert | null => {
    const p = profil(), def = zahlDef(key);
    if (!p || !def) return null;
    const v = def.get(p);
    if (v === undefined) return null;
    const fac = werkProfil(p.id), werk = def.werk ? def.werk(p, fac) : def.get(fac);
    return { v, lo: def.lim[0], hi: def.lim[1], s: def.s, fein: def.fein, ...def.zeig, ...(werk === undefined ? {} : { werk }), aus: !!def.aktiv && !def.aktiv(p) };
  };
  /** ein Regler aus der Tabelle */
  const rg = (key: string, label: string, sub = '', extra = '') => {
    const w = reglerWert(key);
    return w ? regler(key, w, { label, sub, extra }) : '';
  };

  // ------------------------------------------------------------ ändern: immer über updatePlanets (bereinigt + gespeichert)
  const commit = (fn: (dr: PlanetSet) => void): boolean => {
    if (S?.stopped) return false;
    own = true;
    try {
      updatePlanets((dr) => {
        if (pending) { const pp = dr.planets[pending.id]; if (pp) pp.klima.text = pending.v; pending = null; }
        fn(dr);
      });
    } finally { own = false; }
    return true;
  };
  /** eine Änderung am offenen Planeten */
  const change = (fn: (p: PlanetProfile, dr: PlanetSet) => void): boolean => {
    const id = ui.planet;
    if (!id) return false;
    return commit((dr) => { const p = dr.planets[id]; if (p) fn(p, dr); });
  };
  const syncTools = () => { const t = root.querySelector<HTMLElement>('[data-tools]'); if (t) t.innerHTML = toolsHtml(); };

  // ------------------------------------------------------------ Übersicht
  const overviewHtml = () => {
    const set = currentPlanets();
    const cards = PLANETS.map((pd) => {
      const p = set.planets[pd.id];
      if (!p) return '';
      const z = zaehle(p), arts = artefactsOn(pd.id, set), mod = geaendert(pd.id, set);
      return `<button type="button" class="gb-card gp-planet" data-act="planet" data-v="${esc(pd.id)}" style="--c:${pd.look.glow}">
        ${ball(pd.id)}
        <span class="gp-ptxt">
          <b>${titel(pd.id)}</b>
          <small>${esc(p.klima.text)}</small>
          <span class="gp-tags">${pd.open ? '<i class="gp-tag gp-open">offen</i>' : '<i class="gp-tag gp-lock">gesperrt</i>'}${mod ? '<i class="gp-tag gp-mod">geändert</i>' : ''}</span>
          <span class="gp-sum">${schwierigkeitText(p)}</span>
          <span class="gp-sum">${z.etwa ? 'etwa ' : ''}<b>${z.summe}</b> Gegner im Lauf${z.wellen > 1 ? ` · ${z.wellen} Wellen` : ''}</span>
          <span class="gp-wx">${wetter(p) || '<i class="gp-chip gp-calm"><span>ruhiges Wetter</span></i>'}</span>
          <span class="gp-wx">${arts.length ? arts.map((a) => `<i class="gp-chip">${artDot(a)}<span>${ARTEFACTS[a].name}</span></i>`).join('') : '<i class="gp-chip gp-calm"><span>keine Artefakte</span></i>'}</span>
        </span>
        ${chev()}
      </button>`;
    }).join('');
    return `<p class="gb-lead">Fünf Planeten, jeder mit eigenem Klima, eigenen Regeln und Gegnern. Tippe einen an, um ihn einzustellen oder gleich zu testen.</p>
      <div class="gp-grid">${cards}</div>
      <p class="gb-hint gb-fin">Ehrlich: Alle Planeten spielen heute auf demselben Feld (Moosmond-Karte), mit ihren eigenen Regeln, Farben und Gegnern.</p>`;
  };

  // ------------------------------------------------------------ Profil: die vier Reiter
  const box = (title: string, inner: string, cls = '') => `<section class="gb-card gb-sec gp-box${cls ? ` ${cls}` : ''}"><h4>${title}</h4>${inner}</section>`;

  const klimaHtml = (p: PlanetProfile) => {
    const fac = factoryProfile(p.id).klima;
    const farbe = (f: FarbFeld) => {
      const now = p.klima[f];
      const list = [...new Set([fac[f], ...VORLAGEN[f]])].slice(0, 7);
      const own = !list.includes(now);
      return `<div class="gp-colrow"><span class="gp-collab"><b>${FARB_NAMEN[f][0]}</b><small>${FARB_NAMEN[f][1]}</small></span>
        <div class="gp-swatches" role="group" aria-label="${FARB_NAMEN[f][0]}: Farbe">
          ${list.map((c) => `<button type="button" class="gp-swatch${c === now ? ' sel' : ''}" style="--s:${c}" data-act="farbe" data-t="${f}" data-v="${c}" aria-pressed="${c === now}" aria-label="${FARB_NAMEN[f][0]} ${c}${c === fac[f] ? ' (Werk)' : ''}"></button>`).join('')}
          <label class="gp-pick${own ? ' sel' : ''}" style="--s:${now}" title="Eigene Farbe"><input type="color" class="gp-colour" data-color="${f}" value="${now}" aria-label="${FARB_NAMEN[f][0]}: eigene Farbe wählen"></label>
        </div></div>`;
    };
    return box('Stimmung', `${textField('klima', p.klima.text, 'Klima-Text (Zeile im Banner und hier)', LIMITS.text, 'leer = kein Text')}
        <div class="gb-num"><span>Teilchen in der Luft</span>${liste('teilchen', 'klima', p.klima.teilchen, teilchenListe(), 'Teilchen in der Luft')}</div>`)
      + box('Farben', `${farbe('boden')}<div class="gp-nums">${rg('bodenK', 'Boden-Umfärbung', '0 % = wie Moosmond')}</div>
        ${farbe('licht')}${farbe('nebel')}<div class="gp-nums">${rg('nebelK', 'Nebel', '0 % = kein Dunst')}</div>
        ${farbe('himmel')}
        <p class="gb-hint">Nur das Aussehen im Kampf; die Regeln stehen unter „Welt“. Die Farben sieht man erst im Lauf (Testlauf unten).</p>`);
  };

  const weltHtml = (p: PlanetProfile) => {
    const w = p.welt, s = w.strahlung;
    const zonen = s.zonen.map((z, i) => `<div class="gp-zrow"><span class="gp-znum" aria-hidden="true">${i + 1}</span>${rg(`zoneR:${i}`, `Radius Zone ${i + 1}`, `bei ${de(z.x, 1)} / ${de(z.z, 1)}`)}<button type="button" class="gb-x" data-act="zone-weg" data-t="${i}" aria-label="Zone ${i + 1} entfernen">×</button></div>`).join('');
    return box('Wind', `<div class="gp-windrow">${roseSvg(p)}<div class="gp-nums gp-windsteps">
          ${rg('wind', 'Windstärke', '0 % = Windstille')}${rg('boeen', 'Böen', 'schwellen auf und ab')}${rg('richtung', 'Richtung', 'wohin er weht – läuft im Kreis')}
        </div></div>
        <p class="gb-hint">Tippe aufs Rad: der Pfeil zeigt, wohin der Wind weht (0° = zum Spieler, auf der Karte nach unten; 90° = nach rechts). Bei voller Stärke schiebt er Blob und Gegner mit ${de(WORLD.wind)} m/s, Flieger ×${de(WORLD.windFly)}, den Peckmo ×${de(WORLD.windHeavy)}, Schüsse ×${de(WORLD.windShot)}.</p>`)
      + box('Schwerkraft', `<div class="gp-nums">${rg('schwerkraft', 'Schwerkraft', '×1 = wie Moosmond')}</div>
        <p class="gb-hint">Weniger: Treffer schleudern weiter, Sprünge und Stürze gehen weiter, Flieger sind schneller. Mehr: alles bleibt kürzer am Boden.</p>`)
      + box('Strahlung', `<div class="gp-nums">${rg('dps', 'Strahlungsschaden', 'Leben je Sekunde, 0 = aus')}</div>
        ${sw(s.ueberall, 'ueberall', 'strahlung', 'Überall', 'Das ganze Feld strahlt (die Zonen zählen dann nicht)')}
        <div class="gb-place"><h5>Zonen <small>${s.zonen.length} / ${LIMITS.zonen}</small></h5>${zonenSvg(p)}
          <p class="gb-hint">Tippe auf eine freie Stelle: dort entsteht eine Zone (Radius ${de(2.5)} m). Tippe in eine Zone: sie ist weg.</p></div>
        ${zonen ? `<div class="gp-zones">${zonen}</div>` : ''}
        ${s.dps > 0 ? '' : '<p class="gb-warn">Die Strahlung ist aus (0/s): Zonen wirken erst mit Schaden.</p>'}
        <p class="gb-hint">Trifft nur den Blob, nicht die Gegner; Panzer schützt nicht, nichts wird geschoben.</p>`)
      + box('Eis', `<div class="gp-nums">${rg('eis', 'Glätte', '0 % = griffig')}</div>
        <p class="gb-hint">Bei vollem Eis gehen ${Math.round(WORLD.iceGrip * 100)} % vom Halt verloren: Blob und Gegner rutschen weiter und drehen langsam.</p>`)
      + box('Tag und Nacht', `${liste('tagnacht', 'welt', w.tagNacht.modus, tagNachtListe(w.tagNacht.dauer), 'Tag und Nacht')}
        <div class="gp-nums">${rg('dauer', 'Dauer eines Tages', w.tagNacht.modus === 'wechsel' ? 'ein ganzer Tag, beginnt hell' : 'nur bei „Tag und Nacht“')}</div>
        <p class="gb-hint">Nacht macht das Bild dunkler und die Gegner sehen bis zu ${Math.round(WORLD.nightSight * 100)} % weniger weit.</p>`);
  };

  const gegnerHtml = (p: PlanetProfile) => {
    const z = zaehle(p), anAn = ARTEN.filter((sp) => p.gegner[sp]?.an).length;
    const foe = (sp: Species) => {
      const g = p.gegner[sp];
      if (!g) return '';
      const ctl = g.an ? `${choice('modus', sp, g.modus, [['faktor', 'Faktor'], ['fest', 'Feste Zahl']], `${spName(sp)}: Zählweise`)}
          ${g.modus === 'faktor' ? rg(`faktor:${sp}`, `${spName(sp)}: Faktor`, 'auf jede Gruppe und Welle') : rg(`zahl:${sp}`, `${spName(sp)}: feste Zahl`, 'Gruppen und Schwarm zusammen, Wächter dazu')}` : '';
      return `<article class="gb-item gp-foe${g.an ? '' : ' gp-off'}" style="--c:${spColour(sp)}">
        <div class="gp-foe-head">${pic(sp)}<span class="gb-htxt"><b>${spName(sp)}</b><small data-teile="${sp}">${teileText(p, z, sp)}</small></span>
          <span class="gp-total" data-total="${sp}"><b>${gesamtText(p, z, sp)}</b><small>im Lauf</small></span></div>
        ${sw(g.an, 'an', sp, g.an ? 'Kommt vor' : 'Kommt nicht vor', g.an && anAn === 1 ? 'die letzte Art – bleibt an' : '')}
        ${ctl}
        <button type="button" class="gb-btn gb-wide" data-act="werte" data-t="${sp}">Werte bearbeiten</button>
      </article>`;
    };
    return box('Schwierigkeit', `<p class="gb-hint">Faktoren auf jeden Gegner dieses Planeten (Stufen, Wächter, Begegnungen, Schwarm). Tempo gilt fürs Laufen und für die Angriffspause.</p>
        <div class="gp-nums">${rg('leben', 'Leben')}${rg('schaden', 'Schaden')}${rg('tempo', 'Tempo')}</div>`)
      + box(`Gegner <small>${anAn} von ${ARTEN.length} Arten</small>`, `<p class="gp-sumline" data-sumzeile>${summeInner(z)}</p>
        <p class="gb-hint">${z.etwa ? 'Ein Faktor ergibt Brüche: der Lauf würfelt sie mit dem Seed, die Zahl hier ist darum „etwa“. ' : ''}${z.begegnungen ? `Dazu kommen bis zu ${z.begegnungen} Zufalls-Begegnungen zwischen den Stufen (nicht mitgezählt; der Faktor gilt auch dort, bei „Feste Zahl“ behalten sie ihre eigene Zahl). ` : 'Zufalls-Begegnungen zwischen den Stufen sind gerade aus. '}„Feste Zahl“ verteilt genau so viele auf die Gruppen der Stufen und den Schwarm; Wächter dieser Art kommen dazu, der Schwarm zählt je Welle.</p>
        <div class="gp-foes">${ARTEN.map(foe).join('')}</div>
        <p class="gb-hint">„Werte bearbeiten“ öffnet die Alien-Werkstatt (Leben, Schaden, Tempo, Reichweite, Angriffspause, Kampfart). Diese Werte gelten auf allen Planeten gleich; „Zurück“ dort führt hierher.</p>`);
  };

  const wellenHtml = (p: PlanetProfile) => {
    const set = currentPlanets(), z = zaehle(p), here = artefactsOn(p.id, set);
    const arts = ARTEFACT_IDS.map((a) => {
      const s = set.artefacts[a], on = s.planeten.includes(p.id);
      const sonst = s.planeten.filter((x) => x !== p.id).map((x) => planetDef(x)?.name ?? x);
      return check(on, 'artefakt', a, `${artDot(a)}${ARTEFACTS[a].name}`, `${ARTEFACTS[a].text}${sonst.length ? ` · auch auf ${sonst.join(', ')}` : ' · sonst nirgends'}`, pct(dropChance(s)));
    }).join('');
    return box('Schwarm am Ende', `<p class="gb-hint">Nach der letzten Stufe bricht der Schwarm um den Blob aus dem Boden – hier in mehreren Wellen.</p>
        <div class="gp-nums">
          ${rg('anzahl', 'Wellen')}
          ${rg('abstand', 'Abstand', 'spätestens; früher, wenn das Feld leer ist')}
          ${rg('spawnrate', 'Nachschub', 'zwischen zwei Neuen einer Welle')}
          ${rg('gegnerJeWelle', 'Gegner je Welle', `0 = wie die Schwarmliste (${z.liste})`)}
        </div>
        <p class="gp-sumline" data-schwarmzeile>${schwarmInner(z)}</p>`)
      + box('Artefakte', `<p class="gb-hint">Was die Meteore hier tragen können. Rechts die Chance je Meteor (Chance × Seltenheit, einstellbar unter „Artefakte“). Trägt ein Meteor eins, das hier nicht fällt, bringt er ein anderes – oder nichts.</p>
        ${arts}
        ${here.length ? '' : '<p class="gb-warn">Hier fällt gerade kein Artefakt: die Meteore bringen nichts.</p>'}`);
  };

  const profilHtml = (p: PlanetProfile, tab: Tab) => {
    const pd = planetDef(p.id), set = currentPlanets(), mod = geaendert(p.id, set);
    const head = `<section class="gb-card gp-phead" style="--c:${pd?.look.glow ?? LILA}">
        <button type="button" class="gb-btn gp-back" data-act="alle"><span class="gp-backarrow" aria-hidden="true">‹</span> Alle Planeten</button>
        <div class="gp-ptitle">${ball(p.id, true)}<div class="gp-ptxt"><h2>${titel(p.id)}</h2><small data-klimatext>${esc(p.klima.text) || '—'}</small>
          <span class="gp-tags">${pd?.open ? '<i class="gp-tag gp-open">offen</i>' : '<i class="gp-tag gp-lock">gesperrt</i>'}${mod ? '<i class="gp-tag gp-mod">geändert</i>' : '<i class="gp-tag">Werk</i>'}</span></div></div>
      </section>`;
    const tabs = `<div class="gb-tabs gs-tabs" role="tablist" aria-label="Bereich" style="--n:${TABS.length}">${TABS.map(([v, l]) => `<button type="button" class="gb-tab" role="tab" data-act="tab" data-v="${v}">${l}</button>`).join('')}</div>`;
    const inner = tab === 'welt' ? weltHtml(p) : tab === 'gegner' ? gegnerHtml(p) : tab === 'wellen' ? wellenHtml(p) : klimaHtml(p);
    const seed = seedNow();
    const test = box('Testlauf', `${pd?.open ? '' : '<p class="gb-warn">Gesperrt – startet trotzdem als Testlauf.</p>'}
        <div class="gp-seedrow">${textField('seed', ui.seed, 'Seed', 10, seed ? `leer = Seed des Sets (${seed})` : 'leer = zufällig', 'numeric')}<button type="button" class="gb-pm gp-dice" data-act="wuerfel" aria-label="Zufälligen Seed würfeln">${WX.wuerfel}</button></div>
        <button type="button" class="gb-btn gb-big gb-wide gp-go" data-act="start">Testlauf starten</button>
        <p class="gb-hint">Gleicher Seed + gleicher Planet + gleiche Einstellungen = derselbe Kampf. Alle Planeten spielen heute auf demselben Feld (Moosmond-Karte), mit ihren eigenen Regeln, Farben und Gegnern.</p>`, 'gp-test');
    const reset = box('Nur diesen Planeten', `<button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset-planet"${profilGeaendert(p.id, set) ? '' : ' disabled'}>${esc(pd?.name ?? p.id)} auf Werk zurücksetzen</button>
        ${ask('reset-planet', `${esc(pd?.name ?? p.id)} auf die Werkseinstellung zurücksetzen? (Artefakte und Seed bleiben.)`, 'Ja, zurücksetzen')}`);
    const bedien = '<p class="gb-hint">Zahlen: auf der Schiene ziehen, ins Feld tippen oder − / +. Der helle Strich ist das Werk, ein Doppeltipp auf die Schiene stellt es wieder her.</p>';
    return `${head}${tabs}${bedien}${inner}${test}${reset}`;
  };

  const toolsHtml = () => {
    const fac = isFactoryPlanets();
    return `<h3>Alle Planeten</h3>
      ${state(fac)}
      <p class="gb-hint">Jede Änderung ist sofort gespeichert (nur in diesem Browser) und geprüft: Zahlen bleiben in ihren Grenzen, Farben werden gültig, jeder Planet behält mindestens eine Gegnerart.</p>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset-all"${fac ? ' disabled' : ''}>Alle Planeten zurücksetzen</button>
      ${ask('reset-all', 'Alle fünf Planeten, wo die Artefakte fallen und den Seed auf die Werkseinstellung zurücksetzen?', 'Ja, alles zurücksetzen')}`;
  };

  // ------------------------------------------------------------ Handlungen
  const open = (id: string | null) => {
    ui.planet = lastPlanet = id;
    if (S) { S.confirm = null; if (id) S.tab = lastTab; S.render(); S.body.scrollTop = 0; }
  };
  const map = (el: SVGElement, x: number, y: number) => {
    const p = profil();
    if (!p) return;
    if (el.dataset.t === 'wind') {
      const r = el.getBoundingClientRect();
      const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < 1) return;
      const deg = ((Math.round(((Math.atan2(dx, dy) * 180) / Math.PI) / 15) * 15) % 360 + 360) % 360;
      audio.play('pick', 0.55, 1 + deg / 720);
      change((pp) => { pp.welt.wind.richtung = deg; });
      if (p.welt.wind.staerke <= 0) S!.say(`Richtung ${deg}° – der Wind ist aber aus (Stärke 0 %).`, 'warn');
      S!.render();
      return;
    }
    if (el.dataset.t !== 'zonen') return;
    const at = mapPoint(el, x, y);
    if (!at) return;
    const zonen = p.welt.strahlung.zonen;
    let hit = -1;
    zonen.forEach((z, i) => { if (Math.hypot(at.x - z.x, at.z - z.z) < z.r) hit = i; });
    if (hit >= 0) {
      audio.play('crack', 0.35, 1.3);
      change((pp) => { pp.welt.strahlung.zonen.splice(hit, 1); });
      S!.say(`Zone ${hit + 1} entfernt.`);
    } else {
      if (zonen.length >= LIMITS.zonen) { S!.refuse(`Höchstens ${LIMITS.zonen} Zonen – tippe in eine, um sie zu entfernen.`, el); return; }
      audio.play('pick', 0.6, 1.1);
      change((pp) => { pp.welt.strahlung.zonen.push({ x: at.x, z: at.z, r: 2.5 }); });
      S!.say(p.welt.strahlung.dps > 0 ? `Zone ${zonen.length + 1} gesetzt.` : `Zone ${zonen.length + 1} gesetzt – die Strahlung ist aber aus (0/s).`, p.welt.strahlung.dps > 0 ? 'good' : 'warn');
    }
    S!.render();
  };

  const act = (a: string, el: HTMLElement) => {
    const t = el.dataset.t ?? '', v = el.dataset.v ?? '';
    const Sx = S!;
    switch (a) {
      case 'planet':
        if (!PLANET_IDS.includes(v)) return;
        audio.play('reveal', 0.4, 1.15);
        Sx.spark(el, planetDef(v)?.look.glow);
        open(v);
        return;
      case 'alle':
        audio.play('tap', 0.7, 0.9);
        open(null);
        return;
      case 'teilchen':
        if (!(TEILCHEN as readonly string[]).includes(v)) return;
        audio.play('tap', 0.6, 1.1);
        change((p) => { p.klima.teilchen = v as Teilchen; });
        Sx.render();
        return;
      case 'farbe': {
        if (!(FARB_FELDER as readonly string[]).includes(t)) return;
        audio.play('pick', 0.5, 1.2);
        change((p) => { p.klima[t as FarbFeld] = cleanColour(v, p.klima[t as FarbFeld]); });
        Sx.render();
        return;
      }
      case 'ueberall':
        audio.play('tap', 0.7, 1.05);
        change((p) => { p.welt.strahlung.ueberall = !p.welt.strahlung.ueberall; });
        Sx.render();
        return;
      case 'zone-weg': {
        const i = Number(t);
        audio.play('crack', 0.35, 1.3);
        change((p) => { if (Number.isInteger(i)) p.welt.strahlung.zonen.splice(i, 1); });
        Sx.render();
        return;
      }
      case 'tagnacht':
        if (!(TAGNACHT as readonly string[]).includes(v)) return;
        audio.play('tap', 0.6, 1.1);
        change((p) => { p.welt.tagNacht.modus = v as TagNacht; });
        Sx.render();
        return;
      case 'an': {
        const p = profil(), sp = t as Species;
        if (!p || !p.gegner[sp]) return;
        if (p.gegner[sp].an && ARTEN.filter((s) => p.gegner[s]?.an).length <= 1) {
          Sx.refuse('Nie ohne Gegner: mindestens eine Art bleibt an. Schalte erst eine andere an.', el);
          return;
        }
        audio.play(p.gegner[sp].an ? 'tap' : 'grow', 0.6, p.gegner[sp].an ? 0.9 : 1.1);
        change((pp) => { pp.gegner[sp].an = !pp.gegner[sp].an; });
        Sx.render();
        return;
      }
      case 'modus':
        if (v !== 'faktor' && v !== 'fest') return;
        audio.play('tap', 0.6, 1.1);
        change((p) => { const g = p.gegner[t as Species]; if (g) g.modus = v; });
        Sx.render();
        return;
      case 'werte': {
        const id = ui.planet;
        if (!id || !ARTEN.includes(t as Species)) return;
        audio.play('tap', 0.8, 1.1);
        if (pending) commit(() => {});
        d.werte(t as Species, id);
        return;
      }
      case 'artefakt': {
        const id = ui.planet, art = t as ArtefactId;
        if (!id || !ARTEFACT_IDS.includes(art)) return;
        const on = currentPlanets().artefacts[art].planeten.includes(id);
        audio.play(on ? 'tap' : 'artefact', 0.5, on ? 0.9 : 1.1);
        commit((dr) => {
          const s = dr.artefacts[art];
          s.planeten = on ? s.planeten.filter((x) => x !== id) : [...s.planeten, id];
        });
        Sx.render();
        return;
      }
      case 'wuerfel':
        audio.play('pick', 0.6, 1.3);
        ui.seed = lastSeed = String(1 + Math.floor(Math.random() * 999_999));
        Sx.render();
        Sx.say(`Seed ${ui.seed}`);
        return;
      case 'start': {
        const id = ui.planet;
        if (!id) return;
        const txt = ui.seed.trim();
        let seed: number | undefined;
        if (txt) {
          const n = Number(txt);
          if (!/^\d+$/.test(txt) || n < LIMITS.seed[0] || n > LIMITS.seed[1]) {
            Sx.refuse(`Der Seed ist eine ganze Zahl von ${LIMITS.seed[0]} bis ${LIMITS.seed[1].toLocaleString('de-DE')} – oder leer.`, root.querySelector('[data-text="seed"]') ?? el);
            return;
          }
          seed = n;
        }
        if (pending) commit(() => {});
        if (!setTestRun({ planet: id, seed })) { Sx.refuse('Dieser Planet lässt sich nicht starten.', el); return; }
        audio.play('artefact', 0.7, 1);
        Sx.spark(el);
        d.testlauf();
        return;
      }
    }
  };

  const answer = (key: string) => {
    const id = ui.planet;
    own = true;
    try {
      if (key === 'reset-planet' && id) {
        if (pending?.id === id) pending = null;
        resetPlanet(id);
        audio.play('reveal', 0.5, 0.9);
        S!.say(`${planetDef(id)?.name ?? id} ist wieder auf Werk.`, 'good');
      } else if (key === 'reset-all') {
        pending = null;
        resetPlanets();
        audio.play('reveal', 0.5, 0.9);
        S!.say('Alle Planeten sind wieder auf Werk.', 'good');
      }
    } finally { own = false; }
  };

  // ------------------------------------------------------------ Regler: schreiben (ohne zu zeichnen), die gerechneten Zahlen ziehen gleich mit
  const nachziehen = () => {
    const p = profil();
    if (!p || !root.querySelector('[data-total], [data-sumzeile], [data-schwarmzeile]')) return;
    const z = zaehle(p);
    for (const sp of ARTEN) {
      const b = root.querySelector(`[data-total="${sp}"] b`), t = root.querySelector(`[data-teile="${sp}"]`);
      if (b) b.textContent = gesamtText(p, z, sp);
      if (t) t.textContent = teileText(p, z, sp);
    }
    const sum = root.querySelector('[data-sumzeile]'), schwarm = root.querySelector('[data-schwarmzeile]');
    if (sum) sum.innerHTML = summeInner(z);
    if (schwarm) schwarm.innerHTML = schwarmInner(z);
  };
  const setze = (key: string, v: number): boolean => {
    const p = profil(), def = zahlDef(key);
    if (!p || !def || (def.aktiv && !def.aktiv(p)) || def.get(p) === undefined || def.get(p) === v) return false;
    if (!change((pp) => def.set(pp, v))) return false;
    nachziehen();
    return true;
  };

  // ------------------------------------------------------------ Felder
  const input = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const k = el.dataset.text;
    if (k === 'klima' && ui.planet) pending = { id: ui.planet, v: el.value };
    else if (k === 'seed') ui.seed = lastSeed = el.value;
    else if (el.dataset.color) (el.closest('.gp-pick') as HTMLElement | null)?.style.setProperty('--s', el.value);
  };
  const changed = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const k = el.dataset.text;
    if (k === 'klima') {
      const id = pending?.id ?? ui.planet;
      commit(() => {});
      const now = id ? currentPlanets().planets[id]?.klima.text ?? '' : '';
      if (el.value !== now) el.value = now;
      const lab = root.querySelector('[data-klimatext]');
      if (lab) lab.textContent = now || '—';
      syncTools();
      return;
    }
    const f = el.dataset.color as FarbFeld | undefined;
    if (f && (FARB_FELDER as readonly string[]).includes(f)) {
      const v = el.value;
      audio.play('pick', 0.5, 1.2);
      change((p) => { p.klima[f] = cleanColour(v, p.klima[f]); });
      S!.render();
    }
  };

  S = seite(root, d, {
    colour: LILA,
    icon: ICON.planet(),
    title: 'Planeten',
    lead: 'Klima, Weltregeln, Gegner und Wellen je Planet – und gleich testen. Neue Läufe spielen mit diesem Stand.',
    line: 'Game Master · Planeten',
    tab: lastTab,
  }, {
    draw(tab) {
      const p = profil();
      if (!p) return overviewHtml();
      return profilHtml(p, isTab(tab) ? tab : 'klima');
    },
    tools: toolsHtml,
    act,
    wert: reglerWert,
    setze,
    answer,
    input,
    change: changed,
    map,
    escape() {
      if (!ui.planet) return false;
      audio.play('tap', 0.7, 0.9);
      ui.planet = lastPlanet = null;
      return true;
    },
    tabbed(tab) { if (isTab(tab)) lastTab = tab; },
    closing() { if (pending) commit(() => {}); },
  });
  const seiteS = S;
  // eine Änderung von außen (ein Testprofil geladen, ein anderer Teil des Spiels): neu zeichnen
  const stopListen = onPlanets(() => { if (!own && !seiteS.stopped) seiteS.render(); });

  return () => {
    seiteS.stop();
    stopListen();
  };
}
