/** Auftrag 006 Schritt 3: reine Besuchs-Auflösung für NPC-Begegnungen – eine Station, ein Zeitpunkt, ein eindeutiger Besuchsschlüssel.
 *
 * `npcBegegnungFuerBesuch` nimmt alle zum Ort/Zeitpunkt passenden Begegnungen (in Listenreihenfolge) und wertet jede Chance genau
 * einmal über `loeseBegegnung` mit demselben `seed` und `visitKey` aus. Erscheint ein NPC, ist er das Ergebnis; erscheint keiner
 * (Chance verpasst, Häufigkeit aufgebraucht, Voraussetzung nicht erfüllt oder gar keine Begegnung konfiguriert), bleibt `weiter: true`
 * für den direkten „Weiter“-Knopf. Die Oberfläche (`src/ui/npcdialog.ts`) ruft das einmal beim Öffnen auf und würfelt beim Zeichnen
 * oder Kaufen nicht erneut. */
import type { Sim } from './sim.ts';
import { begegnungenFuerStationEffektiv, type VorschauBegegnungInfo } from './stationen.ts';
import { loeseBegegnung, type NpcErgebnis } from './npcbegegnungen.ts';
import type { NpcBegegnung, NpcDef, NpcZeitpunkt } from './npcs.ts';

export interface NpcBesuchOptionen {
  /** Seed des Laufs (deterministische Chance) */
  seed: number;
  /** Lauf-ID für „einmal pro Run“ und einmalige Belohnungen */
  runId?: string;
  /** eindeutiger Besuchsschlüssel je Besuch (Station + Zeitpunkt + Zähler/Zeit) */
  visitKey: string;
  /** laufende Sim (für Kauf von Heilung/Artefakten und Voraussetzung Mutation im Lauf) */
  sim?: Sim | null;
}
export type NpcBesuchGrund = NpcErgebnis['grund'] | 'keine-begegnung';
export interface NpcBesuchErgebnis {
  konfiguriert: number;
  erscheint: boolean;
  grund: NpcBesuchGrund;
  weiter: true;
  zeitpunkt: NpcZeitpunkt;
  stationId: string;
  planet: string;
  npc: NpcDef | null;
  begegnung: NpcBegegnung | null;
  ergebnis: NpcErgebnis | null;
  ergebnisse: NpcErgebnis[];
  visitKey: string;
}

/** alle aktiven Begegnungen an dieser Station zu diesem Zeitpunkt (Paar aus Begegnung und wirksamem NPC) */
export function npcBegegnungenAmOrt(planet: string, stationId: string, zeitpunkt: NpcZeitpunkt): { begegnung: NpcBegegnung; npc: NpcDef }[] {
  return begegnungenFuerStationEffektiv(stationId, zeitpunkt)
    .filter(({ begegnung }) => begegnung.planet === planet)
    .map(({ begegnung, npc }) => ({ begegnung, npc }));
}
/** gibt es an diesem Ort/Zeitpunkt überhaupt konfigurierte Begegnungen? */
export function npcKonfiguriert(planet: string, stationId: string, zeitpunkt: NpcZeitpunkt): boolean {
  return npcBegegnungenAmOrt(planet, stationId, zeitpunkt).length > 0;
}

/** Chance/Häufigkeit/Voraussetzung einer ganzen Station-Zeitpunkt-Gruppe einmalig auswerten, deterministisch mit `visitKey`. */
export function npcBegegnungFuerBesuch(planet: string, stationId: string, zeitpunkt: NpcZeitpunkt, o: NpcBesuchOptionen): NpcBesuchErgebnis {
  const list = npcBegegnungenAmOrt(planet, stationId, zeitpunkt);
  const basis = { weiter: true as const, zeitpunkt, stationId, planet, visitKey: o.visitKey };
  if (!list.length) {
    return { ...basis, konfiguriert: 0, erscheint: false, grund: 'keine-begegnung', npc: null, begegnung: null, ergebnis: null, ergebnisse: [] };
  }
  const ergebnisse: NpcErgebnis[] = [];
  for (const { begegnung } of list) {
    const r = loeseBegegnung(begegnung.id, {
      seed: o.seed, runId: o.runId, visitKey: o.visitKey, zeitpunkt, sim: o.sim ?? null, planet, stationId,
    });
    ergebnisse.push(r);
    if (r.erscheint) {
      return { ...basis, konfiguriert: list.length, erscheint: true, grund: 'ok', npc: r.npc, begegnung: r.begegnung ?? begegnung, ergebnis: r, ergebnisse };
    }
  }
  const gruende = ergebnisse.map((r) => r.grund);
  const grund: NpcBesuchGrund = gruende.includes('voraussetzung') ? 'voraussetzung'
    : gruende.includes('chance') ? 'chance'
      : gruende.includes('limit') ? 'limit'
        : gruende.includes('zeitpunkt') ? 'zeitpunkt'
          : gruende.find((g) => g !== 'ok') ?? 'keine-begegnung';
  return { ...basis, konfiguriert: list.length, erscheint: false, grund, npc: null, begegnung: null, ergebnis: ergebnisse[0] ?? null, ergebnisse };
}

let besuchNr = 0;
/** eindeutiger Besuchsschlüssel für einen neuen Besuch (Zähler + Zeit); Tests dürfen einen eigenen Schlüssel übergeben */
export function npcBesuchSchluessel(scope: string, stationId: string, zeitpunkt: NpcZeitpunkt, now = Date.now()): string {
  return `${scope}:${stationId}:${zeitpunkt}:${now.toString(36)}:${(++besuchNr).toString(36)}`;
}
