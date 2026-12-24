import { gameStore } from 'spiel-kit/storage.ts';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/lilita-one/400.css';
import './ui/style.css';
import { startUpdates } from './ui/updates.ts';
import { Game } from './game/game.ts';
import { loadAliens } from './game/aliens.ts';
import { ladePois } from './game/pois.ts';
import { loadEncounters } from './game/encounters.ts';
import { loadAlienSets } from './game/alienSets.ts';
import { loadPlanets } from './game/planetprofile.ts';
import { loadBlob } from './game/blobprofile.ts';
import { loadBoss } from './game/boss.ts';
import { loadKarten } from './game/karte.ts';
import { ladeStationen, ladeStationenGm } from './game/stationen.ts';
import { ladeErfahrung } from './game/erfahrung.ts';
import { chatDock, mountChat } from './ui/chat.ts';
import { mountGmTest } from './ui/gmtest.ts';
import { dockGmLiveChat, mountGmLive } from './ui/gmlive.ts';
import { mountBeenden } from './ui/beenden.ts';

const host = document.getElementById('app')!;
const canvas = document.getElementById('world') as HTMLCanvasElement;
const fps = document.getElementById('fps')!;
fps.hidden = gameStore.getItem('ab.fps') === '0';

loadAliens();
loadAlienSets();
loadEncounters();
ladePois();
loadPlanets();
loadBlob();
loadBoss();
loadKarten();
ladeStationen();
ladeStationenGm();
ladeErfahrung();
const game = new Game(canvas, host);
// the GM test bar in a run (Gespräch 6): builds nothing on a player's device, see src/ui/gmtest.ts
mountGmTest(game, host);
// the GM live bar (Gespräch 1, Schritt 6): only in a GM test run (game.gmRun), see src/ui/gmlive.ts
mountGmLive(game, host, { canvas });
// Gespräch 8: „Beenden“ oben links in jedem Lauf (auch über der Level-up-Wahl), mit Rückfrage zurück in die Lobby, see src/ui/beenden.ts
mountBeenden(game, host);

// The keyboard can change the visual viewport many times without resizing the canvas.
let width = 0, height = 0, density = 0;
const size = () => {
  const w = host.clientWidth, h = host.clientHeight, dpr = window.devicePixelRatio;
  if (!w || !h || (w === width && h === height && dpr === density)) return;
  width = w; height = h; density = dpr;
  game.resize(w, h);
  if (game.paused) game.render();
};
window.addEventListener('resize', size);
window.visualViewport?.addEventListener('resize', size);
size();
startUpdates(host, __BUILD_ID__, size);

let raf = 0;
let last = 0;
let frames = 0, since = 0, slow = 0, fast = 0;
let manual = false;
let rate = 0;
let beat = 0;

function frame(now: number) {
  raf = 0;
  const real = (now - last) / 1000;
  const dt = Math.min(0.05, Math.max(0, real));
  last = now;
  if (game.paused) {
    // the world stands still; only the interface finishes its sparks
    game.hud.step(dt);
    if (game.hud.fx.busy) schedule();
    return;
  }
  game.update(dt);
  // behind the start lobby the world is dimmed and its camera drifts slowly: every second picture is enough there (the phone stays cool and the lobby smooth)
  if (game.phase !== 'title' || (beat++ & 1) === 0) game.render();
  frames++; since += real;
  if (since >= 0.5) {
    rate = frames / since;
    fps.textContent = `${Math.round(rate)} FPS`;
    frames = 0; since = 0;
    // adaptive: thins effects and bloom, never the resolution
    if (game.auto && game.phase !== 'title') {
      slow = rate < 44 ? slow + 1 : 0;
      fast = rate > 57 ? fast + 1 : 0;
      if (slow >= 5) { game.setTier(game.tier + 1); slow = 0; }
      if (fast >= 24 && game.tier) { game.setTier(game.tier - 1); fast = 0; }
    }
  }
  schedule();
}

function schedule() {
  if (!raf && !manual && !document.hidden) raf = requestAnimationFrame(frame);
}

function wake() {
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
    game.audio.suspend();
    return;
  }
  game.audio.resume();
  last = performance.now();
  since = frames = 0;
  schedule();
}
document.addEventListener('visibilitychange', wake);
// a click on an overlay wakes the paused loop again
host.addEventListener('click', () => { if (!raf) { last = performance.now(); schedule(); } });
host.addEventListener('input', () => { if (!raf) { last = performance.now(); schedule(); } });

window.addEventListener('keydown', (e) => {
  if (e.key === 'F4') {
    e.preventDefault();
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }
});

// KI-Chat to NoteTree (button, F2): the game holds while it is open
let standing = () => {};
const ready = new Promise<void>((done) => (standing = done));
const chat = mountChat(game, host, canvas, () => { if (!raf) { last = performance.now(); schedule(); } }, () => rate, ready);
// Gespräch 1, Schritt 7: der Chat-Knopf der GM-Live-Leiste öffnet denselben Chat (die Leiste wartet mit dem Knopf, bis er hier angedockt ist)
dockGmLiveChat(chatDock(chat, host));

/** The real 3D planet of the start lobby (src/ui/lobby3d.ts): a chunk of its own, loaded while the game boots. It puts a small canvas on the lobby's stage
 * and builds every program of the five planets now, behind the loading screen, so the lobby does not stutter when it opens. If the chunk cannot be had or
 * WebGL cannot give another context, the CSS planet stays and nothing else changes. */
async function lobbyPlanets() {
  try {
    const planets = await import('./ui/lobby3d.ts');
    game.hud.lobby.plug(planets.planetPlug());
    // a graphics chip that takes very long does not hold the game back: the lobby opens, takes over the half-built planets and shows them when they are done
    await Promise.race([planets.prepareLobbyPlanets(), new Promise<void>((done) => setTimeout(done, 8000))]);
  } catch (e) {
    console.warn('lobby planets: the CSS planet stays', e);
  }
}

async function boot() {
  await Promise.all([document.fonts.load('600 16px Fredoka'), document.fonts.load('32px "Lilita One"')]).catch(() => {});
  // build every program before the first shown picture (a chip that cannot do it ahead builds them on the first picture instead)
  await game.screen.renderer.compileAsync(game.scene, game.rig.camera).catch((e: unknown) => console.warn('boot: programs are built on the first picture', e));
  await lobbyPlanets();
  try {
    game.update(1 / 60);
    game.render();
  } catch (e) {
    console.error('boot: the first picture failed', e);
  }
  document.getElementById('load')!.classList.add('gone');
  // the start lobby always comes first: the run only begins with its "Starten" (Hud.title has a plain fallback should the lobby itself fail)
  game.hud.title();
  last = performance.now();
  schedule();
  (window as unknown as Record<string, unknown>).__ready = true;
  standing();
}

// hooks for pictures and recordings: the loop can be stopped and stepped by hand
(window as unknown as Record<string, unknown>).__ab = {
  game,
  manual(on: boolean) { manual = on; if (on) { cancelAnimationFrame(raf); raf = 0; } else wake(); },
  frame(dt = 1 / 30, draw = true) { if (!game.paused) game.update(dt); else game.hud.step(dt); if (draw) game.render(); },
};

void boot();
