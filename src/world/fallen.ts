/** Kartenfallen werden beim Aufbau in die vorhandenen Geländestücke und Lichtlisten gemischt. */
import * as THREE from 'three';
import { TAU } from '../core/math.ts';
import { FANGPFLANZE, STRAHLSTEIN } from '../game/karte.ts';
import { groundHeight, RADIANT_STONES, SNARE_PLANTS } from '../game/layout.ts';
import { at, ball, type Builder, col, mixCol, rockGeo, tube } from '../gfx/builder.ts';
import type { Glow } from './props.ts';
import { WATER_Y } from './water.ts';

// Vorlagen für alle Stationen, nur in die Builder kopiert.
const stein = rockGeo(8, 0, 0.22);
const scheibe = new THREE.CylinderGeometry(0.43, 0.49, 0.12, 24);
const sektor = new THREE.RingGeometry(0.13, 0.36, 8, 1, 0, TAU / 6);
const strich = new THREE.BoxGeometry(0.09, 0.045, 0.34);
const ranke = tube([
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.57, 0.23, 0),
  new THREE.Vector3(0.65, 0.62, 0), new THREE.Vector3(0.38, 0.8, 0),
  new THREE.Vector3(0.31, 0.6, 0),
], (t) => 0.13 - t * 0.09, 12, 6);
const hoehe = (x: number, z: number) => Math.max(WATER_Y, groundHeight(x, z));

export function baueFallen(into: (x: number, z: number) => Builder, glows: Glow[]) {
  const gelb = STRAHLSTEIN.farbe, rosa = FANGPFLANZE.farbe;
  for (const { x, z } of RADIANT_STONES) {
    const b = into(x, z), y = hoehe(x, z);
    b.add(stein, at(x, y + 0.18, z, 0, x, 0, 0.77, 0.58, 0.7), (p) => mixCol('#241739', '#627439', p.y + 0.4));
    // Warnzeichen auf einer leuchtenden Platte
    b.add(scheibe, at(x, y + 0.8, z), gelb, 0.6, 0.85);
    b.add(ball(10, 6), at(x, y + 0.87, z, 0, 0, 0, 0.09, 0.02, 0.09), '#211329');
    for (let i = 0; i < 3; i++) b.add(sektor, at(x, y + 0.875, z, -Math.PI / 2, 0, i * TAU / 3), '#211329');
    // Der gestrichelte Rand folgt der Bodenhöhe, auch zwischen den Warnimpulsen.
    for (let i = 0; i < 32; i++) {
      const a = i * TAU / 32, px = x + Math.cos(a) * STRAHLSTEIN.radius, pz = z + Math.sin(a) * STRAHLSTEIN.radius;
      b.add(strich, at(px, hoehe(px, pz) + 0.065, pz, 0, -a), gelb, 0.25, 0.8);
    }
    glows.push({ x, y: y + 0.53, z, r: 0.8, colour: col(gelb), pool: STRAHLSTEIN.radius });
  }
  for (const { x, z } of SNARE_PLANTS) {
    const b = into(x, z), y = hoehe(x, z);
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5, dx = Math.cos(a), dz = Math.sin(a);
      b.add(ball(8, 5), at(x + dx * 0.44, y + 0.09, z + dz * 0.44, 0, -a, 0.12, 0.57, 0.14, 0.2), '#20835a');
      b.add(ranke, at(x, y, z, 0, -a), (p) => mixCol('#52214a', rosa, p.y * 1.6), 0.7, 0.25, (p) => p.y * 0.4);
      b.add(ball(7, 5), at(x + dx * 0.31, y + 0.6, z + dz * 0.31, 0, 0, 0, 0.08), '#fff0c1', 0.8, 0.7, 0.24);
    }
    b.add(ball(10, 6), at(x, y + 0.27, z, 0, 0, 0, 0.32), rosa, 0.75, 0.45);
    glows.push({ x, y: y + 0.45, z, r: 0.5, colour: col(rosa), pool: 1.1 });
  }
}
