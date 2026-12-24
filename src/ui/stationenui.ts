/** Gemeinsame Texte und kleine Bilder für die Stationskarte (Lobby) und die GM-Seite „Stationen“.
 * Rein: kein DOM, kein three. Die Daten kommen aus der Stationsliste (src/game/stationen.ts), damit die Oberfläche
 * auch mit einer später veränderbaren Stationsliste (Auftrag 006) nur über Kennung, Nummer und Name arbeitet. */
import { STATION_TYP_HINWEIS, STATION_TYP_NAMEN, type StationConfig, type StationTyp } from '../game/stationen.ts';

export type StationZustand = 'gesperrt' | 'verfuegbar' | 'abgeschlossen';

export const STATION_ZUSTAND_TEXT: Readonly<Record<StationZustand, string>> = {
  gesperrt: 'gesperrt',
  verfuegbar: 'verfügbar',
  abgeschlossen: 'abgeschlossen',
};

/** kurze Namen für die Kette in der Lobby (die vollen Namen stehen im Titel/Status und am Rechner) */
const KURZ: Readonly<Record<string, string>> = {
  'Einschlagstelle': 'Einschlag', 'Farnwald': 'Farnwald', 'Sporenmoor': 'Sporenmoor', 'Vergessene Lichtung': 'Lichtung',
  'Wurzelgrab': 'Wurzelgrab', 'Die Brutstätte': 'Brutstätte', 'Herz des Urwalds': 'Urwald',
  'Frostküste': 'Frostküste', 'Sirupfelder': 'Sirupfelder', 'Kristallhain': 'Kristallhain', 'Splitterhöhle': 'Splitterhöhle',
  'Eingefrorene Kolonie': 'Kolonie', 'Geysirschlucht': 'Geysirschlucht', 'Der siebte Frost': 'Siebter Frost',
  'Ascheebene': 'Ascheebene', 'Schwefelfelder': 'Schwefel', 'Glühendes Kohlenmoor': 'Kohlenmoor', 'Basaltgarten': 'Basaltgarten',
  'Schlackengrube': 'Schlacke', 'Magmakammer': 'Magmakammer', 'Der erwachte Kern': 'Kern',
  'Splitterstrand': 'Splitterstrand', 'Quecksilberauen': 'Quecksilber', 'Prismenhain': 'Prismenhain', 'Der Sammler': 'Sammler',
  'Diamantenfeld': 'Diamantenfeld', 'Spiegelkaverne': 'Spiegelkaverne', 'Die Kristallmatrix': 'Matrix',
  'Wolkenriff': 'Wolkenriff', 'Windkanal': 'Windkanal', 'Donnerweide': 'Donnerweide', 'Schwebende Kolonie': 'Kolonie',
  'Das Hexagon': 'Hexagon', 'Die Sturmwand': 'Sturmwand', 'Auge des Sturms': 'Sturmsauge',
};

/** Kurzname für die schmale Kette auf dem Handy; bei neu benannten Stationen der erste Wortteil */
export function stationKurz(name: string): string {
  const k = KURZ[name];
  if (k) return k;
  const first = name.trim().split(/\s+/)[0] ?? name.trim();
  return first.length > 12 ? first.slice(0, 11) + '…' : first;
}

/** Typ in Alltagswörtern (für Statuszeilen und Karten) */
export const stationTypName = (typ: StationTyp): string => STATION_TYP_NAMEN[typ] ?? 'Kampf';
/** kurze Typ-Bezeichnung in Auswahllisten (der Zusatz „geplant, spielt vorerst als Kampf“ steht als Hinweis daneben) */
export const stationTypKurz = (typ: StationTyp): string => ({
  kampf: 'Kampf', boss: 'Bosskampf', npc: 'NPC-Begegnung',
}[typ] ?? 'Kampf');
export const stationTypHinweis = (typ: StationTyp): string => STATION_TYP_HINWEIS[typ] ?? '';
export const stationTypFarbe = (typ: StationTyp): string => ({
  kampf: '#7affd8', boss: '#ff8a5a', npc: '#ffd35a',
}[typ] ?? '#7affd8');

/** ein kleines, eigenes Zeichen je Stationstyp (Farben kommen aus dem umgebenden Text) */
export function stationTypIcon(typ: StationTyp): string {
  const inner = typ === 'npc'
    ? '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5v9M9.2 9.6h4.2a1.8 1.8 0 0 1 0 3.6H9.8a1.8 1.8 0 0 0 0 3.6h4.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'
    : typ === 'boss'
      ? '<path d="M5.5 11.2c0-4 2.8-7 6.5-7s6.5 3 6.5 7c0 2.1-.8 3.5-2.1 4.4v2.7h-2l-.6-1.5h-3.6l-.6 1.5h-2v-2.7c-1.3-.9-2.1-2.3-2.1-4.4Z" fill="currentColor"/><circle cx="9.2" cy="11" r="1.6" fill="#1a0b2e"/><circle cx="14.8" cy="11" r="1.6" fill="#1a0b2e"/><path d="M12 13.6l1.3 1.7h-2.6Z" fill="#1a0b2e"/>'
      : '<path d="M5 19L19 5M14 5h5v5M19 13l-6 6M5 11l4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
  return `<svg class="st-ico" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}

/** die Statuszeile für Karte und Ansagen: nennt Station x/n, Namen, Zustand und Typ in Alltagswörtern */
export function stationZeile(
  nr: number, anzahl: number, name: string, zustand: StationZustand, typ: StationTyp,
): string {
  return `Station ${nr}/${anzahl} · ${name} · ${STATION_ZUSTAND_TEXT[zustand]} · ${stationTypName(typ)}`;
}
/** Kurzfassung für Karten (Name + Typ) */
export function stationKurzZeile(nr: number, anzahl: number, cfg: Pick<StationConfig, 'name' | 'typ'>): string {
  return `Station ${nr}/${anzahl} · ${cfg.name} · ${stationTypKurz(cfg.typ)}`;
}
