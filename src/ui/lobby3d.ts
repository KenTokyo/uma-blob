/** The real planet of the start lobby: a plug-in that puts one small canvas on the stage (`Lobby.plug`) and draws src/gfx/planets.ts on it.
 *
 * Why a canvas of its own, and not the world's picture: the lobby's glass lies over the world's canvas (a dim layer, the violet screen, the
 * stage's own night), so a planet drawn into the world would sit under three layers of them, and the world must stay visible behind the lobby.
 * The planet therefore needs a place in the page between the stage's backdrop and its arrows. That place is a canvas with a transparent picture,
 * and it costs a graphics context of its own – which is why everything here keeps it small and short-lived:
 *   - the canvas is as big as the stage, drawn at most 1.5 pixels per CSS pixel and never above ~0.5 million pixels (a phone: about 190 000),
 *   - it draws only while the lobby is open: a still planet at 30 pictures a second, a moving one (flight, finger, hop) at the screen's rate; the loop stops
 *     with the lobby, and a hidden page stops it too,
 *   - when the lobby closes the context is parked for a few seconds (a visit to the workshop or the help brings the planet back at once, without
 *     building everything again) and then given back for good (`forceContextLoss`); "Starten" ends the visit the same way,
 *   - the programs are compiled before the first picture (`prepareLobbyPlanets`, called while the game boots, behind the loading screen), so the first
 *     picture does not stutter; the CSS stand-in planet shows until the 3D one draws, and for good when WebGL is missing, a program does not compile or
 *     the context is lost.
 * Touch: a drag on the planet turns it a little and pulls the carousel along; far enough (or a quick flick) it chooses the next planet (`view.go`), a tap makes
 * it hop. The page may still scroll up and down (`touch-action: pan-y`), a mouse can also tilt the planet up and down. */
import * as THREE from 'three';
import { PlanetStage } from '../gfx/planets.ts';
import { PLANETS } from './lobbydata.ts';
import type { LobbyPlugin, LobbyView } from './lobby.ts';

/** the little of a renderer the stage needs (so the whole life of the plug-in can be tested in Node with a stand-in that draws nothing) */
export interface StageRenderer {
  setPixelRatio(ratio: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setClearColor(color: THREE.ColorRepresentation, alpha?: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  compileAsync(scene: THREE.Object3D, camera: THREE.Camera): Promise<unknown>;
  dispose(): void;
  forceContextLoss(): void;
  readonly info: { readonly programs?: ArrayLike<unknown> | null };
}

export interface StageEnv {
  canvas(): HTMLCanvasElement;
  renderer(canvas: HTMLCanvasElement): StageRenderer;
}

const realEnv: StageEnv = {
  canvas: () => document.createElement('canvas'),
  renderer: (canvas) => {
    const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    return r;
  },
};
let env: StageEnv = realEnv;

/** how long a closed lobby keeps the context before giving it back (a short visit to a sheet comes back within it) */
export const PARK_MS = 6000;
/** the picture is never bigger than this many pixels, and never sharper than 1.5 pixels per CSS pixel */
export const MAX_PIXELS = 520_000;
export const MAX_SCALE = 1.5;
/** a quiet planet is drawn this many times a second */
const IDLE_FPS = 30;

interface Host {
  canvas: HTMLCanvasElement;
  renderer: StageRenderer;
  stage: PlanetStage;
  state: 'building' | 'ready' | 'broken';
  ready: Promise<boolean>;
  /** the canvas's size as it was last applied (CSS pixels and pixels per CSS pixel) */
  size: { w: number; h: number; scale: number };
  onLost: (() => void) | null;
  destroyed: boolean;
}

let parked: Host | null = null;
let parkTimer = 0;
/** the host that is on a stage right now (the tools look at its scene) */
let current: Host | null = null;
/** WebGL could not be had at all: the stand-in stays for the rest of the visit */
let unavailable = false;
/** how many canvases are alive right now (the numbers for the report and the tests) */
let alive = 0;

const calmMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** the size and the sharpness of the picture for a stage of w × h CSS pixels */
export function pictureScale(w: number, h: number, dpr: number) {
  return Math.max(0.5, Math.min(dpr || 1, MAX_SCALE, Math.sqrt(MAX_PIXELS / Math.max(1, w * h))));
}

function destroy(host: Host) {
  if (host.destroyed) return;
  host.destroyed = true;
  alive--;
  try { host.stage.dispose(); } catch { /* the stage may already be empty */ }
  try { host.renderer.dispose(); host.renderer.forceContextLoss(); } catch { /* the context may be gone already */ }
  host.canvas.remove();
}

function park(host: Host) {
  if (host.state === 'broken' || host.destroyed) { destroy(host); return; }
  if (parked && parked !== host) destroy(parked);
  parked = host;
  clearTimeout(parkTimer);
  parkTimer = window.setTimeout(() => { if (parked === host) { parked = null; destroy(host); } }, PARK_MS);
}

function create(): Host | null {
  if (unavailable) return null;
  let canvas: HTMLCanvasElement, renderer: StageRenderer;
  try {
    canvas = env.canvas();
    canvas.className = 'lob-gl';
    canvas.setAttribute('aria-hidden', 'true');
    renderer = env.renderer(canvas);
  } catch (e) {
    unavailable = true;
    console.warn('lobby planet: no WebGL, the stand-in planet stays', e);
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  const stage = new PlanetStage(PLANETS);
  stage.calm = calmMotion();
  alive++;
  const host: Host = { canvas, renderer, stage, state: 'building', ready: Promise.resolve(false), size: { w: 0, h: 0, scale: 1 }, onLost: null, destroyed: false };
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    host.state = 'broken';
    host.onLost?.();
  });
  // every program of every planet is built now, side by side without a stop, and looked at once (`warm`); a program that does not link sends the stand-in back
  host.ready = stage.warm(renderer).then(() => {
    const programs = Array.from(renderer.info.programs ?? []) as { diagnostics?: { runnable?: boolean } }[];
    const bad = programs.some((p) => p.diagnostics && p.diagnostics.runnable === false);
    if (bad) console.warn('lobby planet: a shader program did not compile, the stand-in planet stays');
    host.state = bad || host.state === 'broken' ? 'broken' : 'ready';
    return host.state === 'ready';
  }).catch((e) => { console.warn('lobby planet: building the programs failed', e); host.state = 'broken'; return false; });
  return host;
}

/** the context that is still being built for the boot (the lobby may open before it is done and takes it over) */
let pending: Host | null = null;

/** takes the context that is being built or parked, or builds a new one */
function take(): Host | null {
  if (pending && !pending.destroyed) {
    const h = pending;
    pending = null;
    return h;
  }
  if (parked && !parked.destroyed) {
    const h = parked;
    parked = null;
    clearTimeout(parkTimer);
    // a context that was lost while it waited (the phone needed the memory) is not worth taking: build a fresh one
    if (h.state !== 'broken') return h;
    destroy(h);
  }
  return create();
}

/** Builds the planets and compiles every program now, while the game boots (behind the loading screen); the lobby then finds them ready.
 * Resolves with whether the 3D planet will show. */
export async function prepareLobbyPlanets(): Promise<boolean> {
  if (pending && !pending.destroyed) return pending.ready;
  if (parked && !parked.destroyed) return parked.ready;
  const host = create();
  if (!host) return false;
  pending = host;
  const ok = await host.ready;
  // nobody took it meanwhile: it waits parked for the lobby (a broken one is given back at once)
  if (pending === host) { pending = null; park(host); }
  return ok;
}

/** The plug-in. Register it once: `hud.lobby.plug(planetPlug())`. */
export function planetPlug(): LobbyPlugin {
  return (view) => {
    const host = take();
    if (!host) return;
    return attach(host, view);
  };
}

function attach(host: Host, view: LobbyView): () => void {
  const { canvas, renderer, stage } = host;
  current = host;
  const el = view.stage;
  el.insertBefore(canvas, el.firstChild);
  stage.select(view.index, true);

  let running = true;
  let shown = false;
  let raf = 0;
  let last = 0;
  let acc = 0;

  const draw = () => { if (shown && !host.destroyed) renderer.render(stage.scene, stage.camera); };

  /** the stage's size and the free band for the planet: from the middle of the left arrow to the middle of the right one, down to the dots */
  const layout = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!(w >= 40 && h >= 40)) return;
    let x0 = w * 0.1, x1 = w * 0.9, y1 = h - 6;
    const arrows = Array.from(el.querySelectorAll<HTMLElement>('.lob-arrow'));
    if (arrows.length >= 2) {
      const a = arrows[0], b = arrows[arrows.length - 1];
      const l = a.offsetLeft + a.offsetWidth * 0.62, r = b.offsetLeft + b.offsetWidth * 0.38;
      if (r - l > w * 0.3) { x0 = l; x1 = r; }
    }
    const dots = el.querySelector<HTMLElement>('.lob-dots');
    // the dots lie over the canvas, so the planet's glow may reach under them: the band ends a little into the dots' row
    if (dots && dots.offsetTop > h * 0.5) y1 = dots.offsetTop + dots.offsetHeight * 0.45;
    const scale = pictureScale(w, h, window.devicePixelRatio);
    const s = host.size;
    if (s.w !== w || s.h !== h || s.scale !== scale) {
      host.size = { w, h, scale };
      renderer.setPixelRatio(scale);
      renderer.setSize(w, h, false);
    }
    stage.setView({ w, h, x0, x1, y0: 6, y1 });
    // a canvas that was resized is empty: paint it again in the same breath, so no flicker shows
    draw();
  };
  layout();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
  ro?.observe(el);

  // ---- the loop: only while the lobby is open (the page being hidden stops requestAnimationFrame by itself)
  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
    last = now;
    stage.update(dt);
    acc += dt;
    if (stage.moving || acc >= 1 / IDLE_FPS - 0.004) { acc = 0; draw(); }
    raf = requestAnimationFrame(frame);
  };
  const start = () => { if (running && shown && !raf) { last = 0; raf = requestAnimationFrame(frame); } };

  // ---- the finger: turns the planet a little, pulls the carousel, far enough it chooses the next planet; a tap makes it hop
  interface Down { id: number; x: number; y: number; lx: number; lt: number; vx: number; moved: boolean }
  let down: Down | null = null;
  const stamp = (e: Event) => e.timeStamp || (typeof performance === 'object' ? performance.now() : 0);
  const onDown = (e: PointerEvent) => {
    if (!shown || (e.pointerType === 'mouse' && e.button !== 0)) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, lt: stamp(e), vx: 0, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a stand-in pointer has nothing to capture */ }
  };
  const onMove = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 6) return;
    if (!down.moved) canvas.classList.add('drag');
    down.moved = true;
    const { w, h } = host.size;
    stage.dragBy(dx / Math.max(1, w), dy / Math.max(1, h));
    const t = stamp(e), span = (t - down.lt) / 1000;
    if (span > 0) { down.vx = down.vx * 0.6 + 0.4 * ((e.clientX - down.lx) / Math.max(1, w) / span); down.lx = e.clientX; down.lt = t; }
    start();
  };
  const onUp = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const d = down;
    down = null;
    canvas.classList.remove('drag');
    if (!d.moved) { stage.poke(); start(); return; }
    const w = Math.max(1, host.size.w), dx = e.clientX - d.x;
    const quick = Math.abs(d.vx) > 0.9, far = Math.abs(dx) > w * 0.16;
    stage.endDrag(d.vx);
    if ((far || quick) && PLANETS.length > 1) view.go(-Math.sign(quick ? d.vx : dx));
    start();
  };
  const onCancel = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    canvas.classList.remove('drag');
    stage.endDrag(0);
    start();
  };
  canvas.addEventListener('pointerdown', onDown as EventListener);
  canvas.addEventListener('pointermove', onMove as EventListener);
  canvas.addEventListener('pointerup', onUp as EventListener);
  canvas.addEventListener('pointercancel', onCancel as EventListener);

  // ---- the arrows and the dots tell us the planet; the stage flies it in
  view.onPlanet((_p, i) => { stage.select(i); start(); });

  /** the context is gone: the CSS planet takes the stage back (and the dead context is not parked, see `park`) */
  host.onLost = () => {
    if (!running) return;
    shown = false;
    canvas.classList.remove('live');
    view.showPlaceholder();
  };

  const show = () => {
    if (!running || host.destroyed) return;
    shown = true;
    canvas.classList.add('live');
    view.hidePlaceholder();
    layout();
    draw();
    start();
  };
  // still building (the lobby opened before the boot was done): the CSS planet stands in until every program is ready; if one does not run, it stays
  if (host.state === 'ready') show();
  else if (host.state === 'building') void host.ready.then((ok) => { if (running && ok) show(); });

  return () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ro?.disconnect();
    canvas.removeEventListener('pointerdown', onDown as EventListener);
    canvas.removeEventListener('pointermove', onMove as EventListener);
    canvas.removeEventListener('pointerup', onUp as EventListener);
    canvas.removeEventListener('pointercancel', onCancel as EventListener);
    canvas.classList.remove('drag');
    host.onLost = null;
    if (current === host) current = null;
    // the picture stays (it fades away with the lobby); the context is given back in a moment
    park(host);
  };
}

// ---------------------------------------------------------------- for the tools
/** a test puts a stand-in for the browser's canvas and for the renderer here */
export function useStageEnv(e: StageEnv | null) { env = e ?? realEnv; }
/** everything given back, the memory of the visit wiped (tests) */
export function resetPlanets() {
  clearTimeout(parkTimer);
  if (parked) destroy(parked);
  if (pending) destroy(pending);
  parked = null;
  pending = null;
  current = null;
  unavailable = false;
}
/** the planet stage that is on a lobby's stage right now (null when the lobby is closed) */
export const activeStage = () => (current && !current.destroyed ? current.stage : null);
/** what is alive now: contexts built and not yet given back, and whether one waits parked */
export const planetStats = () => ({ alive, parked: !!parked && !parked.destroyed, building: !!pending && !pending.destroyed, unavailable });
