/** Six kinds of prey, each with its own body and way of moving. What they wear is what the blob can steal.
 * The Nippelzwicker has its own body and moves in nippel.ts; this class drives it like the beetles (life, size, flight, death). */
import * as THREE from 'three';
import { clamp, damp, easeBack, Spring, TAU } from '../core/math.ts';
import { at, along, ball, Builder, cap, cone, grad3, mixCol, torus, tube } from '../gfx/builder.ts';
import { ausholen, glanz, kulleraugen, KONTUR, PLOPP, plopp, TINTE, TINTE_WEICH, zittern, zuschlag, type AugenArt } from './gemalt.ts';
import { litMaterial, outlineMaterial, type Lit } from '../gfx/materials.ts';
import { groundHeight } from '../game/layout.ts';
import { BASE_SPECIES, type Species } from '../game/data.ts';
import { farbeFor, hasFarben } from '../game/aliens.ts';
import type { Enemy } from '../game/sim.ts';
import { makeClaw, makeWing, type Claw, type Wing } from './parts.ts';
import { addFirst, addFixed, anchorsOf, bodyKey, dressOf, miniFoot, mountMovers, NONE, pad, rigOf, skin, stompFoot, streaks, tick, tone, unmount, zickLeg, type Anchors, type Dress, type FootStyle, type Mover } from './modparts.ts';
import { NIP, nipLook, NipRig } from './nippel.ts';
import { HYPNO } from '../game/sim.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Gespräch 11: feine warmbraune Kontur (gemalt.ts); Geister und Glas behalten ihre hellen Linien */
const line = outlineMaterial(KONTUR, TINTE);
const softLine = outlineMaterial(KONTUR * 0.94, TINTE_WEICH);
const ghostLine = outlineMaterial(0.035, '#e9ffff');
/** the pale outline of the glass body */
const glassLine = outlineMaterial(0.032, '#c8f6ff');
/** die eigene Linie einer Art: die weichen, hellen Wesen bekommen eine hellere Tinte */
const ownLine = (sp: Species) => (sp === 'falter' || sp === 'heiler' ? softLine : line);

interface Kit { body: THREE.BufferGeometry; legs?: [THREE.BufferGeometry, THREE.BufferGeometry] }
/** the bodies (with every part that sits still built in) and the legs, one geometry per look, shared by all beetles that wear it */
const bodies = new Map<string, THREE.BufferGeometry>();
const legSets = new Map<string, [THREE.BufferGeometry, THREE.BufferGeometry]>();
/** Beine der Arten mit Beinen: Farbe am Körper, Farbe zur Spitze hin, Kniehöhe, Dicke an der Hüfte, Spitze (helle Dornspitze wie im Entwurf) */
interface LegLook { col: string; tip: string; knee: number; thick: number; spike: string | null }
const LEG_LOOK: Partial<Record<Species, LegLook>> = {
  zwick: { col: '#9a5420', tip: '#5a2a10', knee: 0.44, thick: 0.062, spike: '#f6cf86' },
  panzer: { col: '#5aa868', tip: '#1e5a44', knee: 0.36, thick: 0.08, spike: '#d8f0b0' },
  spucker: { col: '#8cc838', tip: '#4a7a18', knee: 0.42, thick: 0.05, spike: '#2e4a12' },
};

/** ein Punkt auf einem um x gekippten Ellipsoid (wie `at(…, tilt)`): Länge 0 = vorn, +x = π/2; Breite π/2 = oben; mit Normale */
function onEll(c: THREE.Vector3, r: THREE.Vector3, tilt: number, lon: number, lat: number) {
  const dx = Math.cos(lat) * Math.sin(lon), dy = Math.sin(lat), dz = Math.cos(lat) * Math.cos(lon);
  const a = Math.cos(tilt), s = Math.sin(tilt);
  const lx = r.x * dx, ly = r.y * dy, lz = r.z * dz, gx = dx / r.x, gy = dy / r.y, gz = dz / r.z;
  return { p: v(c.x + lx, c.y + ly * a - lz * s, c.z + ly * s + lz * a), n: v(gx, gy * a - gz * s, gy * s + gz * a).normalize() };
}
/** ein flacher, gemalter Fleck auf einem Ellipsoid (Tupfen, Punkte): eine flache Linse, die fast ganz in der Haut steckt – so ragt ihr
 * Rand nicht heraus und die Kontur zeichnet keinen Ring um ihn (sichtbarer Halbmesser ≈ size) */
function spot(b: Builder, c: THREE.Vector3, r: THREE.Vector3, tilt: number, lon: number, lat: number, size: number, colour: string, gloss = 0.6, glow = 0) {
  const { p, n } = onEll(c, r, tilt, lon, lat);
  b.add(ball(10, 5), along(p.addScaledVector(n, -size * 0.36), n, size * 1.5, size * 0.4, size * 1.4), colour, gloss, glow);
}
/** ein Glanzlicht auf einem gekippten Ellipsoid (oben links vorn, wo das Licht herkommt) */
function shine(b: Builder, c: THREE.Vector3, r: THREE.Vector3, tilt: number, size: number, lon = -0.62, lat = 0.82) {
  const { p, n } = onEll(c, r, tilt, lon, lat);
  glanz(b, p, n, size);
  const q = onEll(c, r, tilt, lon + 0.34, lat - 0.2);
  glanz(b, q.p, q.n, size * 0.34);
}

/** ein Satz von drei Beinen für den Dreifuß-Gang: Satz 0 = links vorn, rechts Mitte, links hinten; Satz 1 die anderen drei. Beide Sätze
 * heben sich im Wechsel (zwei Meshes wie früher, aber ein echter Insekten-Gang). `style` is the workshop's feet change: suction pads at
 * the tips, slim striped legs with speed fins, or tiny stubby legs with round little feet (Mini-Füße, they take the place of the long legs) */
function legs(set: 0 | 1, width: number, look: LegLook, style: FootStyle = 'plain', sp: Species = 'zwick') {
  const b = new Builder();
  const tn = style === 'pads' ? tone(sp, 'saugfuesse') : style === 'slim' ? tone(sp, 'flink') : style === 'mini' ? tone(sp, 'minifuesse') : style === 'stomp' ? tone(sp, 'trampel') : style === 'zick' ? tone(sp, 'zickzack') : null;
  for (let i = 0; i < 3; i++) {
    const side = (i % 2 === 0) === (set === 0) ? -1 : 1;
    const z = 0.26 - i * 0.27;
    const hip = v(side * width * 0.6, 0.24, z);
    const knee = v(side * (width + 0.18), look.knee, z * 1.38), foot = v(side * (width + 0.3), 0.02, z * 1.72);
    if (tn && style === 'mini') {
      miniFoot(b, v(side * width * 0.78, 0.2, z * 1.1), v(side * (width + 0.12), 0.0, z * 1.3), 1, side, tn);
    } else if (tn && style === 'zick') {
      // Gespräch 5: Zickzack-Beine – the lightning leg in place of the plain one
      zickLeg(b, hip, knee, foot, 1, side, tn);
    } else if (tn && style === 'slim') {
      b.add(tube([hip, knee, foot], (t) => 0.046 - t * 0.022, 16, 7), at(0, 0, 0), (p) => mixCol(tn.base, '#eef4ff', Math.floor(p.y * 22) % 2), 0.7);
      b.add(ball(8, 6), at(knee.x, knee.y, knee.z, 0, 0, 0, 0.052), tn.base, 0.7);
      streaks(b, foot, 1, side, tn);
    } else {
      // Schenkel schräg nach oben zum Knie, Schiene spitz nach unten; die Spitze ein heller Dorn (Zwickkäfer) oder dunkel (Spucker)
      const w = look.thick;
      const shin = foot.clone().add(v(0, 0.09, 0));
      b.add(tube([hip, hip.clone().lerp(knee, 0.55).add(v(0, 0.04, 0)), knee, knee.clone().lerp(shin, 0.5).add(v(side * 0.02, 0, 0)), shin], (t) => w * (1 - t * 0.38), 13, 6), at(0, 0, 0), (p) => mixCol(look.tip, look.col, p.y * 3), 0.65);
      b.add(ball(8, 6), at(knee.x, knee.y, knee.z, 0, 0, 0, w * 1.12), look.col, 0.75);
      if (look.spike && !(tn && (style === 'pads' || style === 'stomp'))) b.add(cone, along(shin.clone().add(v(0, 0.012, 0)), v(side * 0.12, -1, 0.04), w * 0.62, 0.11, w * 0.62), (p) => mixCol(look.col, look.spike!, p.y * 1.6), 0.85);
    }
    if (tn && style === 'pads') pad(b, v(foot.x, 0, foot.z), 0.12, tn);
    // Gespräch 5: Trampelfüße – a heavy hoof at the tip of the plain leg
    if (tn && style === 'stomp') stompFoot(b, v(foot.x, 0, foot.z), 1, tn);
  }
  return b.build();
}

function legKit(sp: Species, style: FootStyle) {
  const rigSp = BASE_SPECIES[sp].rig ?? sp;
  const w = rigOf(sp).legW, look = LEG_LOOK[rigSp];
  if (w === null || !look) return undefined;
  const key = `${rigSp}|${style}`;
  let l = legSets.get(key);
  if (!l) { l = [legs(0, w, look, style, rigSp), legs(1, w, look, style, rigSp)]; legSets.set(key, l); }
  return l;
}

/** der Spucker-Trichter: aufgeweitete gelbe Trompete am Ende des Rüssels (Öffnung zeigt entlang `dir`) */
function trumpet(b: Builder, mouth: THREE.Vector3, dir: THREE.Vector3) {
  const d = dir.clone().normalize();
  b.add(cone, along(mouth.clone().addScaledVector(d, 0.02), d.clone().negate(), 0.14, 0.18, 0.14), (p) => mixCol('#ffe27a', '#e88a1a', p.y * 1.4), 0.85);
  b.add(torus, alongRing(mouth.clone().addScaledVector(d, 0.02), d, 0.13), (p) => mixCol('#ffb02e', '#fff2a6', p.y * 0.5 + 0.5), 0.9);
  b.add(ball(12, 6), along(mouth.clone().addScaledVector(d, 0.035), d, 0.1, 0.02, 0.1), '#4a1e0c', 0.4);
}
const ZQ = new THREE.Quaternion();
/** ein Ring (torus in der xy-Ebene) quer zu `dir` */
function alongRing(p: THREE.Vector3, dir: THREE.Vector3, r: number) {
  ZQ.setFromUnitVectors(v(0, 0, 1), dir.clone().normalize());
  return new THREE.Matrix4().compose(p.clone(), ZQ.clone(), v(r, r, r));
}

/** the body of a species with every workshop part that sits still built in (see modparts.ts); the eyes give way to stalk eyes.
 * Gespräch 11: im gemalten Look des Leitbilds (weiche Verläufe, gemalte Glanzlichter, Kulleraugen; der Zwickkäfer schläfrig) */
function bodyKit(sp: Species, d: Dress): THREE.BufferGeometry {
  const rig = BASE_SPECIES[sp].rig ?? sp; // Gespräch 2: neue Arten zeigen den Körper ihrer Grundform
  const key = `${rig}|${bodyKey(sp, d)}`;
  let g = bodies.get(key);
  if (g) return g;
  const b = new Builder();
  addFirst(sp, d, b);
  const look = (x: number, y: number, z: number, r: number, a: AugenArt) => { if (d.ownEyes) kulleraugen(b, x, y, z, r, a); };
  if (rig === 'zwick') {
    // die runde orange-braune Krabbe: Bauch dunkel, Panzer warm orange mit hellem Scheitel, ein paar dunkle Flecken, große Glanzlichter
    const C = v(0, 0.46, -0.1), R = v(0.6, 0.42, 0.54), T = -0.12;
    b.add(ball(30, 18), at(0, 0.43, -0.06, 0, 0, 0, 0.57, 0.33, 0.5), (p) => mixCol('#4a2410', '#a8581e', p.y * 0.7 + 0.45), 0.45);
    b.add(cap(1.3, 30, 10), at(C.x, C.y, C.z, T, 0, 0, R.x, R.y, R.z), (p) => grad3('#9a4a18', '#d9782c', '#f7b35e', clamp(p.y * 1.5 - 0.35)), 0.7);
    for (const [lon, lat, s] of [[-0.9, 0.75, 0.12], [1.3, 0.62, 0.1], [0.5, 1.05, 0.075], [-2.2, 0.7, 0.09], [2.5, 0.85, 0.07], [-1.7, 1.1, 0.06]] as const) spot(b, C, R, T, lon, lat, s, '#a5501c', 0.5);
    shine(b, C, R, T, 0.1);
    // das Gesicht: eine kleine Schnauze unter den Augen, ein feiner Mund
    b.add(ball(18, 12), at(0, 0.38, 0.34, 0, 0, 0, 0.3, 0.2, 0.2), (p) => mixCol('#b8641e', '#f2a656', p.y * 0.6 + 0.5), 0.55);
    b.add(tube([v(-0.07, 0.355, 0.535), v(0, 0.34, 0.548), v(0.07, 0.355, 0.535)], () => 0.011, 6, 4), at(0, 0, 0), TINTE, 0.2);
    look(0.17, 0.6, 0.47, 0.14, { lid: { kante: 0.16, oben: '#d07a32', unten: '#8a4418' }, iris: '#3a1438', irisUnten: '#9a5c92', irisR: 0.7, schiel: 0.26 });
  } else if (rig === 'falter') {
    // der rosa Falter: flauschige Brust mit Kragen, gestreifter Hinterleib in Rosa und Creme, Kulleraugen, Fühler mit goldenen Knöpfen
    b.add(ball(24, 16), at(0, 0.42, 0.1, 0, 0, 0, 0.3, 0.3, 0.34), (p) => grad3('#b8457e', '#f07ab4', '#ffc6e2', clamp(p.y * 0.6 + 0.45)), 0.6);
    shine(b, v(0, 0.42, 0.1), v(0.3, 0.3, 0.34), 0, 0.065);
    for (let i = 0; i < 4; i++) {
      const s = 0.26 - i * 0.045;
      b.add(ball(18, 12), at(0, 0.38 - i * 0.04, -0.2 - i * 0.19, 0, 0, 0, s, s * 0.9, s * 0.8), (p) => mixCol(i % 2 ? '#f6c8e0' : '#c45a9c', i % 2 ? '#fff4f8' : '#ff9ccc', p.y * 0.5 + 0.5), 0.6);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, k = i % 2 ? 0.9 : 1;
      b.add(ball(8, 6), at(Math.cos(a) * 0.28 * k, 0.5 + Math.sin(a) * 0.08, -0.04 + Math.sin(a) * 0.2 * k, 0, 0, 0, 0.09, 0.075, 0.09), (p) => mixCol('#ffc2de', '#fff6fb', p.y * 0.5 + 0.5), 0.3);
    }
    look(0.14, 0.56, 0.37, 0.115, { iris: '#4a1440', irisUnten: '#d06aa8' });
    for (const s of [-1, 1]) {
      b.add(tube([v(s * 0.1, 0.66, 0.2), v(s * 0.2, 0.98, 0.32), v(s * 0.36, 1.06, 0.5)], (t) => 0.024 - t * 0.01, 12, 6), at(0, 0, 0), (p) => mixCol('#8a2a6a', '#d06aa8', p.y - 0.6), 0.5);
      b.add(ball(10, 8), at(s * 0.36, 1.06, 0.5, 0, 0, 0, 0.065), (p) => mixCol('#ffb02e', '#fff2a0', p.y * 0.5 + 0.5), 0.9, 0.6);
    }
    b.add(tube([v(0, 0.34, -0.82), v(0, 0.36, -0.98), v(0, 0.42, -1.08)], (t) => 0.05 * (1 - t) + 0.014, 8, 7), at(0, 0, 0), '#ffd6ea', 0.8, 0.2);
  } else if (rig === 'panzer') {
    // der Panzerkäfer: türkiser Kuppelpanzer mit hellen Sechseckplatten, goldene Perlen am Rand, ruhige schwere Lider
    b.add(ball(30, 18), at(0, 0.4, 0, 0, 0, 0, 0.74, 0.3, 0.76), (p) => mixCol('#1e4a40', '#7ac89a', -p.y * 0.8 + 0.2), 0.5);
    const C = v(0, 0.38, -0.06), R = v(0.8, 0.66, 0.82);
    b.add(cap(1.42, 36, 12), at(C.x, C.y, C.z, -0.08, 0, 0, R.x, R.y, R.z), (p) => grad3('#145a50', '#2aa088', '#7adcb8', clamp(p.y * 1.3 - 0.25)), 0.8);
    const plates: [number, number][] = [[0, 0], [0.62, 0], [0.62, 1.05], [0.62, 2.09], [0.62, 3.14], [0.62, 4.19], [0.62, 5.24]];
    for (const [th, ph] of plates) {
      const dd = v(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      const p = v(dd.x * 0.76, 0.38 + dd.y * 0.63, -0.06 + dd.z * 0.78);
      b.add(cap(1.2, 6, 4), along(p.clone().addScaledVector(dd, -0.07), dd, 0.21, 0.14, 0.21), (q) => mixCol('#5ad0ae', '#e6ffd0', q.y * 2 - 1), 0.95);
    }
    shine(b, C, R, -0.08, 0.12, -0.85, 0.62);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      b.add(ball(10, 8), at(Math.cos(a) * 0.79, 0.43, Math.sin(a) * 0.8 - 0.05, 0, 0, 0, 0.09, 0.07, 0.09), i % 2 ? '#ffd27a' : '#1a5a50', 0.8, i % 2 ? 0.15 : 0);
    }
    b.add(ball(20, 14), at(0, 0.36, 0.76, 0, 0, 0, 0.27, 0.23, 0.25), (p) => mixCol('#6aa856', '#c6ec8a', p.y * 0.6 + 0.5), 0.55);
    look(0.13, 0.48, 0.94, 0.1, { lid: { kante: 0.12, oben: '#b8e47a', unten: '#5a9a50' }, iris: '#1e2a40', irisUnten: '#5a8aa8' });
    b.add(cone, at(0, 0.54, 0.86, 0.75, 0, 0, 0.09, 0.34, 0.09), (p) => mixCol('#6a9a4a', '#fff4d0', p.y), 0.9);
  } else if (rig === 'spucker') {
    // der Spuckkäfer des Leitbilds: hellgrüner Hinterleib mit großen weißen Tupfen und einem Keimling oben, kleiner Kopf mit Glubschaugen
    // und einem Rüssel, der in eine gelbe Trompete aufgeht
    b.add(ball(26, 18), at(0, 0.36, 0.08, 0, 0, 0, 0.4, 0.28, 0.46), (p) => mixCol('#5a8e1c', '#b4e048', p.y * 0.8 + 0.4), 0.55);
    const C = v(0, 0.66, -0.28), R = v(0.44, 0.42, 0.46), T = -0.3;
    b.add(ball(28, 18), at(C.x, C.y, C.z, T, 0, 0, R.x, R.y, R.z), (p) => grad3('#6aa41c', '#a6d83a', '#e2f88a', clamp(p.y * 0.62 + 0.42)), 0.8);
    const dots: [number, number, number][] = [[-0.5, 0.5, 0.12], [0.55, 0.55, 0.11], [0, 0.95, 0.1], [-1.2, 0.2, 0.1], [1.25, 0.15, 0.1], [-2.0, 0.55, 0.11], [2.0, 0.6, 0.1], [3.14, 0.45, 0.11], [-0.9, 1.1, 0.07], [0.95, 1.12, 0.07], [-2.7, 0.05, 0.08], [2.65, 0.1, 0.08], [0.15, 0.25, 0.08]];
    for (const [lon, lat, s] of dots) spot(b, C, R, T, lon, lat, s * 0.8, '#fbfde6', 0.7, 0.15);
    shine(b, C, R, T, 0.08, -0.62, 0.62);
    // der Keimling: Stängel und zwei Blätter
    const top = onEll(C, R, T, 0, Math.PI / 2).p;
    b.add(tube([top.clone().add(v(0, -0.02, 0)), top.clone().add(v(0.01, 0.1, 0.01)), top.clone().add(v(-0.01, 0.17, 0.03))], (t) => 0.028 - t * 0.008, 8, 6), at(0, 0, 0), (p) => mixCol('#3a8a2a', '#7ac84a', p.y), 0.5);
    for (const s of [-1, 1]) b.add(ball(12, 8), at(top.x + s * 0.09, top.y + 0.2, top.z + 0.03, 0.15, s * 0.25, s * 0.42, 0.11, 0.028, 0.065), (p) => mixCol('#3c9a2c', '#a8e86a', p.y * 4 + 0.5 + p.x * s * 0.4), 0.6);
    // Kopf, Augensockel, Rüssel mit Trompete
    b.add(ball(18, 14), at(0, 0.45, 0.44, 0, 0, 0, 0.25, 0.22, 0.22), (p) => mixCol('#6aa824', '#bce45a', p.y * 0.6 + 0.5), 0.55);
    if (d.ownEyes) for (const s of [-1, 1]) b.add(ball(12, 8), at(s * 0.13, 0.58, 0.47, 0, 0, 0, 0.09, 0.08, 0.08), '#8cc838', 0.5);
    b.add(tube([v(0, 0.4, 0.6), v(0, 0.42, 0.78), v(0, 0.48, 0.92)], (t) => 0.085 - t * 0.03, 10, 9), at(0, 0, 0), (p) => mixCol('#5a9a1c', '#a6d84a', p.y * 2 - 0.5), 0.6);
    trumpet(b, v(0, 0.5, 0.95), v(0, 0.28, 1));
    look(0.15, 0.66, 0.5, 0.13, { iris: '#3a1a40', irisUnten: '#9a6aa0', irisR: 0.62, lid: { kante: 0.4, oben: '#a6d84a', unten: '#6aa824' }, schiel: 0.3 });
  } else {
    // die Heilmade: weiche blasse Ringe mit mintgrün leuchtenden Bändern, rosa Kragen, Kulleraugen, ein leuchtendes Kreuz auf dem Kopf
    for (let i = 0; i < 4; i++) {
      const s = 0.34 - i * 0.055;
      b.add(ball(22, 16), at(0, 0.34 - i * 0.035, 0.14 - i * 0.29, 0, 0, 0, s, s * 0.95, s * 0.86), (p) => grad3('#4a9ad0', '#a8dcf4', '#f4fdff', clamp(p.y * 0.6 + 0.42)), 0.9, 0.16);
      b.add(torus, at(0, 0.34 - i * 0.035, 0.14 - i * 0.29 - s * 0.42, 0, 0, 0, s * 0.86, s * 0.82, 0.1), '#8affd8', 0.8, 0.8);
    }
    b.add(ball(24, 18), at(0, 0.52, 0.36, 0, 0, 0, 0.3), (p) => grad3('#5ab0e4', '#b8e8fa', '#f8feff', clamp(p.y * 0.6 + 0.45)), 0.9, 0.14);
    shine(b, v(0, 0.52, 0.36), v(0.3, 0.3, 0.3), 0, 0.065);
    shine(b, v(0, 0.34, 0.14), v(0.34, 0.323, 0.292), 0, 0.06);
    look(0.13, 0.57, 0.62, 0.1, { iris: '#1a3050', irisUnten: '#5aa0d0' });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      b.add(ball(14, 8), at(Math.cos(a) * 0.28, 0.54 + Math.sin(a) * 0.28, 0.24, 0.2, 0, a, 0.2, 0.075, 0.05), (p) => mixCol('#ff8ec4', '#fff0f8', p.x), 0.7, 0.35);
    }
    b.add(ball(10, 8), at(0, 0.9, 0.34, 0, 0, 0, 0.09, 0.03, 0.03), '#6affa8', 0.8, 1);
    b.add(ball(10, 8), at(0, 0.9, 0.34, 0, 0, 0, 0.03, 0.09, 0.03), '#6affa8', 0.8, 1);
  }
  addFixed(sp, d, b);
  g = b.build();
  bodies.set(key, g);
  return g;
}

const kit = (sp: Species, d: Dress = NONE): Kit => ({ body: bodyKit(sp, d), legs: legKit(sp, d.foot) });

/** a little helper born from "Teilen" keeps the seam of its parent, nothing else */
const MINI = dressOf(['teilen'], true);
/** what an enemy wears: its workshop changes; ghosts stay plain, helpers have none of their own (a little Nippelzwicker still has
 * its factory traits: they are its body) */
const NIP_OWN = BASE_SPECIES.nippel.mods ?? [];
const NIP_MINI = { teilen: dressOf([...NIP_OWN, 'teilen'], true), ruft: dressOf(NIP_OWN, true) };
/** the Nippelzwicker's variant and colour (step 3), as one key: a change of either swaps its shapes */
const styleOf = (e: Enemy) => (e.sp === 'nippel' && !e.dummy ? { variant: e.variant ?? null, farbe: farbeFor(hasFarben(e.sp) ? e.def.farbe : undefined) } : { variant: null, farbe: 'pilz' as const });
const styleKey = (e: Enemy) => { const s = styleOf(e); return `${s.variant ?? ''}|${s.farbe}`; };
const wear = (e: Enemy): Dress => (e.dummy ? NONE : e.mini ? (e.sp === 'nippel' ? NIP_MINI[e.via === 'teilen' ? 'teilen' : 'ruft'] : e.via === 'teilen' ? MINI : NONE) : dressOf(e.def.mods));

export class Beetle {
  readonly group = new THREE.Group();
  readonly turn = new THREE.Group();
  private pose = new THREE.Group();
  readonly mat: Lit;
  private bodyMesh: THREE.Mesh;
  private legs: THREE.Object3D[] = [];
  private claws: Claw[] = [];
  /** the workshop's moving parts, what the beetle wears now (key and list it came from), where effects start, the outline in use */
  private movers: Mover[] = [];
  private dress: Dress = NONE;
  private look = '';
  /** Gespräch 2: Grundfarbe des Materials (für die neuen Arten; alte Arten 1,1,1) */
  private readonly baseTint: [number, number, number];
  private modsRef: readonly string[] | undefined;
  private style = '';
  private anchors: Anchors | null = null;
  private edge: THREE.Material = line;
  private glass = false;
  /** 1 right after the call for help, then fades */
  private callK = 0;
  private wings: Wing[] = [];
  /** the Nippelzwicker's own body and motion (nippel.ts); null for the beetles */
  private nip: NipRig | null = null;
  private phase = Math.random() * 6;
  private hitK = 0;
  private flash = 0;
  /** 0..1: glows red while the workshop's "Wut" is on */
  private rageK = 0;
  private born = 0;
  // ---- Gespräch 11: weiche Bewegung. Die Pose folgt ihrem Ziel schnell gedämpft (kein Sprung beim Wechsel der Zustände), darauf
  // liegen Federn für die Treffer-Reaktion (Squash, Zurückweichen, Nicken, Zucken); alles mit dt, also gleich bei jeder Bildrate.
  private sy = 1;
  private pz = 0;
  private rx = 0;
  private py = 0;
  /** 0…1: wie sehr er gerade läuft (weich ein- und ausgeblendet) */
  private walkK = 0;
  /** Schlagphase der Flügel (läuft mit dt, das Tempo gleitet) und ihr Tempo */
  private flapPh = Math.random() * 6;
  private flapRate = 16;
  private readonly hitSq = new Spring(0, 260, 13);
  private readonly hitPush = new Spring(0, 220, 15);
  private readonly hitTilt = new Spring(0, 240, 12);
  private readonly hitTwist = new Spring(0, 300, 11);
  /** Scheren: Öffnung je Schere (folgt ihrem Ziel schnell, damit das Zuschnappen knackig, aber ohne Sprung ist) */
  private jaws = [0.2, 0.2];
  private readonly plop = { w: 1, h: 1, y: 0 };
  private dying = -1;
  private knock = v(0, 0, 0);
  y = 0;
  readonly sp: Species;
  readonly dummy: boolean;
  /** height of the health label above the ground; follows the size */
  head: number;
  /** body size from the level; the workshop's "Größe" (enemy radius against the factory radius) multiplies it */
  private readonly size: number;
  private readonly headBase: number;

  constructor(e: Enemy) {
    this.sp = e.sp; this.dummy = e.dummy;
    this.mat = litMaterial({ transparent: e.dummy });
    this.mat.uniforms.uSway.value = 0;
    const tn = BASE_SPECIES[e.sp].tint;
    this.baseTint = [tn?.[0] ?? 1, tn?.[1] ?? 1, tn?.[2] ?? 1];
    if (!e.dummy) this.mat.uniforms.uTint.value.set(this.baseTint[0], this.baseTint[1], this.baseTint[2]);
    if (e.dummy) { this.mat.uniforms.uTint.value.set(0.5, 0.95, 1.15); this.mat.uniforms.uAlpha.value = 0.58; }
    const d = wear(e);
    this.dress = d; this.look = d.key; this.modsRef = e.def.mods; this.style = styleKey(e);
    this.edge = e.dummy ? ghostLine : d.glass ? glassLine : ownLine(e.sp);
    if (e.sp === 'nippel') {
      // its own body: its traits show as its own shapes, the workshop's other parts are built into it (nippel.ts, modparts.ts);
      // its variant and colour paint it (and give the elite its crown, the blood one its drops, the hypnotic one its waves)
      const st = styleOf(e);
      this.nip = new NipRig(this.pose, this.mat, this.edge, nipLook(d, st.variant, st.farbe));
      this.bodyMesh = this.nip.torso;
    } else {
      const k = kit(e.sp, d);
      // the little ones of a split carry the seam: build their shape now, not in the middle of the fight
      if (d.has('teilen') && !d.mini) kit(e.sp, MINI);
      this.bodyMesh = skin(k.body, this.mat, this.edge);
      this.bodyMesh.layers.enable(1);
      this.pose.add(this.bodyMesh);
      if (k.legs) for (const g of k.legs) { const m = skin(g, this.mat, this.edge); this.legs.push(m); this.pose.add(m); }
    }
    const rig = e.def.rig ?? e.sp;
    if (rig === 'zwick') {
      this.claws = [-1, 1].map((s) => {
        // die großen hellen Scheren des Leitbilds: orange mit cremefarbenen Spitzen
        const c = makeClaw(this.mat, s, '#a8541a', '#f2a24a', '#fff0c2');
        c.root.position.set(s * 0.4, 0.36, 0.28); c.root.scale.setScalar(0.96);
        c.root.visible = !d.hands;
        this.pose.add(c.root);
        return c;
      });
    }
    if (rig === 'falter' || e.def.flies) this.addWings(e.sp);
    this.turn.add(this.pose);
    this.group.add(this.turn);
    this.size = 1.04 + (e.level - 1) * 0.07;
    this.headBase = e.sp === 'nippel' ? NIP.top : rig === 'panzer' ? 1.45 : rig === 'falter' ? 1.9 : 1.35;
    const grow = e.r / BASE_SPECIES[e.sp].r * this.stately(e);
    this.turn.scale.setScalar(this.size * grow);
    this.head = this.headBase * this.size * grow;
    this.group.position.set(e.x, groundHeight(e.x, e.z), e.z);
    this.setGlass(d.glass);
    this.movers = this.mount(d);
    this.anchors = anchorsOf(e.sp, d);
  }

  /** the elite stands a little taller (only the picture; its place in the fight is the same) */
  private stately(e: Enemy) { return e.sp === 'nippel' && e.variant === 'elite' && !e.dummy ? 1.08 : 1; }

  /** where blood drips (Blutzwicker, the blood variant): the Nippelzwicker's striking hand, a beetle's pincer tip; false if it has none */
  blood(out: THREE.Vector3) {
    if (this.nip) { this.nip.hand(out); return true; }
    return this.anchor('blood', out);
  }

  /** the workshop's moving parts; on the Nippelzwicker the head's parts go into its turning head */
  private mount(d: Dress) {
    return mountMovers(this.sp, d, this.mat, this.edge, this.pose, this.nip ? { into: this.nip.head, at: NIP.neck } : undefined);
  }

  /** the workshop changed what this species wears: swap the shared geometry, the moving parts and the glass */
  private refit(e: Enemy) {
    const d = wear(e), style = styleKey(e);
    if (d.key === this.look && style === this.style) return;
    this.look = d.key; this.dress = d; this.style = style;
    if (this.nip) {
      const st = styleOf(e);
      this.nip.refit(nipLook(d, st.variant, st.farbe));
      this.setGlass(d.glass);
      unmount(this.movers, this.pose);
      this.movers = this.mount(d);
      this.anchors = anchorsOf(this.sp, d);
      this.mat.uniforms.uGlow.value = 1;
      return;
    }
    const k = kit(this.sp, d);
    if (d.has('teilen') && !d.mini) kit(this.sp, MINI);
    const put = (m: THREE.Object3D, g: THREE.BufferGeometry) => { (m as THREE.Mesh).geometry = g; (m.children[0] as THREE.Mesh).geometry = g; };
    put(this.bodyMesh, k.body);
    if (k.legs) this.legs.forEach((m, i) => put(m, k.legs![i]));
    for (const c of this.claws) c.root.visible = !d.hands;
    this.setGlass(d.glass);
    unmount(this.movers, this.pose);
    this.movers = mountMovers(this.sp, d, this.mat, this.edge, this.pose);
    this.anchors = anchorsOf(this.sp, d);
    this.mat.uniforms.uGlow.value = 1;
  }

  /** the glass body: see-through, tinted, with a pale outline (the ghosts of the encore keep their own look) */
  private setGlass(on: boolean) {
    if (this.dummy || this.glass === on) return;
    this.glass = on;
    this.mat.transparent = on;
    this.mat.needsUpdate = true;
    if (!on) { this.mat.uniforms.uAlpha.value = 1; this.mat.uniforms.uTint.value.set(this.baseTint[0], this.baseTint[1], this.baseTint[2]); }
    this.edge = on ? glassLine : ownLine(this.sp);
    this.pose.traverse((o) => { if (o.userData.edge) (o as THREE.Mesh).material = this.edge; });
  }

  /** the pulsing glow of the body, the flicker of the bomb, the shimmer of the glass */
  private shimmer(time: number, id: number, d: Dress) {
    const u = this.mat.uniforms;
    if (d.has('leucht') || d.has('explosion')) {
      const pulse = d.has('leucht') ? 1.3 + 1.1 * Math.sin(time * 3.1 + id) : 1;
      const flick = d.has('explosion') ? 1 + 1.3 * (0.5 + 0.5 * Math.sin(time * 23 + id) * Math.sin(time * 9.7 + id)) : 1;
      u.uGlow.value = Math.max(pulse, flick);
    }
    // Gespräch 5 – Elektrohaut: its lines flicker like a loose wire (bright flashes now and then)
    if (d.has('elektro')) u.uGlow.value = Math.max(u.uGlow.value, Math.sin(time * 31 + id) * Math.sin(time * 13.7 + id * 2) > 0.55 ? 2.6 : 1.1);
    if (d.glass) { u.uAlpha.value = 0.74 + 0.06 * Math.sin(time * 2.6 + id); u.uTint.value.set(0.88 + 0.1 * Math.sin(time * 1.9 + id), 1.02, 1.12); }
  }

  /** Gespräch 5 – Schattenschleier: while veiled (`e.veil`) it fades to a dark see-through shadow and its outline goes; afterwards back */
  private veilK = 0;
  private veiled = false;
  private shade(e: Enemy, dt: number) {
    this.veilK = damp(this.veilK, (e.veil ?? 0) > 0 ? 1 : 0, 9, dt);
    const on = this.veilK > 0.02, u = this.mat.uniforms;
    if (on !== this.veiled) {
      this.veiled = on;
      if (!this.glass) { this.mat.transparent = on; this.mat.needsUpdate = true; if (!on) { u.uAlpha.value = 1; u.uTint.value.set(this.baseTint[0], this.baseTint[1], this.baseTint[2]); } }
      this.pose.traverse((o) => { if (o.userData.edge) o.visible = !on; });
    }
    if (!on) return;
    const k = this.veilK;
    u.uAlpha.value = (this.glass ? u.uAlpha.value : 1) * (1 - 0.6 * k);
    u.uTint.value.set(1 - 0.45 * k, 1 - 0.55 * k, 1 - 0.12 * k);
  }

  /** between the eyes, in the world: where a stare starts (the Nippelzwicker's spirals; a beetle's face) */
  gaze(out: THREE.Vector3) {
    if (this.nip) return this.nip.gaze(out);
    const h = rigOf(this.sp).head;
    this.pose.updateWorldMatrix(true, false);
    return out.set(h.c.x, h.c.y + h.r.y * 0.3, h.c.z + h.r.z).applyMatrix4(this.pose.matrixWorld);
  }

  /** a place on the beetle in the world (the tip of a stinger, the mouth of the call horn, the end of the fuse, the top of the head); false if it has none */
  anchor(name: keyof Anchors, out: THREE.Vector3) {
    const p = this.anchors?.[name];
    if (!p) return false;
    this.pose.updateWorldMatrix(true, false);
    out.copy(p).applyMatrix4(this.pose.matrixWorld);
    return true;
  }

  /** the beetle calls for help (Ruft Hilfe): the horn flares for a moment */
  call() { this.callK = 1; }

  /** four wings; the falter has its own, any other species that the workshop lets fly gets lighter ones in its colour */
  private addWings(sp: Species) {
    const own = sp === 'falter';
    const c = BASE_SPECIES[sp].colour;
    const [bx, by] = sp === 'nippel' ? [0.16, 0.92] : sp === 'panzer' ? [0.34, 1.0] : sp === 'zwick' ? [0.22, 0.8] : sp === 'spucker' ? [0.2, 0.82] : sp === 'heiler' ? [0.14, 0.8] : [0.14, 0.55];
    this.wings = own
      ? [makeWing(-1, false, '#ffe6a8', '#ff5aa8', '#5ae8ff'), makeWing(1, false, '#ffe6a8', '#ff5aa8', '#5ae8ff'), makeWing(-1, true, '#ffd0f0', '#9a4ae0', '#ffb03a'), makeWing(1, true, '#ffd0f0', '#9a4ae0', '#ffb03a')]
      : [makeWing(-1, false, '#f4ffff', c, '#ffffff'), makeWing(1, false, '#f4ffff', c, '#ffffff'), makeWing(-1, true, '#e8ffff', c, '#ffffff'), makeWing(1, true, '#e8ffff', c, '#ffffff')];
    const k = own ? 1 : 0.9;
    this.wings.forEach((w, i) => { w.pivot.position.set((i % 2 ? 1 : -1) * bx, by, i > 1 ? -0.16 : 0.02); w.pivot.scale.setScalar((i > 1 ? 0.72 : 0.84) * k); this.pose.add(w.pivot); });
  }

  /** die Flügel: die Schlagphase läuft mit dt und ihr Tempo gleitet (kein Sprung, wenn er ausholt); der Abschlag ist schneller als das
   * Heben, das sieht nach Kraft aus */
  private flap(dt: number, id: number, wind: number, glow: number, droop = 0) {
    this.flapRate = damp(this.flapRate, droop ? 0 : wind ? 30 : 15 + this.walkK * 4, 6, dt);
    this.flapPh += dt * this.flapRate;
    this.wings.forEach((w, i) => {
      const side = i % 2 ? 1 : -1;
      const ph = this.flapPh + id - (i > 1 ? 0.6 : 0);
      const flap = Math.sin(ph + 0.4 * Math.sin(ph)) * (1 - droop);
      w.pivot.rotation.set(0, side * (0.1 - flap * 0.7), side * (flap * 0.3 - droop * 0.9));
      w.mat.uniforms.uFlashK.value = glow;
    });
  }

  hurt(dx: number, dz: number, crit: boolean) {
    this.hitK = 1; this.flash = crit ? 0.65 : 0.42;
    this.knock.set(dx, 0, dz);
    // die Treffer-Reaktion: er wird gestaucht, weicht zurück, nickt hoch und zuckt zur Seite – und federt nach
    const k = crit ? 1.45 : 1;
    this.hitSq.kick(-4.4 * k);
    this.hitPush.kick(-2.6 * k);
    this.hitTilt.kick(-3 * k);
    this.hitTwist.kick((Math.random() < 0.5 ? -1 : 1) * 3.4 * k);
  }

  die(dx: number, dz: number) { this.dying = 0; this.flash = 0.7; this.knock.set(dx, 0, dz); }

  /** the hit springs: one step (they ring out also while dying) */
  private springs(dt: number) {
    this.hitSq.step(dt); this.hitPush.step(dt); this.hitTilt.step(dt); this.hitTwist.step(dt);
  }

  /** returns false once the body has burst and can go */
  update(dt: number, e: Enemy | null, time: number) {
    this.born += dt;
    this.flash = damp(this.flash, 0, 11, dt);
    this.hitK = damp(this.hitK, 0, 8, dt);
    this.callK = damp(this.callK, 0, 3.2, dt);
    this.rageK = damp(this.rageK, e?.rage ? 1 : 0, 6, dt);
    this.springs(dt);
    if (this.dying >= 0) {
      this.dying += dt;
      if (this.nip) {
        this.paintFlash(time);
        // it does not burst: it goes limp and sags, the eyes go out (nippel.ts)
        const slide = Math.exp(-this.dying * 4);
        this.group.position.x += this.knock.x * dt * 2 * slide;
        this.group.position.z += this.knock.z * dt * 2 * slide;
        return this.nip.die(this.dying, dt);
      }
      // Gespräch 11: kein Platzen mehr, sondern ein weiches Zusammensacken mit Plopp (gemalt.ts `plopp`); er rutscht noch ein Stück
      const k = clamp(this.dying / PLOPP);
      const slide = Math.exp(-this.dying * 7);
      this.group.position.x += this.knock.x * dt * 3.2 * slide;
      this.group.position.z += this.knock.z * dt * 3.2 * slide;
      const pl = plopp(k, this.plop), fade = 1 - k;
      this.flash = Math.max(this.flash, clamp((k - 0.4) / 0.4) * 0.55);
      this.paintFlash(time);
      this.pose.scale.set(pl.w, pl.h, pl.w);
      this.pose.position.set(0, pl.y + this.py * fade, (this.pz + this.hitPush.x) * fade);
      this.pose.rotation.set((this.rx + this.hitTilt.x) * fade, 0, this.hitTwist.x * fade);
      for (const l of this.legs) { l.position.y *= fade; l.scale.set(1 + 0.25 * (1 - fade), 1, 1); }
      this.claws.forEach((c, i) => { this.jaws[i] = damp(this.jaws[i], 0.5, 10, dt); c.upper.rotation.x = -this.jaws[i] * 0.8; c.lower.rotation.x = this.jaws[i] * 0.55; c.root.rotation.x = damp(c.root.rotation.x, 0.35, 8, dt); });
      this.flap(dt, 0, 0, this.flash, clamp(k * 2));
      return k < 1;
    }
    if (!e) return false;
    if (e.def.mods !== this.modsRef || (this.nip && styleKey(e) !== this.style)) { this.modsRef = e.def.mods; this.refit(e); }
    // the workshop can let any species fly (or ground the falter): wings, hover height and size follow the live values
    const flies = !!e.def.flies, floats = this.sp === 'heiler' && !flies;
    if (flies && !this.wings.length) this.addWings(this.sp);
    for (const w of this.wings) w.pivot.visible = flies;
    const grow = e.r / BASE_SPECIES[this.sp].r * this.stately(e);
    this.turn.scale.setScalar(this.size * grow);
    this.head = this.headBase * this.size * grow;
    this.phase += dt * (3 + e.speedNow * 4.2);
    const moving = e.speedNow > 0.1;
    this.walkK = damp(this.walkK, moving ? 1 : 0, 7, dt);
    this.y = groundHeight(e.x, e.z) + (flies ? 0.55 + Math.sin(time * 4 + e.id) * 0.14 : floats ? 0.2 + Math.sin(time * 2.6 + e.id) * 0.12 : 0);
    const rise = this.born < 0.7 ? easeBack(this.born / 0.7) : 1;
    this.group.position.set(e.x, this.y - (1 - rise) * 0.9, e.z);
    this.turn.rotation.y = e.yaw;
    // what the moving parts and the Nippelzwicker get (as before: 0…1 over the windup, 1 → 0 in the first 0.28 s after the blow)
    const wind = e.state === 'windup' ? clamp(e.t / 0.5) : 0;
    const since = e.state === 'recover' ? e.t : -1;
    const struck = since >= 0 ? clamp(1 - since / 0.28) : 0;
    const stare = e.stare > 0 ? clamp(1 - e.stare / HYPNO.warn) : 0;
    this.paintFlash(time);
    if (this.nip) {
      const live = { dt, time, id: e.id, phase: this.phase, moving, wind, struck, call: this.callK, flies, flash: this.glowNow(time), stare };
      this.nip.animate({ dt, time, id: e.id, phase: this.phase, moving, flies, wind, struck, hit: this.hitK, stare, rise: clamp(rise, 0, 1.2) });
      this.flap(dt, e.id, wind, live.flash);
      if (this.dress.ids.length) this.shimmer(time, e.id, this.dress);
      if (this.veiled || e.veil) this.shade(e, dt);
      if (this.movers.length) tick(this.movers, this.sp, live);
      return true;
    }
    // ---- Gespräch 11: Ausholen (Vorbereitung), Zuschlag (schnellt vor, schwingt über, federt nach), je Art eigen
    const windK = e.state === 'windup' ? clamp(e.t / (e.def.ranged ? 0.55 : 0.5)) : 0;
    const A = windK ? ausholen(windK) : 0, tr = windK ? zittern(windK) : 0;
    const sp = this.sp, ranged = !!e.def.ranged;
    const Z = since >= 0 ? (ranged ? zuschlag(since, 0.05, 15, 7) : sp === 'panzer' ? zuschlag(since, 0.09, 13, 7.5) : zuschlag(since)) : 0;
    let tsy = 1, tpz = 0, trx = 0, ty = 0;
    if (sp === 'heiler' && ranged) {
      // sammelt Licht (hebt sich, schwillt, die Bänder glühen auf) und gibt es mit einem Puls ab
      tsy += 0.1 * A + 0.14 * Z; ty += 0.12 * A - 0.05 * Z; trx -= 0.1 * A;
    } else if (ranged) {
      // der Spucker holt Luft (schwillt, zielt etwas hoch) und spuckt mit Rückstoß: zurück, Nase hoch, gestaucht – dann federt er nach
      tsy += 0.11 * A - 0.13 * Z; tpz += -0.08 * A - 0.26 * Z; trx += -0.16 * A - 0.24 * Z;
    } else if (sp === 'panzer') {
      // bäumt sich auf und kracht nieder (Stauchung beim Aufprall)
      tsy += 0.05 * A - 0.2 * Math.max(0, Z) + 0.05 * Math.min(0, Z); tpz += -0.12 * A + 0.2 * Z; trx += -0.4 * A + 0.26 * Z; ty += 0.12 * A - 0.04 * Math.max(0, Z);
    } else if (flies) {
      // zieht hoch und zurück, dann stößt er herab
      tsy += 0.06 * A + 0.08 * Z; tpz += -0.24 * A + 0.48 * Z; trx += -0.32 * A + 0.46 * Z; ty += 0.2 * A - 0.22 * Z;
    } else {
      // der Zwickkäfer (und jede Art im Nahkampf am Boden): duckt sich, zieht zurück, hebt die Front – dann der Satz nach vorn
      tsy += -0.14 * A + 0.1 * Z; tpz += -0.17 * A + 0.38 * Z; trx += -0.2 * A + 0.22 * Z;
    }
    if (sp === 'heiler' && !this.dress.has('leucht') && !this.dress.has('explosion')) this.mat.uniforms.uGlow.value = 1 + 1.8 * A + 1.4 * Math.max(0, Z);
    // schnell gedämpft zum Ziel: knackig, aber ohne Sprung, wenn ein Zug beginnt, abbricht oder endet
    this.sy = damp(this.sy, tsy, 38, dt); this.pz = damp(this.pz, tpz, 38, dt); this.rx = damp(this.rx, trx, 38, dt); this.py = damp(this.py, ty, 30, dt);
    // ---- Gehen und Ruhe obendrauf (direkt, damit der Takt nicht verschmiert): Dreifuß-Takt, Wippen, Wiegen; Atmen in Ruhe
    const g = this.phase * 2, wk = this.walkK, ground = !flies && !floats;
    const heavy = sp === 'panzer' ? 0.65 : 1;
    let sy = this.sy + Math.sin(time * 2.6 + e.id) * 0.022 * (1 - wk * 0.6), y = this.py, roll = 0, yaw = 0, pitch = 0;
    if (ground) {
      y += wk * 0.034 * heavy * Math.sin(g) ** 2;
      sy += wk * 0.03 * Math.cos(2 * g);
      roll = wk * (sp === 'zwick' ? 0.07 : 0.045) * Math.sin(g);
      yaw = wk * 0.05 * heavy * Math.sin(g + 0.6);
      pitch = wk * 0.03 * heavy;
    } else if (floats) {
      roll = Math.sin(time * 2 + e.id) * 0.1;
      pitch = Math.sin(time * 2.2 + e.id) * 0.05 + wk * 0.08;
      sy += Math.sin(time * 4.4 + e.id) * 0.03;
    } else {
      // im Flug: der Körper hebt sich beim Abschlag (an die Flügel gekoppelt) und neigt sich in die Flugrichtung
      y -= 0.05 * Math.sin(this.flapPh + e.id + 0.7);
      pitch = wk * 0.16;
      roll = Math.sin(time * 1.7 + e.id) * 0.06;
    }
    // das Zittern vor dem Losschlagen und das kurze Zucken nach einem Treffer
    yaw += Math.sin(time * 58) * 0.045 * tr + Math.sin(time * 71) * 0.06 * this.hitK * this.hitK;
    // (mehrere Treffer kurz nacheinander addieren sich in den Federn: begrenzt, damit nie etwas umklappt)
    sy += clamp(this.hitSq.x, -0.34, 0.22);
    const s = clamp(rise, 0, 1.2), wide = 1 + (1 - sy) * 0.6;
    const rxAll = this.rx + clamp(this.hitTilt.x, -0.4, 0.3) + pitch, rzAll = roll + clamp(this.hitTwist.x, -0.38, 0.38);
    this.pose.scale.set(s * wide, s * sy, s * wide);
    this.pose.position.set(0, y, this.pz + clamp(this.hitPush.x, -0.3, 0.15));
    this.pose.rotation.set(rxAll, yaw, rzAll);
    // Beine: zwei Dreifuß-Sätze im Wechsel – der eine hebt sich und schwingt vor, der andere schiebt zurück; das Wiegen des Körpers
    // wird an den Beinen zurückgedreht, damit die Füße am Boden bleiben (der Panzerkäfer hebt beim Aufbäumen die Vorderbeine)
    const keep = sp === 'panzer' ? 0.35 : 0.75;
    this.legs.forEach((l, i) => {
      const ph = g + i * Math.PI;
      const lift = Math.max(0, Math.sin(ph)), swing = -Math.cos(ph);
      const idle = Math.sin(time * 2 + i * 2.1 + e.id) * 0.01 * (1 - wk);
      l.position.set(0, wk * lift * 0.085 * heavy + idle, wk * swing * 0.075);
      l.rotation.set(ground ? -rxAll * keep : 0, 0, ground ? -rzAll * 0.9 : 0);
      l.scale.set(1 + 0.07 * A, 1, 1);
    });
    // die Scheren: klappern leise in Ruhe, wippen im Gang; beim Ausholen gehoben, gespreizt und weit offen, beim Zwick vor und zu –
    // die linke einen Hauch später, das wirkt lebendig
    this.claws.forEach((c, i) => {
      const side = i ? 1 : -1, sc = since - i * 0.03;
      const Zc = since >= 0 && sc >= 0 ? zuschlag(sc, 0.06, 16, 8) : 0;
      const open = windK ? 0.25 + 0.85 * A : since >= 0 ? (sc < 0.045 ? 0.95 : -0.1) : 0.22 + Math.sin(time * 2.6 + i * 2 + e.id) * 0.12 + wk * 0.1 * Math.sin(g + i * Math.PI);
      this.jaws[i] = damp(this.jaws[i], open, windK ? 14 : since >= 0 ? 45 : 8, dt);
      c.upper.rotation.x = -this.jaws[i] * 0.8; c.lower.rotation.x = this.jaws[i] * 0.55;
      c.root.rotation.x = -0.65 * A + 0.36 * Zc + wk * 0.08 * Math.sin(g + i * Math.PI) - this.hitTilt.x * 0.5;
      c.root.rotation.y = side * (0.28 * A - 0.22 * Zc);
      c.root.position.z = 0.28 - 0.08 * A + 0.14 * Zc;
    });
    const live = { dt, time, id: e.id, phase: this.phase, moving, wind, struck: since >= 0 ? zuschlag(since, 0.06) : 0, call: this.callK, flies, flash: this.glowNow(time), stare };
    this.flap(dt, e.id, wind, live.flash);
    if (this.dress.ids.length) this.shimmer(time, e.id, this.dress);
    if (this.veiled || e.veil) this.shade(e, dt);
    if (this.movers.length) tick(this.movers, this.sp, live);
    return true;
  }

  private glowNow(time: number) { return Math.max(this.flash, this.rageK * (0.34 + Math.sin(time * 9) * 0.1)); }
  /** das Aufblitzen bei Treffer und Tod (warm), das rote Glühen der Wut */
  private paintFlash(time: number) {
    this.mat.uniforms.uFlash.value.set(1, (this.dying >= 0 ? 0.88 : 0.97) * (1 - this.rageK * 0.72), (this.dying >= 0 ? 0.74 : 0.92) * (1 - this.rageK * 0.78), this.glowNow(time));
  }
}
