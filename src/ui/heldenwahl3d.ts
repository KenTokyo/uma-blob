/** Die 3D-Vorschau der Heldenwahl (src/ui/heldenwahl.ts): die drei Blobs UMA, PIP und BORK drehen sich klein auf ihren Karten.
 *
 * EIN WebGL-Kontext für alle drei (Handy!): ein Renderer auf einer Zeichenfläche, die nie in die Seite kommt. Je Bild wird jeder Blob für sich
 * gezeichnet und sofort per `drawImage` in die kleine 2D-Zeichenfläche seiner Karte kopiert. So folgt die Vorschau jedem Wischen und Scrollen der
 * Karten ohne Rechnerei mit Bildschirmlagen, und beim Schließen bleibt das letzte Bild auf den Karten stehen, während der Kontext schon zurückgegeben ist.
 * Kosten: drei Zeichnungen von höchstens 240 × 240 Pixeln (Handy: ~150 × 150), höchstens 30 Bilder pro Sekunde, nur solange das Blatt offen ist;
 * nicht mehr als 1,5 Pixel je CSS-Pixel. Beim Schließen: Blobs freigeben, `dispose` + `forceContextLoss`.
 * Kein WebGL, ein Fehler oder ein verlorener Kontext: `onFail` – das Blatt zeigt dann seine CSS-Blobs, alles andere geht weiter.
 * Die Lobby-Seite „Blobs“ (src/ui/seiten/blobs.ts) nutzt dasselbe mit `solo`: ein großer Blob, nur der gezeigte wird gezeichnet (bis 420 × 420 Pixel).
 * Alles, was den Browser braucht, steckt hinter `PreviewEnv`, damit tools/heldenwahl-check.mts den ganzen Ablauf in Node prüfen kann. */
import * as THREE from 'three';
import { frameBlob } from './blobkamera.ts';
import { BlobView } from '../creatures/blob.ts';
import { factoryBlob } from '../game/blobprofile.ts';
import type { HeroId } from '../game/helden.ts';
import type { Fighter } from '../game/sim.ts';
import { SHARED } from '../gfx/shared.ts';

/** das bisschen eines Blobs, das die Vorschau braucht (BlobView) */
export interface PreviewBlob {
  readonly group: THREE.Object3D;
  readonly body?: THREE.Object3D;
  /** actual drawn bounds (deformed skin + parts); optional for test mocks */
  visualBox?(out?: THREE.Box3): THREE.Box3;
  update(dt: number, fighter: Fighter, flying: boolean, look: { x: number; z: number } | null, baseY: number | null): void;
  pop(scaleFrom: number): void;
  bounce(v: number): void;
  poke(x: number, y: number, z: number, amount: number): void;
  surge(): void;
  dispose(): void;
}
/** das bisschen eines Renderers, das die Vorschau braucht (THREE.WebGLRenderer) */
export interface PreviewGl {
  readonly domElement: HTMLCanvasElement;
  setPixelRatio(r: number): void;
  setSize(w: number, h: number, updateStyle?: boolean): void;
  setClearColor(c: THREE.ColorRepresentation, alpha?: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
  forceContextLoss(): void;
}
export interface PreviewEnv {
  /** ein Renderer; wirft, wenn es kein WebGL gibt */
  gl(): PreviewGl;
  /** der Blob des Helden */
  blob(id: HeroId): PreviewBlob;
  /** kopiert das eben gezeichnete Bild in die Zeichenfläche der Karte; false, wenn sie keinen 2D-Kontext hat */
  copy(from: HTMLCanvasElement, to: HTMLCanvasElement, size: number): boolean;
}

const realEnv: PreviewEnv = {
  gl() {
    const canvas = document.createElement('canvas');
    if (typeof canvas.getContext !== 'function') throw new Error('keine Zeichenfläche');
    return new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  },
  // the hero's look comes with the hero (blob.ts); the profile is the factory's, so the GM's editor does not change the choice
  blob: (id) => new BlobView(factoryBlob(), id),
  copy(from, to, size) {
    if (to.width !== size) to.width = size;
    if (to.height !== size) to.height = size;
    const c = to.getContext('2d');
    if (!c) return false;
    c.clearRect(0, 0, size, size);
    c.drawImage(from, 0, 0, size, size);
    return true;
  },
};
let env: PreviewEnv = realEnv;
/** ein Test setzt hier seinen Ersatz ein (null: wieder der Browser) */
export function usePreviewEnv(e: PreviewEnv | null) { env = e ?? realEnv; }

/** nie schärfer als 1,5 Pixel je CSS-Pixel, nie größer als 240 Pixel im Quadrat */
export const MAX_SCALE = 1.5;
export const MAX_SIDE = 240;
/** so oft je Sekunde wird gezeichnet */
const FPS = 30;
/** bei wenig Bewegung: so lange nach dem Öffnen oder einer Wahl wird noch gezeichnet, dann steht das Bild */
const CALM_SECONDS = 0.6;

/** die Kantenlänge des Bildes für eine Vorschau von `css` CSS-Pixeln (höchstens `max`) */
export const previewSide = (css: number, dpr: number, max = MAX_SIDE) => Math.round(Math.max(48, Math.min(max, (css > 0 ? css : 96) * Math.min(MAX_SCALE, dpr > 0 ? dpr : 1))));

export interface Previews {
  /** der gewählte Blob hüpft (bei wenig Bewegung: nur ein neues Bild) */
  select(id: HeroId): void;
  /** neue Größe der Vorschau (CSS-Pixel) */
  resize(css: number): void;
  /** alles freigeben: Blobs, Renderer, Kontext; die Karten behalten ihr letztes Bild */
  stop(): void;
  /** wie viele Bilder gezeichnet wurden (für die Prüfung) */
  readonly frames: number;
}
export interface PreviewOpts {
  /** die Karten und ihre Zeichenflächen */
  cards: { id: HeroId; canvas: HTMLCanvasElement }[];
  /** Größe der Vorschau in CSS-Pixeln */
  css: number;
  /** wenig Bewegung gewünscht: keine Drehung, kein Hüpfen */
  calm: boolean;
  /** der Blob, der gewählt ist */
  picked: HeroId;
  /** nur der gewählte Blob bewegt sich und wird gezeichnet (EINE große Vorschau, die immer einen Blob zeigt: die Lobby-Seite „Blobs“).
   * Ohne: alle Blobs je Bild, wie auf den Karten der Heldenwahl. */
  solo?: boolean;
  /** größte Kantenlänge des Bildes in Pixeln (Standard MAX_SIDE; eine einzelne große Vorschau darf mehr) */
  maxSide?: number;
  /** das erste Bild ist da (die CSS-Blobs können gehen) */
  onReady(): void;
  /** kein WebGL mehr (Fehler, Kontext verloren): die CSS-Blobs kommen zurück */
  onFail(): void;
}

/** Startet die Vorschau. null, wenn es kein WebGL gibt (dann bleibt nichts zurück). */
export function startPreviews(o: PreviewOpts): Previews | null {
  let gl: PreviewGl;
  try { gl = env.gl(); } catch (e) { console.warn('heldenwahl: kein WebGL, die Karten zeigen CSS-Blobs', e); return null; }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  // a soft shadow under each blob
  const groundGeo = new THREE.CircleGeometry(1.45, 32);
  const groundMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy / 1.45; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main() { float r = length(vUv); gl_FragColor = vec4(0.08, 0.0, 0.14, smoothstep(1.0, 0.2, r) * 0.55); }',
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.01;
  scene.add(ground);

  const fake = { id: 1, main: true, x: 0, z: 0, yaw: 0, r: 0.72, hp: 1, max: 1, alive: true, body: null, overlays: [] } as unknown as Fighter;
  interface PreviewItem { id: HeroId; canvas: HTMLCanvasElement; blob: PreviewBlob; dist: number }
  const items: PreviewItem[] = [];
  const viewDir = new THREE.Vector3(0, 0.16, 1);
  const box = new THREE.Box3();
  let running = true, failed = false, ready = false, raf = 0, last = 0, acc = 0, t = 0, frames = 0, side = 0, still = 0;
  let picked = o.picked;

  const free = () => {
    for (const it of items) { scene.remove(it.blob.group); try { it.blob.dispose(); } catch { /* schon frei */ } }
    items.length = 0;
    groundGeo.dispose(); groundMat.dispose();
    try { gl.dispose(); gl.forceContextLoss(); } catch { /* der Kontext ist schon weg */ }
  };
  const fail = (why: unknown) => {
    if (failed || !running) return;
    failed = true;
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    console.warn('heldenwahl: die 3D-Vorschau gibt auf, die Karten zeigen CSS-Blobs', why);
    free();
    o.onFail();
  };

  try {
    gl.setClearColor(0x000000, 0);
    for (const c of o.cards) {
      const blob = env.blob(c.id);
      blob.group.rotation.y = -0.5;
      blob.pop(0.6);
      scene.add(blob.group);
      items.push({ id: c.id, canvas: c.canvas, blob, dist: 0 });
    }
  } catch (e) {
    console.warn('heldenwahl: die Blobs ließen sich nicht bauen', e);
    free();
    return null;
  }
  gl.domElement.addEventListener?.('webglcontextlost', (ev: Event) => { ev.preventDefault(); fail('Kontext verloren'); });

  const size = (css: number) => {
    const s = previewSide(css, typeof window === 'object' ? window.devicePixelRatio : 1, o.maxSide ?? MAX_SIDE);
    if (s === side) return;
    side = s;
    gl.setPixelRatio(1);
    gl.setSize(s, s, false);
  };
  size(o.css);

  /** every blob moves on, then each is drawn alone and copied onto its card (solo: only the chosen one) */
  const draw = (dt: number) => {
    const keep = SHARED.uTime.value;
    SHARED.uTime.value = t;
    try {
      const shown = o.solo ? items.filter((x) => x.id === picked) : items;
      for (const it of shown) {
        it.blob.update(dt, fake, false, null, 0);
        if (!o.calm) it.blob.group.rotation.y += dt * (it.id === picked ? 0.9 : 0.45);
      }
      for (const it of shown) {
        for (const other of items) other.blob.group.visible = other === it;
        // Beim Aufpoppen wächst der Blob noch. Beim Drehen den größten nötigen Abstand beibehalten.
        if (it.blob.visualBox) it.blob.visualBox(box); else box.setFromObject(it.blob.group);
        it.dist = frameBlob(camera, box, viewDir, it.dist);
        gl.render(scene, camera);
        if (!env.copy(gl.domElement, it.canvas, side)) throw new Error('keine 2D-Zeichenfläche');
      }
      frames++;
    } finally { SHARED.uTime.value = keep; }
    if (!ready) { ready = true; o.onReady(); }
  };
  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / FPS;
    last = now;
    acc += dt;
    if (acc >= 1 / FPS - 0.004) {
      t += acc;
      try { draw(acc); } catch (e) { fail(e); return; }
      if (o.calm) still -= acc;
      acc = 0;
    }
    // calm: after a short while the picture stands and nothing runs any more
    if (o.calm && still <= 0) return;
    raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (!running) return;
    if (o.calm) still = CALM_SECONDS;
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  };
  try { draw(1 / FPS); } catch (e) { fail(e); return null; }
  wake();

  return {
    get frames() { return frames; },
    select(id) {
      picked = id;
      const it = items.find((x) => x.id === id);
      if (it && !o.calm) {
        const a = Math.random() * Math.PI * 2;
        it.blob.poke(Math.sin(a), 0.4, Math.cos(a), 0.3);
        it.blob.bounce(4);
        it.blob.surge();
      }
      wake();
    },
    resize(css) { if (running) { size(css); wake(); } },
    stop() {
      if (!running) return;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      free();
    },
  };
}
