/** Geheimnisse finden (Gespräch 8, Schritt 3) – reine Logik ohne DOM und ohne three, damit sie ohne Browser geprüft werden kann
 * (tools/geheimnis-check.mts).
 *
 * - Finden durch Drüberlaufen: die Sim (`Sim.findSecret`, jeder Schritt) – kommt der Blob oder eine Abspaltung mit der Mitte auf
 *   `SECRET_REACH` m an ein Geheimnis, ist es gefunden. So gehen auch die unsichtbaren.
 * - Finden durch Antippen: `tippZiel` wählt aus einem Bildschirmpunkt und der Kamera (`project`: Welt → Bildschirm-Pixel) das Ziel:
 *   erst ein Geheimnis (sichtbar oder halb versteckt, noch nicht gefunden; Trefferfläche mindestens `TIPP_PX` px um seine Mitte, bei naher Kamera
 *   so groß wie das Ding), sonst der Gegner wie bisher in game.ts (62 px um seinen Körper). Unsichtbare lassen sich NICHT antippen.
 * - `belohnungText(ev)` → die kurze Zeile der Meldung („+30 EP“, „+40 LP“, „Artefakt: Glutkern“, „+5 Kristalle“).
 */
import { ARTEFACTS, type ArtefactId } from './data.ts';
import { groundHeight } from './layout.ts';
import type { Belohnung, Sichtbarkeit } from './karte.ts';

/** so nah (Mitte zu Mitte, m) muss ein Blob an ein Geheimnis, um es durch Drüberlaufen zu finden */
export const SECRET_REACH = 1.2;
/** die kleinste Trefferfläche eines Geheimnisses beim Antippen (Radius in Bildschirm-Pixeln, fürs Handy) */
export const TIPP_PX = 28;
/** so weit (m, um die Mitte) reicht die Trefferfläche eines Geheimnisses in der Welt – bei naher Kamera mehr als `TIPP_PX` */
export const TIPP_WELT = 0.7;
/** die Trefferfläche eines Gegners (Radius in Pixeln, wie bisher in game.ts) */
export const GEGNER_PX = 62;

export type Projektion = (x: number, y: number, z: number) => [number, number];
export interface TippGeheimnis { id: string; x: number; z: number; found: boolean; def: { sichtbarkeit: Sichtbarkeit } }
export interface TippGegner { id: number; x: number; z: number; alive: boolean; dummy?: boolean }
export type TippZiel = { kind: 'secret'; id: string } | { kind: 'enemy'; id: number } | null;

/** kann man dieses Geheimnis antippen? (nicht gefunden, nicht unsichtbar) */
export const antippbar = (s: TippGeheimnis) => !s.found && s.def.sichtbarkeit !== 'unsichtbar';

/** was liegt unter dem Finger bei (x, y)? Geheimnisse zuerst, dann Gegner; null = nichts */
export function tippZiel(x: number, y: number, project: Projektion, secrets: readonly TippGeheimnis[], enemies: readonly TippGegner[] = [], hoehe: (x: number, z: number) => number = groundHeight): TippZiel {
  let best: string | null = null, bd = Infinity;
  for (const s of secrets) {
    if (!antippbar(s)) continue;
    const y0 = hoehe(s.x, s.z) + 0.35;
    const [px, py] = project(s.x, y0, s.z);
    const [rx, ry] = project(s.x + TIPP_WELT, y0, s.z);
    const reach = Math.max(TIPP_PX, Math.hypot(rx - px, ry - py));
    const d = Math.hypot(px - x, py - y);
    if (Number.isFinite(d) && d <= reach && d < bd) { bd = d; best = s.id; }
  }
  if (best !== null) return { kind: 'secret', id: best };
  let foe = 0, fd = GEGNER_PX;
  for (const e of enemies) {
    if (!e.alive || e.dummy) continue;
    const [px, py] = project(e.x, hoehe(e.x, e.z) + 0.6, e.z);
    const d = Math.hypot(px - x, py - y);
    if (d < fd) { fd = d; foe = e.id; }
  }
  return foe ? { kind: 'enemy', id: foe } : null;
}

/** die Belohnung als kurze Zeile; `menge` ist, was wirklich gegeben wurde (Heilung: nie über das Maximum) */
export function belohnungText(ev: { belohnung: Belohnung; menge: number; artefakt?: ArtefactId }): string {
  switch (ev.belohnung) {
    case 'erfahrung': return 'Keine EP – Erfahrung gibt es nur für Kills';
    case 'heilung': return ev.menge > 0 ? `+${ev.menge} LP` : 'Leben schon voll';
    case 'artefakt': return `Artefakt: ${ev.artefakt ? ARTEFACTS[ev.artefakt]?.name ?? ev.artefakt : '?'}`;
    case 'kristalle': return `+${ev.menge} Kristall${ev.menge === 1 ? '' : 'e'}`;
    default: return '';
  }
}

/** „Geheimnisse: 2/3 gefunden“ – leer, wenn die Karte keine hat */
export function geheimnisZeile(secrets: readonly { found: boolean }[]): string {
  if (!secrets.length) return '';
  return `Geheimnisse: ${secrets.filter((s) => s.found).length}/${secrets.length} gefunden`;
}
