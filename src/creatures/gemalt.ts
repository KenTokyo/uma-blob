/** Gespräch 11, Schritt 8: der gemalte Bilderbuch-Look der Gegner (Leitbild docs/entwuerfe/gesamtlook-figuren.jpg).
 *
 * Gemeinsam für Käfer (beetles.ts), Teile (parts.ts, modparts.ts), Nippelzwicker (nippel.ts) und Boss (boss.ts):
 * - Tinte: eine feine warmbraune Kontur statt Lila-Schwarz (der globale Malfilter in materials.ts wärmt dunkle Linien ohnehin; hier
 *   steht unsere eigene Farbe, damit die Gegner zusammenpassen);
 * - Glanzlichter: kleine weiße, flach gedrückte Tupfer oben vorn links (dort, wo das Licht der Welt herkommt), wie mit dem Pinsel gesetzt;
 * - Kulleraugen: großer heller Augapfel, dunkle Iris mit hellem Boden, zwei Lichtpunkte, auf Wunsch ein schweres Lid (schläfrig);
 * - Bewegung: Kurven über die Zeit des Zugs (bildratenunabhängig, weil sie nur von der Zeit abhängen) und Federn für alles Weiche.
 * Kosten: alles wird in die geteilte Geometrie der Art gebaut (kein Zeichenaufruf mehr), ein Glanzlicht sind etwa 50 Dreiecke. */
import * as THREE from 'three';
import { clamp, easeIn, easeOut } from '../core/math.ts';
import { along, at, ball, cap, mixCol, type Paint } from '../gfx/builder.ts';

/** what a body part needs of a Builder (also a framed one, see modparts.ts) */
export type Adder = { add: (geo: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, gloss?: number, glow?: number | ((p: THREE.Vector3) => number), sway?: number | ((p: THREE.Vector3) => number)) => unknown };

// ---------------------------------------------------------------- Tinte
/** die tiefe warmbraune Tinte der Konturen und Lidstriche (kräftiger, damit jede Kreatur klar umrissen ist) */
export const TINTE = '#26110a';
/** etwas heller: Kontur der hellen, weichen Wesen (Falter, Heilmade) */
export const TINTE_WEICH = '#482014';
/** Breite der Kontur (in Metern der Welt; die alte war 0.03; Fassung 63: kräftige, klare Zeichenlinie um jede Kreatur) */
export const KONTUR = 0.045;

// ---------------------------------------------------------------- Glanzlichter
const V = new THREE.Vector3();
/** Richtung, aus der das Licht der Welt kommt (oben, links, etwas vorn – wie `LIGHT` in shared.ts, zur Kamera hin geneigt) */
export const LICHT_SEITE = new THREE.Vector3(-0.38, 0.84, 0.4).normalize();

/** ein gemalter Lichttupfer auf einer Fläche: Mitte `p`, Flächennormale `n`, Größe `r` (länglich quer zur Normalen) */
export function glanz(b: Adder, p: THREE.Vector3, n: THREE.Vector3, r: number, colour = '#fffdf4', k = 1) {
  // eine flache Linse, die fast ganz in der Fläche steckt: ihr Rand liegt unter der Haut, die Kontur zeichnet keinen Ring um sie
  b.add(ball(8, 4), along(V.copy(p).addScaledVector(n, -r * 0.2), n, r * 1.7, r * 0.24, r * 0.75), colour, 1, k);
}

/** Lichttupfer auf einem Ellipsoid (Mitte `c`, Radien `r`): ein großer und ein kleiner Begleiter dort, wo das Licht hinfällt */
export function glanzAuf(b: Adder, c: THREE.Vector3, r: THREE.Vector3, size: number, dir = LICHT_SEITE, second = true) {
  const n = new THREE.Vector3(dir.x / r.x, dir.y / r.y, dir.z / r.z).normalize();
  // der Punkt auf dem Ellipsoid, dessen Normale ungefähr `dir` ist
  const p = new THREE.Vector3(dir.x * r.x * r.x, dir.y * r.y * r.y, dir.z * r.z * r.z);
  p.divideScalar(Math.sqrt(dir.x * dir.x * r.x * r.x + dir.y * dir.y * r.y * r.y + dir.z * dir.z * r.z * r.z));
  glanz(b, p.clone().add(c), n, size);
  if (!second) return;
  const d2 = dir.clone().add(new THREE.Vector3(0.22, -0.1, 0.18)).normalize();
  const p2 = new THREE.Vector3(d2.x * r.x * r.x, d2.y * r.y * r.y, d2.z * r.z * r.z);
  p2.divideScalar(Math.sqrt(d2.x * d2.x * r.x * r.x + d2.y * d2.y * r.y * r.y + d2.z * d2.z * r.z * r.z));
  glanz(b, p2.add(c), new THREE.Vector3(d2.x / r.x, d2.y / r.y, d2.z / r.z).normalize(), size * 0.38);
}

// ---------------------------------------------------------------- Kulleraugen
export interface AugenArt {
  /** Augapfel oben / unten (unten ein Hauch Lila wie im Entwurf) */
  weiss?: string; weissUnten?: string;
  /** Iris oben / unten (unten heller, gemalt) */
  iris?: string; irisUnten?: string;
  /** Anteil der Iris am Auge (0.5 … 0.8) */
  irisR?: number;
  /** Lid: null = offen; sonst Höhe der Lidkante über der Augenmitte (−0.2 = tief und schläfrig, 0.5 = kaum) und seine Farben */
  lid?: { kante: number; oben: string; unten: string } | null;
  /** wie weit die Augen zur Seite schauen (Gier, rad) */
  schiel?: number;
  /** wie weit sie nach oben schauen (rad; die Kamera des Spiels schaut schräg von oben, Standard 0.38) */
  blick?: number;
}

/** zwei Kulleraugen (gespiegelt bei ±x): Mitte des rechten Auges (x, y, z), Radius r; schauen nach +z */
export function kulleraugen(b: Adder, x: number, y: number, z: number, r: number, a: AugenArt = {}) {
  const weiss = a.weiss ?? '#fffaf2', weissU = a.weissUnten ?? '#e6d4ec';
  const iris = a.iris ?? '#3a1638', irisU = a.irisUnten ?? '#8a4a86';
  const ir = a.irisR ?? 0.64;
  for (const s of [-1, 1]) {
    const F = at(s * x, y, z, -(a.blick ?? 0.38), s * (a.schiel ?? 0.22), 0, 1, 1, 1);
    const put = (geo: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, gloss: number, glow = 0) => b.add(geo, F.clone().multiply(m), paint, gloss, glow);
    put(ball(14, 10), at(0, 0, 0, 0, 0, 0, r), (p) => mixCol(weissU, weiss, p.y * 0.7 + 0.55), 0.9, 0.12);
    put(ball(12, 8), at(0, -r * 0.04, r * 0.66, 0, 0, 0, r * ir, r * ir * 1.06, r * 0.4), (p) => mixCol(iris, irisU, -p.y * 0.8 + 0.1), 0.95);
    put(ball(8, 6), at(0, -r * 0.02, r * 0.9, 0, 0, 0, r * ir * 0.5, r * ir * 0.56, r * 0.2), '#1a0816', 1);
    put(ball(6, 4), at(-s * r * 0.2 - r * 0.06, r * 0.26, r * 1.0, 0, 0, 0, r * 0.2, r * 0.22, r * 0.1), '#ffffff', 1, 1);
    put(ball(5, 3), at(s * r * 0.18 + r * 0.04, -r * 0.24, r * 0.98, 0, 0, 0, r * 0.09), '#fff6ff', 1, 1);
    if (a.lid) {
      // ein schweres Lid: eine Kappe über dem oberen Augenteil, nach vorn gekippt; darunter schaut ein dunkler Lidstrich hervor
      const tilt = 0.62, A = Math.PI / 2 - tilt - a.lid.kante;
      put(cap(A + 0.1, 16, 5), at(0, 0, 0, tilt, 0, 0, r * 1.05), TINTE, 0.3);
      put(cap(A, 16, 5), at(0, 0, 0, tilt, 0, 0, r * 1.1), (p) => mixCol(a.lid!.unten, a.lid!.oben, p.y * 1.4 - 0.2), 0.7);
    }
  }
}

// ---------------------------------------------------------------- Bewegungskurven (nur von der Zeit des Zugs abhängig: ruckelfrei bei jeder Bildrate)
/** Ausholen 0…1 → Spannung: langsam an, dann gehalten, mit einem Zittern kurz vor dem Loslassen (0…1) */
export const ausholen = (k: number) => easeOut(clamp(k / 0.8)) * (1 - 0.06 * easeIn(clamp((k - 0.8) / 0.2)));
/** das Zittern kurz vor dem Schlag (0…1, Stärke) */
export const zittern = (k: number) => clamp((k - 0.55) / 0.45) ** 2;

/** der Zuschlag nach dem Loslassen (t in s seit dem Schlag): schnellt in `peak` s auf 1, federt danach gedämpft zurück (mit kleinem
 * Überschwingen unter 0 – das Nachfedern) */
export function zuschlag(t: number, peak = 0.07, freq = 17, decay = 8.5) {
  if (t <= 0) return 0;
  if (t < peak) { const k = t / peak; return 1 - (1 - k) * (1 - k) * (1 - k) + 0.12 * Math.sin(k * Math.PI); }
  const u = t - peak;
  return Math.exp(-decay * u) * Math.cos(freq * u);
}

/** der Tod als weiches Zusammensacken mit Plopp (k = Zeit / Dauer, 0…1): Breite, Höhe, Hub */
export function plopp(k: number, out = { w: 1, h: 1, y: 0 }) {
  if (k < 0.42) {
    // sackt zusammen und wird breit (wie ein Tropfen, der sich setzt)
    const s = easeOut(k / 0.42);
    out.w = 1 + 0.3 * s; out.h = 1 - 0.48 * s; out.y = -0.04 * s;
  } else if (k < 0.62) {
    // holt Luft: ploppt kurz rund auf
    const s = Math.sin(((k - 0.42) / 0.2) * Math.PI * 0.5);
    out.w = 1.3 - 0.12 * s; out.h = 0.52 + 0.62 * s; out.y = -0.04 + 0.12 * s;
  } else {
    // und ist weg: schrumpft schnell in einen Punkt
    const s = easeIn((k - 0.62) / 0.38);
    out.w = 1.18 * (1 - s); out.h = 1.14 * (1 - s); out.y = 0.08 * (1 - s);
  }
  return out;
}
/** Dauer des Plopps (s) */
export const PLOPP = 0.5;
