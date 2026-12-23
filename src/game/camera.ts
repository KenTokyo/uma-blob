/** A steep, narrow lens that keeps the same slice of ground on every screen, follows with weight and shakes on impact. */
import * as THREE from 'three';
import { clamp, damp, noise2 } from '../core/math.ts';
import { HALF_X, HALF_Z } from './layout.ts';

const PITCH = (53 * Math.PI) / 180;

export class Rig {
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
  readonly target = new THREE.Vector3(0, 0, 5);
  private goal = new THREE.Vector3();
  zoom = 1;
  private zoomNow = 1;
  private trauma = 0;
  private t = 0;
  private base = 40;
  /** how much ground is visible at the focus */
  viewW = 11;
  viewH = 18;
  private w = 1;
  private h = 1;

  resize(w: number, h: number) {
    this.w = w; this.h = h;
    const cam = this.camera;
    cam.aspect = w / h;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    this.base = Math.max(13.2 / (2 * tan * cam.aspect), (19.5 * Math.sin(PITCH)) / (2 * tan));
    this.viewW = 2 * this.base * tan * cam.aspect;
    this.viewH = (2 * this.base * tan) / Math.sin(PITCH);
    cam.updateProjectionMatrix();
  }

  shake(k: number) { this.trauma = Math.min(1, this.trauma + k); }

  look(x: number, z: number, snap = false) {
    const limX = Math.max(0, HALF_X + 2.4 - (this.viewW * this.zoom) / 2);
    const limN = HALF_Z + 3 - this.viewH * 0.46 * this.zoom, limS = HALF_Z + 5 - this.viewH * 0.46 * this.zoom;
    this.goal.set(clamp(x, -limX, limX), 0.3, clamp(z, -Math.max(0, limN), Math.max(0, limS)));
    if (snap) { this.target.copy(this.goal); this.zoomNow = this.zoom; }
  }

  update(dt: number, rate = 3.4) {
    this.t += dt;
    this.target.x = damp(this.target.x, this.goal.x, rate, dt);
    this.target.y = damp(this.target.y, this.goal.y, rate, dt);
    this.target.z = damp(this.target.z, this.goal.z, rate, dt);
    this.zoomNow = damp(this.zoomNow, this.zoom, 3.2, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const d = this.base * this.zoomNow;
    const s = this.trauma * this.trauma * 0.55;
    const sx = (noise2(this.t * 27, 1.3) - 0.5) * 2 * s, sy = (noise2(this.t * 31, 8.1) - 0.5) * 2 * s;
    this.camera.position.set(this.target.x + sx, this.target.y + Math.sin(PITCH) * d + sy, this.target.z + Math.cos(PITCH) * d);
    this.camera.lookAt(this.target.x + sx, this.target.y + sy, this.target.z);
    this.camera.updateMatrixWorld();
  }

  private v = new THREE.Vector3();
  project(x: number, y: number, z: number): [number, number] {
    this.v.set(x, y, z).project(this.camera);
    return [(this.v.x * 0.5 + 0.5) * this.w, (0.5 - this.v.y * 0.5) * this.h];
  }
}
