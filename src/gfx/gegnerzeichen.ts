/** Runde 3, Schritt 3: die Ansagen der Gegner sichtbar machen – nur Darstellung. Hängt an den Ereignissen der Sim (`sprung`, `beschwoeren`,
 * `ausholen` mit art 'stampf') und am Zustand eines springenden Gegners; ändert keinen Schaden, keinen Zeitpunkt, keine Position in der Sim.
 *
 * - **Springer**: eine Zielmarke am Boden, wo er landen wird (Ring in seiner Trefferweite, eine Scheibe füllt ihn bis zur Landung); in der
 *   Luft fliegt die Figur im Bogen; bei der Landung ein Staubring.
 * - **Beschwörer**: ein lila Ring pulsiert um ihn, solange er ruft; beim Ruf Funken.
 * - **Trampelfüße**: ein Warnring in der Größe des Bebens füllt sich, bis der Stampfer kommt.
 * - **Würgeschleim / Stachelkamm**: ein kleiner grüner Ring unter dem Werfer füllt sich, bis der Wurf losgeht.
 *
 * Wenige, einfache Meshes (höchstens ein paar zugleich), geteilte Formen; Teilchen über die Pools aus fx.ts. Feinschliff (Farben, Form,
 * gemalter Look) gehört der Optik (Gespräch 10 Kampfgefühl / Gespräch 11). */
import * as THREE from 'three';
import { clamp } from '../core/math.ts';
import { groundHeight } from '../game/layout.ts';
import { GEGNER_KI } from '../game/gegnertypen.ts';
import type { Enemy, Ev } from '../game/sim.ts';
import type { Beetle } from '../creatures/beetles.ts';
import { K, type Fx } from './fx.ts';

export interface ZeichenHost {
  readonly scene: THREE.Scene;
  readonly fx: Fx;
}

type Art = 'sprung' | 'ruf' | 'stampf' | 'wurf';
const FARBE: Record<Art, string> = { sprung: '#ff6a3a', ruf: '#c58aff', stampf: '#ffb24a', wurf: '#a8e83a' };
/** wie hoch ein Springer in der Mitte seines Satzes fliegt (m) */
const HOP = 1.1;

interface Zeichen { art: Art; id: number; x: number; z: number; r: number; t: number; life: number; ring: THREE.Mesh; fill: THREE.Mesh }

const RING = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
const DISC = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);

export class GegnerZeichen {
  private list: Zeichen[] = [];
  constructor(private host: ZeichenHost) {}

  private add(art: Art, id: number, x: number, z: number, r: number, life: number) {
    const mat = (o: number) => new THREE.MeshBasicMaterial({ color: FARBE[art], transparent: true, opacity: o, depthWrite: false });
    const ring = new THREE.Mesh(RING, mat(0.85)), fill = new THREE.Mesh(DISC, mat(0.22));
    ring.renderOrder = fill.renderOrder = 2;
    this.host.scene.add(ring, fill);
    const z0: Zeichen = { art, id, x, z, r, t: 0, life: Math.max(0.05, life), ring, fill };
    this.list.push(z0);
    this.place(z0);
  }
  private drop(z: Zeichen) {
    this.host.scene.remove(z.ring, z.fill);
    (z.ring.material as THREE.Material).dispose(); (z.fill.material as THREE.Material).dispose();
  }
  private place(z: Zeichen) {
    const y = groundHeight(z.x, z.z) + 0.05, k = clamp(z.t / z.life);
    const pulse = z.art === 'ruf' ? 1 + Math.sin(z.t * 14) * 0.08 : 1;
    z.ring.position.set(z.x, y, z.z); z.ring.scale.setScalar(z.r * pulse);
    z.fill.position.set(z.x, y - 0.005, z.z); z.fill.scale.setScalar(Math.max(0.01, z.r * (z.art === 'ruf' ? 0.6 : k)));
    (z.ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.4 * k;
  }

  event(ev: Ev) {
    const fx = this.host.fx;
    if (ev.e === 'sprung') {
      if (ev.phase === 'ansage') this.add('sprung', ev.id, ev.tx, ev.tz, ev.r, GEGNER_KI.springer.ansage + GEGNER_KI.springer.flug);
      else if (ev.phase === 'landung') {
        this.weg('sprung', ev.id);
        const y = groundHeight(ev.x, ev.z);
        fx.burst(ev.x, y + 0.1, ev.z, { n: 10, kind: K.dust, add: false, colour: '#b48ab8', colour2: '#e8d0c0', speed: 2.6, up: 0.5, size: 0.28, grow: 0.8, life: 0.5, alpha: 0.6 });
        fx.burst(ev.x, y + 0.05, ev.z, { n: 1, kind: K.ring, colour: FARBE.sprung, speed: 0, size: ev.r, grow: ev.r * 0.6, life: 0.3, alpha: 0.7 });
      }
    } else if (ev.e === 'beschwoeren') {
      if (ev.phase === 'ansage') this.add('ruf', ev.id, ev.x, ev.z, 1.2, ev.dur);
      else {
        this.weg('ruf', ev.id);
        fx.burst(ev.x, groundHeight(ev.x, ev.z) + 0.6, ev.z, { n: 12, kind: K.spark, colour: FARBE.ruf, colour2: '#ffffff', speed: 2.4, up: 1.4, size: 0.07, life: 0.5, drag: 2 });
      }
    } else if (ev.e === 'ausholen' && ev.art === 'stampf') this.add('stampf', ev.id, ev.x, ev.z, ev.r, ev.dur);
    else if (ev.e === 'ausholen' && ev.art === 'wurf') this.add('wurf', ev.id, ev.x, ev.z, 0.9, ev.dur);
    else if ((ev.e === 'kill' || ev.e === 'vanish') && this.list.some((z) => z.id === ev.id && z.art !== 'sprung')) { this.weg('ruf', ev.id); this.weg('stampf', ev.id); this.weg('wurf', ev.id); }
  }
  private weg(art: Art, id: number) {
    this.list = this.list.filter((z) => { if (z.art !== art || z.id !== id) return true; this.drop(z); return false; });
  }

  /** jedes Bild (`world` = vergangene Kampfzeit) */
  frame(world: number) {
    this.list = this.list.filter((z) => {
      z.t += world;
      // eine Marke bleibt höchstens etwas länger als angesagt (der Springer starb in der Luft o. Ä.)
      if (z.t > z.life + 0.25) { this.drop(z); return false; }
      this.place(z);
      return true;
    });
  }

  /** ein Gegner in seinem Satz fliegt im Bogen (nach der Figur und dem Kampfgefühl gesetzt; die Figur setzt ihre Lage jedes Bild neu) */
  gegner(v: Beetle, e: Enemy) {
    const L = e.ki?.sprung;
    if (!L || L.phase !== 'flug') return;
    const s = clamp(L.t / GEGNER_KI.springer.flug);
    v.group.position.y += Math.sin(Math.PI * s) * HOP;
  }

  reset() { for (const z of this.list) this.drop(z); this.list = []; }
}
