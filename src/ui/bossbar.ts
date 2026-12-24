/** Der Lebensbalken des Bosses oben in der Mitte (unter der HUD-Oberleiste): Name, Phase, Balken mit Strichen dort, wo eine spätere Phase
 * nach Leben beginnt (`BossRun.marks`, nur ≥ 0), bläulicher Rand solange der Schild hält, Pulsieren während der Verwandlung.
 * Blendet beim Auftritt ein (der Balken füllt sich, während der Boden bebt), nach dem Sieg wieder aus. game.ts ruft `update` jedes Bild und
 * `clear` bei jeder neuen Sim. Schreibt ins DOM nur, was sich geändert hat. */
import './bossbar.css';
import { BOSS_TIMES } from '../game/boss.ts';
import type { BossRun, Enemy } from '../game/sim.ts';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class BossBar {
  private root: HTMLElement;
  private nameEl: HTMLElement;
  private phaseEl: HTMLElement;
  private track: HTMLElement;
  private marks: HTMLElement;
  private shown = false;
  private k = -1;
  private hp = 1;
  private name = '';
  private label = '';
  private marksKey = '';
  private flags = '';
  private goneT = 0;
  private hitT = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'bossbar';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = '<header><b></b><span></span></header><div class="bb-track"><s></s><i></i><em></em><div class="bb-marks"></div></div>';
    this.nameEl = this.root.querySelector('b')!;
    this.phaseEl = this.root.querySelector('span')!;
    this.track = this.root.querySelector('.bb-track')!;
    this.marks = this.root.querySelector('.bb-marks')!;
    host.appendChild(this.root);
  }

  /** jedes Bild: `run` der Boss dieses Laufs (null = keiner / Lobby), `e` sein Gegner (null, solange er nicht da ist oder tot) */
  update(run: BossRun | null, e: Enemy | null, dt: number) {
    if (!run || run.state === 'warten') { this.show(false); return; }
    let k = this.hp, label = '';
    if (run.state === 'auftritt') {
      k = clamp01(1 - run.t / BOSS_TIMES.AUFTRITT);
      label = 'erwacht …';
      this.goneT = 0;
    } else if (run.state === 'kampf') {
      if (e) k = clamp01(e.hp / Math.max(1, e.max));
      const name = run.stats.phases[run.phase]?.name ?? '';
      label = `Phase ${run.phase + 1}/${run.of}${name ? ` · ${name}` : ''}`;
      this.goneT = 0;
    } else {
      k = 0;
      label = 'besiegt!';
      this.goneT += dt;
    }
    this.show(run.state !== 'tot' || this.goneT < 2.2);
    if (!this.shown) return;
    if (run.state === 'kampf' && k < this.hp - 0.002) this.hitT = 0.3;
    this.hp = k;
    this.hitT = Math.max(0, this.hitT - dt);
    if (run.name !== this.name) { this.name = run.name; this.nameEl.textContent = run.name; }
    if (label !== this.label) { this.label = label; this.phaseEl.textContent = label; }
    if (Math.abs(k - this.k) > 0.001) {
      this.k = k;
      this.track.style.setProperty('--k', k.toFixed(4));
      for (const u of Array.from(this.marks.children) as HTMLElement[]) u.classList.toggle('past', k <= Number(u.dataset.at));
    }
    const key = run.marks.join(',');
    if (key !== this.marksKey) {
      this.marksKey = key;
      this.marks.innerHTML = run.marks.filter((m) => m > 0 && m < 1).map((m) => `<u data-at="${m}" style="left:${(m * 100).toFixed(2)}%"></u>`).join('');
      for (const u of Array.from(this.marks.children) as HTMLElement[]) u.classList.toggle('past', k <= Number(u.dataset.at));
    }
    const flags = `${run.state === 'kampf' && run.shield > 0 ? ' shield' : ''}${run.state === 'kampf' && run.wandel > 0 ? ' wandel' : ''}${k < 0.25 && run.state === 'kampf' ? ' low' : ''}${this.hitT > 0 ? ' hit' : ''}${run.state === 'auftritt' ? ' wake' : ''}`;
    if (flags !== this.flags) { this.flags = flags; this.root.className = `bossbar${this.shown ? ' on' : ''}${flags}`; }
  }

  private show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.root.classList.toggle('on', on);
  }

  /** neue Sim / Lobby: sofort weg, alles vergessen */
  clear() {
    this.shown = false; this.k = -1; this.hp = 1; this.name = ''; this.label = ''; this.marksKey = ''; this.flags = ''; this.goneT = 0; this.hitT = 0;
    this.root.className = 'bossbar';
    this.track.style.setProperty('--k', '1');
    this.marks.innerHTML = '';
  }
}
