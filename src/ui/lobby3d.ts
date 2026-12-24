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
import { globusEinstellungen } from '../game/stationen.ts';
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
  // Gespräch 11 (Fassung 62/64): interaktiver Globus – Vollbild-Nahansicht (135 % der kürzeren Bildschirmseite, 1,2 s Kamerafahrt),
  // Stationen auf der Kugel, Reiseroute, Trägheit; Einstellungen aus dem GM (Zoom, Tempo, Markergröße, Route)
  let globeOn = el.dataset.view === 'planet';
  let leaving = false;
  let justOpened = false;
  let orbitDeg = 0;
  let pendingPitch = false;
  let zoom = globeOn ? 1 : 0;
  let zoomTo = zoom;
  let farDiam = 0;
  let routeSvg: SVGSVGElement | null = null;
  let routePath: SVGPathElement | null = null;
  const gout = { x: 0, y: 0, front: false, depth: 0 };
  const easeInOut = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
  const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
  const draw = () => {
    if (globeOn) syncGlobe();
    if (shown && !host.destroyed) renderer.render(stage.scene, stage.camera);
  };
  const clearRoute = () => { routeSvg?.remove(); routeSvg = null; routePath = null; };
  /** die Stationen als DOM-Punkte dorthin projizieren, wo sie auf der 3D-Kugel stehen; Rückseite/Horizont ausblenden, Überlappungen verhindern, Route zeichnen */
  const syncGlobe = () => {
    if (!globeOn || el.dataset.view !== 'planet') return;
    const orbit = el.querySelector<HTMLElement>('.lob-orbit');
    if (!orbit) { clearRoute(); return; }
    const raw = Array.from(orbit.querySelectorAll<HTMLElement>('.lob-orbit-ring [data-lob="station"]'));
    if (!raw.length) return;
    const set = globusEinstellungen();
    const W = stage.view.w, H = stage.view.h;
    const mk = Math.max(24, 0.045 * Math.min(W, H)) * set.marker;
    el.style.setProperty('--mk', mk.toFixed(2) + 'px');
    raw.sort((a, b) => Number(a.dataset.nr) - Number(b.dataset.nr));
    const pts: { lon: number; lat: number }[] = [];
    const live: { b: HTMLElement; x: number; y: number; prio: number; i: number }[] = [];
    for (const b of raw) {
      const lon = Number(b.dataset.lon ?? 0), lat = Number(b.dataset.lat ?? 0);
      pts.push({ lon, lat });
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      stage.projectSurface(lon, lat, gout);
      const onScreen = gout.x > -mk && gout.x < W + mk && gout.y > -mk && gout.y < H + mk;
      const front = gout.front && onScreen;
      // weiches Ausblenden am Horizont (Normale · Kamerarichtung)
      const a = front ? clamp01((gout.depth - 0.05) / 0.24) : 0;
      const fade = a * a * (3 - 2 * a);
      b.classList.toggle('back', !front);
      b.style.setProperty('--gx', gout.x.toFixed(1) + 'px');
      b.style.setProperty('--gy', gout.y.toFixed(1) + 'px');
      b.style.setProperty('--go', fade.toFixed(3));
      b.style.setProperty('--gs', (0.88 + 0.12 * clamp01((gout.depth - 0.1) / 0.9)).toFixed(3));
      const zustand = b.dataset.zustand ?? '';
      const prio = (b.classList.contains('sel') ? 40 : 0) + (zustand === 'verfuegbar' ? 20 : zustand === 'abgeschlossen' ? 10 : 0);
      if (front) live.push({ b, x: gout.x, y: gout.y, prio, i: live.length });
    }
    // Überlappungen vermeiden: höchstpriorisierte Station (gewählte zuerst) bleibt, kollidierende Marker werden ausgeblendet
    live.sort((a, b) => b.prio - a.prio || a.i - b.i);
    const chosen: { x: number; y: number }[] = [];
    const hidden = new Set<HTMLElement>();
    for (const v of live) {
      let collides = false;
      for (const c of chosen) if (Math.hypot(v.x - c.x, v.y - c.y) < mk * 0.94) { collides = true; break; }
      if (collides) hidden.add(v.b); else chosen.push({ x: v.x, y: v.y });
    }
    for (const b of raw) {
      const h = hidden.has(b) || b.classList.contains('back');
      b.classList.toggle('verdeckt', hidden.has(b));
      b.tabIndex = h ? -1 : 0;
    }
    if (typeof document !== 'undefined' && document.createElementNS) {
      if (!set.route) { if (routePath) routePath.setAttribute('d', 'M0 0'); }
      else {
        if (!routeSvg || routeSvg.parentNode !== orbit) {
          routeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          routeSvg.setAttribute('class', 'lob-globe-route'); routeSvg.setAttribute('aria-hidden', 'true');
          routePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          routeSvg.appendChild(routePath); orbit.appendChild(routeSvg);
        }
        if (routePath) {
          const dir = (lon: number, lat: number): [number, number, number] => { const lo = lon * Math.PI / 180, la = lat * Math.PI / 180, cl = Math.cos(la); return [cl * Math.sin(lo), Math.sin(la), cl * Math.cos(lo)]; };
          let d = '', pen = false;
          const STEPS = 14;
          for (let i = 0; i < pts.length - 1; i++) {
            const a = dir(pts[i].lon, pts[i].lat), c = dir(pts[i + 1].lon, pts[i + 1].lat);
            for (let j = 0; j <= STEPS; j++) {
              const t = j / STEPS;
              let x = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t, z = a[2] + (c[2] - a[2]) * t;
              const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
              stage.projectLocal(x, y, z, gout);
              const ok = gout.front && gout.depth > 0.08 && gout.x > -8 && gout.x < W + 8 && gout.y > -8 && gout.y < H + 8;
              if (ok) { d += `${pen ? 'L' : 'M'}${gout.x.toFixed(1)} ${gout.y.toFixed(1)}`; pen = true; }
              else pen = false;
            }
          }
          routePath.setAttribute('d', d || 'M0 0');
        }
      }
    }
  };
  const globeTargetDiam = (w: number, h: number) => 1.35 * Math.min(w, h) * globusEinstellungen().zoom;
  /** beim Verlassen der Nahansicht: Klasse erst wegnehmen, wenn die Rückfahrt vorbei ist */
  const finishLeave = () => {
    if (!leaving) return;
    leaving = false; globeOn = false; zoom = 0; zoomTo = 0;
    el.classList.remove('globe', 'leaving');
    (el.closest('.overlay') as HTMLElement | null)?.classList.remove('planet-view');
    stage.setGlobe(false); stage.setGlobeBlend(0);
    clearRoute();
    layout();
  };

  /** die Bühne: Weitansicht zwischen den Pfeilen; in der Nahansicht Vollbild mit Planetendurchmesser 135 % der kürzeren Bildschirmseite */
  const layout = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!(w >= 40 && h >= 40)) return;
    const inGlobe = globeOn || leaving;
    let scale: number;
    if (inGlobe) {
      // Vollbild-Canvas: scharf genug für den großen Planeten (bis 1,5 Pixel je CSS-Pixel, gedeckelt auf ~3,2 Mio. Pixel)
      const dpr = window.devicePixelRatio || 1;
      scale = Math.max(0.6, Math.min(dpr, 1.5, Math.sqrt(3_200_000 / Math.max(1, w * h))));
      const s0 = host.size;
      if (s0.w !== w || s0.h !== h || s0.scale !== scale) {
        host.size = { w, h, scale };
        renderer.setPixelRatio(scale);
        renderer.setSize(w, h, false);
      }
      stage.setView({ w, h, x0: 0, x1: w, y0: 0, y1: h });
      const e = easeInOut(zoom);
      const to = globeTargetDiam(w, h);
      const diam = farDiam + (to - farDiam) * e;
      stage.setGlobeDiameter(Math.max(2, diam));
      stage.setGlobeBlend(globeOn ? e : e);
      draw();
      return;
    }
    let x0 = w * 0.1, x1 = w * 0.9, y0 = 6, y1 = h - 6;
    const arrows = Array.from(el.querySelectorAll<HTMLElement>('.lob-arrow'));
    if (arrows.length >= 2) {
      const a = arrows[0], b = arrows[arrows.length - 1];
      const l = a.offsetLeft + a.offsetWidth * 0.62, r = b.offsetLeft + b.offsetWidth * 0.38;
      if (r - l > w * 0.3) { x0 = l; x1 = r; }
    }
    const dots = el.querySelector<HTMLElement>('.lob-dots');
    if (dots && dots.offsetTop > h * 0.5) y1 = dots.offsetTop + dots.offsetHeight * 0.45;
    scale = pictureScale(w, h, window.devicePixelRatio);
    const s = host.size;
    if (s.w !== w || s.h !== h || s.scale !== scale) {
      host.size = { w, h, scale };
      renderer.setPixelRatio(scale);
      renderer.setSize(w, h, false);
    }
    stage.setView({ w, h, x0, x1, y0, y1 });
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
    if (zoom !== zoomTo) {
      const step = dt / 1.2; // Kamerafahrt: 1,2 s ease-in-out
      zoom = zoomTo > zoom ? Math.min(zoomTo, zoom + step) : Math.max(zoomTo, zoom - step);
      layout();
      if (leaving && zoom <= 0) finishLeave();
    }
    stage.update(dt);
    acc += dt;
    if (stage.moving || zoom !== zoomTo || acc >= 1 / IDLE_FPS - 0.004) { acc = 0; draw(); }
    raf = requestAnimationFrame(frame);
  };
  const start = () => { if (running && shown && !raf) { last = 0; raf = requestAnimationFrame(frame); } };

  // ---- the finger: turns the planet a little, pulls the carousel, far enough it chooses the next planet; a tap makes it hop
  interface Down { id: number; x: number; y: number; lx: number; ly: number; px: number; py: number; lt: number; pt: number; vx: number; moved: boolean }
  let down: Down | null = null;
  const stamp = (e: Event) => e.timeStamp || (typeof performance === 'object' ? performance.now() : 0);
  const onDown = (e: PointerEvent) => {
    if (!shown || leaving || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t0 = stamp(e);
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, px: e.clientX, py: e.clientY, lt: t0, pt: t0, vx: 0, moved: false };
    if (globeOn) stage.globeGrab();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a stand-in pointer has nothing to capture */ }
  };
  const onMove = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 6) return;
    if (!down.moved) canvas.classList.add('drag');
    down.moved = true;
    const { w, h } = host.size;
    const t = stamp(e);
    if (globeOn) {
      // Fassung 64: auf der Kugel frei horizontal/vertikal drehen mit leichtem Schwung (GM-Drehtempo)
      const dtG = Math.max(0.006, Math.min(0.08, (t - down.pt) / 1000)), spd = globusEinstellungen().rotation;
      stage.globeDrag(((e.clientX - down.px) / Math.max(1, w)) * spd, ((e.clientY - down.py) / Math.max(1, h)) * spd, dtG);
      down.px = e.clientX; down.py = e.clientY; down.pt = t;
    } else stage.dragBy(dx / Math.max(1, w), dy / Math.max(1, h));
    const span = (t - down.lt) / 1000;
    if (span > 0) { down.vx = down.vx * 0.6 + 0.4 * ((e.clientX - down.lx) / Math.max(1, w) / span); down.lx = e.clientX; down.lt = t; }
    start();
  };
  const onUp = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const d = down;
    down = null;
    canvas.classList.remove('drag');
    if (globeOn) {
      stage.globeRelease();
      if (!d.moved) stage.poke();
      start(); return;
    }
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
    if (globeOn) stage.globeRelease(); else stage.endDrag(0);
    start();
  };
  canvas.addEventListener('pointerdown', onDown as EventListener);
  canvas.addEventListener('pointermove', onMove as EventListener);
  canvas.addEventListener('pointerup', onUp as EventListener);
  canvas.addEventListener('pointercancel', onCancel as EventListener);

  // ---- the arrows and the dots tell us the planet; the stage flies it in
  view.onPlanet((_p, i) => { stage.select(i); start(); });
  view.onTurn?.((degrees) => {
    if (globeOn) {
      // Nahansicht: Winkel relativ zur aktuellen Ausrichtung merken; onPitch startet die gemeinsame 0,7-s-Drehung
      orbitDeg += degrees;
    } else stage.turnBy(degrees * Math.PI / 180);
    start();
  });
  view.onPitch?.((latDeg) => {
    if (!globeOn) return;
    if (justOpened) { stage.setGlobePitch(latDeg * Math.PI / 180, false); justOpened = false; }
    else { stage.globeTurnTo(orbitDeg * Math.PI / 180, latDeg * Math.PI / 180, 0.7); }
    start();
  });
  view.onView?.((on) => {
    if (on) {
      // Kamerafahrt in die Nahansicht: Planet wächst von seiner Weitgröße auf 135 % der kürzeren Bildschirmseite (1,2 s, ease-in-out)
      farDiam = stage.globeDiameter || Math.min(host.size.w || 400, host.size.h || 300) * 0.5;
      globeOn = true; leaving = false; zoom = 0; zoomTo = 1; justOpened = true;
      orbitDeg = Number.parseFloat(el.style.getPropertyValue('--orbit-turn')) || 0;
      el.classList.add('globe'); el.classList.remove('leaving');
      (el.closest('.overlay') as HTMLElement | null)?.classList.add('planet-view');
      stage.setGlobe(true, orbitDeg * Math.PI / 180, 0);
      stage.setGlobeBlend(0); stage.setGlobeDiameter(farDiam);
      clearRoute();
      layout(); start();
    } else if (globeOn) {
      // Rückfahrt: Planet schrumpft in 1,2 s zurück; erst danach wird die Weitansicht wieder inline gesetzt
      globeOn = false; leaving = true; zoom = Math.max(zoom, 0.001); zoomTo = 0;
      el.classList.add('leaving');
      start();
    }
  });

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
