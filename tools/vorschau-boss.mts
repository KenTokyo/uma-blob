/** Krustula, die Brutmutter (src/creatures/boss.ts) als Offline-Bild: ein Blatt mit Posen aus `BossView.preview`, gezeichnet mit dem
 * Software-Rasterer aus tools/vorschau.mts (kein Browser, keine Grafikkarte). Der Rasterer kennt keine InstancedMesh: hier wird jede
 * Instanz zu einem eigenen Mesh mit `matrixWorld = mesh.matrixWorld · instanceMatrix` (Umriss und Risse teilen die Matrizen der Platten).
 *
 *   node tools/vorschau-boss.mts [datei.png] [phase]   → docs/ansehen/boss-gemalt.png (Phase 0–4, Standard 1)
 *   node tools/vorschau-boss.mts zahlen                → Zeichenaufrufe und Dreiecke (sichtbar, Umriss und Instanzen mitgezählt)
 *   node tools/vorschau-boss.mts kurve <pose> [phase]  → einige Werte je Bild (Sprünge suchen): Körper-Höhe/Neigung, Hammer
 */
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { draw, png, type Shot } from './vorschau.mts';
import { BossView, type BossPose } from '../src/creatures/boss.ts';
import { SHARED } from '../src/gfx/shared.ts';

const here = dirname(fileURLToPath(import.meta.url));

/** ein flaches Abbild: jedes sichtbare Mesh (und jede Instanz) als Mesh mit fester Weltmatrix */
function flat(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const out = new THREE.Group();
  const im = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) return;
    const put = (w: THREE.Matrix4) => {
      const c = new THREE.Mesh(m.geometry, m.material);
      c.matrixAutoUpdate = false;
      c.matrix.copy(w);
      out.add(c);
    };
    const inst = m as THREE.InstancedMesh;
    if (inst.isInstancedMesh) for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, im); put(new THREE.Matrix4().multiplyMatrices(m.matrixWorld, im)); }
    else put(m.matrixWorld);
  });
  return out;
}

/** der Boss in `pose`, `t` s in die Schleife gespielt */
function posed(pose: BossPose, t: number, phase: number, r = 1.45) {
  const v = new BossView({ r });
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(t / dt); i++) { SHARED.uTime.value = 3 + i * dt; v.preview(dt, phase, pose); }
  return v;
}

function label(s: Shot, text: string, x: number, y: number, k = 2) {
  // kleine Schrift aus tools/vorschau.mts ist nicht exportiert: ein schlichter Balken mit Punkten je Buchstabe genügt nicht – darum hier eine
  // eigene, winzige 3×5-Schrift für Großbuchstaben und Ziffern
  const F: Record<string, string> = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011',
    H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', W: '101101111111101', Z: '111001010100111',
    0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110', ' ': '000000000000000',
    '.': '000000000000010', '-': '000000111000000', V: '101101101101010', J: '001001001101010', Y: '101101010010010', X: '101101010101101', Q: '010101101110011',
  };
  let cx = x;
  for (const ch of text.toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE')) {
    const g = F[ch] ?? F[' '];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r * 3 + c] === '1') {
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const px = cx + c * k + i, py = y + r * k + j;
        if (px < 0 || py < 0 || px >= s.w || py >= s.h) continue;
        const o = (py * s.w + px) * 3; s.rgb[o] = 240; s.rgb[o + 1] = 230; s.rgb[o + 2] = 255;
      }
    }
    cx += 4 * k;
  }
}

const GAME = { az: 28, pitch: 53, fov: 30 };
const SIDE = { az: 62, pitch: 22, fov: 30 };

function sheet(phase: number): Shot {
  const cells: { text: string; pose: BossPose; t: number; cam: { az: number; pitch: number; fov: number }; fit?: number }[] = [
    { text: 'Ruhe Spielblick', pose: 'salve', t: 2.4, cam: GAME },
    { text: 'Ruhe vorn', pose: 'salve', t: 2.4, cam: { az: 18, pitch: 16, fov: 30 } },
    { text: 'Laufen', pose: 'laufen', t: 0.62, cam: SIDE },
    { text: 'Hieb ausholen', pose: 'hieb', t: 0.48, cam: SIDE },
    { text: 'Hieb Zuschlag', pose: 'hieb', t: 0.6, cam: SIDE },
    { text: 'Stampf ausholen', pose: 'stampf', t: 0.84, cam: SIDE },
    { text: 'Stampf Aufprall', pose: 'stampf', t: 0.97, cam: SIDE },
    { text: 'Salve', pose: 'salve', t: 0.85, cam: SIDE },
    { text: 'Ansturm', pose: 'ansturm', t: 0.95, cam: SIDE },
    { text: 'Wirbel', pose: 'wirbel', t: 1.2, cam: GAME },
    { text: 'Schild', pose: 'schild', t: 1.4, cam: GAME },
    { text: 'Wandel', pose: 'wandel', t: 0.9, cam: GAME },
    { text: 'Brut', pose: 'brut', t: 0.25, cam: { az: 150, pitch: 30, fov: 30 } },
    { text: 'Tod Mitte', pose: 'tod', t: 0.75, cam: SIDE },
    { text: 'Tod Plopp', pose: 'tod', t: 1.22, cam: SIDE },
    { text: 'Hinten', pose: 'salve', t: 2.4, cam: { az: 200, pitch: 30, fov: 30 } },
  ];
  const cell = 300, cols = 4, rows = Math.ceil(cells.length / cols);
  const out: Shot = { w: cell * cols, h: (cell + 16) * rows, rgb: new Uint8Array(cell * cols * (cell + 16) * rows * 3).fill(30) };
  cells.forEach((c, i) => {
    const v = posed(c.pose, c.t, phase);
    const s = draw(flat(v.group), cell, cell, c.cam, 3, c.fit ?? 1);
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 16);
    for (let j = 0; j < s.h; j++) out.rgb.set(s.rgb.subarray(j * s.w * 3, (j + 1) * s.w * 3), ((y + j) * out.w + x) * 3);
    label(out, c.text, x + 6, y + cell + 3, 2);
  });
  return out;
}

function zahlen() {
  const v = posed('laufen', 0.5, 1);
  let calls = 0, tris = 0, geo = 0;
  const seen = new Set<THREE.BufferGeometry>();
  v.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) return;
    const g = m.geometry, n = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const k = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
    calls++; tris += n * k;
    if (!seen.has(g)) { seen.add(g); geo += n; }
  });
  console.log(`${calls} Zeichenaufrufe (ohne Schild), ${Math.round(tris)} Dreiecke im Bild (mit Umriss und Instanzen), ${Math.round(geo)} Dreiecke in den geteilten Formen`);
}

/** Werte je Bild über eine Pose: wo springt etwas? (größter Schritt je Größe) */
function kurve(pose: BossPose, phase: number) {
  const v = new BossView({ r: 1.45 });
  const dt = 1 / 60, keys = ['py', 'prx', 'hammer'] as const;
  const last: Record<string, number> = {}, worst: Record<string, [number, number]> = {};
  const pose3 = (v as unknown as { pose: THREE.Group }).pose, ham = (v as unknown as { hammers: THREE.InstancedMesh }).hammers;
  const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < 400; i++) {
    SHARED.uTime.value = 3 + i * dt;
    v.preview(dt, phase, pose);
    ham.getMatrixAt(0, m); m.decompose(p, q, s); e.setFromQuaternion(q, 'YXZ');
    const now: Record<string, number> = { py: pose3.position.y, prx: pose3.rotation.x, hammer: e.x };
    for (const k of keys) {
      if (k in last) { const d = Math.abs(now[k] - last[k]); if (!worst[k] || d > worst[k][0]) worst[k] = [d, i * dt]; }
      last[k] = now[k];
    }
  }
  for (const k of keys) console.log(`${k}: größter Schritt ${worst[k][0].toFixed(3)} bei t = ${worst[k][1].toFixed(2)} s`);
}

const [a1, a2, a3, a4, a5, a6, a7] = process.argv.slice(2);
if (a1 === 'zahlen') zahlen();
else if (a1 === 'kurve') kurve(a2 as BossPose, Number(a3 ?? 1));
else if (a1 === 'gross') {
  // gross <pose> <t> <azimut> <neigung> <phase> <datei.png>: ein großes Bild
  const v = posed(a2 as BossPose, Number(a3), Number(a6 ?? 1));
  const file = resolve(a7 ?? resolve(here, '../.gemalt-tmp/boss/gross.png'));
  writeFileSync(file, png(draw(flat(v.group), 640, 640, { az: Number(a4 ?? 28), pitch: Number(a5 ?? 53), fov: 30 }, 3, 1)));
  console.log('geschrieben', file);
} else {
  const file = a1 ? resolve(a1) : resolve(here, '../docs/ansehen/boss-gemalt.png');
  writeFileSync(file, png(sheet(Number(a2 ?? 1))));
  console.log('geschrieben', file);
}
