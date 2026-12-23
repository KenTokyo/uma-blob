// AlienBlob's side of the F2 chat to NoteTree: the shared panel (spiel-kit) with AlienBlob's look and sounds.
// Everything else (connection, conversations, notices, settings) is the one shared piece in notetree/packages/spiel-kit.
import { mountPanel, type PanelHandle } from 'spiel-kit/dom/panel.ts';
import type { GameHost } from 'spiel-kit/host.ts';
import type { Game } from '../game/game.ts';
import './chat.css';
import './phone.css';

const PHASE: Record<string, string> = { title: 'Titelbild', intro: 'Rundflug', play: 'im Kampf', levelup: 'Level-up', encore: 'Zugabe', over: 'Ende' };

export function mountChat(game: Game, stage: HTMLElement, canvas: HTMLCanvasElement, wake: () => void, fps: () => number, ready: Promise<unknown>): PanelHandle {
  let pausedBefore = false;
  const version = document.querySelector<HTMLMetaElement>('meta[name="nt-fassung"]')?.content;
  const host: GameHost = {
    game: 'alienblob',
    version: version ? `Fassung ${version}` : 'eigener Stand',
    stage,
    audio: {
      init: () => game.audio.unlock(),
      resume: () => game.audio.resume(),
      get ctx() { return game.audio.context; },
      get sfx() { return game.audio.effects; },
      // the music (if switched on) steps back while the microphone listens
      quiet: (on) => game.audio.duck(on),
    },
    hold(on) {
      if (on) {
        pausedBefore = game.paused;
        if (!pausedBefore) game.setPaused(true);
      } else if (!pausedBefore) {
        game.setPaused(false);
        wake();
      }
    },
    frame() {
      // the picture as it stands: drawn again and copied at once, before the browser clears it
      game.render();
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d')!.drawImage(canvas, 0, 0);
      return copy;
    },
    whereabouts() {
      const sim = game.sim;
      const where = `Gebiet 1 · Level ${sim.level} · ${PHASE[game.phase] ?? game.phase}`;
      return { where, fps: Math.round(fps()), context: { level: sim.level, phase: game.phase, tier: game.tier, enemies: sim.enemies.filter((e) => e.alive).length } };
    },
  };
  return mountPanel(host, {
    theme: 'alienblob',
    sounds: { base: './audio/chat-', ext: 'mp3' },
    badge: { fill: '#3a1250', edge: '#ffd35a', alert: '#ff6a86', count: '#ff4f9a' },
    ready,
  });
}
