/** Krustula, die Brutmutter – der Boss am Ende eines Planeten (Daten: src/game/boss.ts, Gehirn: `bossStep` in src/game/sim.ts).
 *
 * Gespräch 11: im gemalten Bilderbuch-Look (Leitbild docs/entwuerfe/gesamtlook-figuren.jpg, Mal-Vorgabe src/creatures/gemalt.ts) – weich,
 * warm, rund, liebenswert-bedrohlich: eine riesige rot-pinke Brutmutter-Käferin mit feiner warmbrauner Kontur (`TINTE`), Vertexfarben mit
 * weichen Verläufen und gemalten Glanzlichtern. Je Teil EINE Geometrie (einmal gebaut, von allen Bossen und der GM-Vorschau geteilt):
 * - ein breiter, niedriger Kuppelpanzer aus sechs Platten (ein Keil, sechsmal gedreht; jede ein weiches Kissen mit Glanztupfer, dunklen
 *   Tupfen, Goldsaum und einem Dorn mit Cremespitze); darin der glühende Kern (Phase 0 verdeckt, Phase 1 heben sich die Platten wie
 *   Blütenblätter und er glüht pink-orange, ab Phase 2 glühen Kern, Risse und Dornspitzen immer heißer);
 * - hinten der glühende Eiersack (pumpt bei Salve und Brut), vorn ein Kopf mit zwei großen Kulleraugen unter schweren, schräg gestellten
 *   Lidern (böse, aber zum Liebhaben), Mandibeln und zwei Fühlern mit Leuchtkugeln;
 * - zwei schwere Stampfhämmer an den Schultern, sechs kurze dicke Beine mit Cremekrallen (Dreifuß-Gang).
 * Die Kontur hat eigene, schlichtere Formen (ohne Glanztupfer, Lichtpunkte und Farbtupfen): kein Tintenring um ein Glanzlicht, und der
 * Umriss braucht weniger Dreiecke – gleiche Zahl Zeichenaufrufe.
 *
 * Draw-Calls (je mit Umriss): Körper 2, Kern 1, Platten 2 (instanziert), Risse 1 (instanziert, teilt die Matrizen der Platten), Eiersack 2,
 * Kopf 2, Mandibeln 2 (instanziert), Hämmer 2 (instanziert), Beine 2 (instanziert), Schild-Schimmer 1 (nur wenn sichtbar) = 16 (+1).
 * Eigene Materialien je Boss (Panzer, Kern, Eiersack, Umriss, Schild): sie färben Phase, Heilung, Schild und Treffer.
 *
 * Bewegung: jeder Zug ist eine Kurve über seine Zeit (bildratenunabhängig): Ausholen (`ausholen`, mit Zittern kurz vor dem Loslassen),
 * Zuschlag, der genau zum Treffer der Sim aufkommt, Überschwingen und Nachfedern (`zuschlag`), weiche Erholung. Wechselt der Zustand
 * (ein Zug beginnt oder endet, Verwandlung, Tod), springt nichts: die alte Pose lebt als Versatz weiter und klingt kritisch gedämpft ab
 * („Trägheits-Überblendung“). Treffer: eine Feder (Squash und ein kurzes Zucken weg vom Schlag). Die Bildschleife macht keinen Müll (alle
 * Matrizen, Vektoren, Federn und Kanäle liegen bereit).
 *
 * `BossView`: `sync` gleicht jedes Bild mit der Sim ab (Ort, Blick, Zug, Phase, Schild, Verwandlung), `preview` spielt eine Pose in Schleife
 * (GM-Vorschau ohne Sim). `BossWarn`: die Warnungen am Boden (roter Ring für Stampfwelle/Wirbel, Bahn mit Pfeilen für den Ansturm). */
import * as THREE from 'three';
import { clamp, damp, dampAngle, easeBack, easeIn, easeOut, smooth, Spring, TAU } from '../core/math.ts';
import { along, at, ball, Builder, cap, cone, grad3, mixCol, tube, type Paint } from '../gfx/builder.ts';
import { litMaterial, type Lit } from '../gfx/materials.ts';
import { SHARED } from '../gfx/shared.ts';
import { groundHeight } from '../game/layout.ts';
import { BOSS_TIMES } from '../game/boss.ts';
import { modDef, type ModId } from '../game/aliens.ts';
import type { BossMove, BossRun, Enemy } from '../game/sim.ts';
import { ausholen, glanz, glanzAuf, KONTUR, kulleraugen, TINTE, zittern, zuschlag } from './gemalt.ts';

export type BossPose = 'laufen' | 'hieb' | 'stampf' | 'salve' | 'ansturm' | 'wirbel' | 'schild' | 'wandel' | 'brut' | 'heilen' | 'tod';

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- Aufbau (Einheitsraum: 1 = Radius r des Bosses, +z ist vorn)
/** die Mitte der Kuppel und ihre Radien; sechs Platten, die bei `EDGE` (Polarwinkel) enden und dort an ihrer Kante aufklappen */
const DOME = v(0, 0.4, -0.1);
const RX = 1, RY = 0.66;
const PLATES = 6, WEDGE = TAU / PLATES, EDGE = 1.5;
const HINGE = v(0, RY * Math.cos(EDGE), RX * Math.sin(EDGE));
const NECK = v(0, 0.46, 0.84);
const SAC = v(0, 0.5, -1.18);
const SHOULDER = v(0.74, 0.5, 0.5);
/** die rechte Mandibel (die linke ist gespiegelt), im Raum des Kopfes */
const JAW = v(0.15, 0.4, 1.31).sub(NECK);
/** die rechten Hüften: x, y, z, Spreizung (Gier) */
const HIPS = [[0.66, 0.42, 0.3, -0.6], [0.74, 0.42, -0.12, -0.05], [0.66, 0.42, -0.52, 0.55]] as const;
/** das Bild gegen den Radius der Sim */
const SIZE = 0.95;
/** Aufstieg aus dem Boden, Zusammensacken, Zerplatzen (s) – game.ts rechnet mit `onBurst` nach SAG und `gone` nach SAG + POP */
const RISE = 1.1, SAG = 1.15, POP = 0.35;
/** Dauer von Brut-Pumpen und Heilpuls (s) */
const BROOD = 1.3, HEAL = 1.2;

/** die Farben: warm und gemalt – Himbeer im Schatten, Koralle, Pfirsich im Licht; Gold, Creme, ein warmes Pflaume statt Schwarz */
const COL = {
  shellLo: '#962a46', shellMid: '#da4a58', shellHi: '#ff8e78', spot: '#b03a50',
  trimLo: '#d8883a', trim: '#ffd47e',
  belly: '#6a2638', bellyHi: '#b8565c',
  limb: '#7a2438', limbHi: '#d86a62', knuckle: '#ffb48c', bone: '#fff0d4', boneLo: '#f0b070',
  sacLo: '#e64c6e', sacHi: '#ffb892', egg: '#fff6cc', band: '#c84466', hole: '#8a2a46',
  coreLo: '#ff3a6e', coreHi: '#ff9a3a', hot: '#ffdc78', vein: '#ff6a82', veinHi: '#ffd88a',
  weiss: '#fffaf2', weissUnten: '#f4d4d8', iris: '#4a1028', irisUnten: '#ff7a3a', mouth: '#5a1a26', bulb: '#ffe27a',
} as const;

/** Aussehen je Phase (0–4, dazwischen gemischt): Plattenwinkel, Anheben, Wackeln, Puls des Glühens, Farbe/Helligkeit des Kerns
 * (Phase 0: der Kern ist verdeckt, die Risse sind warme dunkle Linien – kein Schwarz) */
const LOOK = {
  lift: [0, 0.3, 0.4, 0.48, 0.56],
  raise: [0, 0.035, 0.055, 0.075, 0.095],
  wob: [0, 0.02, 0.04, 0.06, 0.08],
  pulse: [0.6, 1.2, 1.9, 2.5, 3.1],
  r: [0.56, 1, 1.28, 1.45, 1.65],
  g: [0.36, 0.84, 1.06, 1.18, 1.3],
  b: [0.4, 0.9, 0.9, 1.0, 1.22],
} as const;
const at5 = (a: readonly number[], x: number) => { const c = clamp(x, 0, 4), i = Math.min(3, Math.floor(c)); return a[i] + (a[i + 1] - a[i]) * (c - i); };

/** ein Punkt auf der Kuppel (Polarwinkel `th`, Abweichung `d` von der Mitte der vorderen Platte), relativ zur Mitte der Kuppel */
const onDome = (th: number, d: number, k = 1) => v(RX * k * Math.sin(d) * Math.sin(th), RY * k * Math.cos(th), RX * k * Math.cos(d) * Math.sin(th));
const domeN = (p: V3) => v(p.x / (RX * RX), p.y / (RY * RY), p.z / (RX * RX)).normalize();
/** die glühenden Risse einer Platte (th, d) */
const CRACKS: [number, number][][] = [
  [[1.46, -0.17], [1.28, -0.1], [1.1, -0.18], [0.9, -0.1], [0.68, -0.15]],
  [[1.46, 0.2], [1.3, 0.13], [1.12, 0.21], [0.98, 0.14]],
];
const SPIKE_TH = 0.92;

// ---------------------------------------------------------------- Formen (einmal gebaut, geteilt)
/** baut Füllung und Kontur zugleich: `add` kommt in beide, `fein` (Glanz, Lichtpunkte, Farbtupfen) nur in die Füllung */
class Zwei {
  readonly fill = new Builder();
  readonly line = new Builder();
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, gloss = 0.35, glow: number | ((p: V3) => number) = 0) {
    this.fill.add(geo, m, paint, gloss, glow);
    this.line.add(geo, m, TINTE, 0);
    return this;
  }
  fein(geo: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, gloss = 0.35, glow: number | ((p: V3) => number) = 0) {
    this.fill.add(geo, m, paint, gloss, glow);
    return this;
  }
  build(): [THREE.BufferGeometry, THREE.BufferGeometry] { return [this.fill.build(), this.line.build()]; }
}

interface Kit {
  body: THREE.BufferGeometry; bodyL: THREE.BufferGeometry; core: THREE.BufferGeometry; plate: THREE.BufferGeometry; plateL: THREE.BufferGeometry;
  veins: THREE.BufferGeometry; sac: THREE.BufferGeometry; sacL: THREE.BufferGeometry; head: THREE.BufferGeometry; headL: THREE.BufferGeometry;
  jaw: THREE.BufferGeometry; hammer: THREE.BufferGeometry; hammerL: THREE.BufferGeometry; leg: THREE.BufferGeometry; bubble: THREE.BufferGeometry;
}
let KIT: Kit | null = null;
const kit = (): Kit => {
  if (KIT) return KIT;
  const [body, bodyL] = bodyGeo(), [plate, plateL] = plateGeo(), [sac, sacL] = sacGeo(), [head, headL] = headGeo(), [hammer, hammerL] = hammerGeo();
  return (KIT = { body, bodyL, core: coreGeo(), plate, plateL, veins: veinGeo(), sac, sacL, head, headL, jaw: jawGeo(), hammer, hammerL, leg: legGeo(), bubble: new THREE.SphereGeometry(1, 28, 18) });
};
const ID = at(0, 0, 0);

/** Bauch, Goldperlen am Rand der Kuppel, Kragen zum Kopf, Taille zum Eiersack, Schultern und Hüften */
function bodyGeo() {
  const b = new Zwei();
  b.add(ball(32, 16), at(DOME.x, 0.38, DOME.z, 0, 0, 0, 0.97, 0.3, 0.99), (p) => mixCol(COL.belly, COL.bellyHi, p.y * 0.5 + 0.55), 0.45);
  const pearl = (p: V3) => mixCol(COL.trimLo, COL.trim, p.y * 0.6 + 0.55);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + 0.17;
    b.add(ball(10, 8), at(DOME.x + Math.sin(a), DOME.y + 0.03, DOME.z + Math.cos(a), 0, 0, 0, 0.09, 0.07, 0.09), pearl, 0.85, 0.12);
  }
  const plum = (p: V3) => grad3(COL.belly, COL.shellLo, COL.shellMid, p.y * 0.5 + 0.5);
  b.add(ball(20, 14), at(0, 0.44, 0.76, 0, 0, 0, 0.4, 0.24, 0.26), plum, 0.6);
  b.add(ball(20, 14), at(0, 0.46, -0.86, 0, 0, 0, 0.46, 0.26, 0.3), plum, 0.6);
  const limb = (p: V3) => mixCol(COL.limb, COL.limbHi, p.y * 0.5 + 0.5);
  for (const s of [-1, 1]) {
    b.add(ball(14, 10), at(s * SHOULDER.x, SHOULDER.y, SHOULDER.z, 0, 0, 0, 0.17), limb, 0.7);
    for (const [x, y, z] of HIPS) b.add(ball(12, 8), at(s * x, y, z, 0, 0, 0, 0.11), limb, 0.6);
  }
  return b.build();
}

/** der Kern unter den Platten (relativ zur Mitte der Kuppel): glühende Kugel mit Eiern und heißem Herz */
function coreGeo() {
  const b = new Builder();
  b.add(ball(28, 18), at(0, 0, 0, 0, 0, 0, 0.88, 0.55, 0.88), (p) => grad3(COL.coreLo, COL.coreHi, COL.hot, clamp(p.y * 0.42 + 0.22)), 0.5, 1);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, h = 0.35 + (i / 12) * 0.6, s = Math.sqrt(1 - h * h);
    b.add(ball(10, 8), at(Math.cos(a) * s * 0.84, h * 0.52, Math.sin(a) * s * 0.84, 0, 0, 0, 0.09 + (i % 3) * 0.025), (p) => mixCol(COL.veinHi, COL.egg, p.y + 0.5), 0.8, 1);
  }
  b.add(ball(16, 12), at(0, 0.42, 0, 0, 0, 0, 0.3, 0.16, 0.3), COL.hot, 0.6, 1);
  return b.build();
}

/** eine Panzerplatte: ein Keil der Kuppel (vorn mittig) als weiches Kissen – oben pfirsichhell, zu den Seiten und nach unten himbeerdunkel –
 * mit Goldsaum, einem Dorn mit Cremespitze, zwei dunklen Tupfen und einem gemalten Glanzlicht; innen hell wie ein Blütenblatt, vom Kern
 * angestrahlt (zu sehen, wenn die Platten bei Verwandlung und Tod weit aufspringen) */
function plateGeo() {
  const b = new Zwei();
  const g = new THREE.SphereGeometry(1, 10, 12, Math.PI / 2 - WEDGE / 2 + 0.03, WEDGE - 0.06, 0, EDGE);
  const half = WEDGE / 2;
  b.add(g, at(0, 0, 0, 0, 0, 0, RX, RY, RX), (p) => {
    const side = Math.atan2(p.x, p.z) / half;
    return grad3(COL.shellLo, COL.shellMid, COL.shellHi, clamp(p.y * 1.2 - 0.05 - 0.32 * side * side));
  }, 0.55);
  b.fein(innen(g), at(0, 0, 0, 0, 0, 0, RX * 0.985, RY * 0.985, RX * 0.985), (p) => grad3(COL.coreHi, COL.sacHi, COL.egg, p.y * 0.9), 0.3, (p) => 0.25 + 0.35 * (1 - p.y));
  g.dispose();
  const rim: V3[] = [];
  for (let i = 0; i <= 8; i++) rim.push(onDome(EDGE - 0.04, (i / 8 - 0.5) * (WEDGE - 0.12), 1.01));
  b.add(tube(rim, () => 0.045, 16, 6), ID, (p) => mixCol(COL.trimLo, COL.trim, (p.y - rim[0].y) * 12 + 0.5), 0.85, 0.12);
  const base = onDome(SPIKE_TH, 0), n = domeN(base);
  b.add(cone, along(base.clone().addScaledVector(n, -0.03), n, 0.1, 0.25, 0.1), (p) => grad3(COL.shellMid, COL.boneLo, COL.bone, p.y * 1.1), 0.85);
  // zwei dunklere Tupfen (wie auf dem Blob im Leitbild): flach auf der Fläche, nur Farbe
  for (const [th, d, r] of [[1.2, -0.27, 0.075], [1.28, 0.24, 0.06], [0.55, 0.2, 0.05]] as const) {
    const q = onDome(th, d, 1.004);
    b.fein(ball(10, 6), along(q, domeN(q), r, 0.012, r * 1.15), COL.spot, 0.6);
  }
  // das Glanzlicht: ein gemalter Lichtstrich quer über die Schulter des Kissens und ein kleiner Tupfer darunter
  const hq = onDome(0.62, -0.06, 1.0), hq2 = onDome(0.8, 0.13, 1.0);
  b.fein(ball(10, 5), along(hq.clone().addScaledVector(domeN(hq), 0.006), domeN(hq), 0.17, 0.014, 0.034), "#fff2e8", 1, 0.85);
  glanz(b.fill, hq2, domeN(hq2), 0.035);
  return b.build();
}

/** die Innenseite einer Fläche: Normalen umgedreht, Dreiecke andersherum */
function innen(g: THREE.BufferGeometry) {
  const c = g.clone(), n = c.getAttribute('normal'), idx = c.getIndex()!;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); }
  return c;
}

/** was auf einer Platte glüht (Material des Kerns): zwei Risse, die Dornspitze und ein Kragen am Dornfuß */
function veinGeo() {
  const b = new Builder();
  const hot = (p: V3) => mixCol(COL.vein, COL.veinHi, clamp(p.y * 1.6 - 0.2));
  for (const crack of CRACKS) b.add(tube(crack.map(([th, d]) => onDome(th, d, 1.012)), (t) => 0.03 * (1 - t * 0.55), 18, 5), ID, hot, 0.6, 1);
  const base = onDome(SPIKE_TH, 0), n = domeN(base), tip = base.clone().addScaledVector(n, 0.19);
  b.add(ball(10, 8), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.042), COL.hot, 0.9, 1);
  b.add(ball(14, 6), along(base.clone().addScaledVector(n, 0.01), n, 0.125, 0.02, 0.125), COL.veinHi, 0.7, 1);
  return b.build();
}

/** der Eiersack (relativ zu `SAC`): glühender, pfirsich-pinker Leib mit Ringen, Eiern, Glanz und der Brutöffnung hinten */
function sacGeo() {
  const b = new Zwei();
  const cz = -0.1, sx = 0.7, sy = 0.52, sz = 0.68;
  b.add(ball(28, 20), at(0, 0, cz, 0, 0, 0, sx, sy, sz), (p) => mixCol(COL.sacLo, COL.sacHi, p.y * 0.6 + 0.5), 0.9, (p) => 0.35 + Math.max(0, p.y) * 0.3);
  const band = new THREE.TorusGeometry(1, 0.06, 6, 28);
  for (const z of [0.15, -0.15, -0.42]) {
    const f = Math.sqrt(Math.max(0.05, 1 - ((z - cz) / sz) ** 2)) * 1.01;
    b.add(band, at(0, 0, z, 0, 0, 0, sx * f, sy * f, 1), (p) => mixCol(COL.band, COL.sacLo, p.y * 0.5 + 0.5), 0.7, 0.1);
  }
  band.dispose();
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, h = 0.22 + (i / 16) * 0.72, s = Math.sqrt(1 - h * h), dz = Math.sin(a) * s;
    if (dz > 0.55) continue;
    b.add(ball(10, 8), at(Math.cos(a) * s * sx * 0.96, h * sy * 0.96, cz + dz * sz * 0.96, 0, 0, 0, 0.07 + (i % 3) * 0.022), (p) => mixCol(COL.sacHi, COL.egg, p.y + 0.6), 0.85, 1);
  }
  const ring = new THREE.TorusGeometry(1, 0.28, 6, 16);
  b.add(ring, at(0, -0.05, cz - sz * 0.97, 0, 0, 0, 0.13), COL.hole, 0.7);
  ring.dispose();
  b.fein(ball(10, 8), at(0, -0.05, cz - sz * 0.95, 0, 0, 0, 0.08), COL.veinHi, 0.8, 1);
  glanzAuf(b.fill, v(0, 0, cz), v(sx * 1.01, sy * 1.01, sz * 1.01), 0.17);
  return b.build();
}

/** der Kopf (relativ zum Hals `NECK`): runde Kugel mit Krone und Glanz, zwei große Kulleraugen (etwas nach oben gerichtet: sie schaut den
 * Spieler von unten an) unter schweren, schräg gestellten Lidern (böse, aber zum Liebhaben), ein dunkles Maul mit zwei Cremezähnen, zwei
 * Fühler mit Leuchtkugeln */
function headGeo() {
  const b = new Zwei();
  const A = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => at(x - NECK.x, y - NECK.y, z - NECK.z, rx, ry, rz, sx, sy, sz);
  const rel = (x: number, y: number, z: number) => v(x - NECK.x, y - NECK.y, z - NECK.z);
  b.add(ball(28, 20), A(0, 0.53, 1.08, 0, 0, 0, 0.4, 0.31, 0.34), (p) => grad3(COL.shellLo, COL.shellMid, COL.shellHi, p.y * 0.5 + 0.45), 0.7);
  b.add(ball(20, 10), A(0, 0.74, 1.0, -0.2, 0, 0, 0.3, 0.13, 0.26), (p) => mixCol(COL.shellMid, COL.shellHi, p.y * 0.5 + 0.5), 0.8);
  glanzAuf(b.fill, rel(0, 0.74, 1.0), v(0.31, 0.14, 0.27), 0.075, undefined, false);
  // die Augen: Kulleraugen aus der Mal-Vorgabe (offen), um `look` nach oben gekippt; darüber eigene Lider, innen tiefer (der böse Blick),
  // in der Farbe des Panzers mit einem Lidstrich aus Tinte
  const ex = 0.17, ey = 0.66 - NECK.y, ez = 1.29 - NECK.z, er = 0.165, schiel = 0.24, look = -0.42;
  const P = new THREE.Matrix4().makeTranslation(0, ey, ez).multiply(new THREE.Matrix4().makeRotationX(look)).multiply(new THREE.Matrix4().makeTranslation(0, -ey, -ez));
  const up = { add: (geo: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, gloss?: number, glow?: number | ((p: V3) => number)) => b.fill.add(geo, P.clone().multiply(m), paint, gloss, glow) };
  kulleraugen(up, ex, ey, ez, er, { weiss: COL.weiss, weissUnten: COL.weissUnten, iris: COL.iris, irisUnten: COL.irisUnten, irisR: 0.64, lid: null, schiel });
  const tilt = 0.62, kante = 0.22, roll = 0.5, lidA = Math.PI / 2 - tilt - kante;
  for (const s of [-1, 1]) {
    const F = P.clone().multiply(at(s * ex, ey, ez, 0, s * schiel, 0));
    b.line.add(ball(18, 12), F.clone().multiply(at(0, 0, 0, 0, 0, 0, er)), TINTE, 0);
    b.fein(cap(lidA + 0.13, 22, 7), F.clone().multiply(at(0, 0, 0, tilt, 0, s * roll, er * 1.05)), TINTE, 0.3);
    b.add(cap(lidA, 22, 7), F.clone().multiply(at(0, 0, 0, tilt, 0, s * roll, er * 1.1)), (p) => mixCol(COL.shellMid, COL.shellHi, p.y * 1.4 - 0.3), 0.7);
  }
  // das Maul: ein breiter dunkler Strich mit zwei kleinen Cremezähnen
  b.add(ball(14, 8), A(0, 0.4, 1.37, 0, 0, 0, 0.17, 0.05, 0.06), COL.mouth, 0.4);
  for (const s of [-1, 1]) b.fein(cone, along(v(s * 0.065, 0.405 - NECK.y, 1.415 - NECK.z), v(0, -1, 0.2), 0.024, 0.055, 0.024), COL.bone, 0.8);
  const ant = (p: V3) => mixCol(COL.limb, COL.limbHi, (p.y + NECK.y - 0.8) * 2);
  for (const s of [-1, 1]) {
    b.add(tube([rel(s * 0.12, 0.8, 1.02), rel(s * 0.3, 1.05, 1.12), rel(s * 0.48, 1.16, 1.36)], (t) => 0.036 - t * 0.015, 14, 6), ID, ant, 0.6);
    b.add(ball(12, 10), A(s * 0.48, 1.16, 1.36, 0, 0, 0, 0.085), (p) => mixCol(COL.trimLo, COL.bulb, p.y + 0.6), 0.9, 1);
  }
  return b.build();
}

/** die rechte Mandibel (Wurzel im Ursprung, nach vorn und innen gebogen; symmetrisch zur Ebene y = 0, so gibt eine halbe Drehung um z die linke) */
function jawGeo() {
  const b = new Builder();
  b.add(tube([v(0, 0, 0), v(0.07, 0, 0.1), v(0.05, 0, 0.22), v(-0.06, 0, 0.3)], (t) => 0.065 * (1 - t) ** 0.7 + 0.014, 16, 7), ID, (p) => grad3(COL.limb, COL.boneLo, COL.bone, p.z * 3.4), 0.85);
  b.add(cone, along(v(0.045, 0, 0.17), v(-1, 0, 0.25), 0.025, 0.07, 0.025), COL.bone, 0.9);
  return b.build();
}

/** ein Stampfhammer (Schulter im Ursprung, der Arm nach +z, symmetrisch zu x = 0): Oberarm, Ellbogen, Unterarm, schwerer runder Kopf mit
 * Goldkappen, Goldknöpfen, Cremesohle unten, zwei Dornen vorn und einem Glanzlicht oben */
function hammerGeo() {
  const b = new Zwei();
  const limb = (p: V3) => mixCol(COL.limb, COL.limbHi, p.y * 2.2 + 0.45);
  b.add(ball(14, 10), at(0, 0, 0, 0, 0, 0, 0.15), (p) => mixCol(COL.limb, COL.limbHi, p.y * 0.5 + 0.5), 0.7);
  b.add(tube([v(0, 0, 0), v(0, 0.14, 0.28), v(0, 0.06, 0.52)], (t) => 0.12 - t * 0.03, 12, 9), ID, limb, 0.65);
  b.add(ball(12, 10), at(0, 0.06, 0.52, 0, 0, 0, 0.11), (p) => mixCol(COL.limbHi, COL.knuckle, p.y * 0.5 + 0.5), 0.8);
  b.add(tube([v(0, 0.06, 0.52), v(0, -0.04, 0.7), v(0, -0.1, 0.82)], (t) => 0.09 - t * 0.01, 10, 9), ID, limb, 0.65);
  const H = v(0, -0.14, 0.92);
  b.add(ball(24, 16), at(H.x, H.y, H.z, 0, 0, 0, 0.31, 0.23, 0.25), (p) => grad3(COL.shellLo, COL.shellMid, COL.shellHi, p.y * 0.55 + 0.5), 0.8);
  for (const s of [-1, 1]) {
    b.add(ball(14, 10), at(s * 0.28, H.y, H.z, 0, 0, 0, 0.065, 0.21, 0.21), (p) => mixCol(COL.trimLo, COL.trim, p.y * 0.6 + 0.5), 0.85, 0.15);
    b.add(cone, along(v(s * 0.1, H.y, H.z + 0.21), v(0, 0, 1), 0.055, 0.14, 0.055), (p) => grad3(COL.shellMid, COL.boneLo, COL.bone, p.y * 1.1), 0.9);
  }
  b.add(ball(18, 8), at(H.x, H.y - 0.2, H.z, 0, 0, 0, 0.25, 0.05, 0.2), (p) => mixCol(COL.boneLo, COL.bone, p.y * 0.5 + 0.5), 0.7);
  for (const x of [-0.15, 0, 0.15]) b.fein(ball(8, 6), at(x, H.y + 0.215, H.z - 0.02, 0, 0, 0, 0.045, 0.03, 0.045), COL.trim, 0.9, 0.8);
  glanzAuf(b.fill, H, v(0.31, 0.23, 0.25), 0.1, v(0, 0.86, 0.5).normalize());
  return b.build();
}

/** ein Bein (Hüfte im Ursprung, nach +x hinaus, symmetrisch zu z = 0): dicker Schenkel hoch, Knie, Schiene runter, Cremekralle */
function legGeo() {
  const b = new Builder();
  const limb = (p: V3) => mixCol(COL.limb, COL.limbHi, p.y * 1.6 + 0.45);
  b.add(tube([v(0, 0, 0), v(0.22, 0.16, 0), v(0.38, 0.12, 0)], (t) => 0.115 - t * 0.025, 10, 9), ID, limb, 0.6);
  b.add(ball(12, 10), at(0.38, 0.12, 0, 0, 0, 0, 0.1), (p) => mixCol(COL.limbHi, COL.knuckle, p.y * 0.5 + 0.5), 0.75);
  b.add(tube([v(0.38, 0.12, 0), v(0.5, -0.15, 0), v(0.55, -0.34, 0)], (t) => 0.088 - t * 0.022, 10, 9), ID, limb, 0.6);
  b.add(cone, along(v(0.55, -0.32, 0), v(0.1, -1, 0), 0.068, 0.13, 0.068), (p) => mixCol(COL.boneLo, COL.bone, p.y * 1.4), 0.7);
  return b.build();
}

// ---------------------------------------------------------------- Phänotyp (sechs Plätze, gleiche Veränderungen wie bei den Aliens)
/** die Anbauteile eines Phänotyps: je Veränderung eine Zeichnung (Füllung + Kontur), einmal gebaut und von allen Bossen geteilt.
 * `head`: in der Kopf-Gruppe (relativ zum Hals), sonst im Körper (Kit-Koordinaten). Farben aus `MODS` (aliens.ts), Formen in der
 * gemalten Sprache des Bosses (weiche Kugeln, Hörner, Platten, Flossen, Glanzlichter). */
interface PhenoGeo { head: boolean; fill: THREE.BufferGeometry; line: THREE.BufferGeometry }
const PHENO = new Map<ModId, PhenoGeo>();
function phenoGeo(id: ModId): PhenoGeo | null {
  const m = modDef(id);
  if (!m) return null;
  const cached = PHENO.get(id);
  if (cached) return cached;
  const b = new Zwei(), C = m.colour;
  const shade = (k: number): string => '#' + mixCol(C, k > 0 ? '#fff2d8' : '#3a1630', Math.min(1, Math.abs(k))).getHexString();
  const glowPaint = (p: V3) => mixCol(C, '#fff8e8', clamp(p.y * 0.5 + 0.5, 0, 1));
  const B = (x: number, y: number, z: number, sx: number, sy = sx, sz = sx, paint: Paint = glowPaint, gloss = 0.55, glow = 0) =>
    b.add(ball(18, 12), at(x, y, z, 0, 0, 0, sx, sy, sz), paint, gloss, glow);
  const BR = (x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, paint: Paint = glowPaint, gloss = 0.55, glow = 0) =>
    b.add(ball(18, 12), at(x, y, z, rx, ry, rz, sx, sy, sz), paint, gloss, glow);
  const coneAt = (from: V3, dir: V3, r: number, h: number, paint: Paint = glowPaint, glow = 0) =>
    b.add(cone, along(from, dir, r, h, r), paint, 0.55, glow);
  const tubeAt = (pts: V3[], r0: number, r1: number, paint: Paint = glowPaint, gloss = 0.6, glow = 0) =>
    b.add(tube(pts, (t) => r0 + (r1 - r0) * t, 14, 8), ID, paint, gloss, glow);
  const ringXY = (cx: number, cy: number, cz: number, rad: number, k: number, paint: Paint, glow = 0, size = 0.05) => {
    for (let i = 0; i < k; i++) { const a = (i / k) * TAU; B(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, cz, size, size, size, paint, 0.7, glow); }
  };
  switch (id) {
    // ---- Kopf (lokale Kopf-Koordinaten, Kopfmitte etwa 0 / 0,07 / 0,24)
    case 'hoerner':
      for (const q of [-1, 1]) {
        coneAt(v(q * 0.18, 0.3, 0.1), v(q * 0.42, 1, -0.1), 0.105, 0.46, (p) => mixCol(C, '#fff0d0', p.y * 0.6 + 0.5), 0.15);
        b.fein(cone, along(v(q * 0.18, 0.3, 0.1), v(q * 0.42, 1, -0.1), 0.055, 0.2, 0.055), '#fff2c8', 0.8, 0.15);
      }
      break;
    case 'augen':
      for (const q of [-1, 1]) {
        tubeAt([v(q * 0.14, 0.26, 0.16), v(q * 0.22, 0.4, 0.18), v(q * 0.3, 0.54, 0.2)], 0.05, 0.03, shade(-0.2));
        B(q * 0.3, 0.56, 0.2, 0.11, 0.11, 0.11, C, 0.85, 0.5);
        b.fein(ball(10, 8), at(q * 0.3, 0.57, 0.29, 0, 0, 0, 0.05), '#2a1028', 0.9, 0);
      }
      break;
    case 'helm':
      B(0, 0.32, 0.1, 0.39, 0.21, 0.33, (p) => mixCol(C, '#fff4dc', p.y * 0.7 + 0.4), 0.75, 0.12);
      B(0, 0.21, 0.12, 0.43, 0.065, 0.35, '#ffd47e', 0.85, 0.2);
      B(0, 0.43, 0.02, 0.06, 0.09, 0.06, '#ffd47e', 0.9, 0.5);
      break;
    case 'hypnoaugen':
      for (const q of [-1, 1]) {
        B(q * 0.17, 0.35, 0.33, 0.125, 0.125, 0.115, (p) => mixCol(C, '#fffbe0', p.y * 0.5 + 0.5), 0.9, 0.9);
        B(q * 0.17, 0.35, 0.43, 0.055, 0.055, 0.03, '#2a1430', 0.9, 0);
        ringXY(q * 0.17, 0.35, 0.42, 0.15, 9, '#fffbe0', 0.85, 0.026);
      }
      break;
    case 'kreisch':
      ringXY(0, 0.02, 0.46, 0.16, 10, C, 0.5, 0.05);
      b.fein(ball(14, 10), at(0, 0.02, 0.44, 0, 0, 0, 0.13, 0.09, 0.05), '#3a1028', 0.3, 0);
      break;
    // ---- Körper
    case 'leucht':
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        B(Math.cos(a) * 0.57, 0.8 - Math.sin(a) * 0.06, -0.1 + Math.sin(a) * 0.52, 0.115, 0.09, 0.115, glowPaint, 0.85, 1);
      }
      for (const q of [-1, 1]) B(q * 0.88, 0.5, 0.02, 0.09, 0.16, 0.16, glowPaint, 0.85, 1);
      break;
    case 'dickhaut':
      for (const q of [-1, 1]) B(q * 0.82, 0.55, 0.05, 0.22, 0.36, 0.52, (p) => mixCol(C, '#7a3a2a', 0.28), 0.3);
      B(0, 0.58, -0.88, 0.56, 0.36, 0.18, (p) => mixCol(C, '#7a3a2a', 0.28), 0.3);
      B(0, 0.74, 0.12, 0.5, 0.14, 0.42, (p) => mixCol(C, '#7a3a2a', 0.18), 0.35);
      break;
    case 'glas':
      for (const [x, y, z, dx, dy, dz, h] of [[0.36, 0.86, 0.05, 0.25, 1, 0.1, 0.42], [-0.36, 0.86, 0.05, -0.25, 1, 0.1, 0.42], [0.56, 0.66, -0.32, 0.5, 0.8, -0.3, 0.36], [-0.56, 0.66, -0.32, -0.5, 0.8, -0.3, 0.36], [0, 0.9, -0.6, 0, 0.8, -0.6, 0.38]] as const) {
        coneAt(v(x, y, z), v(dx, dy, dz), 0.13, h, (p) => mixCol(C, '#ffffff', p.y * 0.45 + 0.35), 0.25);
      }
      break;
    case 'riese':
      for (const q of [-1, 1]) {
        B(q * 0.72, 0.76, 0.2, 0.34, 0.25, 0.36, (p) => mixCol(C, '#fff0d0', p.y * 0.5 + 0.35), 0.55, 0.12);
        coneAt(v(q * 0.62, 0.92, 0.05), v(q * 0.35, 1, -0.15), 0.12, 0.42, (p) => mixCol(C, '#fff0d0', p.y * 0.6 + 0.45), 0.1);
      }
      break;
    case 'nippelbauch':
      B(0, 0.34, 0.7, 0.56, 0.42, 0.37, (p) => mixCol(C, '#ffd8c0', p.y * 0.5 + 0.35), 0.45);
      for (const [x, y] of [[-0.25, 0.42], [0.25, 0.42], [0, 0.55], [-0.12, 0.23], [0.12, 0.23]] as const) {
        B(x, y, 1.03 + (0.5 - Math.abs(x)) * 0.05, 0.055, 0.055, 0.04, shade(-0.35), 0.5);
      }
      break;
    case 'schwabbel':
      for (const q of [-1, 1]) for (const z of [0.34, -0.3]) B(q * 0.58, 0.24, z, 0.3, 0.24, 0.3, (p) => mixCol(C, '#fff0f8', p.y * 0.5 + 0.3), 0.9, 0.08);
      break;
    case 'elektro':
      for (const q of [-1, 1]) {
        tubeAt([v(q * 0.5, 0.72, 0.05), v(q * 0.86, 0.86, 0.08), v(q * 0.66, 1.0, 0.04), v(q * 0.94, 1.16, 0.06)], 0.065, 0.03, (p) => mixCol(C, '#ffffff', 0.45), 0.8, 0.85);
        B(q * 0.94, 1.16, 0.06, 0.085, 0.085, 0.085, '#ffffff', 0.9, 1);
      }
      tubeAt([v(0, 0.86, -0.55), v(0.12, 1.02, -0.8), v(-0.1, 1.12, -0.9), v(0.06, 1.28, -1.05)], 0.06, 0.025, (p) => mixCol(C, '#ffffff', 0.45), 0.8, 0.85);
      break;
    // ---- Hand
    case 'scheren':
      for (const q of [-1, 1]) {
        tubeAt([v(q * 0.72, 0.46, 0.45), v(q * 0.86, 0.52, 0.85), v(q * 0.68, 0.56, 1.16)], 0.125, 0.035, (p) => mixCol(C, '#fff0c8', p.y * 0.5 + 0.4), 0.75, 0.15);
        coneAt(v(q * 0.78, 0.46, 0.78), v(-q * 0.32, 0.15, 0.9), 0.095, 0.42, (p) => mixCol(C, '#fff0c8', p.y * 0.5 + 0.4), 0.15);
      }
      break;
    case 'gift':
      for (const q of [-1, 1]) {
        for (const [y, z, d] of [[0.66, 0.44, 0.35], [0.55, 0.56, 0.45], [0.46, 0.48, 0.3]] as const) {
          coneAt(v(q * 0.8, y, z), v(q * 0.35, -0.55, d), 0.06, 0.32, glowPaint, 0.55);
          B(q * 0.9, y - 0.2, z + d * 0.1, 0.055, 0.055, 0.055, C, 0.85, 0.85);
        }
      }
      break;
    case 'saugnapf':
      for (const q of [-1, 1]) for (const z of [0.52, 0.74, 0.96]) {
        B(q * 0.56, 0.42, z, 0.17, 0.15, 0.065, C, 0.6, 0.15);
        B(q * 0.56, 0.42, z + 0.055, 0.075, 0.065, 0.03, shade(-0.45), 0.4);
      }
      break;
    case 'zwickhand':
      for (const q of [-1, 1]) {
        tubeAt([v(q * 0.56, 0.5, 0.48), v(q * 0.4, 0.6, 0.95), v(q * 0.34, 0.62, 1.32)], 0.1, 0.04, (p) => mixCol(C, '#fff0d8', p.z * 0.35 + 0.3), 0.68, 0.12);
        coneAt(v(q * 0.34, 0.62, 1.32), v(-q * 0.35, 0.08, 1), 0.065, 0.28, C, 0.15);
      }
      break;
    case 'blutzwicker':
      for (const q of [-1, 1]) {
        tubeAt([v(q * 0.6, 0.44, 0.52), v(q * 0.8, 0.38, 0.88), v(q * 0.56, 0.34, 1.16)], 0.09, 0.028, (p) => mixCol(C, '#6a0a18', p.z * 0.3 + 0.25), 0.7, 0.12);
        B(q * 0.56, 0.26, 1.2, 0.045, 0.06, 0.045, '#b01020', 0.85, 0.4);
      }
      break;
    case 'fress':
      for (const q of [-1, 1]) {
        B(q * 0.55, 0.36, 0.86, 0.2, 0.12, 0.15, '#3a1028', 0.35);
        for (const dx of [-0.09, 0, 0.09]) b.fein(cone, along(v(q * 0.55 + dx, 0.38, 0.95), v(0, 1, 0.2), 0.03, 0.08, 0.03), '#fff0d4', 0.8, 0);
        for (const dx of [-0.06, 0.06]) b.fein(cone, along(v(q * 0.55 + dx, 0.3, 0.95), v(0, -1, 0.2), 0.026, 0.07, 0.026), '#fff0d4', 0.8, 0);
        B(q * 0.68, 0.38, 0.85, 0.075, 0.12, 0.14, C, 0.65, 0.15);
      }
      break;
    case 'wuerg':
      for (const [x, y, z, r] of [[0.62, 0.38, 0.82, 0.2], [-0.62, 0.38, 0.82, 0.2], [0, 0.25, 0.96, 0.22]] as const) {
        B(x, y, z, r, r * 0.85, r, (p) => mixCol(C, '#f4ffd0', p.y * 0.5 + 0.35), 0.92, 0.22);
        B(x, y - r * 0.95, z + 0.02, r * 0.32, r * 0.5, r * 0.32, C, 0.9, 0.22);
      }
      break;
    // ---- Rücken
    case 'platten':
      B(0, 0.9, -0.62, 0.58, 0.17, 0.35, (p) => mixCol(C, '#ffd47e', p.y * 0.45 + 0.25), 0.65, 0.12);
      for (const q of [-1, 1]) B(q * 0.42, 0.68, -0.78, 0.33, 0.17, 0.25, (p) => mixCol(C, '#ffd47e', p.y * 0.45 + 0.25), 0.65, 0.12);
      break;
    case 'stacheln':
      for (const x of [-0.46, -0.23, 0, 0.23, 0.46]) {
        coneAt(v(x, 0.82, -0.55 - Math.abs(x) * 0.18), v(x * 0.5, 0.55, -1), 0.1, 0.5, (p) => mixCol(C, '#fff0d0', p.y * 0.5 + 0.4), 0.15);
      }
      break;
    case 'fluegelchen':
      for (const q of [-1, 1]) {
        BR(q * 0.62, 0.88, -0.32, -0.3, q * 0.25, q * -0.35, 0.46, 0.105, 0.25, (p) => mixCol(C, '#ffffff', p.y * 0.4 + 0.35), 0.75, 0.25);
        BR(q * 0.5, 0.74, -0.42, -0.4, q * 0.35, q * -0.55, 0.33, 0.08, 0.18, (p) => mixCol(C, '#ffffff', p.y * 0.4 + 0.25), 0.75, 0.25);
      }
      break;
    case 'kamm':
      for (let i = 0; i < 6; i++) {
        const z = -0.16 - i * 0.18, y = 0.97 - i * 0.035;
        coneAt(v(0, y, z), v(0, 1, -0.3 - i * 0.1), 0.1 - i * 0.006, 0.4 - i * 0.03, (p) => mixCol(C, '#fff0d0', p.y * 0.5 + 0.4), 0.18);
      }
      break;
    case 'schleier':
      for (const q of [-1, 1]) {
        tubeAt([v(q * 0.45, 0.86, -0.3), v(q * 0.86, 0.55, -0.36), v(q * 0.95, 0.18, -0.24)], 0.14, 0.035, (p) => mixCol(C, '#1a0a2a', 0.45), 0.25, 0.18);
        tubeAt([v(q * 0.2, 0.92, -0.52), v(q * 0.52, 0.52, -0.78), v(q * 0.62, 0.1, -0.68)], 0.13, 0.03, (p) => mixCol(C, '#1a0a2a', 0.5), 0.25, 0.18);
      }
      break;
    // ---- Füße
    case 'sprung':
      for (const q of [-1, 1]) {
        for (let i = 0; i < 3; i++) B(q * 0.55, 0.08 + i * 0.09, 0.25, 0.17 - i * 0.025, 0.045, 0.17 - i * 0.025, (p) => mixCol(C, '#fff8d8', i / 3), 0.75, 0.15);
      }
      break;
    case 'saugfuesse':
      for (const q of [-1, 1]) for (const z of [-0.32, 0.03, 0.38]) {
        B(q * 0.72, 0.05, z, 0.17, 0.055, 0.17, C, 0.45, 0.12);
        B(q * 0.72, 0.075, z, 0.07, 0.03, 0.07, shade(-0.4), 0.5);
      }
      break;
    case 'flink':
      for (const q of [-1, 1]) for (const z of [0.18, -0.25]) {
        coneAt(v(q * 0.68, 0.3, z), v(q * 0.55, -0.1, -1), 0.095, 0.58, (p) => mixCol(C, '#ffffff', 0.25), 0.2);
      }
      break;
    case 'minifuesse':
      for (const q of [-1, 1]) for (const z of [0.26, -0.24]) {
        B(q * 0.48, 0.07, z, 0.1, 0.085, 0.11, C, 0.55, 0.1);
        b.fein(cone, along(v(q * 0.48, 0.05, z + 0.1), v(0, -0.1, 0.4), 0.035, 0.09, 0.035), '#fff0d4', 0.8, 0);
      }
      break;
    case 'trampel':
      for (const q of [-1, 1]) for (const z of [0.24, -0.24]) {
        B(q * 0.74, 0.09, z, 0.27, 0.14, 0.31, (p) => mixCol(C, '#5a3a2a', 0.42), 0.45);
        B(q * 0.74, 0.17, z + 0.02, 0.21, 0.065, 0.23, (p) => mixCol(C, '#fff0d0', 0.45), 0.7, 0.12);
      }
      break;
    case 'zickzack':
      for (const q of [-1, 1]) for (const z of [0.2, -0.2]) {
        tubeAt([v(q * 0.55, 0.46, z), v(q * 0.86, 0.32, z), v(q * 0.58, 0.17, z), v(q * 0.82, 0.04, z)], 0.06, 0.035, glowPaint, 0.7, 0.3);
      }
      break;
    // ---- Spezial
    case 'wut':
      for (const [x, y, z, dx, dy, dz] of [[0.5, 0.85, 0, 0.45, 0.45, 0.1], [-0.5, 0.85, 0, -0.45, 0.45, 0.1], [0, 0.95, -0.35, 0, 0.55, -0.3], [0.55, 0.6, -0.35, 0.45, 0.2, -0.35], [-0.55, 0.6, -0.35, -0.45, 0.2, -0.35]] as const) {
        coneAt(v(x, y, z), v(dx, dy, dz), 0.12, 0.44, (p) => mixCol(C, '#ffd0b0', p.y * 0.4 + 0.3), 0.7);
      }
      break;
    case 'teilen':
      tubeAt([v(-0.56, 0.55, 0.58), v(0, 0.66, 0.72), v(0.56, 0.55, 0.58)], 0.055, 0.055, glowPaint, 0.75, 0.85);
      for (const q of [-1, 1]) B(q * 0.46, 0.2, -0.56, 0.21, 0.19, 0.21, glowPaint, 0.7, 0.35);
      break;
    case 'explosion':
      B(0, 0.34, -1.25, 0.35, 0.33, 0.35, (p) => mixCol(C, '#ffe8a0', p.y * 0.5 + 0.35), 0.6, 0.3);
      tubeAt([v(0, 0.67, -1.2), v(0.1, 0.94, -1.3), v(0.13, 1.06, -1.2)], 0.045, 0.03, '#7a5a3a', 0.4, 0);
      for (const [x, y, z] of [[0.13, 1.08, -1.2], [0.2, 1.02, -1.26], [0.08, 1.01, -1.28]] as const) b.fein(ball(10, 8), at(x, y, z, 0, 0, 0, 0.06), '#ffe27a', 0.9, 1);
      break;
    case 'ruft':
      coneAt(v(0, 0.95, -0.64), v(0, 0.8, -1), 0.2, 0.5, (p) => mixCol(C, '#fff4c8', p.y * 0.4 + 0.35), 0.35);
      b.fein(ball(12, 8), at(0, 1.18, -0.92, 0.9, 0, 0, 0.16, 0.05, 0.16), '#4a2a18', 0.4, 0);
      break;
    case 'hypnoblick':
      B(0, 0.82, 0.62, 0.17, 0.17, 0.13, (p) => mixCol(C, '#fffbe0', p.y * 0.5 + 0.5), 0.9, 0.85);
      B(0, 0.82, 0.73, 0.075, 0.075, 0.04, '#2a1430', 0.9, 0);
      ringXY(0, 0.82, 0.7, 0.24, 12, '#fffbe0', 0.8, 0.034);
      ringXY(0, 0.82, 0.68, 0.32, 16, C, 0.55, 0.026);
      break;
    case 'schreck':
      for (const q of [-1, 1]) {
        B(q * 0.3, 0.86, 0.54, 0.155, 0.155, 0.135, '#fffaf2', 0.85, 0.25);
        B(q * 0.3, 0.85, 0.665, 0.055, 0.055, 0.03, '#2a1430', 0.9, 0);
      }
      for (const [x, y, z] of [[0.52, 1.05, 0.4], [-0.52, 1.05, 0.4], [0, 1.14, 0.28]] as const) B(x, y, z, 0.06, 0.09, 0.06, (p) => mixCol(C, '#bfe8ff', 0.5 + p.y * 0.2), 0.9, 0.3);
      break;
    case 'unbeugsam':
      BR(0, 0.52, 0.78, 0, 0, 0, 0.55, 0.46, 0.13, (p) => mixCol(C, '#e8f0ff', p.y * 0.4 + 0.35), 0.85, 0.18);
      for (const q of [-1, 1]) {
        BR(q * 0.66, 0.5, 0.4, 0, q * 0.5, 0, 0.36, 0.42, 0.13, (p) => mixCol(C, '#e8f0ff', p.y * 0.4 + 0.35), 0.85, 0.18);
        B(q * 0.2, 0.68, 0.9, 0.05, 0.05, 0.03, '#ffd47e', 0.9, 0.4);
      }
      break;
    default: break;
  }
  const [fill, line] = b.build();
  const out: PhenoGeo = { head: m.slot === 'kopf', fill, line };
  PHENO.set(id, out);
  return out;
}

// ---------------------------------------------------------------- Materialien
/** die warmbraune Kontur (Tinte), auch für instanzierte Teile (die eigene Matrix je Teil) */
function edgeMaterial(width: number, colour: string = TINTE) {
  return new THREE.ShaderMaterial({
    uniforms: { uW: { value: width }, uC: { value: new THREE.Color(colour) } },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      uniform float uW;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 w = modelMatrix * p;
        w.xyz += normalize(mat3(modelMatrix) * n) * uW;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uC; void main() { gl_FragColor = vec4(uC, 1.0); }`,
  });
}

/** der Schild: ein bläulicher Schimmer um die Kuppel (Rand hell, wandernde Bänder), blitzt auf, wenn er einen Treffer abhält */
function shieldMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uK: { value: 0 }, uHit: { value: 0 }, uC: { value: new THREE.Color('#8ad8ff') } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vW, vL;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vL = position; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uK, uHit; uniform vec3 uC;
      varying vec3 vN, vW, vL;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float f = pow(1.0 - abs(dot(normalize(vN), V)), 2.2);
        float bands = 0.5 + 0.5 * sin(vL.y * 22.0 - uTime * 5.0);
        float cells = step(0.8, fract(atan(vL.z, vL.x) * 3.82 + vL.y * 3.0 + uTime * 0.35));
        float a = (f * 0.95 + bands * 0.1 + cells * 0.12) * uK + uHit * (0.22 + f * 0.7);
        gl_FragColor = vec4(mix(uC, vec3(1.0), clamp(uHit * 0.6 + f * 0.3, 0.0, 1.0)) * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

// ---------------------------------------------------------------- Bewegung
/** was gerade läuft (aus der Sim oder der Vorschau; liegt bereit, die Bildschleife legt nichts neu an) */
interface Motion {
  moving: number; speed: number;
  kind: BossMove | null; t: number; hitAt: number; end: number; dur: number; r: number;
  phase: number; wandel: number; shield: boolean;
}
/** die Vorschau: Schleifenlänge je Pose; die Züge als [Ausholen bis, Wirkung bis, fertig, Größe] */
const LOOP: Record<BossPose, number> = { laufen: 1, hieb: 1.5, stampf: 2.4, salve: 2.6, ansturm: 2.8, wirbel: 3.6, schild: 4.2, wandel: 2.6, brut: 2.2, heilen: 1.8, tod: 2.6 };
const PREVIEW: Partial<Record<BossPose, readonly [BossMove, number, number, number, number]>> = {
  hieb: ['hieb', 0.55, 0.55, 1.05, 0.9], stampf: ['stampf', 0.9, 0.9, 1.6, 3.4], salve: ['salve', 0.6, 1.12, 1.62, 5],
  ansturm: ['ansturm', 0.75, 1.37, 1.87, 8], wirbel: ['wirbel', 0.45, 2.95, 3.45, 3.2], schild: ['schild', 0.4, 0.4, 0.9, 0.7],
};
/** wie lange der Hammer vor dem Treffer der Sim herunterfällt (s): er kommt genau zum Treffer auf (dann kracht es auch im Spiel) */
const FALL: Partial<Record<BossMove, number>> = { hieb: 0.09, stampf: 0.12 };
/** das Ausholen der Mal-Vorgabe, aber weich angefahren (kein Ruck, wenn der Zug beginnt): Spannung 0…1 über die Zeit bis zum Loslassen */
const spannen = (k: number) => ausholen(k) * smooth(0, 0.3, k);
/** die Spannung am Ende des Ausholens */
const TENS1 = spannen(1);
/** Nachfedern nach einem Aufprall (0 beim Aufprall, schwingt kurz zurück und klingt ab) */
const rebound = (u: number, f = 14, d = 8) => (u > 0 ? Math.exp(-d * u) * Math.sin(f * u) : 0);

/** die Pose als Kanäle (Ziel → Überblendung → Ausgabe) */
const C_PY = 0, C_PZ = 1, C_PX = 2, C_PRX = 3, C_PRZ = 4, C_SQ = 5, C_RP = 6, C_RY = 7, C_LP = 8, C_LY = 9, C_HRX = 10, C_HZ = 11, C_JAW = 12, C_SACS = 13, C_SACRX = 14, C_SPLAY = 15, C_TWIST = 16;
const CHANNELS = 17;
/** wie schnell eine alte Pose nach einem Zustandswechsel abklingt (kritisch gedämpft, 1/s) */
const BLEND = 11;
const KINDS: readonly (BossMove | null)[] = [null, 'hieb', 'stampf', 'salve', 'ansturm', 'wirbel', 'schild'];

const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4();
const QT = new THREE.Quaternion(), EU = new THREE.Euler(), VP = new THREE.Vector3(), VS = new THREE.Vector3();
const compose = (out: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, order: THREE.EulerOrder) =>
  out.compose(VP.set(x, y, z), QT.setFromEuler(EU.set(rx, ry, rz, order)), VS.set(1, 1, 1));
const MOUTH = v(0, 0.41, 1.43).sub(NECK);
const TAIL = v(0, -0.05, -0.8);
const HEART = v(DOME.x, DOME.y + 0.3, DOME.z);
const BURST = new THREE.Vector3();

export class BossView {
  readonly group = new THREE.Group();
  /** Radius in m (wie `e.r`) */
  readonly r: number;
  /** Boden unter ihm, und wo Zahlen und Funken am Körper erscheinen (Welt-y) */
  y = 0;
  /** die Gegner-Id in der Sim (0 = Vorschau) */
  id = 0;
  /** wenn er nach dem Zusammensacken zerplatzt (Welt-Ort des Kerns): game.ts macht die große Explosion */
  onBurst: ((x: number, y: number, z: number) => void) | null = null;

  private turn = new THREE.Group();
  private pose = new THREE.Group();
  private headPivot = new THREE.Group();
  private sacPivot = new THREE.Group();
  private coreMesh: THREE.Mesh;
  private plates: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private hammers: THREE.InstancedMesh;
  private jaws: THREE.InstancedMesh;
  private bubble: THREE.Mesh;
  private shell: Lit;
  private core: Lit;
  private sac: Lit;
  private edge: THREE.ShaderMaterial;
  private shieldMat: THREE.ShaderMaterial;
  private own: THREE.InstancedMesh[] = [];

  private m: Motion = { moving: 0, speed: 0, kind: null, t: 0, hitAt: 1, end: 1, dur: 1, r: 1, phase: 0, wandel: 0, shield: false };
  private clock = 0;
  /** Blickrichtung aus der Sim, und wie er sich ihr weich zudreht (die Sim dreht ihn bei einem neuen Zug auf einen Schlag) */
  private yaw = 0;
  private face = 0;
  private faced = false;
  private walk = 0;
  private mv = 0;
  /** das Wirbeln: eine Feder, die nach dem Wirbel auf der nächsten vollen Umdrehung ausrollt */
  private spin = new Spring(0, 36, 9);
  private spinStop = true;
  private spinBase = 0;
  private look = 0;
  private born = 0;
  private flash = 0;
  /** Treffer: eine weiche Feder (Squash, Zucken weg vom Schlag; `hx`/`hz` die Richtung im eigenen Raum) */
  private hit = new Spring(0, 300, 13);
  private hx = 0;
  private hz = 0;
  private blockK = 0;
  private shieldK = 0;
  private broodT = -1;
  private healT = -1;
  private side = 1;
  private lastKind: BossMove | null = null;
  private lastT = 0;
  private dying = -1;
  private burst = false;
  private heatK = 0;
  private pv: BossPose | null = null;
  private pvT = 0;
  private pvLoop = -1;
  /** die Überblendung: Ziel, Ausgabe, deren Tempo und der abklingende Versatz der alten Pose */
  private tgt = new Float64Array(CHANNELS);
  private out = new Float64Array(CHANNELS);
  private vel = new Float64Array(CHANNELS);
  private off = new Float64Array(CHANNELS);
  private offV = new Float64Array(CHANNELS);
  private primed = false;
  private cut = false;
  private state = -1;

  constructor(o: { r: number; mods?: readonly ModId[] }) {
    this.r = clamp(o.r || 1.45, 0.3, 4);
    const k = kit();
    const lit = () => { const m = litMaterial(); m.uniforms.uSway.value = 0; return m; };
    this.shell = lit(); this.core = lit(); this.sac = lit();
    this.edge = edgeMaterial(KONTUR * (0.75 + 0.25 * this.r));
    this.shieldMat = shieldMaterial();

    const body = this.skin(k.body, k.bodyL, this.shell, true);
    this.coreMesh = new THREE.Mesh(k.core, this.core);
    this.coreMesh.position.copy(DOME);
    this.plates = this.inst(k.plate, k.plateL, this.shell, PLATES, true);
    const veins = new THREE.InstancedMesh(k.veins, this.core, PLATES);
    veins.instanceMatrix = this.plates.instanceMatrix;
    veins.frustumCulled = false;
    this.plates.add(veins);
    this.sacPivot.position.copy(SAC);
    this.sacPivot.add(this.skin(k.sac, k.sacL, this.sac, true));
    this.headPivot.position.copy(NECK);
    this.headPivot.add(this.skin(k.head, k.headL, this.shell, false));
    this.jaws = this.inst(k.jaw, k.jaw, this.shell, 2, false);
    this.headPivot.add(this.jaws);
    this.hammers = this.inst(k.hammer, k.hammerL, this.shell, 2, true);
    this.legs = this.inst(k.leg, k.leg, this.shell, 6, true);
    this.bubble = new THREE.Mesh(k.bubble, this.shieldMat);
    this.bubble.position.copy(DOME);
    this.bubble.scale.set(1.2, 0.9, 1.2);
    this.bubble.renderOrder = 6;
    this.bubble.visible = false;

    this.pose.add(body, this.coreMesh, this.plates, this.sacPivot, this.headPivot, this.hammers, this.bubble);
    // Phänotyp: die gewählten Anbauteile (Kopf am Kopf, alles andere am Körper), in der gemalten Formensprache
    for (const id of o.mods ?? []) {
      const g = phenoGeo(id);
      if (!g) continue;
      const mesh = this.skin(g.fill, g.line, this.shell, true);
      if (g.head) this.headPivot.add(mesh); else this.pose.add(mesh);
    }
    this.turn.add(this.pose, this.legs);
    this.group.add(this.turn);
    this.turn.scale.setScalar(this.r * SIZE);
    this.animate(0);
  }

  private skin(geo: THREE.BufferGeometry, line: THREE.BufferGeometry, mat: Lit, shadow: boolean) {
    const m = new THREE.Mesh(geo, mat);
    m.add(new THREE.Mesh(line, this.edge));
    if (shadow) m.layers.enable(1);
    return m;
  }

  private inst(geo: THREE.BufferGeometry, line: THREE.BufferGeometry, mat: Lit, n: number, shadow: boolean) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    const o = new THREE.InstancedMesh(line, this.edge, n);
    o.instanceMatrix = m.instanceMatrix;
    o.frustumCulled = false;
    m.add(o);
    this.own.push(o);
    if (shadow) m.layers.enable(1);
    this.own.push(m);
    return m;
  }

  // ---------------------------------------------------------------- was das Spiel auslöst
  /** ein Treffer: weißer Blitz, er zuckt zusammen (Squash) und weg vom Schlag (`dx`, `dz`: Richtung des Schlags in der Welt) */
  hurt(dx = 0, dz = 0, crit = false) {
    this.flash = Math.max(this.flash, crit ? 0.55 : 0.36);
    const a = this.face + this.spin.x, l = Math.hypot(dx, dz) || 1, c = Math.cos(a), s = Math.sin(a);
    this.hx = (dx * c - dz * s) / l; this.hz = (dx * s + dz * c) / l;
    this.hit.v = Math.min(14, this.hit.v + (crit ? 8 : 5.5));
  }
  /** der Schild (oder die Verwandlung) hielt einen Treffer ab: der Schimmer blitzt */
  block() { this.blockK = 1; }
  /** er stößt Brut aus: der Eiersack pumpt dreimal */
  brood() { this.broodT = 0; }
  /** ein Heilpuls: grünes Glühen */
  heal() { this.healT = 0; }
  /** er bricht (wieder) aus dem Boden hervor */
  arrive() { this.born = 0; }
  /** besiegt: er sackt zusammen, holt Luft, glüht auf und zerplatzt (`onBurst`), dann ist er fort (`gone`) */
  die() { if (this.dying < 0) { this.dying = 0; this.flash = 0.6; this.cut = true; } }
  get dead() { return this.dying >= 0; }
  get gone() { return this.dying >= SAG + POP; }
  /** wie heiß der Kern gerade glüht (0–1; für den Schein am Boden und Funken) */
  get heat() { return this.heatK; }
  /** Höhe über dem Boden, wo Zahlen und Treffer-Funken erscheinen */
  get hitY() { return this.y + 0.7 * this.r; }

  /** Welt-Orte: das Maul (Salve), das Ende des Eiersacks (Brut), das Herz des Kerns (Glühen, Zerplatzen) */
  mouth(out: THREE.Vector3) { this.headPivot.updateWorldMatrix(true, false); return out.copy(MOUTH).applyMatrix4(this.headPivot.matrixWorld); }
  tail(out: THREE.Vector3) { this.sacPivot.updateWorldMatrix(true, false); return out.copy(TAIL).applyMatrix4(this.sacPivot.matrixWorld); }
  heart(out: THREE.Vector3) { this.pose.updateWorldMatrix(true, false); return out.copy(HEART).applyMatrix4(this.pose.matrixWorld); }

  // ---------------------------------------------------------------- jedes Bild
  /** mit der Sim abgleichen (`e` null: er lebt nicht mehr); false, sobald er fort ist */
  sync(dt: number, e: Enemy | null, run: BossRun | null): boolean {
    const m = this.m;
    if (!e && this.dying < 0) this.die();
    if (e) {
      this.id = e.id;
      this.y = groundHeight(e.x, e.z);
      this.group.position.set(e.x, this.y, e.z);
      m.moving = clamp(e.speedNow / 1.1);
      m.speed = e.speedNow;
      this.yaw = e.yaw;
      if (!this.faced) { this.face = e.yaw; this.faced = true; }
    }
    const A = run && run.state === 'kampf' ? run.act : null;
    this.setAct(A ? A.kind : null, A ? A.t : 0, A ? A.hitAt : 1, A ? A.end : 1, A ? A.dur : 1, A ? A.r : 1);
    if (run) {
      m.phase = run.phase;
      m.wandel = run.state === 'kampf' ? run.wandel : 0;
      m.shield = run.state === 'kampf' && run.shield > 0;
    }
    if (this.dying >= 0) { m.moving = 0; m.kind = null; m.wandel = 0; m.shield = false; }
    this.animate(dt);
    return !this.gone;
  }

  private setAct(kind: BossMove | null, t: number, hitAt: number, end: number, dur: number, r: number) {
    const m = this.m;
    const again = kind !== null && kind === this.lastKind && t < this.lastT;
    if (kind === 'hieb' && (this.lastKind !== 'hieb' || again)) this.side = -this.side;
    if (again) this.cut = true;
    this.lastKind = kind; this.lastT = t;
    m.kind = kind; m.t = t; m.hitAt = Math.max(0.01, hitAt); m.end = end; m.dur = dur; m.r = r;
  }

  /** GM-Vorschau ohne Sim: am Ursprung, blickt nach +z; spielt `pose` in Schleife; `phase` 0–4 = Aussehen dieser Phase */
  preview(dt: number, phase: number, pose: BossPose): void {
    const m = this.m, L = LOOP[pose];
    if (pose !== this.pv) { const first = this.pv === null; this.pv = pose; this.pvT = 0; this.pvLoop = -1; this.revive(first); }
    this.pvT += dt;
    const loop = Math.floor(this.pvT / L), t = this.pvT - loop * L;
    const fresh = loop !== this.pvLoop;
    this.pvLoop = loop;
    const ph = clamp(Math.round(phase), 0, 4);
    this.id = 0; this.y = 0;
    this.group.position.set(0, 0, 0);
    this.yaw = 0;
    m.moving = 0; m.speed = 0; m.phase = ph; m.wandel = 0; m.shield = false;
    const P = PREVIEW[pose];
    if (P && t < P[3]) this.setAct(P[0], t, P[1], P[2], P[3], P[4]);
    else this.setAct(null, 0, 1, 1, 1, 1);
    if (pose === 'laufen') { m.moving = 1; m.speed = 1.3; }
    else if (pose === 'ansturm' && P && t >= P[1] && t < P[2]) { m.moving = 1; m.speed = 13; }
    else if (pose === 'schild') m.shield = t >= 0.4 && t < 3.4;
    else if (pose === 'wandel') { if (fresh) this.look = Math.max(0, ph - 1); m.wandel = t < BOSS_TIMES.WANDEL ? BOSS_TIMES.WANDEL - t : 0; }
    else if (pose === 'brut' && fresh) this.brood();
    else if (pose === 'heilen' && fresh) this.heal();
    else if (pose === 'tod' && fresh) { this.revive(true); this.die(); }
    if (this.born < RISE) this.born = RISE;
    this.animate(dt);
  }

  /** zurück auf Anfang (die Vorschau: eine neue Pose blendet über; nach dem Tod oder beim ersten Bild steht sie gleich da) */
  private revive(snap = false) {
    if (snap || this.dying >= 0) this.primed = false; else this.cut = true;
    this.dying = -1; this.burst = false; this.flash = 0; this.blockK = 0; this.shieldK = 0;
    this.hit.x = 0; this.hit.v = 0;
    this.broodT = -1; this.healT = -1; this.spin.x = this.spin.v = this.spin.target = 0; this.spinStop = true; this.born = RISE;
    this.turn.visible = true;
  }

  private animate(dt: number) {
    this.clock += dt;
    const time = this.clock, m = this.m;
    this.flash = damp(this.flash, 0, 9, dt);
    this.blockK = damp(this.blockK, 0, 6, dt);
    this.hit.step(dt);
    if (this.born < RISE) this.born = Math.min(RISE, this.born + dt);
    if (this.broodT >= 0) { this.broodT += dt; if (this.broodT > BROOD) this.broodT = -1; }
    if (this.healT >= 0) { this.healT += dt; if (this.healT > HEAL) this.healT = -1; }
    this.look = damp(this.look, m.phase, 2.5, dt);
    this.mv = damp(this.mv, m.moving, 6, dt);
    this.face = dampAngle(this.face, this.yaw, 12, dt);
    // ein neuer Zustand (Zug, Verwandlung, Tod)? dann blendet die alte Pose weich über
    const state = KINDS.indexOf(m.kind) + (m.wandel > 0 ? 10 : 0) + (this.dying >= 0 ? 20 : 0);
    if (state !== this.state) { this.state = state; this.cut = true; }

    // ---- Ruhe und Laufen (Dreifuß-Gang: der Takt wächst mit dem Tempo)
    const k = m.kind, mv = this.mv;
    this.walk = (this.walk + dt * TAU * Math.min(3.2, 0.75 + 0.3 * m.speed) * mv) % TAU;
    const br = Math.sin(time * 1.7), sw = Math.sin(this.walk);
    let py = br * 0.012 + sw * sw * 0.045 * mv, pz = 0, px = 0, prx = 0.03 * mv, prz = sw * 0.035 * mv, sq = 1 + br * 0.014;
    let ry = 0.35, rp = Math.sin(time * 1.6) * 0.05 + sw * 0.13 * mv;
    let ly = 0.35, lp = Math.sin(time * 1.6 + 1.2) * 0.05 - sw * 0.13 * mv;
    let hrx = Math.sin(time * 1.3) * 0.04 + Math.sin(this.walk * 2 - 0.7) * 0.035 * mv, hz = 0, jaw = 0.12 + Math.sin(time * 2.8) * 0.07;
    let sacS = 1 + Math.sin(time * 2.2) * 0.03 + Math.cos(this.walk * 2 - 1.2) * 0.022 * mv, sacRX = Math.sin(this.walk * 2 - 1.6) * 0.03 * mv;
    let gait = mv, pop = 0, coreBoost = 0, splay = 0, close = 0, twist = 0, sacGlow = 0, rattle = 0;
    let whirl = false;

    // ---- die Züge: Ausholen (Spannung `tens`, Zittern kurz vor dem Loslassen), Zuschlag genau zum Treffer der Sim, Nachfedern, Erholung
    if (k) {
      const t = m.t, H = m.hitAt, F = Math.min(FALL[k] ?? 0, H * 0.5), W0 = Math.max(0.01, H - F);
      const kw = clamp(t / W0), tens = spannen(kw), shake = t < W0 ? Math.sin(time * 46) * zittern(kw) : 0;
      // der Fall (0 → 1, beschleunigt), und die Zeit seit dem Treffer
      const e = F > 0 ? clamp((t - W0) / F) ** 2 : t >= H ? 1 : 0, u = t - H;
      const hold = Math.max(m.end, H + 0.12);
      const back = m.dur > hold + 0.01 ? 1 - smooth(hold, m.dur, t) : t < hold ? 1 : 0;
      const raised = t < W0 ? tens : TENS1 * (1 - e);
      // was nach dem Loslassen gehalten wird (Hämmer ausgebreitet, Maul offen, geduckt): vom Rest des Ausholens weich auf 1
      const held = t < W0 ? tens : TENS1 + (1 - TENS1) * smooth(W0, H + 0.12, t);
      if (k === 'hieb') {
        // ein Hammer holt hoch und zur Mitte aus (der Körper dreht die Schulter zurück), schlägt dann vorn auf und federt nach
        const s = this.side, swing = (t < W0 ? tens : TENS1 + (1 - TENS1) * e) * back, imp = u >= 0 ? zuschlag(u, 0.05, 16, 9) : 0;
        const a = (-1.22 * raised + 0.34 * e) * back - 0.3 * rebound(u, 15, 9) + shake * 0.06;
        if (s > 0) { rp = a; ry = 0.35 - 0.3 * swing; lp += 0.12 * swing; } else { lp = a; ly = 0.35 - 0.3 * swing; rp += 0.12 * swing; }
        prx += (-0.1 * raised + 0.16 * e) * back - 0.04 * imp; prz += s * 0.07 * swing; py += 0.05 * raised * back - 0.03 * imp;
        twist += s * (0.13 * raised - 0.09 * e) * back;
        sq -= 0.07 * imp; jaw = 0.12 + 0.55 * swing; hrx += (-0.15 * raised + 0.06 * e) * back + 0.18 * imp;
        rattle = 0.5 * imp;
      } else if (k === 'stampf') {
        // bäumt sich auf (beide Hämmer hoch, Zittern), kracht nieder, staucht sich beim Aufprall und federt nach
        const land = u >= 0 ? zuschlag(u, 0.05, 13, 7) : 0, reb = rebound(u, 13, 8);
        rp = lp = (-1.32 * raised + 0.32 * e) * back - 0.22 * reb + shake * 0.05;
        ry = ly = 0.35 + 0.22 * raised * back;
        prx += (-0.42 * raised + 0.12 * e) * back + 0.05 * land; py += (0.24 * raised - 0.06 * e) * back - 0.07 * land; pz -= 0.06 * raised * back;
        prz += shake * 0.03; sq -= 0.16 * land; sacRX -= 0.14 * raised * back;
        jaw = 0.12 + 0.6 * raised * back + 0.2 * land; hrx += -0.25 * raised * back + 0.14 * land;
        rattle = land;
      } else if (k === 'salve') {
        // Kopf in den Nacken, Maul auf, der Eiersack füllt sich; jeder Schuss ein Ruck nach vorn und ein Pumpen des Sacks
        const open = held * back, n = Math.max(1, Math.round(m.r)), gap = n > 1 ? Math.max(0.02, (m.end - H) / (n - 1)) : 1;
        let rec = 0;
        if (u >= 0) { const j = Math.min(n - 1, Math.floor(u / gap + 1e-6)); rec = zuschlag(u - j * gap, 0.04, 18, 10); }
        hrx += -0.3 * open + 0.24 * rec; jaw = 0.12 + 0.6 * open + 0.25 * rec; prx += -0.06 * open + 0.05 * rec; pz -= 0.035 * rec;
        sacS += 0.22 * open - 0.1 * rec; sacGlow = 0.3 * open + 0.5 * Math.max(0, rec);
        prz += shake * 0.02; rattle = 0.25 * rec;
      } else if (k === 'ansturm') {
        // duckt sich, scharrt, zieht zurück – schnellt los (Ausfallschritt), galoppiert gesenkten Kopfes, bremst am Ende mit Rutscher
        const crouch = held * back, rush = smooth(H, H + 0.08, t) * (1 - smooth(m.end, m.end + 0.3, t));
        const lunge = u >= 0 ? zuschlag(u, 0.06, 10, 6) : 0, skid = t >= m.end ? zuschlag(t - m.end, 0.06, 12, 7) : 0;
        hrx += 0.45 * crouch; prx += 0.12 * crouch + 0.08 * rush - 0.16 * skid; py -= 0.06 * crouch; pz += -0.1 * crouch * (1 - rush) + 0.08 * lunge - 0.05 * skid;
        rp = lp = -0.3 * crouch + 0.22 * rush; ry = ly = 0.35 - 0.25 * crouch; sq -= 0.05 * skid;
        if (t < H) { prz += shake * 0.03; this.walk = (this.walk + dt * 7 * tens) % TAU; gait = Math.max(gait, 0.55 * tens); }
        rattle = 0.4 * (lunge + skid);
      } else if (k === 'wirbel') {
        // breitet die Hämmer aus und dreht sich gegen den Wirbel zurück (Ausholen), dann wirbelt sie; die Hämmer heben sich mit dem Schwung
        const spread = held * back, wind = t < H ? tens : TENS1 * (1 - smooth(H, H + 0.22, t));
        whirl = t >= H && t < m.end;
        const fly = clamp(this.spin.v / 13);
        ry = ly = 0.35 + 1.25 * spread; rp = lp = -0.2 * spread - 0.18 * fly; py += 0.04 * spread; jaw = 0.12 + 0.5 * spread; prx -= 0.06 * spread;
        twist -= 0.55 * wind;
        if (whirl) { const go = smooth(H, H + 0.25, t) * (1 - smooth(m.end - 0.25, m.end, t)); prz += Math.sin(time * 13) * 0.05 * go; gait = Math.max(gait, 0.6 * go); this.walk = (this.walk + dt * 9 * go) % TAU; }
        prz += shake * 0.03;
      } else if (k === 'schild') {
        // zieht den Panzer zu, mit einem satten Klack
        close = Math.max(close, tens);
        const clack = u >= 0 ? zuschlag(u, 0.04, 18, 10) : 0;
        sq -= 0.06 * clack; py -= 0.03 * clack; rattle = 0.6 * clack;
      }
    }
    // der Schild: Platten zu, er duckt sich, Hämmer und Kopf eingezogen, bläulicher Schimmer
    this.shieldK = damp(this.shieldK, m.shield ? 1 : 0, m.shield ? 7 : 4, dt);
    close = Math.max(close, this.shieldK);
    if (close > 0.01) {
      const c = close * (k === 'schild' ? 1 : 0.6);
      py -= 0.1 * c; ry -= 0.45 * c; ly -= 0.45 * c; rp += 0.1 * c; lp += 0.1 * c; hz -= 0.12 * c; hrx += 0.15 * c; jaw *= 1 - c * 0.6;
    }
    // die Verwandlung: duckt sich zitternd (Ausholen), bäumt sich auf – die Platten springen auf, der Kern flammt –, sackt federnd zurück
    if (m.wandel > 0) {
      const w = clamp(1 - m.wandel / BOSS_TIMES.WANDEL), env = Math.sin(w * Math.PI);
      const crouch = smooth(0, 0.3, w) * (1 - smooth(0.3, 0.42, w)), rear = smooth(0.3, 0.42, w) * (1 - smooth(0.62, 1, w));
      const burst = w >= 0.36 ? zuschlag((w - 0.36) * BOSS_TIMES.WANDEL, 0.06, 12, 5) : 0, trem = env * (0.6 + 0.4 * crouch);
      pz += Math.sin(time * 53) * 0.025 * trem; prz += Math.sin(time * 47) * 0.035 * trem;
      py += -0.1 * crouch + 0.18 * rear; prx += 0.1 * crouch - 0.24 * rear;
      rp = lp = 0.25 * crouch - 1.0 * rear; ry = ly = 0.35 - 0.15 * crouch + 0.5 * rear;
      jaw = 0.12 + 0.2 * crouch + 0.9 * rear; hrx += 0.15 * crouch - 0.35 * rear; sacS += 0.12 * rear; sq += 0.08 * burst - 0.06 * crouch;
      pop = 0.75 * smooth(0.32, 0.4, w) * (1 - smooth(0.62, 0.95, w)) + 0.15 * burst;
      coreBoost = 1.4 * env; rattle = Math.max(rattle, burst);
    }
    // Brut: der Eiersack pumpt dreimal (schnell auf, langsam ab), der Hinterleib hebt sich, der Körper wippt mit
    if (this.broodT >= 0) {
      const q = this.broodT / BROOD, l = (q * 3) % 1, env = 1 - smooth(0.75, 1, q);
      const pump = smooth(0, 0.3, l) * (1 - smooth(0.3, 1, l)) * env;
      sacS += 0.3 * pump; sacRX += 0.2 * pump; prx += 0.04 * pump - 0.04 * env * smooth(0, 0.15, q); sacGlow = Math.max(sacGlow, 0.8 * pump);
    }
    const healEnv = this.healT >= 0 ? Math.sin((this.healT / HEAL) * Math.PI) : 0;
    sq += 0.05 * healEnv; py += 0.02 * healEnv;
    // Treffer: Squash und ein kurzes Zucken weg vom Schlag (die Feder schwingt einmal nach)
    const hk = this.hit.x;
    sq -= 0.25 * hk; prx += this.hz * 0.3 * hk; prz -= this.hx * 0.3 * hk; pz += this.hz * 0.05 * hk; px += this.hx * 0.05 * hk;
    rattle += Math.abs(hk) * 0.8;

    // ---- Auftauchen und Tod
    const rise = this.born < RISE ? easeBack(this.born / RISE) : 1;
    let sink = (1 - Math.min(1, rise)) * 1.2, scale = 0.55 + 0.45 * Math.min(1.1, rise);
    prx -= 0.35 * (1 - Math.min(1, rise));
    let fr = 1, fg = 0.96, fb = 0.92, fa = this.flash;
    if (this.dying >= 0) {
      this.dying += dt;
      // ein Ruck, dann sackt sie zusammen (breit und flach, Beine gespreizt, Hämmer fallen, die Platten klappen auf), holt zitternd Luft
      // und bläht sich – und zerplatzt bei SAG
      const d = this.dying, jolt = zuschlag(d, 0.06, 14, 7), sag = smooth(0.08, 0.8, d), swell = smooth(0.8, SAG, d);
      const flick = 0.5 + 0.5 * Math.sin(d * 38), trem = 0.015 + 0.05 * swell + 0.02 * sag;
      prx = -0.15 * jolt + 0.08 * sag - 0.06 * swell; prz = Math.sin(d * 41) * trem; pz = Math.sin(d * 37) * trem * 0.6; px = 0;
      py = -0.26 * sag + 0.1 * swell + 0.04 * jolt; sq = 1 - 0.24 * sag + 0.3 * swell - 0.05 * jolt;
      rp = lp = 0.38 * sag - 0.2 * swell; ry = ly = 0.35 + 0.4 * sag; hrx = 0.45 * sag - 0.2 * swell; hz = 0; jaw = 0.12 + 0.5 * sag + 0.3 * swell;
      sacS = 1 - 0.1 * sag + 0.25 * swell; sacRX = -0.1 * sag; twist = 0;
      splay = 0.55 * sag - 0.15 * swell; gait = 0; pop = Math.max(pop, sag); coreBoost = 2.6 * sag + 1.2 * swell + flick * sag;
      scale *= 1 + 0.1 * swell;
      if (0.25 + 0.35 * sag * flick > fa) { fr = 1; fg = 0.72; fb = 0.42; fa = 0.25 + 0.35 * sag * flick; }
      if (!this.burst && d >= SAG) { this.burst = true; this.heart(BURST); this.onBurst?.(BURST.x, BURST.y, BURST.z); }
      if (d > SAG) {
        const q = clamp((d - SAG) / POP);
        scale *= (1 + 0.32 * easeOut(Math.min(1, q * 3))) * (1 - easeIn(q));
        fr = 1; fg = 0.95; fb = 0.85; fa = 0.9;
      }
      sink += 0.2 * sag;
    }
    if (healEnv * 0.35 > fa) { fr = 0.55; fg = 1; fb = 0.6; fa = healEnv * 0.35; }
    const wandelFlash = m.wandel > 0 ? pop * 0.45 : 0;
    if (wandelFlash > fa) { fr = 1; fg = 0.6; fb = 0.85; fa = wandelFlash; }

    // ---- die Überblendung: springt das Ziel (neuer Zustand), klingt die alte Pose kritisch gedämpft ab
    const T = this.tgt, O = this.out;
    T[C_PY] = py; T[C_PZ] = pz; T[C_PX] = px; T[C_PRX] = prx; T[C_PRZ] = prz; T[C_SQ] = sq; T[C_RP] = rp; T[C_RY] = ry; T[C_LP] = lp; T[C_LY] = ly;
    T[C_HRX] = hrx; T[C_HZ] = hz; T[C_JAW] = jaw; T[C_SACS] = sacS; T[C_SACRX] = sacRX; T[C_SPLAY] = splay; T[C_TWIST] = twist;
    this.blend(dt);
    py = O[C_PY]; pz = O[C_PZ]; px = O[C_PX]; prx = O[C_PRX]; prz = O[C_PRZ]; sq = O[C_SQ]; rp = O[C_RP]; ry = O[C_RY]; lp = O[C_LP]; ly = O[C_LY];
    hrx = O[C_HRX]; hz = O[C_HZ]; jaw = O[C_JAW]; sacS = O[C_SACS]; sacRX = O[C_SACRX]; splay = O[C_SPLAY]; twist = O[C_TWIST];

    // ---- anwenden: Wirbeln, Körper, Kopf, Eiersack, Kern, Schild
    const sp = this.spin;
    if (whirl) {
      // der Schwung wächst exponentiell auf 13 rad/s – als Kurve über die Zeit seit dem Loslassen (gleich bei jeder Bildrate)
      if (this.spinStop) { this.spinBase = sp.x; this.spinStop = false; }
      const u = m.t - m.hitAt, ex = Math.exp(-4 * u);
      sp.x = this.spinBase + 13 * (u - (1 - ex) / 4); sp.v = 13 * (1 - ex);
    }
    else {
      // rollt auf der nächsten vollen Umdrehung aus (mit dem Weg, den der Schwung noch trägt), federt dort ein wenig nach
      if (!this.spinStop) { sp.target = Math.ceil((sp.x + sp.v / 6) / TAU - 1e-3) * TAU; this.spinStop = true; }
      sp.step(dt);
      if (Math.abs(sp.x - sp.target) < 1e-4 && Math.abs(sp.v) < 1e-3) { sp.x = sp.target = 0; sp.v = 0; }
    }
    this.turn.rotation.y = this.face + sp.x + twist;
    this.turn.scale.setScalar(this.r * SIZE * Math.max(0, scale));
    this.turn.visible = scale > 0.01;
    this.group.position.y = this.y - sink * this.r;
    const sx = 1 + (1 - sq) * 0.5;
    this.pose.position.set(px, py, pz);
    this.pose.rotation.set(prx, 0, prz);
    this.pose.scale.set(sx, sq, sx);
    this.headPivot.position.set(NECK.x, NECK.y, NECK.z + hz);
    this.headPivot.rotation.set(hrx, 0, 0);
    this.sacPivot.scale.setScalar(sacS);
    this.sacPivot.rotation.set(sacRX, 0, 0);
    const lk = this.look;
    this.coreMesh.scale.setScalar(1 + 0.025 * Math.sin(time * (2 + lk)) + 0.04 * coreBoost);
    this.bubble.visible = this.shieldK > 0.01 || this.blockK > 0.01;
    this.shieldMat.uniforms.uK.value = this.shieldK;
    this.shieldMat.uniforms.uHit.value = this.blockK;

    // ---- Platten (und ihre Risse): Phase, Wackeln, Aufspringen, Schließen, Klappern bei Aufprall und Treffer
    const lift = at5(LOOK.lift, lk), raise = at5(LOOK.raise, lk), wob = at5(LOOK.wob, lk);
    for (let i = 0; i < PLATES; i++) {
      let a = lift + wob * Math.sin(time * 2.3 + i * 1.7) + pop * (0.75 + 0.25 * Math.sin(i * 2.1)) + rattle * 0.1 * (0.55 + 0.45 * Math.sin(i * 2.7 + 1));
      a = a * (1 - close) - 0.02 * close;
      compose(M1, DOME.x, DOME.y, DOME.z, 0, i * WEDGE, 0, 'XYZ');
      compose(M2, HINGE.x, HINGE.y, HINGE.z, a, 0, 0, 'XYZ');
      M3.makeTranslation(-HINGE.x, -HINGE.y + raise * (1 - close), -HINGE.z);
      M0.multiplyMatrices(M1, M2).multiply(M3);
      this.plates.setMatrixAt(i, M0);
    }
    this.plates.instanceMatrix.needsUpdate = true;

    // ---- Hämmer, Mandibeln
    compose(M0, SHOULDER.x, SHOULDER.y, SHOULDER.z, rp, ry, 0, 'YXZ'); this.hammers.setMatrixAt(0, M0);
    compose(M0, -SHOULDER.x, SHOULDER.y, SHOULDER.z, lp, -ly, 0, 'YXZ'); this.hammers.setMatrixAt(1, M0);
    this.hammers.instanceMatrix.needsUpdate = true;
    compose(M0, JAW.x, JAW.y, JAW.z, 0, jaw, 0, 'ZYX'); this.jaws.setMatrixAt(0, M0);
    compose(M0, -JAW.x, JAW.y, JAW.z, 0, jaw, Math.PI, 'ZYX'); this.jaws.setMatrixAt(1, M0);
    this.jaws.instanceMatrix.needsUpdate = true;

    // ---- Beine: Dreifuß-Gang (zwei Dreiergruppen im Gegentakt; Stand 60 %: der Fuß gleitet gleichmäßig nach hinten, Schwung 40 %: er hebt
    // sich im Bogen und setzt weich vorn auf); die Hüften folgen dem Körper, die Füße bleiben am Boden
    const cx = Math.cos(prx), snx = Math.sin(prx), snz = Math.sin(prz);
    const stride = 0.24 + 0.08 * clamp(m.speed / 6);
    for (let i = 0; i < 6; i++) {
      const s = i < 3 ? 1 : -1, h = HIPS[i % 3];
      const tri = ((i % 3) + (s > 0 ? 0 : 1)) % 2;
      const ph = (this.walk / TAU + tri * 0.5) % 1;
      let f: number, up: number;
      if (ph < 0.6) { f = 1 - 2 * (ph / 0.6); up = 0; }
      else { const q = (ph - 0.6) / 0.4; f = -1 + 2 * q * q * (3 - 2 * q); up = Math.sin(q * Math.PI); }
      const hx = s * h[0], hz2 = h[2];
      const hy = h[1] * cx - hz2 * snx + py + hx * snz;
      const drop = clamp((hy - h[1]) / 0.55, -0.7, 0.7);
      const yaw = s > 0 ? h[3] - f * stride * gait : Math.PI - h[3] + f * stride * gait;
      compose(M0, hx + px, hy, hz2 + pz, 0, yaw, up * 0.42 * gait - drop + splay, 'YZX');
      this.legs.setMatrixAt(i, M0);
    }
    this.legs.instanceMatrix.needsUpdate = true;

    // ---- Farben: Treffer/Heilung/Verwandlung/Tod blitzen, der Kern glüht nach Phase, der Schild färbt den Panzer bläulich
    this.shell.uniforms.uFlash.value.set(fr, fg, fb, fa);
    this.core.uniforms.uFlash.value.set(fr, fg, fb, fa);
    this.sac.uniforms.uFlash.value.set(fr, fg, fb, fa);
    const sh = this.shieldK;
    this.shell.uniforms.uTint.value.set(1 - 0.18 * sh, 1 - 0.05 * sh, 1 + 0.25 * sh);
    const boost = 1 + coreBoost, heal = healEnv;
    const cr = at5(LOOK.r, lk) * boost, cg = at5(LOOK.g, lk) * boost, cb = at5(LOOK.b, lk) * boost;
    this.core.uniforms.uTint.value.set(cr + (0.6 - cr) * heal * 0.7, cg + (1.6 - cg) * heal * 0.7, cb + (0.8 - cb) * heal * 0.7);
    this.core.uniforms.uGlow.value = at5(LOOK.pulse, lk) + coreBoost;
    const sg = 1 + sacGlow + 0.08 * lk;
    this.sac.uniforms.uTint.value.set(sg * (1 - 0.4 * heal), sg * (1 + 0.5 * heal), sg * (1 - 0.2 * heal));
    this.sac.uniforms.uGlow.value = 1 + sacGlow * 2;
    this.heatK = clamp(0.12 + lk * 0.22 + coreBoost * 0.25);
  }

  /** Trägheits-Überblendung: Ausgabe = Ziel + Versatz; bei einem Zustandswechsel wird der Versatz so gesetzt, dass Pose und Tempo
   * nahtlos weiterlaufen, und klingt dann kritisch gedämpft ab (exakte Lösung: bei jeder Bildrate gleich) */
  private blend(dt: number) {
    const T = this.tgt, O = this.out, V = this.vel, X = this.off, XV = this.offV;
    if (!this.primed) { O.set(T); X.fill(0); XV.fill(0); V.fill(0); this.primed = true; this.cut = false; return; }
    if (this.cut) {
      for (let i = 0; i < CHANNELS; i++) { X[i] = O[i] - T[i]; XV[i] = clamp(V[i], -30, 30); }
      this.cut = false;
    }
    if (dt > 0) {
      const ex = Math.exp(-BLEND * dt);
      for (let i = 0; i < CHANNELS; i++) {
        const x = X[i], v0 = XV[i], j = v0 + BLEND * x;
        X[i] = (x + j * dt) * ex; XV[i] = (v0 - BLEND * j * dt) * ex;
      }
    }
    for (let i = 0; i < CHANNELS; i++) {
      const o = T[i] + X[i];
      if (dt > 1e-4) V[i] = (o - O[i]) / dt;
      O[i] = o;
    }
  }

  /** gibt nur die eigenen Materialien und Instanz-Puffer frei (die Formen sind geteilt) */
  dispose(): void {
    for (const m of this.own) m.dispose();
    for (const mat of [this.shell, this.core, this.sac, this.edge, this.shieldMat]) mat.dispose();
    this.own = [];
  }
}

// ---------------------------------------------------------------- die Warnungen am Boden
const WARN_VS = 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
/** Ring: der Rand blinkt, eine Füllung wächst bis zum Aufprall von der Mitte nach außen */
const RING_FS = /* glsl */ `
uniform float uK, uA, uTime; uniform vec3 uC; varying vec2 vUv;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float edge = smoothstep(0.07, 0.0, abs(r - 0.95));
  float dash = step(0.45, fract(atan(vUv.y, vUv.x) / 6.2832 * 20.0 + uTime * 0.6));
  float front = smoothstep(0.05, 0.0, abs(r - uK)) * step(0.02, uK);
  float fill = step(r, uK) * (0.17 + 0.08 * sin(uTime * 18.0));
  float a = (edge * (0.6 + 0.4 * dash) * (0.75 + 0.25 * sin(uTime * 14.0)) + front * 0.8 + fill) * uA;
  gl_FragColor = vec4(mix(uC, vec3(1.0, 0.95, 0.9), clamp(edge * 0.25 + front * 0.45, 0.0, 1.0)), a);
}`;
/** Bahn des Ansturms: helle Ränder, Pfeile laufen nach vorn, die Füllung wächst vom Boss zum Ende */
const LANE_FS = /* glsl */ `
uniform float uK, uA, uTime, uLen; uniform vec3 uC; varying vec2 vUv;
void main() {
  float along = (1.0 - vUv.y) * 0.5, side = abs(vUv.x);
  float edge = smoothstep(0.12, 0.0, abs(side - 0.92));
  float chev = step(0.62, fract(along * uLen * 0.75 + side * 0.45 - uTime * 1.8)) * step(side, 0.7);
  float fill = step(along, uK) * 0.2;
  float fade = smoothstep(0.0, 0.06, along) * smoothstep(1.0, 0.9, along);
  float a = (edge * 0.85 + chev * 0.75 + fill) * fade * uA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uC, vec3(1.0, 0.95, 0.9), chev * 0.35), a);
}`;
const warnGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export class BossWarn {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private lane: THREE.Mesh;
  private ringU = { uK: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Color('#ff3a3a') }, uTime: SHARED.uTime };
  private laneU = { uK: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Color('#ff3a3a') }, uTime: SHARED.uTime, uLen: { value: 8 } };
  private kind: BossMove | null = null;
  private ox = 0;
  private oz = 0;
  private odx = 0;
  private odz = 1;
  private olen = 1;

  constructor() {
    const mat = (u: object, fs: string) => new THREE.ShaderMaterial({ uniforms: u as Record<string, THREE.IUniform>, vertexShader: WARN_VS, fragmentShader: fs, transparent: true, depthWrite: false });
    this.ring = new THREE.Mesh(warnGeo, mat(this.ringU, RING_FS));
    this.lane = new THREE.Mesh(warnGeo, mat(this.laneU, LANE_FS));
    for (const m of [this.ring, this.lane]) { m.renderOrder = 3; m.visible = false; m.frustumCulled = false; this.group.add(m); }
  }

  /** ein neuer Zug holt aus ('bossTell') */
  tell(kind: BossMove) {
    this.kind = kind;
    (this.ringU.uC.value as THREE.Color).set(kind === 'wirbel' ? '#ff8a2a' : '#ff3a3a');
  }

  clear() { this.kind = null; this.ringU.uA.value = 0; this.laneU.uA.value = 0; this.ring.visible = this.lane.visible = false; }

  update(dt: number, e: Enemy | null, run: BossRun | null) {
    const A = run && run.state === 'kampf' ? run.act : null;
    let ring = false, lane = false;
    if (A && e && A.kind === this.kind) {
      const t = A.t, k = clamp(t / Math.max(0.01, A.hitAt));
      if (A.kind === 'stampf' || A.kind === 'wirbel') {
        ring = t < A.hitAt + 0.1 || (A.kind === 'wirbel' && t < A.end);
        this.ring.position.set(e.x, groundHeight(e.x, e.z) + 0.13, e.z);
        this.ring.scale.setScalar(Math.max(0.5, A.r));
        this.ringU.uK.value = k * 0.95;
      } else if (A.kind === 'ansturm') {
        if (t < A.hitAt) { this.ox = e.x; this.oz = e.z; this.odx = A.dx; this.odz = A.dz; this.olen = A.r + e.r; }
        lane = t < A.end;
        const half = this.olen / 2, w = e.r * 0.9, cx = this.ox + this.odx * half, cz = this.oz + this.odz * half;
        this.lane.position.set(cx, Math.max(groundHeight(this.ox, this.oz), groundHeight(cx, cz), groundHeight(this.ox + this.odx * this.olen, this.oz + this.odz * this.olen)) + 0.13, cz);
        this.lane.rotation.set(0, Math.atan2(this.odx, this.odz), 0);
        this.lane.scale.set(w, 1, half);
        this.laneU.uK.value = k;
        this.laneU.uLen.value = this.olen;
      }
    }
    this.ringU.uA.value = damp(this.ringU.uA.value, ring ? 1 : 0, ring ? 16 : 7, dt);
    this.laneU.uA.value = damp(this.laneU.uA.value, lane ? 1 : 0, lane ? 16 : 6, dt);
    this.ring.visible = this.ringU.uA.value > 0.01;
    this.lane.visible = this.laneU.uA.value > 0.01;
  }
}
