/** Runde 3, Phase 3/3: die Abbildungen des Forschungsarchivs (src/ui/archiv.ts) – aus den echten Modellen, je Eintrag EINMAL gerendert.
 *
 * - Gegnertypen und Elite: die Porträts des Spiels (`Portraits.speciesWith`, src/ui/icons.ts) mit den Änderungen des Typs bzw. dem Elite-Look.
 *   Die rendert das Spiel mit SEINEM Renderer und behält sie (kein zweiter WebGL-Kontext).
 * - Der Endboss (src/creatures/boss.ts `BossView`): einmal hier gerendert, mit dem Renderer des Spiels (`setzeArchivRenderer`, game.ts), und
 *   behalten. Ohne Renderer (Prüfungen in Node, kein WebGL) gibt es kein Bild: das Buch zeichnet dann eine Skizze.
 * Unbekannte Einträge zeigen dasselbe Bild als Silhouette (CSS), also nie mehr als den Umriss. */
import * as THREE from 'three';
import { BossView } from '../creatures/boss.ts';
import { SHARED } from '../gfx/shared.ts';
import { kreatur, type KreaturId } from '../game/archiv.ts';
import type { Portraits } from './icons.ts';

let renderer: THREE.WebGLRenderer | null = null;
/** game.ts gibt seinen Renderer her (einmal beim Start) */
export function setzeArchivRenderer(r: THREE.WebGLRenderer | null) { renderer = r; }

const cache = new Map<KreaturId, string>();
/** die Porträts, zu denen der Speicher gehört (andere Porträts: neu rendern) */
let cacheArt: unknown = undefined;
/** schon gerendert? (dann kostet `archivBild` nichts) */
export const archivBildFertig = (id: KreaturId) => cache.has(id);

/** einmal ein Objekt auf ein durchsichtiges Bild (wie das Studio der Porträts in icons.ts) */
function knipse(r: THREE.WebGLRenderer, object: THREE.Object3D, yaw: number, pitch: number, fit: number): string {
  const SIZE = 256;
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  const scene = new THREE.Scene();
  try {
    scene.add(object);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3();
    object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || !m.layers.test(camera.layers)) return;
      m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox) box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
    });
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const rad = Math.max(s.x, s.y, s.z) * 0.5 * fit;
    const d = (rad / Math.tan((camera.fov * Math.PI) / 360)) * 1.12;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(c);
    camera.lookAt(c);
    const before = r.getRenderTarget();
    r.setRenderTarget(target);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);
    const buf = new Uint8Array(SIZE * SIZE * 4);
    r.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, buf);
    r.setRenderTarget(before);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const img = ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) img.data.set(buf.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4);
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    scene.remove(object);
    target.dispose();
  }
}

function bossBild(): string {
  if (!renderer) return '';
  const keep = SHARED.uTime.value;
  try {
    const v = new BossView({ r: 1.45 });
    const dt = 1 / 30;
    for (let i = 0; i < 40; i++) { SHARED.uTime.value = 3 + i * dt; v.preview(dt, 0, 'laufen'); }
    return knipse(renderer, v.group, 0.6, 0.32, 0.9);
  } catch (e) {
    console.warn('archiv: der Endboss ließ sich nicht abbilden', e);
    return '';
  } finally { SHARED.uTime.value = keep; }
}

/** das Bild eines Eintrags ('' = keins: das Buch zeichnet eine Skizze). Einmal gerendert, danach aus dem Speicher. */
export function archivBild(id: KreaturId, art: Pick<Portraits, 'speciesWith' | 'species'> | null): string {
  if (art !== cacheArt) { cache.clear(); cacheArt = art; }
  const da = cache.get(id);
  if (da !== undefined) return da;
  let url = '';
  try {
    if (id === 'boss') url = bossBild();
    else if (art) {
      const k = kreatur(id);
      url = art.speciesWith(k.sp, k.mods, k.flies, k.variant ? { variant: k.variant } : {}) ?? '';
    }
  } catch (e) { console.warn(`archiv: kein Bild für ${id}`, e); url = ''; }
  // ein Bild ohne Renderer (Node) wird nicht gemerkt: kommt der Renderer, wird es nachgeholt
  if (url || (id === 'boss' ? !!renderer : !!art)) cache.set(id, url);
  return url;
}
