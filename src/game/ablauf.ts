/** Gespräch 10, Phase 3 (Schritt 5): der ganze Ablauf eines Spieler-Laufs auf Planet 1 – rein, ohne Bild.
 *
 *   Lobby → Heldenwahl → Landung → Stufe 1 (erste Welle mit Tutorial, src/ui/tutorial.ts) → Wellen + Werte-Level-ups → Wahl 1 aus 3
 *   Mutationen → Stufe 2 → Wellen + Level-ups → Elitegegner → Mutationsverbesserung → kurze Testwelle → Ergebnis (Sieg) /
 *   Tod → Niederlage. Danach Neustart oder Heldenwechsel.
 *
 * Alle Zahlen stehen in src/game/helden.ts (`ABLAUF`, `ATTR_UP`). Hier: die Schritte daraus (`ablaufSchritte`), der Stufenplan für die
 * Anzeige (`ablaufPlan`), das Angebot eines Werte-Level-ups (`attrAngebot`) und was als Nächstes über dem Kampf steht (`naechsteWahl` –
 * dieselbe Regel, die src/game/game.ts benutzt und tools/ablauf-check.mts prüft). Die Sim (src/game/sim.ts, Option `ablauf`) spielt die
 * Schritte: eine Welle nach der anderen, eine Wahl hält sie an, bis gewählt ist. */
import type { GegnerTypId } from './gegnertypen.ts';
import { ABLAUF, ATTR_IDS, ATTR_WAHL, ZUFALL_PLUS, type AttrId } from './helden.ts';
import { planetNr, type StufenPlan } from './stufen.ts';

export type WahlArt = 'mutation' | 'verbesserung';
export type KampfArt = 'welle' | 'elite' | 'test';
/** ein Schritt des Ablaufs. `stufe` ab 0. Kampf: diese Arten (je eine) auf `level`; `nr`/`von`: die wievielte Welle der Stufe; `tempo`:
 * so viel öfter greifen ihre Gegner an (Runde 3, Schritt 4: die Steigerung in der Stufe, helden.ts `AblaufWelle.tempo`) */
export type Schritt =
  | { art: KampfArt; stufe: number; nr: number; von: number; arten: GegnerTypId[]; level: number; tempo: number }
  | { art: 'wahl'; wahl: WahlArt; stufe: number };

/** wie viele Gegner ein Schritt bringt (die Elite mitgezählt) */
export const schrittGroesse = (s: Schritt): number => (s.art === 'wahl' ? 0 : s.arten.length + (s.art === 'elite' ? 1 : 0));

/** die Schritte aus `ABLAUF`: alle Wellen jeder Stufe, nach Stufe 1 die Mutationswahl; am Ende der letzten Stufe die Elite, die
 * Mutationsverbesserung und die Testwelle */
export function ablaufSchritte(a: typeof ABLAUF = ABLAUF): Schritt[] {
  const out: Schritt[] = [];
  const last = a.stufen.length - 1;
  a.stufen.forEach((st, si) => {
    const von = st.wellen.length + (si === last ? 1 : 0);
    st.wellen.forEach((w, i) => out.push({ art: 'welle', stufe: si, nr: i + 1, von, arten: [...w.arten], level: w.level, tempo: w.tempo ?? 1 }));
    if (si === 0 && last > 0) out.push({ art: 'wahl', wahl: 'mutation', stufe: si });
  });
  out.push({ art: 'elite', stufe: last, nr: a.stufen[last].wellen.length + 1, von: a.stufen[last].wellen.length + 1, arten: [...a.elite.begleiter], level: a.elite.level, tempo: a.elite.tempo });
  out.push({ art: 'wahl', wahl: 'verbesserung', stufe: last });
  out.push({ art: 'test', stufe: last, nr: 1, von: 1, arten: [...a.test.arten], level: a.test.level, tempo: a.test.tempo ?? 1 });
  return out;
}

/** der Stufenplan für Leiste und Ergebnis: eine Stufe je `ABLAUF.stufen` (Elite und Testwelle gehören zur letzten) */
export function ablaufPlan(planet: string, a: typeof ABLAUF = ABLAUF): StufenPlan {
  return { planet: planetNr(planet), gesamt: a.stufen.length, abschnitte: a.stufen.map((s, i) => ({ art: 'stufe' as const, name: s.name, index: i, nr: i + 1 })) };
}

/** ein Werte-Level-up: `ATTR_WAHL` verschiedene der sieben, zufällig (aus `rnd`) */
export function attrAngebot(rnd: () => number, n = ATTR_WAHL): AttrId[] {
  const pool = [...ATTR_IDS], out: AttrId[] = [];
  while (out.length < Math.min(n, ATTR_IDS.length)) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}

/** Auftrag 003: die Chance jedes Werts, nach einer Wahl als Zufallswert dazuzukommen. `gewaehlt`: wie oft jeder per Karte gewählt wurde
 * (Zufallsgaben nicht mitgezählt). Jede Wahl hebt den gewählten Wert um genau `ZUFALL_PLUS` (1,5 Pkt.), die sechs anderen geben je ein
 * Sechstel davon ab: pᵢ = 1/7 + `ZUFALL_PLUS` · (7·nᵢ − N)/6, N = alle Wahlen (Summe bleibt 1); unter 0 → 0, dann auf Summe 1 gebracht. */
export function zufallsChancen(gewaehlt: Readonly<Partial<Record<AttrId, number>>>): Record<AttrId, number> {
  const k = ATTR_IDS.length, n = ATTR_IDS.reduce((s, id) => s + (gewaehlt[id] ?? 0), 0);
  const roh = ATTR_IDS.map((id) => Math.max(0, 1 / k + ZUFALL_PLUS * (k * (gewaehlt[id] ?? 0) - n) / (k - 1)));
  const summe = roh.reduce((s, p) => s + p, 0) || 1;
  return Object.fromEntries(ATTR_IDS.map((id, i) => [id, roh[i] / summe])) as Record<AttrId, number>;
}
/** Auftrag 003: der Zufallswert – ein Zug aus `rnd` (genau einer), gewichtet nach `zufallsChancen` */
export function zufallsWert(rnd: () => number, gewaehlt: Readonly<Partial<Record<AttrId, number>>>): AttrId {
  const p = zufallsChancen(gewaehlt);
  let r = rnd();
  for (const id of ATTR_IDS) { r -= p[id]; if (r < 0 && p[id] > 0) return id; }
  return [...ATTR_IDS].reverse().find((id) => p[id] > 0) ?? ATTR_IDS[0];
}

/** was nach einem Kampfschritt über dem Feld steht, in dieser Reihenfolge: erst jedes offene Level-up, dann die Wahl der Stufe */
export function naechsteWahl(s: { pending: number; wahl: WahlArt | null; over: unknown }): 'level' | WahlArt | null {
  if (s.over) return null;
  if (s.pending > 0) return 'level';
  return s.wahl;
}

/** die Überschrift der Karten (Level-up / Mutation / Verbesserung) */
export function wahlKopf(art: 'level' | WahlArt, level: number, stufe: number): { klein: string; titel: string; text: string } {
  if (art === 'mutation') return { klein: `Stufe ${stufe} geschafft`, titel: 'Mutation!', text: 'Wähle eine von drei – sie wächst deinem Blob sofort.' };
  if (art === 'verbesserung') return { klein: 'Elite besiegt', titel: 'Verbessern!', text: 'Mach eine deiner Kräfte stärker.' };
  return { klein: `Level ${level}`, titel: 'Level up!', text: 'Welcher Wert soll wachsen? <em class="zufall-hinweis">+ ein Zufallswert obendrauf</em>' };
}
