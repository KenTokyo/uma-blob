/** Gespräch 11 (Fassung 65): gemalte 3D-Miniaturen auf der Planetenoberfläche für die Nahansicht (Fassung 64).
 * Jeder Planet bekommt passend zu seinem Oberflächentyp (moos, eis, lava, kristall, gas) kleine Landschaften direkt auf der Kugel:
 * Farnwälder, Pilze, Wurzeln, Leuchtteich, Krater, Berge · Eisblöcke, Zuckerwatte-Bäume, Siruptümpel, Schneewehen ·
 * Basaltsäulen, Lavapools, Glutknospen, Vulkane · Kristallspitzen, Geoden, Perlenblüten, türkise Teiche ·
 * sturmgebogene Bäume, schwebende Lochsteine, Wasserfontäne, Wirbel, Perlpflanzen.
 * Alles wird je Planet zu EINER Geometrie verschmolzen (Position, Normale, Farbe, Glut) und in der Nahansicht in EINEM Zug gezeichnet.
 * Die Shader stehen hier und passen zum gemalten Licht der Planeten (LIGHT_GLSL, TONE_GLSL). */
import * as THREE from 'three';
import { LIGHT_GLSL } from './shared.ts';
import { TONE_GLSL } from './planetshaders.ts';
import type { PlanetWorld, SurfaceKind } from '../ui/lobbydata.ts';

const UP = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;
const dirOf = (lon: number, lat: number) => { const lo = lon * DEG, la = lat * DEG, cl = Math.cos(la); return new THREE.Vector3(cl * Math.sin(lo), Math.sin(la), cl * Math.cos(lo)); };

interface Store { pos: number[]; nor: number[]; col: number[]; glow: number[] }
const makeStore = (): Store => ({ pos: [], nor: [], col: [], glow: [] });

interface PutOpt {
  /** Drehung um die eigene Achse (rad) */
  spin?: number;
  /** Abstand über der Kugeloberfläche (Kugelradius = 1) */
  lift?: number;
  /** zusätzlich schweben (radialer Abstand) */
  up?: number;
  /** Neigung um die lokale X-/Z-Achse (rad) */
  tiltX?: number;
  tiltZ?: number;
  /** eigene Leuchtkraft (0 … 1) */
  glow?: number;
}

function unitGeos() {
  const cone = (sides: number) => new THREE.ConeGeometry(1, 1, sides, 1).translate(0, 0.5, 0).toNonIndexed();
  const g = {
    cone4: cone(4), cone5: cone(5), cone6: cone(6), cone8: cone(8),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 6, 1).translate(0, 0.5, 0).toNonIndexed(),
    taper: new THREE.CylinderGeometry(0.55, 1, 1, 6, 1).translate(0, 0.5, 0).toNonIndexed(),
    box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed(),
    octa: new THREE.OctahedronGeometry(1, 0).scale(1, 1.15, 1).translate(0, 0.62, 0),
    rock: new THREE.DodecahedronGeometry(1, 0).translate(0, 0.42, 0),
    ball: new THREE.SphereGeometry(1, 7, 5),
    disc: new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    torus: new THREE.TorusGeometry(1, 0.16, 5, 10, Math.PI * 1.25).rotateX(-Math.PI / 2).translate(0, 0.02, 0),
    ring: new THREE.TorusGeometry(1, 0.2, 5, 14).rotateX(-Math.PI / 2).translate(0, 0.03, 0),
    donut: new THREE.TorusGeometry(1, 0.42, 6, 12),
  };
  for (const geo of Object.values(g)) if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  return g;
}
type Geos = ReturnType<typeof unitGeos>;

/** ein Stück auf die Kugel setzen: Basis bei (lon, lat), +Y radial nach außen, Farbe gemalt von dunkel (b) nach hell (a) */
function put(st: Store, geo: THREE.BufferGeometry, lon: number, lat: number, sx: number, sy: number, sz: number, light: string, dark: string, o: PutOpt = {}) {
  const dir = dirOf(lon, lat);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  if (o.spin) q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, o.spin));
  if (o.tiltX) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), o.tiltX));
  if (o.tiltZ) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), o.tiltZ));
  const lift = o.lift ?? 0.006;
  const p = dir.clone().multiplyScalar(1 + lift + (o.up ?? 0));
  const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(sx, sy, sz));
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const pa = geo.getAttribute('position'), na = geo.getAttribute('normal');
  const A = new THREE.Color(light), B = new THREE.Color(dark), C = new THREE.Color();
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  const glow = o.glow ?? 0;
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa, i).applyMatrix4(m);
    n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
    // gemaltes Licht im Kleinen: oben/links hell, unten/rechts tiefer (die Szene beleuchtet zusätzlich weich)
    const lit = Math.max(0, Math.min(1, 0.56 + 0.34 * n.y + 0.2 * (-n.x * 0.55 + n.z * 0.45)));
    C.copy(B).lerp(A, 0.12 + 0.88 * lit);
    st.pos.push(v.x, v.y, v.z);
    st.nor.push(n.x, n.y, n.z);
    st.col.push(C.r, C.g, C.b);
    st.glow.push(glow);
  }
}

/** feste, über die Kugel gestreute Plätze (kein Zufall, in jedem Lauf gleich) */
function spots(n: number, seed: number, latSpan = 60): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const lon = ((i * 137.51 + seed * 37.3) % 360 + 540) % 360 - 180;
    const lat = Math.sin((i * 2.39 + seed * 1.17)) * latSpan;
    out.push([lon, lat]);
  }
  return out;
}

/** Farnbüschel: Stängel, eingerollte Wedel und ein Tautropfen */
function farn(st: Store, g: Geos, lon: number, lat: number, h: number, light: string, dark: string, dot: string) {
  put(st, g.taper, lon, lat, 0.008, h * 0.55, 0.008, light, dark, { spin: lon });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + lon * 0.1;
    put(st, g.cone4, lon + Math.cos(a) * h * 9, lat + Math.sin(a) * h * 7, 0.012 + h * 0.12, h * 0.95, 0.006 + h * 0.05, light, dark, { spin: a, tiltX: 0.5, tiltZ: 0.35, lift: 0.012 });
  }
  put(st, g.ball, lon, lat, 0.011 + h * 0.05, 0.011 + h * 0.05, 0.011 + h * 0.05, dot, dot, { up: h * 0.62, glow: 0.5 });
}

function moos(st: Store, w: PlanetWorld, g: Geos) {
  const t = w.tones, ex = w.extra;
  // Leuchtteich an der Weltposition: türkises Wasser, Seerosenblätter, Schilf am Ufer
  const pondLon = w.spot ? w.spot.lon / DEG : 0, pondLat = w.spot ? w.spot.lat / DEG : 10;
  put(st, g.disc, pondLon, pondLat, 0.22, 1, 0.15, ex[0], ex[1], { spin: 0.3, lift: 0.009, glow: 0.55 });
  put(st, g.disc, pondLon + 1.5, pondLat + 0.8, 0.1, 1, 0.06, '#d8fff6', ex[0], { spin: 0.8, lift: 0.012, glow: 0.5 });
  for (let j = 0; j < 4; j++) {
    const a = j * 1.57 + 0.4;
    put(st, g.disc, pondLon + Math.cos(a) * 15, pondLat + Math.sin(a) * 9, 0.026, 1, 0.02, '#b8f07a', '#3a8a46', { spin: a, lift: 0.015 });
  }
  for (let j = 0; j < 5; j++) {
    const a = j * 1.26 + 0.2;
    put(st, g.cone4, pondLon + Math.cos(a) * 20, pondLat + Math.sin(a) * 12, 0.012, 0.05 + (j % 2) * 0.014, 0.012, '#e6f8a8', '#4f7a2a', { spin: a });
  }
  // Sümpfe mit Schilf
  for (const [lon, lat] of spots(4, 1)) {
    put(st, g.disc, lon, lat, 0.105, 1, 0.075, '#7fbc52', '#2c5226', { spin: 1.1, lift: 0.008 });
    for (let j = 0; j < 3; j++) put(st, g.cone5, lon + (j - 1) * 1.3, lat + (j % 2 ? 0.8 : -0.7), 0.012, 0.07 + j * 0.012, 0.012, '#e2f59a', '#5a7a28', { spin: j });
  }
  // Farnwälder: Gruppen aus Farnbüschen
  for (const [lon, lat] of spots(7, 2, 52)) {
    for (let j = 0; j < 3; j++) {
      const a = j * 2.1, r = j ? 2.2 : 0;
      farn(st, g, lon + Math.cos(a) * r, lat + Math.sin(a) * r * 0.8, 0.06 + ((j + Math.round(lon)) % 2) * 0.016, t[3], t[1], '#e8fff0');
    }
  }
  // kleine Pilze: heller Stiel, runder Hut mit Tupfen
  for (const [lon, lat] of spots(5, 5, 46)) {
    for (let j = 0; j < 3; j++) {
      const lo = lon + (j - 1) * 1.4, la = lat + (j % 2 ? 1 : -0.6);
      const h = 0.04 + (j % 2) * 0.018;
      put(st, g.taper, lo, la, 0.012, h, 0.012, '#fff2d8', '#b88a6a', { spin: lo });
      put(st, g.ball, lo, la, 0.032, 0.02, 0.032, '#ff9a6a', '#b8403a', { up: h * 0.94 });
      put(st, g.ball, lo + 0.8, la + 0.4, 0.008, 0.006, 0.008, '#fff6d8', '#ffe2a8', { up: h * 0.94 + 0.016 });
    }
  }
  // moosige Felsen mit Mooshaube
  for (const [lon, lat] of spots(6, 3, 58)) {
    put(st, g.rock, lon, lat, 0.048, 0.04, 0.048, '#c8d6a0', '#4f5a56', { spin: lon, lift: 0.004 });
    put(st, g.ball, lon, lat, 0.036, 0.022, 0.036, '#9ce85a', '#2c7a3a', { up: 0.032 });
  }
  // riesige Wurzeln (Bögen) mit Seitenwurzeln
  for (const [lon, lat] of spots(3, 4, 40)) {
    put(st, g.torus, lon, lat, 0.14, 0.95, 0.1, '#d6a468', '#4a2c18', { spin: lon * 2, lift: 0.004 });
    put(st, g.torus, lon + 4, lat + 3, 0.085, 0.7, 0.07, '#c08c50', '#3a2212', { spin: lon + 1.2, lift: 0.004 });
    put(st, g.taper, lon - 5, lat - 2, 0.02, 0.09, 0.02, '#d6a468', '#4a2c18', { tiltZ: 1.05, spin: lon });
  }
  // Meteoritenkrater mit violettem Rand
  put(st, g.disc, -40, 28, 0.08, 1, 0.062, t[5], t[4], { lift: 0.009 });
  put(st, g.ring, -40, 28, 0.07, 0.7, 0.06, '#e2c2ff', t[4], { lift: 0.006 });
  // kleine Gebirgskette mit hellen Gipfeln
  for (let j = 0; j < 6; j++) {
    const lo = 25 + j * 2.6, la = -30 + Math.sin(j * 1.4) * 5, h = 0.07 + (j % 3) * 0.035;
    put(st, g.cone4, lo, la, 0.05, h, 0.05, '#c8e8c0', '#356456', { spin: j * 0.7, lift: 0.004 });
    put(st, g.cone4, lo, la, 0.022, h * 0.36, 0.022, '#ffffff', '#c8dce8', { spin: j * 0.7, up: h * 0.64, lift: 0.004 });
  }
  // glühende Glühwürmchen über dem Moos
  for (const [lon, lat] of spots(9, 7, 52)) put(st, g.ball, lon, lat, 0.009, 0.009, 0.009, '#d8ff9a', '#9affc8', { up: 0.045, glow: 1 });
}

function eis(st: Store, w: PlanetWorld, g: Geos) {
  const t = w.tones;
  // Schneewehen / Hügel
  for (const [lon, lat] of spots(6, 11, 58)) put(st, g.cone6, lon, lat, 0.075, 0.065, 0.065, t[3], t[2], { spin: lon, lift: 0.003 });
  // Eisblöcke mit Schichten (zwei versetzte Blöcke)
  for (const [lon, lat] of spots(7, 12, 55)) {
    put(st, g.box, lon, lat, 0.06, 0.055, 0.052, '#eaf9ff', '#6eb6e6', { spin: lon * 0.5, lift: 0.003 });
    put(st, g.box, lon, lat, 0.042, 0.042, 0.038, '#ffffff', '#9ad4f4', { spin: lon * 0.5 + 0.4, up: 0.055 });
  }
  // Zuckerwatte-Bäume: rosa-weiß gestreifter Stiel und flauschige rosa Krone
  for (const [lon, lat] of spots(6, 13, 50)) {
    const h = 0.075 + (Math.round(Math.abs(lon)) % 3) * 0.012;
    put(st, g.taper, lon, lat, 0.014, h, 0.014, '#ffd0ea', '#c85a96', { spin: lon });
    put(st, g.ball, lon, lat, 0.048, 0.04, 0.048, '#fff0fa', t[5], { up: h * 0.96 });
    put(st, g.ball, lon + 0.9, lat + 0.5, 0.034, 0.03, 0.034, '#ffffff', '#ffc0e6', { up: h * 1.1 });
    put(st, g.ball, lon - 0.8, lat - 0.4, 0.03, 0.026, 0.03, '#ffe4f6', '#ff7ab8', { up: h * 0.86 });
  }
  // Siruptümpel rosa (glühend) mit Tropfenrand
  for (const [lon, lat] of spots(3, 14, 38)) {
    put(st, g.disc, lon, lat, 0.14, 1, 0.085, '#ffc8ec', '#e868b0', { spin: lon, lift: 0.009, glow: 0.4 });
    put(st, g.ring, lon, lat, 0.085, 0.7, 0.055, '#ffd8f0', '#d060a2', { lift: 0.006 });
  }
  // gefrorene Seen türkis
  for (const [lon, lat] of spots(3, 15, 42)) put(st, g.disc, lon, lat, 0.16, 1, 0.09, '#d2fbff', '#2a8ac8', { spin: lon, lift: 0.009, glow: 0.35 });
  // Kristallsplitter aus dem Eis
  for (const [lon, lat] of spots(7, 16, 56)) {
    for (let j = 0; j < 3; j++) put(st, g.octa, lon + (j - 1) * 0.9, lat + (j === 1 ? 0.8 : -0.4), 0.02, 0.05 + j * 0.012, 0.02, '#ffffff', '#58b0f0', { spin: lon + j, glow: 0.25 });
  }
  // rosa Muschelblumen am Boden
  for (const [lon, lat] of spots(5, 17, 50)) {
    put(st, g.taper, lon, lat, 0.008, 0.03, 0.008, '#ffe0f0', '#c878a8', { spin: lon });
    for (let k = 0; k < 4; k++) { const a = k * 1.57; put(st, g.cone4, lon + Math.cos(a) * 0.9, lat + Math.sin(a) * 0.7, 0.022, 0.035, 0.012, '#fff2fa', t[5], { spin: a, tiltZ: 0.5, up: 0.026 }); }
    put(st, g.ball, lon, lat, 0.012, 0.012, 0.012, '#fffbe0', '#ffe08a', { up: 0.034, glow: 0.4 });
  }
  // funkelnde Schneekristalle
  for (const [lon, lat] of spots(8, 18, 54)) put(st, g.ball, lon, lat, 0.008, 0.008, 0.008, '#ffffff', '#d8f2ff', { up: 0.035, glow: 1 });
}

function lava(st: Store, w: PlanetWorld, g: Geos) {
  const t = w.tones;
  // glühende Lavapools und -ströme
  for (const [lon, lat] of spots(4, 21, 48)) {
    put(st, g.disc, lon, lat, 0.17, 1, 0.095, '#fff0a0', '#ff5a1c', { spin: lon, lift: 0.009, glow: 0.8 });
    put(st, g.disc, lon + 1, lat + 0.5, 0.09, 1, 0.05, '#fffbd8', '#ff9a20', { spin: lon + 0.6, lift: 0.012, glow: 0.7 });
  }
  // Basaltsäulen-Gruppen: dunkle Sechsecke mit hellen Köpfen
  for (const [lon, lat] of spots(6, 22, 55)) {
    for (let j = 0; j < 4; j++) {
      const h = 0.045 + ((j * 7 + Math.round(Math.abs(lon))) % 4) * 0.016;
      put(st, g.cyl, lon + (j - 1.5) * 1.15, lat + (j % 2 ? 1.2 : -0.8), 0.022, h, 0.022, '#b8a0ac', '#2e1626', { spin: j * 0.5, lift: 0.004 });
      put(st, g.box, lon + (j - 1.5) * 1.15, lat + (j % 2 ? 1.2 : -0.8), 0.018, 0.008, 0.018, '#ffb070', '#7a3a3a', { spin: 0.78, up: h - 0.008, lift: 0.004 });
    }
  }
  // glühende Lotus-/Glutknospen
  for (const [lon, lat] of spots(5, 23, 46)) {
    put(st, g.ball, lon, lat, 0.04, 0.04, 0.04, '#fff6c8', '#ff8a20', { spin: lon, glow: 0.75 });
    for (let k = 0; k < 4; k++) { const a = k * 1.57; put(st, g.cone4, lon + Math.cos(a) * 0.8, lat + Math.sin(a) * 0.6, 0.03, 0.05, 0.014, '#ffd27a', '#c82c14', { spin: a, tiltZ: 0.55, lift: 0.007 }); }
  }
  // dunkle Lavabrocken mit Glutadern
  for (const [lon, lat] of spots(5, 24, 58)) {
    put(st, g.rock, lon, lat, 0.052, 0.045, 0.052, '#c08878', t[0], { spin: lon, lift: 0.004 });
    put(st, g.ball, lon + 1.2, lat - 0.6, 0.016, 0.012, 0.016, '#ffd27a', '#ff5a1c', { up: 0.036, glow: 0.9 });
  }
  // Vulkankegel mit glühendem Schlund
  for (const [lon, lat] of spots(2, 25, 40)) {
    put(st, g.cone5, lon, lat, 0.085, 0.095, 0.085, '#a86868', '#2c1424', { spin: lon, lift: 0.003 });
    put(st, g.disc, lon, lat, 0.022, 1, 0.022, '#fff6c0', '#ff7a20', { spin: 0.4, up: 0.09, lift: 0.005, glow: 1 });
    put(st, g.cone5, lon, lat, 0.014, 0.06, 0.014, '#ffe0a0', '#ff6a20', { up: 0.105, lift: 0.005, glow: 0.7 });
  }
  // schwebende Glutsamen
  for (const [lon, lat] of spots(8, 27, 48)) put(st, g.ball, lon, lat, 0.011, 0.011, 0.011, '#fff6c0', '#ff9a2a', { up: 0.05, glow: 1 });
}

function kristall(st: Store, w: PlanetWorld, g: Geos) {
  const t = w.tones;
  // Kristallspitzen (Nadeln) in Gruppen, cyan/magenta/weiß
  for (const [lon, lat] of spots(7, 31, 55)) {
    for (let j = 0; j < 4; j++) {
      const col = j % 2 ? t[1] : t[2];
      put(st, g.octa, lon + (j - 1.5) * 1.25, lat + (j === 1 || j === 2 ? 0.9 : -0.6), 0.026, 0.075 + ((j + Math.round(Math.abs(lon))) % 3) * 0.022, 0.026, '#ffffff', col, { spin: j + lon, tiltZ: (j - 1.5) * 0.16, glow: 0.38 });
    }
  }
  // Amethyst-Geoden: Ring mit Kristallnest
  for (const [lon, lat] of spots(3, 32, 50)) {
    put(st, g.ring, lon, lat, 0.065, 0.85, 0.055, t[4], t[0], { lift: 0.006 });
    put(st, g.ball, lon, lat, 0.045, 0.03, 0.045, t[0], t[5], { up: 0.004 });
    for (let j = 0; j < 3; j++) put(st, g.octa, lon + (j - 1) * 0.9, lat + (j === 1 ? 0.5 : -0.4), 0.018, 0.05, 0.018, '#f6d8ff', t[1], { spin: lon + j, glow: 0.45 });
  }
  // Kristallblüten mit leuchtender Perle
  for (const [lon, lat] of spots(5, 33, 46)) {
    put(st, g.taper, lon, lat, 0.009, 0.065, 0.009, '#e0ecff', t[0], { spin: lon });
    for (let k = 0; k < 5; k++) { const a = k * 1.256; put(st, g.cone4, lon + Math.cos(a) * 0.8, lat + Math.sin(a) * 0.6, 0.026, 0.032, 0.011, '#fff2ff', t[1], { spin: a, tiltZ: 0.65, up: 0.06, lift: 0.008 }); }
    put(st, g.ball, lon, lat, 0.022, 0.022, 0.022, '#ffffff', '#ffe2fa', { up: 0.07, glow: 0.85 });
  }
  // türkis geflossene Teiche
  for (const [lon, lat] of spots(3, 34, 42)) {
    put(st, g.disc, lon, lat, 0.14, 1, 0.08, '#c8ffff', t[1], { spin: lon, lift: 0.009, glow: 0.45 });
    put(st, g.disc, lon + 1, lat, 0.07, 1, 0.04, '#ffffff', t[2], { spin: lon + 0.5, lift: 0.012, glow: 0.5 });
  }
  // Farne
  for (const [lon, lat] of spots(4, 35, 50)) {
    for (let j = 0; j < 3; j++) put(st, g.cone4, lon + (j - 1) * 1.2, lat + (j % 2 ? 0.8 : -0.5), 0.026, 0.07 + j * 0.012, 0.01, '#e4ffc8', '#2e8a70', { spin: j * 1.3, tiltZ: (j - 1) * 0.3, lift: 0.004 });
  }
  // violetter Klee
  for (const [lon, lat] of spots(5, 36, 52)) for (let j = 0; j < 3; j++) put(st, g.ball, lon + (j - 1) * 0.8, lat + (j % 2 ? 0.5 : -0.4), 0.018, 0.012, 0.018, '#f0c8ff', t[0], { up: 0.012 + j * 0.004 });
  // schillernde Glanzpunkte
  for (const [lon, lat] of spots(8, 37, 52)) put(st, g.ball, lon, lat, 0.008, 0.008, 0.008, '#ffffff', '#c8f6ff', { up: 0.04, glow: 1 });
}

function gas(st: Store, w: PlanetWorld, g: Geos) {
  const t = w.tones;
  // sturmgebogene Bäume: schräger Stiel, leuchtende gelb-orange Krone, rote Wimpel
  for (const [lon, lat] of spots(6, 41, 55)) {
    const lean = 0.35 + ((Math.round(Math.abs(lon)) % 3) * 0.12);
    put(st, g.taper, lon, lat, 0.02, 0.085, 0.02, '#d0a078', '#4a2c22', { spin: lon, tiltZ: lean });
    put(st, g.ball, lon + 2.2, lat, 0.055, 0.045, 0.05, t[5], t[4], { up: 0.078, glow: 0.35 });
    put(st, g.ball, lon + 0.8, lat + 1, 0.036, 0.03, 0.034, t[3], t[4], { up: 0.088, glow: 0.3 });
    put(st, g.cone4, lon - 1.6, lat - 0.6, 0.018, 0.05, 0.007, '#ff8a6a', '#b83428', { spin: 0.8, tiltZ: -0.7, up: 0.05 });
  }
  // graue Platten / Felsen
  for (const [lon, lat] of spots(6, 42, 58)) put(st, g.rock, lon, lat, 0.065, 0.03, 0.06, '#d8c0a8', '#5a4a52', { spin: lon, lift: 0.003 });
  // schwebende Lochsteine (Bimsstein-Ringe) über der Oberfläche
  for (const [lon, lat] of spots(4, 46, 42)) {
    put(st, g.donut, lon, lat, 0.05, 0.05, 0.05, '#e8d2b8', '#6a5660', { spin: lon, tiltX: 0.5, up: 0.075 });
    put(st, g.ball, lon + 1.5, lat + 0.8, 0.016, 0.014, 0.016, '#d8c0a8', '#5a4a52', { up: 0.06 });
  }
  // Wasserfontäne aus einem Lochstein: Becken, Strahl, Tropfen
  put(st, g.disc, 12, 18, 0.11, 1, 0.08, '#d8f8ff', '#58b8c8', { spin: 0.4, lift: 0.009, glow: 0.45 });
  put(st, g.taper, 12, 18, 0.035, 0.14, 0.035, '#ffffff', '#68c8e8', { spin: 0.2, lift: 0.004, glow: 0.35 });
  for (let j = 0; j < 4; j++) { const a = j * 1.57 + 0.3; put(st, g.ball, 12 + Math.cos(a) * 4, 18 + Math.sin(a) * 3, 0.016, 0.022, 0.016, '#ffffff', '#8ae0f4', { up: 0.08 + (j % 2) * 0.03, glow: 0.7 }); }
  // roter Sturmwirbel mit Blitzen (an der Sturmposition des Gasriesen)
  const sLon = w.spot ? w.spot.lon / DEG : 20, sLat = w.spot ? w.spot.lat / DEG : -7;
  for (let j = 0; j < 4; j++) {
    const r = 0.035 + j * 0.018;
    put(st, g.torus, sLon + (j - 1.5) * 2.2, sLat + (j % 2 ? 1.5 : -1.2), r, 0.95, r * 0.8, '#ffd27a', '#c83a28', { spin: j * 1.4, lift: 0.01 + j * 0.004, glow: 0.35 + j * 0.05 });
  }
  for (let j = 0; j < 3; j++) {
    const a = j * 2.1;
    put(st, g.cone4, sLon + Math.cos(a) * 5, sLat + Math.sin(a) * 3.5, 0.012, 0.085, 0.006, '#fff8c0', '#ffb040', { spin: a, tiltZ: Math.cos(a) * 0.9, lift: 0.008, glow: 0.9 });
  }
  // rosa Perlpflanzen mit leuchtender Perle
  for (const [lon, lat] of spots(5, 44, 48)) {
    put(st, g.taper, lon, lat, 0.011, 0.055, 0.011, '#ffd8e8', '#8a5a78', { spin: lon });
    put(st, g.ball, lon, lat, 0.03, 0.028, 0.03, '#fff0f8', '#ff7ab0', { up: 0.055, glow: 0.4 });
  }
  // Federgras
  for (const [lon, lat] of spots(5, 45, 55)) for (let j = 0; j < 3; j++) put(st, g.cone4, lon + j * 0.9, lat + (j - 1) * 0.6, 0.012, 0.06 + j * 0.012, 0.007, '#fff4c0', '#c8a050', { spin: j, tiltZ: (j - 1) * 0.25 });
}

const MAKERS: Record<SurfaceKind, (st: Store, w: PlanetWorld, g: Geos) => void> = { moos, eis, lava, kristall, gas };

/** die Miniatur-Landschaft eines Planeten als EINE Geometrie (Positionen, Normalen, Farben, Glut) */
export function makePlanetDetail(w: PlanetWorld): THREE.BufferGeometry {
  const st = makeStore(), g = unitGeos();
  (MAKERS[w.kind] ?? moos)(st, w, g);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(st.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(st.nor, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(st.col, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(st.glow, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Vertex-Shader der Miniaturen: am Kugelrand/Horizont flach auslaufen, damit nichts über den Planetenrand ragt */
export const DETAIL_VS = /* glsl */ `
in vec3 aColor;
in float aGlow;
varying vec3 vN;
varying vec3 vW;
varying vec3 vC;
varying float vGlow;
void main() {
  vC = aColor;
  vGlow = aGlow;
  vec4 centerW = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec3 localDir = normalize(position);
  vec4 w0 = modelMatrix * vec4(position, 1.0);
  vec3 nW = normalize(mat3(modelMatrix) * normal);
  vec3 toCam = normalize(cameraPosition - w0.xyz);
  float facing = dot(normalize(w0.xyz - centerW.xyz), toCam);
  float k = smoothstep(0.02, 0.26, facing);
  float h = max(length(position) - 1.0, 0.0) * k;
  vec3 pos = localDir * (1.002 + h);
  vec4 w = modelMatrix * vec4(pos, 1.0);
  vW = w.xyz;
  vN = nW;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** Fragment-Shader der Miniaturen: gemaltes Licht wie auf der Kugel, warme Tintenkante am Umriss, Glut leuchtet extra */
export const DETAIL_FS = /* glsl */ `
${LIGHT_GLSL}
${TONE_GLSL}
uniform float uBlend, uLock;
varying vec3 vN;
varying vec3 vW;
varying vec3 vC;
varying float vGlow;
void main() {
  if (uBlend < 0.01) discard;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 c = shade(vC, N, V, 0.22, 1.0);
  // Glut (Teiche, Lava, Knospen, Perlen, Glühwürmchen) leuchtet aus sich selbst
  c += vC * vGlow * (0.55 + 0.25 * sin(uTime * 1.7 + vC.r * 9.0 + vC.b * 5.0)) * (1.0 - uLock * 0.75);
  // feine dunkle Tintenkante, wo die Fläche flach zum Rand kippt
  float nv = clamp(dot(N, V), 0.0, 1.0);
  c = mix(c, c * vec3(0.45, 0.32, 0.30), smoothstep(0.5, 0.96, 1.0 - nv) * 0.5);
  c = rolloff(lockTone(c, uLock));
  gl_FragColor = vec4(c, uBlend);
}
`;

/** weicher Atmosphären-Saum der Kugel in der Nahansicht (additiv, hauchdünn) */
export const ATMO_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const ATMO_FS = /* glsl */ `
uniform vec3 uAir;
uniform float uBlend, uLock;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float fr = pow(1.0 - nv, 3.0);
  vec3 c = uAir * fr * (1.0 - uLock * 0.55);
  gl_FragColor = vec4(c, fr * uBlend * 0.5);
}
`;
