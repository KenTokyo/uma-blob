/** Lowkeys Namensliste (Gespräch 5, Abschnitt „Namensliste von Lowkey (Klang)“): 30 Namen für kommende Aliens, jeder mit dem Charakter, den sein
 * Klang verspricht. Nur der Game Master sieht die Liste mit Namen (src/ui/gmnamen.ts, Kachel „Namensliste“); der UMA-Dex der Spieler zeigt die
 * freien Plätze nur verdeckt als „???“ (src/ui/seiten/uma.ts) – ohne Namen und ohne Charakter.
 *
 * So kommt ein neuer Name dazu oder wird vergeben (nur diese Datei):
 *   - nachreichen: eine Zeile in `NAMEN` (nächste Nummer, `name`, `klang`, `form` und `farbe` für den Platzhalter),
 *   - vergeben: `art` auf die Art aus data.ts setzen (`Species`); die GM-Seite zeigt dann ihr Bild und „vergeben an …“,
 *   - ein Konzept dazu: `konzept` auf die id in src/game/konzepte.ts – ein Tipp auf den Platz öffnet die Konzeptkarte.
 * Namen außerhalb der Liste (die fünf Käfer, die Lowkey eigens benannt hat) stehen in `NAMEN_AUSSER`.
 * Die Namen der Arten im Spiel liest die Seite aus `SPECIES` (data.ts), nie von hier: so sieht man, ob die Umbenennung schon im Spiel ist. */
import type { Species } from './data.ts';

/** wie der Platzhalter eines freien Platzes aussieht (eine Silhouette passend zum Charakter, src/ui/gmnamen.ts `silhouette`) */
export type NamenForm = 'wabbel' | 'panzer' | 'schweber' | 'massig' | 'krabbler' | 'klein' | 'kantig' | 'stachel' | 'geist' | 'blitz';

export interface NamenPlatz {
  /** die Nummer in Lowkeys Liste (1 …) */
  nr: number;
  name: string;
  /** der Charakter, den der Klang des Namens verspricht (Lowkeys Worte) */
  klang: string;
  /** die Silhouette des Platzhalters */
  form: NamenForm;
  /** die Farbe des Platzhalters (passend zum Klang) */
  farbe: string;
  /** vergeben: die Art im Spiel, die so heißt */
  art?: Species;
  /** ein Konzept liegt vor: die id in src/game/konzepte.ts */
  konzept?: string;
}

export const NAMEN: readonly NamenPlatz[] = [
  { nr: 1, name: 'Gwobbler', klang: 'schwabbelig, unbeholfen', form: 'wabbel', farbe: '#b07cff', konzept: 'gwobbler' },
  { nr: 2, name: 'Plobtok', klang: 'plump, gepanzert', form: 'panzer', farbe: '#c49a6c' },
  { nr: 3, name: 'Fluih', klang: 'leicht, schwebend', form: 'schweber', farbe: '#bfe8ff' },
  { nr: 4, name: 'Vroktok', klang: 'aggressiv, kräftig', form: 'massig', farbe: '#ff5a3c' },
  { nr: 5, name: 'Gribber', klang: 'krabbelnd, hinterlistig', form: 'krabbler', farbe: '#e0573a', art: 'nippel' },
  { nr: 6, name: 'Gweup', klang: 'glibberig, würgend', form: 'wabbel', farbe: '#9ad83a' },
  { nr: 7, name: 'Tripie', klang: 'niedlich, verspielt', form: 'klein', farbe: '#ff9ad6' },
  { nr: 8, name: 'Uizuzu', klang: 'mystisch, hypnotisch', form: 'schweber', farbe: '#c58aff' },
  { nr: 9, name: 'Krutnap', klang: 'bissig, territorial', form: 'krabbler', farbe: '#e0a030' },
  { nr: 10, name: 'Sawtnok', klang: 'kantig, gefährlich', form: 'kantig', farbe: '#8fb0d8' },
  { nr: 11, name: 'Mnum', klang: 'verfressen', form: 'massig', farbe: '#ffb15a' },
  { nr: 12, name: 'Bo', klang: 'simpel, niedlich', form: 'klein', farbe: '#7ad8ff' },
  { nr: 13, name: 'Dih', klang: 'klein, flink', form: 'klein', farbe: '#ffcf6a' },
  { nr: 14, name: 'Lö', klang: 'harmlos, sonderbar', form: 'klein', farbe: '#b8f0d0' },
  { nr: 15, name: 'Ghade', klang: 'düster, mysteriös', form: 'geist', farbe: '#7a6ac8' },
  { nr: 16, name: 'Zwuuk', klang: 'elektrisch, nervös', form: 'blitz', farbe: '#f4ff4a' },
  { nr: 17, name: 'Ompf', klang: 'massig, schwerfällig', form: 'massig', farbe: '#a89078' },
  { nr: 18, name: 'Kreesh', klang: 'kreischend, insektoid', form: 'krabbler', farbe: '#c8ff5a' },
  { nr: 19, name: 'Ublu', klang: 'weich, aquatisch', form: 'wabbel', farbe: '#4ab8ff' },
  { nr: 20, name: 'Nü', klang: 'winzig, unscheinbar', form: 'klein', farbe: '#d8d0e8' },
  { nr: 21, name: 'Dromp', klang: 'schwer, trampelnd', form: 'massig', farbe: '#9a7656' },
  { nr: 22, name: 'Wizik', klang: 'flink, unberechenbar', form: 'blitz', farbe: '#5affe0' },
  { nr: 23, name: 'Mruum', klang: 'träge, friedlich', form: 'massig', farbe: '#8ad89a' },
  { nr: 24, name: 'Tzrak', klang: 'stachelig, aggressiv', form: 'stachel', farbe: '#ff4a7a' },
  { nr: 25, name: 'Eep', klang: 'schreckhaft, niedlich', form: 'klein', farbe: '#ffd0a0' },
  { nr: 26, name: 'Gnoff', klang: 'griesgrämig, gedrungen', form: 'panzer', farbe: '#9a8ab0' },
  { nr: 27, name: 'Quwii', klang: 'schwebend, verspielt', form: 'schweber', farbe: '#ff8af0' },
  { nr: 28, name: 'Brutluk', klang: 'brutal, widerstandsfähig', form: 'kantig', farbe: '#d0503c' },
  { nr: 29, name: 'Möpp', klang: 'tollpatschig, rundlich', form: 'wabbel', farbe: '#ffb8c8' },
  { nr: 30, name: 'Oshuun', klang: 'fremdartig, geheimnisvoll', form: 'geist', farbe: '#4affc8' },
];

/** außerhalb der Liste vergeben: Lowkeys Namen für die fünf Käfer (früher Zwick-, Falter-, Panzer-, Spuckkäfer und Heilmade) */
export const NAMEN_AUSSER: readonly { name: string; art: Species }[] = [
  { name: 'Kebo', art: 'zwick' },
  { name: 'Fwuop', art: 'falter' },
  { name: 'Peckmo', art: 'panzer' },
  { name: 'Trisdy', art: 'spucker' },
  { name: 'Gweep', art: 'heiler' },
];

export const istVergeben = (p: NamenPlatz) => !!p.art;
export const freiePlaetze = (): NamenPlatz[] => NAMEN.filter((p) => !p.art);
export const vergebenePlaetze = (): NamenPlatz[] => NAMEN.filter((p) => !!p.art);
export const platz = (nr: number): NamenPlatz | undefined => NAMEN.find((p) => p.nr === nr);
/** Lowkeys Name einer Art (aus der Liste oder außerhalb); undefined, wenn sie noch keinen hat */
export const lowkeyName = (sp: Species): string | undefined => NAMEN.find((p) => p.art === sp)?.name ?? NAMEN_AUSSER.find((n) => n.art === sp)?.name;
