/** Runde 5 (Gespräch 10): Grad der Augmentierung für jede Mutation.
 *
 * Sechs Grade mit festen Farben (Lowkeys Vorgabe):
 *   gewöhnlich (grau) · ungewöhnlich (grün) · selten (blau) · episch (lila) · legendär (gold) · mythisch (rot, sehr selten).
 *
 * Der Grad jedes Teils ergibt sich aus seinem Grundgrad (`MUT_GRAD_BASIS`, Stufe 1) und seiner aktuellen Augmentierungsstufe
 * im Lauf (`sim.parts`, 1–3): jede Stufe über 1 hebt den Grad um genau eine Stufe nach oben, höchstens bis mythisch.
 * Mythisch ist damit sehr selten: nur die eine epische Grundmutation (Platzkapsel) erreicht auf Stufe 3 den roten Grad.
 * Reine Anzeige-/Ordnungslogik – kein Kampfwert, keine Änderung an Angeboten, Balancing oder Fortschritt. */
import type { PartId } from './data.ts';

export type MutationId = Exclude<PartId, 'tackle'>;
export type GradId = 'gewoehnlich' | 'ungewoehnlich' | 'selten' | 'episch' | 'legendaer' | 'mythisch';
export interface GradDef {
  id: GradId;
  /** deutscher Name, wie er in Tooltips, Karten und im Archiv steht */
  name: string;
  /** Farbe des Grades (grau, grün, blau, lila, gold, rot) */
  farbe: string;
  /** Platz in der Leiter (0 = gewöhnlich … 5 = mythisch) */
  index: number;
  /** kurze Farb-/Seltenheitsangabe für Legenden und Vorlesehilfen */
  text: string;
}
export const GRAD_REIHE: readonly GradId[] = ['gewoehnlich', 'ungewoehnlich', 'selten', 'episch', 'legendaer', 'mythisch'];
export const GRAD_INFO: Readonly<Record<GradId, GradDef>> = {
  gewoehnlich: { id: 'gewoehnlich', name: 'Gewöhnlich', farbe: '#aeb8c4', index: 0, text: 'Grau' },
  ungewoehnlich: { id: 'ungewoehnlich', name: 'Ungewöhnlich', farbe: '#4fd65f', index: 1, text: 'Grün' },
  selten: { id: 'selten', name: 'Selten', farbe: '#3f9bff', index: 2, text: 'Blau' },
  episch: { id: 'episch', name: 'Episch', farbe: '#b45cff', index: 3, text: 'Lila' },
  legendaer: { id: 'legendaer', name: 'Legendär', farbe: '#ffc12e', index: 4, text: 'Gold' },
  mythisch: { id: 'mythisch', name: 'Mythisch', farbe: '#ff4252', index: 5, text: 'Rot · sehr selten' },
};
export const MAX_GRAD_STUFE = 3;

/** Grundgrad je Mutation auf Stufe 1 (alle sechs Grade sind über die drei Stufen erreichbar; mythisch nur über Platzkapsel 3/3) */
const MUT_GRAD_BASIS_ROH: Record<string, GradId> = {
  schere: 'gewoehnlich', fluegel: 'gewoehnlich', panzer: 'gewoehnlich', sporen: 'gewoehnlich',
  fuehler: 'ungewoehnlich', klettfuesse: 'ungewoehnlich', stachelruecken: 'ungewoehnlich', stirnauge: 'ungewoehnlich',
  dornenpanzer: 'selten', rammfaust: 'selten', spiegelhaut: 'selten', sprungfuesse: 'selten',
  platzkapsel: 'episch', schimmerfluegel: 'ungewoehnlich', schimmerbeine: 'ungewoehnlich', schimmerfuehler: 'ungewoehnlich',
};
// Gespräch 2: die neuen Mutationen starten gewöhnlich, sofern oben kein Grad steht
export const MUT_GRAD_BASIS: Readonly<Record<MutationId, GradId>> = MUT_GRAD_BASIS_ROH as Record<MutationId, GradId>;
export function mutGradBasis(p: string): GradId { return MUT_GRAD_BASIS_ROH[p] ?? 'gewoehnlich'; }

const STUFE = (stufe: number) => Math.min(MAX_GRAD_STUFE, Math.max(1, Math.round(Number.isFinite(stufe) ? stufe : 1)));
/** Index in `GRAD_REIHE` für eine Mutation auf dieser Stufe (nie unter dem Grundgrad, nie über mythisch) */
export function gradIndex(part: MutationId, stufe = 1): number {
  const basis = GRAD_INFO[MUT_GRAD_BASIS[part] ?? 'gewoehnlich'].index;
  return Math.min(GRAD_REIHE.length - 1, basis + STUFE(stufe) - 1);
}
/** der Grad einer Mutation auf dieser Stufe (volle Info mit Name, Farbe, Index) */
export function gradFuer(part: MutationId, stufe = 1): GradDef {
  return GRAD_INFO[GRAD_REIHE[gradIndex(part, stufe)]];
}
export function gradVonId(id: GradId): GradDef { return GRAD_INFO[id] ?? GRAD_INFO.gewoehnlich; }
export function gradName(part: MutationId, stufe = 1): string { return gradFuer(part, stufe).name; }
export function gradFarbe(part: MutationId, stufe = 1): string { return gradFuer(part, stufe).farbe; }
/** der Grad, den die nächste Augmentierungsstufe bringt (null, wenn schon Maximalstufe oder schon mythisch erreicht) */
export function gradNaechster(part: MutationId, stufe = 1): GradDef | null {
  const s = STUFE(stufe);
  if (s >= MAX_GRAD_STUFE) return null;
  const jetzt = gradIndex(part, s), danach = gradIndex(part, s + 1);
  return danach > jetzt ? GRAD_INFO[GRAD_REIHE[danach]] : null;
}
/** die sechs Grade als kleine Legende (für Textprüfungen/Doku): Name + Farbe in Reihenfolge */
export const GRAD_LEGENDE: readonly string[] = GRAD_REIHE.map((g) => `${GRAD_INFO[g].name} (${GRAD_INFO[g].text})`);
