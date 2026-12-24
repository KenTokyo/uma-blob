/** Auftrag 002 (Gespräch 9): sieben Stufen pro Planet – nur das Gerüst, keine Balance.
 *
 * Der Spieler erlebt einen Planeten als feste Folge von Stufen. Jede Stufe ist ein Abschnitt, den der Lauf schon kennt (src/game/sim.ts):
 * eine Stufe der Karte (`MapDef.stages`, `startStage`), die Zufalls-Begegnung danach (`startBetween`), der Schlussschwarm mit allen Wellen
 * (`startFinale` / `launchWave`) und der Endboss (`bossIntro`). Werk Moosmond:
 *   1 Landung · 2 Begegnung · 3 Pilzfeld · 4 Begegnung · 5 Herz des Feldes · 6 Schlussschwarm · 7 Endboss
 * (passt zum Kernplan: Mutationswahl Stufe 1 und 5, Verbesserungen 2/4/6, Endboss 7 – das kommt später).
 *
 * Konfigurierbar nur hier: `STUFEN_PRO_PLANET` ist die Höchstzahl, die der Spieler je sieht. Eine höhere Stufe gibt es nie.
 *
 * Regeln von `stufenPlan` (rein, zieht keine Zufallszahl, ändert nichts am Lauf):
 *   - je Stufe der Karte ein Abschnitt 'stufe' (index = Stufe ab 0) – außer sie ist leer (das Planetenprofil hat alle ihre Arten
 *     abgeschaltet): eine leere Stufe überspringt der Lauf sofort, also zählt sie nicht;
 *   - danach ein Abschnitt 'begegnung' (index = dieselbe Stufe), nur wenn `after.on` UND überhaupt eine Begegnung ziehbar ist: an,
 *     Gewicht > 0, Gegner vorhanden, im Pool (leerer Pool = alle) und wenigstens ein Gegner oder Anführer, den der Planet nicht abschaltet;
 *   - dann 'schwarm', wenn die Schwarmliste nicht leer ist, dann 'boss', wenn der Planet einen Boss hat.
 *   - Nummern: bis `STUFEN_PRO_PLANET` Abschnitte bekommt jeder seine eigene Nummer (1, 2, …); sind es weniger (der GM hat etwas
 *     abgeschaltet), ist die Gesamtzahl eben kleiner („Stufe 2/6“).
 *   - Sind es mehr (der GM hat mehr Stufen gebaut): Schlussschwarm und Endboss am Ende behalten ihre eigenen letzten Nummern, alle Abschnitte
 *     davor teilen sich die übrigen Nummern gleichmäßig und in Folge – mehrere aufeinanderfolgende Abschnitte zählen dann als EINE Stufe
 *     (die überzähligen zur vorigen). Die Anzeige geht so lückenlos von 1 bis `STUFEN_PRO_PLANET`, nie darüber.
 *
 * Im Lauf (sim.ts): `sim.stufe` (1 … gesamt, jeder neue Lauf beginnt bei 1), `sim.stufen` (dieser Plan). Beginnt ein Abschnitt mit höherer
 * Nummer, kommt das Ereignis 'stufe'. Fällt ein Abschnitt zur Laufzeit aus (eine Begegnung ohne Gegner, der GM überspringt), springt
 * die Nummer weiter; sie sinkt nie und steigt nie über `gesamt`.
 */
import { SPECIES, type Species } from './data.ts';
import { freeSpot, stageSize, type EncounterDef, type MapDef, type StageDef } from './encounters.ts';
import type { PlanetProfile } from './planetprofile.ts';
import { planetStationen } from './spielmodi.ts';
import { PLANETS } from '../ui/lobbydata.ts';

/** die Höchstzahl der Stufen eines Planeten (nur hier steht sie) */
export const STUFEN_PRO_PLANET = 7;

export type AbschnittArt = 'stufe' | 'begegnung' | 'schwarm' | 'boss';
/** ein Abschnitt des Laufs: `index` = Stufe der Karte (ab 0) bei 'stufe' und 'begegnung'; `nr` = die Stufe, die der Spieler sieht (ab 1) */
export interface Abschnitt { art: AbschnittArt; name: string; index?: number; nr: number }
/** der Stufenplan eines Laufs: Planetennummer der Lobby, Gesamtzahl der Stufen (1 … `STUFEN_PRO_PLANET`), die Abschnitte in Folge */
export interface StufenPlan { planet: number; gesamt: number; abschnitte: Abschnitt[] }

/** die Nummer des Planeten in der Lobby (src/ui/lobbydata.ts `PLANETS`), unbekannt = 1 */
export const planetNr = (id: string): number => PLANETS.find((p) => p.id === id)?.nr ?? 1;

/** „Stufe 2/7“ */
export const stufeText = (nr: number, gesamt: number): string => `Stufe ${nr}/${gesamt}`;

/** bringt diese Begegnung auf diesem Planeten überhaupt jemanden (ein Gegner oder der Anführer, dessen Art nicht abgeschaltet ist)? */
function bringt(e: EncounterDef, planet: PlanetProfile): boolean {
  const an = (sp: string) => Object.hasOwn(SPECIES, sp) && planet.gegner[sp as Species]?.an !== false;
  return e.enemies.some((q) => Number.isInteger(q.n) && q.n > 0 && an(q.sp)) || (!!e.guardian && an(e.guardian.sp));
}

/** kann nach Stufe `st` eine Begegnung kommen? Wie `pickEncounter` (src/game/encounters.ts), nur ohne Würfel */
export function begegnungZiehbar(st: StageDef, encounters: readonly EncounterDef[], planet: PlanetProfile): boolean {
  if (!st.after.on) return false;
  const pool = st.after.pool.length ? new Set(st.after.pool) : null;
  return encounters.some((e) => e.on && e.weight > 0 && e.enemies.length > 0 && (!pool || pool.has(e.id)) && bringt(e, planet));
}

/** der Stufenplan aus der gespielten Karte (`sim.mapDef`, schon nach dem Planetenprofil geformt), dem Planetenprofil, Boss an/aus und den
 * Begegnungen des Sets. Rein: zieht keine Zufallszahl. Regeln siehe Kopf. */
export function stufenPlan(map: MapDef, planet: PlanetProfile, boss: boolean, encounters: readonly EncounterDef[] = [], max = STUFEN_PRO_PLANET): StufenPlan {
  const roh: Omit<Abschnitt, 'nr'>[] = [];
  map.stages.forEach((st, i) => {
    if (stageSize(st) > 0) roh.push({ art: 'stufe', name: st.name, index: i });
    if (begegnungZiehbar(st, encounters, planet)) roh.push({ art: 'begegnung', name: 'Begegnung', index: i });
  });
  if (map.finale.swarm.length) roh.push({ art: 'schwarm', name: 'Schlussschwarm' });
  if (boss) roh.push({ art: 'boss', name: 'Endboss' });
  const most = Math.max(1, Math.floor(max));
  const nr: number[] = roh.map((_, i) => i + 1);
  if (roh.length > most) {
    // Schwarm und Boss am Ende behalten eigene Nummern (höchstens most − 1, damit vorn wenigstens eine bleibt)
    let tail = 0;
    while (tail < most - 1 && (roh[roh.length - 1 - tail].art === 'schwarm' || roh[roh.length - 1 - tail].art === 'boss')) tail++;
    const front = roh.length - tail, slots = most - tail;
    for (let i = 0; i < front; i++) nr[i] = 1 + Math.floor((i * slots) / front);
    for (let j = 0; j < tail; j++) nr[front + j] = slots + 1 + j;
  }
  const abschnitte = roh.map((a, i) => ({ ...a, nr: nr[i] }));
  return { planet: planetNr(planet.id), gesamt: Math.max(1, nr[nr.length - 1] ?? 1), abschnitte };
}

/** Nur die Laufkopie ergänzen. Auch bei gekürzten Karten stehen vor Schwarm und Boss
 * fünf spielbare Abschnitte. Auf den Werkskarten reicht der reguläre Plan. */
export function expeditionsPlan(map: MapDef, planet: PlanetProfile, encounters: readonly EncounterDef[]): StufenPlan {
  const namen = planetStationen(planet.id);
  const anzahl = Math.max(1, namen.length || STUFEN_PRO_PLANET);
  const schwarm = map.finale.swarm;
  if (!schwarm.length) {
    const art = (Object.keys(SPECIES) as Species[]).find(sp => planet.gegner[sp]?.an !== false) ?? 'zwick';
    schwarm.push(art, art, art);
  }
  let plan = stufenPlan(map, planet, true, encounters, anzahl);
  if (plan.gesamt < anzahl) {
    const fehlend = anzahl - plan.gesamt;
    for (let i = 0; i < fehlend; i++) {
      const nr = plan.abschnitte.length - 2 + i + 1; // vor Schwarm und Boss
      map.stages.push({
        id: `expedition-${nr}`, name: namen[nr - 1]?.name ?? `Station ${nr}`,
        groups: [{ ...freeSpot(0, 0), list: schwarm.slice(0, 4), level: map.finale.level }],
        guardians: [], after: { on: false, pool: [] },
      });
    }
    plan = stufenPlan(map, planet, true, encounters, anzahl);
  }
  for (const a of plan.abschnitte) a.name = namen[a.nr - 1]?.name ?? a.name;
  return plan;
}
