/** The huge plated caterpillar looming at the edge: it breathes, watches the blob and blinks when something booms.
 * Gespräch 8, Schritt 2: `relayout()` puts it onto the live CATERPILLAR place (its body does not depend on the place, so the meshes stay and only
 * move onto the new ground) and hides it when the level has none (`HAS_CATERPILLAR`); then rear / boom / update do nothing and never throw. */
import * as THREE from 'three';
import { clamp, damp, dampAngle, rng, TAU } from '../core/math.ts';
import { at, along, ball, Builder, cap, cone, mixCol, tube } from '../gfx/builder.ts';
import { litMaterial, outlineMaterial } from '../gfx/materials.ts';
import { CATERPILLAR, groundHeight, HAS_CATERPILLAR } from '../game/layout.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Caterpillar {
  readonly group = new THREE.Group();
  readonly casters: THREE.Mesh[] = [];
  private segments: THREE.Group[] = [];
  private head = new THREE.Group();
  private lids: THREE.Mesh[] = [];
  private feelers: THREE.Mesh[] = [];
  private t = 0;
  private blink = 0;
  private startle = 0;
  private rest: THREE.Vector3[] = [];

  constructor() {
    const lit = litMaterial();
    const line = outlineMaterial(0.07, '#2a0d33');
    const q = rng(5);
    const mesh = (b: Builder, parent: THREE.Group, outline = true) => {
      const g = b.build();
      const m = new THREE.Mesh(g, lit);
      m.layers.enable(2);
      parent.add(m);
      if (outline) parent.add(new THREE.Mesh(g, line));
      this.casters.push(m);
      return m;
    };
    const N = 7;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      const s = 1.75 * (1 - Math.abs(k - 0.3) * 0.62);
      const seg = new THREE.Group();
      const body = new Builder(), plate = new Builder();
      body.add(ball(30, 20), at(0, s * 0.58, 0, 0, 0, 0, s * 0.78, s * 0.7, s), (p) => mixCol('#6c2f72', '#c46a9c', p.y * 0.55 + 0.3), 0.45);
      // soft belly rolls and stubby feet
      body.add(ball(24, 12), at(0, s * 0.3, 0, 0, 0, 0, s * 0.7, s * 0.34, s * 1.05), (p) => mixCol('#b05a86', '#f0a8a8', -p.y * 0.4 + 0.4), 0.4);
      for (const side of [-1, 1]) for (const f of [-0.34, 0.34]) {
        const x = f * s, z = side * s * 0.92;
        body.add(tube([v(x, s * 0.45, z * 0.84), v(x, s * 0.3, z * 1.1), v(x, 0.04, z * 1.16)], (t) => s * (0.17 - t * 0.07), 10, 8), at(0, 0, 0), (p) => mixCol('#e9a05a', '#7a3576', p.y / (s * 0.4)), 0.4);
        body.add(ball(10, 8), at(x, 0.08, z * 1.18, 0, 0, 0, s * 0.12, s * 0.09, s * 0.12), '#ffc35a', 0.6, 0.15);
      }
      // overlapping armour with a bright lip
      plate.add(cap(1.28, 30, 10), at(0, s * 0.72, 0, 0, 0, 0.16, s * 0.86, s * 0.78, s * 1.05), (p) => mixCol(p.y < 0.4 ? '#f08fb4' : '#4a1c5e', '#9a3f86', clamp(p.x * 0.7 + 0.5)), 0.75);
      plate.add(cap(0.7, 22, 6), at(s * 0.02, s * 0.77, 0, 0, 0, 0.14, s * 0.84, s * 0.8, s * 0.98), (p) => mixCol('#7b2c7c', '#b8559c', p.y * 2 - 1.2), 0.85);
      for (let j = 0; j < 3; j++) {
        const a = (j - 1) * 0.62;
        const dir = v(0.22, Math.cos(a), Math.sin(a)).normalize();
        const base = v(dir.x * s * 0.8, s * 0.72 + dir.y * s * 0.76, dir.z * s * 0.98);
        const len = s * (j === 1 ? 0.62 : 0.42);
        plate.add(cone, along(base, dir, s * 0.15, len, s * 0.15), (p) => mixCol('#ff8a3c', '#ffeaa0', p.y), 0.8, (p) => p.y * 0.5);
      }
      for (let j = 0; j < 14; j++) {
        const a = (q() - 0.5) * 2.2, x = (q() - 0.5) * 0.8;
        plate.add(ball(7, 5), at(x * s * 0.7, s * 0.72 + Math.cos(a) * Math.cos(x) * s * 0.77, Math.sin(a) * s * 1.03, 0, 0, 0, s * 0.055), j % 4 ? '#ffb0d8' : '#8dfff0', 0.8, j % 4 ? 0.15 : 0.8);
      }
      mesh(body, seg);
      mesh(plate, seg);
      this.segments.push(seg);
      this.group.add(seg);
    }
    this.place();

    const hs = 1.38;
    const face = new Builder();
    face.add(ball(32, 22), at(0, hs * 0.1, 0, 0, 0, 0, hs, hs * 0.9, hs * 0.95), (p) => mixCol('#7a357c', '#e087a4', p.y * 0.5 + 0.2 + Math.max(0, p.z) * 0.3), 0.5);
    face.add(cap(1.0, 28, 8), at(0, hs * 0.22, -0.1, -0.42, 0, 0, hs * 1.05, hs * 0.92, hs), (p) => mixCol('#4a1c5e', '#a2478c', p.z + 0.3), 0.8);
    for (const s of [-1, 1]) {
      face.add(ball(18, 14), at(s * hs * 0.46, hs * 0.32, hs * 0.72, 0, 0, 0, hs * 0.29, hs * 0.31, hs * 0.2), '#fff0c8', 0.9, 0.25);
      face.add(ball(14, 10), at(s * hs * 0.45, hs * 0.3, hs * 0.9, 0, 0, 0, hs * 0.14, hs * 0.19, hs * 0.07), '#2a0b35', 1);
      face.add(ball(8, 6), at(s * hs * 0.4, hs * 0.39, hs * 0.97, 0, 0, 0, hs * 0.045), '#ffffff', 1, 1);
      // mandibles
      face.add(tube([v(s * 0.55, -0.35, 0.95), v(s * 0.75, -0.7, 1.45), v(s * 0.2, -0.85, 1.68)], (t) => 0.2 * (1 - t) + 0.03, 12, 9), at(0, 0, 0), (p) => mixCol('#ffcf6a', '#fff2c8', p.z - 1), 0.8);
      face.add(ball(10, 8), at(s * hs * 0.72, -hs * 0.02, hs * 0.66, 0, 0, 0, hs * 0.14, hs * 0.08, hs * 0.08), '#ff7aa8', 0.4, 0.2);
    }
    mesh(face, this.head);
    for (const s of [-1, 1]) {
      const lid = new Builder();
      lid.add(cap(Math.PI * 0.5, 16, 6), at(0, 0, 0, 0, 0, 0, hs * 0.32, hs * 0.34, hs * 0.26), '#8d3d82', 0.5);
      const m = new THREE.Mesh(lid.build(), lit);
      m.position.set(s * hs * 0.46, hs * 0.32, hs * 0.74);
      this.lids.push(m);
      this.head.add(m);
      const f = new Builder();
      f.add(tube([v(0, 0, 0), v(s * 0.3, 0.75, 0.1), v(s * 0.95, 1.15, 0.5)], (t) => 0.11 - t * 0.06, 14, 8), at(0, 0, 0), (p) => mixCol('#7a357c', '#e9a05a', p.y), 0.5);
      f.add(ball(16, 12), at(s * 0.95, 1.15, 0.5, 0, 0, 0, 0.22), '#ffb83a', 0.9, 0.75);
      const fm = new THREE.Mesh(f.build(), lit);
      fm.position.set(s * 0.4, hs * 0.85, 0.35);
      this.feelers.push(fm);
      this.head.add(fm);
    }
    this.placeHead();
    this.group.add(this.head);
    this.group.visible = HAS_CATERPILLAR;
  }

  /** the segments' resting places on the ground round the live CATERPILLAR */
  private place() {
    this.rest = this.segments.map((seg, i) => {
      const x = -2.7 + i * 1.34, z = Math.sin(i * 0.65 + 0.4) * 0.75 - 0.3;
      const pos = v(CATERPILLAR.x + x, groundHeight(CATERPILLAR.x + x, CATERPILLAR.z + z) - 0.08, CATERPILLAR.z + z);
      seg.position.copy(pos);
      seg.rotation.set(0, -Math.cos(i * 0.65 + 0.4) * 0.42, 0);
      seg.scale.setScalar(1);
      return pos.clone();
    });
  }
  private placeHead() {
    this.head.position.set(this.rest[0].x - 1.35, this.rest[0].y + 1.15, this.rest[0].z + 0.35);
    this.head.rotation.set(0, -0.6, 0);
    this.head.scale.setScalar(1);
  }

  /** put it where the level that plays now has it (same object, hooks stay); hidden when the level has no caterpillar */
  relayout() {
    this.rearT = -1;
    this.startle = 0;
    this.blink = 0;
    this.t = 0;
    this.place();
    this.placeHead();
    this.group.visible = HAS_CATERPILLAR;
  }

  /** seconds into rearing up, below zero while resting */
  private rearT = -1;
  /** told when the front comes crashing down again */
  onSlam: ((x: number, z: number) => void) | null = null;

  rear() { if (!HAS_CATERPILLAR) return; if (this.rearT < 0) this.rearT = 0; this.blink = 0; }

  /** where the head is, for the camera */
  get face() { return { x: this.head.position.x + 1.2, z: this.head.position.z }; }

  boom(strength = 1) { if (!HAS_CATERPILLAR) return; this.startle = Math.max(this.startle, strength); this.blink = 0.28; }

  update(dt: number, lookX: number, lookZ: number) {
    if (!HAS_CATERPILLAR) return;
    this.t += dt;
    this.startle = damp(this.startle, 0, 2.2, dt);
    let lift = 0;
    if (this.rearT >= 0) {
      const before = this.rearT;
      this.rearT += dt;
      const t = this.rearT;
      lift = t < 0.65 ? 1 - (1 - t / 0.65) ** 3 : t < 1.05 ? 1 + Math.sin(t * 38) * 0.03 : Math.max(0, 1 - ((t - 1.05) / 0.13) ** 2);
      if (before < 1.18 && t >= 1.18) { this.startle = 1; this.onSlam?.(this.head.position.x, this.head.position.z); }
      if (t > 1.3) this.rearT = -1;
    }
    this.segments.forEach((s, i) => {
      const up = lift * Math.max(0, 1 - i * 0.34);
      s.rotation.z = -up * 0.38;
      const breath = Math.sin(this.t * 1.35 - i * 0.7);
      s.position.y = this.rest[i].y + breath * 0.07 + Math.sin(this.t * 14 + i) * this.startle * 0.07 + up * 1.35;
      s.scale.set(1 - breath * 0.012, 1 + breath * 0.035, 1 + breath * 0.012);
    });
    const hx = this.head.position.x, hz = this.head.position.z;
    const yaw = clamp(Math.atan2(lookX - hx, lookZ - hz), -1.25, 0.65);
    this.head.rotation.y = dampAngle(this.head.rotation.y, yaw, 1.4, dt);
    this.head.position.y = this.rest[0].y + 1.15 + Math.sin(this.t * 1.35 + 0.8) * 0.12 + this.startle * 0.25 + lift * 2.5;
    this.head.scale.setScalar(1 + lift * 0.14);
    this.head.rotation.x = Math.sin(this.t * 0.7) * 0.05 - this.startle * 0.15 - lift * 0.5;
    this.blink -= dt;
    if (this.blink < -2.5 - Math.sin(this.t) * 1.2) this.blink = 0.2;
    const shut = this.blink > 0 ? Math.sin(clamp(this.blink / 0.2) * Math.PI) : 0;
    for (const l of this.lids) l.rotation.x = -0.75 + shut * 2.1;
    this.feelers.forEach((f, i) => {
      f.rotation.z = Math.sin(this.t * 1.9 + i * TAU * 0.5) * 0.12;
      f.rotation.x = Math.sin(this.t * 2.3 + i * 2) * 0.1 + this.startle * 0.4;
    });
  }
}
