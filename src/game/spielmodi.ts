/** Gespräch 7 (Lowkey): zwei Spielmöglichkeiten und die Stationsauswahl beim „Starten“.
 *
 *  - **Expedition:** ein zusammenhängender Lauf über alle sieben Stationen eines Planeten; Mutationen und Artefakte bleiben im Lauf,
 *    zusätzliche Belohnung für einen vollständigen Run.
 *  - **Einzelmission:** eine freigeschaltete Station gezielt wiederholen (DNA, Mutationen, Artefakte farmen), mit Grundcharakter und
 *    permanenten Verbesserungen; Wiederholungen ändern den Freischaltstand nicht.
 *
 * Fortschritt: `ab.stationen.v1` – je Planet `{ abgeschlossen, stationen: 7 × bool }`. Neu: nur Station 1 offen; erster Abschluss von
 * Station n schaltet n+1 dauerhaft frei; Station 7 (Boss) schließt den Planeten ab, dann sind alle sieben offen. Alte/kaputte Stände
 * werden als frischer Stand gelesen; Planet 1 bleibt offen. */
import {
  aendereStationen, frischerFortschritt, istStationPlanet, stationAbschliessen, stationenFortschritt, stationenVon,
  stationOffen, STATIONEN_PRO_PLANET, type PlanetFortschritt, type StationAbschluss,
} from './stationen.ts';
export {
  ersteSpielbareStation as ersteOffene, STATIONEN, STATIONEN_KEY, ladeStationen, onStationen, sanitizeFortschritt as sanitizeStationen,
  stationenFortschritt as stationsStand, stationenPlanetOffen, stationenZurueck as setzeStationenZurueck,
  stationGeschafft as stationFertig, stationOffen as stationFrei,
  type PlanetFortschritt, type StationFortschritt as StationsStand,
} from './stationen.ts';

export type SpielModus = 'expedition' | 'einzelmission';
export const MODI: Readonly<Record<SpielModus, { name: string; text: string; kurz: string }>> = {
  expedition: {
    name: 'Expedition',
    kurz: 'Alle Stationen',
    text: 'Ein zusammenhängender Lauf über alle Stationen des Planeten. Mutationen und Artefakte bleiben bis zum Ende – mit Zusatzbelohnung für einen vollen Run.',
  },
  einzelmission: {
    name: 'Einzelmission',
    kurz: 'Eine Station gezielt',
    text: 'Eine freigeschaltete Station gezielt wiederholen und DNA, Mutationen und Artefakte farmen – mit deinem Grundcharakter und deinen permanenten Verbesserungen.',
  },
};
export const MODUS_IDS: readonly SpielModus[] = ['expedition', 'einzelmission'];
export const EXPEDITION_BONUS = { dna: 50, kristalle: 5 } as const;

export type StationTyp = 'kampf' | 'boss' | 'npc';
export interface StationDef { nr: number; id: string; name: string; typ: StationTyp; kurz: string }
export const TYP_TEXT: Readonly<Record<StationTyp, string>> = { kampf: 'Kampf', boss: 'Bosskampf', npc: 'NPC-Begegnung' };
export const STATION_ANZAHL = STATIONEN_PRO_PLANET;
const planetSchluessel = (p: string) => (istStationPlanet(p) ? p : 'moosmond');
/** die sieben Stationen eines Planeten (feste Kette 1 → 7) */
export function planetStationen(planetId: string): StationDef[] {
  return stationenVon(planetSchluessel(planetId)).map(({ nr, id, name, typ }) => ({ nr, id, name, typ, kurz: name }));
}

// Derselbe v1-Stand wie beim Laden in main.ts und bei der Planetenfreigabe.
// Das Array speichert Freigaben, der Bossabschluss steht in abgeschlossen.
export const leererFortschritt = (): PlanetFortschritt => frischerFortschritt().planeten.moosmond;
export function stationFortschritt(planetId: string): PlanetFortschritt {
  return stationenFortschritt().planeten[planetSchluessel(planetId)];
}
export interface SiegFolge { neuFrei: number | null; planetFertig: boolean; stationFertig: boolean }
function siegFolge(s: StationAbschluss): SiegFolge {
  return { neuFrei: s.neu ? s.naechsteStation : null, planetFertig: s.planetNeu, stationFertig: s.neu };
}
export function schliesseStationAb(planetId: string, nr: number): SiegFolge {
  if (!stationOffen(planetId, nr)) return { neuFrei: null, planetFertig: false, stationFertig: false };
  return siegFolge(stationAbschliessen(planetId, nr));
}
export function schliesseExpeditionAb(planetId: string): SiegFolge {
  if (!istStationPlanet(planetId) || stationFortschritt(planetId).abgeschlossen) {
    return { neuFrei: null, planetFertig: false, stationFertig: false };
  }
  aendereStationen(stand => {
    const p = stand.planeten[planetId];
    p.stationen.fill(true);
    p.abgeschlossen = true;
  });
  return { neuFrei: null, planetFertig: true, stationFertig: true };
}

export interface StartWahl { modus: SpielModus; planet: string; station: number; /** Overnight 01: gewählter Planetengrad für einen vollständigen Planetenversuch */ grad?: 'leicht' | 'mittel' | 'schwer' }
let gewaehlt: StartWahl | null = null;
export function setzeStart(w: StartWahl) {
  // Overnight 01: Station 8/9 und später angelegte Welten nicht bei 7 abschneiden – die tatsächliche Stationszahl zählt.
  const anzahl = Math.max(1, stationenVon(w.planet).length || STATION_ANZAHL);
  const station = w.modus === 'expedition' || !Number.isFinite(w.station) ? 1 : Math.max(1, Math.min(anzahl, Math.round(w.station)));
  const grad = w.grad === 'leicht' || w.grad === 'mittel' || w.grad === 'schwer' ? w.grad : undefined;
  gewaehlt = istStationPlanet(w.planet) && MODUS_IDS.includes(w.modus) ? { modus: w.modus, planet: w.planet, station, ...(grad ? { grad } : {}) } : null;
}
export const aktuelleStartWahl = (): StartWahl | null => (gewaehlt ? { ...gewaehlt } : null);
export const nimmStart = (): StartWahl | null => { const w = gewaehlt; gewaehlt = null; return w; };
