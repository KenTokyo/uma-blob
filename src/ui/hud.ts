import { gameStore } from 'spiel-kit/storage.ts';
/** The floating interface, laid out like the picture: buttons and area on top, damage at the right, actions and bars below. */
import { Floaters, Herald, type Box } from './overworld.ts';
import { clamp } from '../core/math.ts';
import { ARTEFACTS, COMMANDS, HEAL_CD, PARTS, PERKS, SOURCE_NAMES, SPECIES, SPLIT_CD, SPLIT_TIME, type ArtefactId, type Command, type PartId, type Source, type Species } from '../game/data.ts';
import type { Offer, Sim } from '../game/sim.ts';
import type { Audio } from '../audio/audio.ts';
import { ICON, type Portraits } from './icons.ts';
import { FARBEN, FARBE_IDS, GEBIET_FARBE, VARIANTS, VARIANT_IDS, farbeChoiceOf, farbeFor, gebietNow, hasFarben, hasVariants, setFarbe, setVariant, variantOf, type FarbeChoice, type VariantChoice } from '../game/aliens.ts';
import { BEHAVIOURS, BEHAVIOUR_HINTS, BEHAVIOUR_NAMES, FIELDS, MODS_BY_SLOT, factorySlot, SLOT_IDS, SLOT_NAMES, SPECIES_IDS, anyChanged, baseBehaviour, baseFlag, baseValue, behaviourOf, clampField, flagOf, isBehaviourChanged, isChanged, isFlagChanged, modDef, onAliens, patchOf, resetAlien, resetAll, setBehaviour, setField, setFlag, setSlot, slotOf, valueOf, type Behaviour, type FieldId, type SlotId } from '../game/aliens.ts';
import { UiFx } from './uivfx/fx.ts';
import { Lobby } from './lobby.ts';
import { isSeite, mountSeite } from './lobbyseiten.ts';
import { PLANETS, standStempel, type TileId } from './lobbydata.ts';
import { gmLogout, gmUnlocked, mountGmArea, mountGmCode } from './gm.ts';
import { mountGmBegegnungen } from './gmbegegnungen.ts';

export interface Handlers {
  start(): void; heal(): void; split(): void; command(c: Command): void; pause(on: boolean): void;
  speed(v: number): void; restart(): void; quality(auto: boolean): void;
  /** back to the start lobby after a run */
  lobby(): void;
}

const el = <T extends HTMLElement = HTMLElement>(html: string): T => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstChild as T;
};
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const nice = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/** one little sign per place (head round, body oval, hand diamond, back shield, feet triangle, special star): in the colour of the change, or a dashed outline when empty */
const SHAPES: Record<SlotId, string> = {
  kopf: '<circle cx="12" cy="12" r="8"/>',
  koerper: '<ellipse cx="12" cy="12" rx="9.5" ry="7"/>',
  hand: '<path d="M12 3l9 9-9 9-9-9Z"/>',
  ruecken: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z"/>',
  fuesse: '<path d="M12 4l9 16H3Z"/>',
  spezial: '<path d="M12 2.5l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17.3 5.9 20.9l1.5-6.8L2.2 9.5l6.9-.7Z"/>',
};
/** the small signs on the variant buttons (step 3): spiral, drop, crown, the mix */
const VARIANT_SIGN: Record<VariantChoice, string> = {
  standard: '',
  hypnose: '<path d="M12 12m-1.6 0a1.6 1.6 0 1 1 3.2 0a3.4 3.4 0 1 1-6.8 0a5.2 5.2 0 1 1 10.4 0" fill="none" stroke="#fff6c0" stroke-width="2" stroke-linecap="round"/>',
  blutung: '<path d="M12 4c3 4.2 5 6.9 5 9.4a5 5 0 0 1-10 0C7 10.9 9 8.2 12 4z" fill="#ffe0e4" stroke="#5a0010" stroke-width="1.4"/>',
  elite: '<path d="M5 16l-1-8 4.5 3.5L12 5l3.5 6.5L20 8l-1 8z" fill="#fff6b0" stroke="#6a4000" stroke-width="1.4" stroke-linejoin="round"/><circle cx="4" cy="7.5" r="1.4" fill="#fff6b0"/><circle cx="12" cy="4.5" r="1.4" fill="#fff6b0"/><circle cx="20" cy="7.5" r="1.4" fill="#fff6b0"/>',
  gemischt: '<rect x="5" y="5" width="14" height="14" rx="3.5" fill="#fff4f8" stroke="#3a0c30" stroke-width="1.4"/><circle cx="9" cy="9" r="1.5" fill="#3a0c30"/><circle cx="15" cy="15" r="1.5" fill="#3a0c30"/><circle cx="12" cy="12" r="1.5" fill="#3a0c30"/>',
};
const signSvg = (v: VariantChoice) => (VARIANT_SIGN[v] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${VARIANT_SIGN[v]}</svg>` : '');
const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name ?? id;

const shape = (slot: SlotId, colour: string | null) => colour
  ? `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${colour}" stroke="#2a0c38" stroke-width="1.8" stroke-linejoin="round">${SHAPES[slot]}</svg>`
  : `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="rgba(255,236,248,0.42)" stroke-width="1.6" stroke-dasharray="2.6 2.6" stroke-linejoin="round">${SHAPES[slot]}</svg>`;

interface Label { root: HTMLElement; fill: HTMLElement; ghost: HTMLElement; badge: HTMLElement; k: number; level: number; /** a guardian's name over the bar (made when first needed) */ who?: HTMLElement; name?: string }

export class Hud {
  readonly fx: UiFx;
  /** the start lobby (it replaced the title picture); step 2 and 3 attach to it */
  readonly lobby: Lobby;
  private root: HTMLElement;
  private refs: Record<string, HTMLElement> = {};
  private cache = new Map<HTMLElement, string>();
  private labels = new Map<number, Label>();
  private labelPool: Label[] = [];
  private nums!: Floaters;
  private herald!: Herald;
  /** where health tags stand this picture */
  private tags: Box[] = [];
  private damageRows = new Map<Source, { row: HTMLElement; num: HTMLElement; bar: HTMLElement; shown: number }>();
  private overlay: HTMLElement | null = null;
  /** stops what the open overlay started (only the lobby has something) */
  private unmount: (() => void) | null = null;
  private buildKey = '';
  private toasts: HTMLElement;
  private lastHp = 1;

  private h: Handlers;
  private art: Portraits;
  private audio: Audio;

  constructor(host: HTMLElement, h: Handlers, art: Portraits, audio: Audio) {
    this.h = h; this.art = art; this.audio = audio;
    this.root = el(`<div id="hud" class="away">
      <div class="labels"></div>
      <nav class="corner">
        <button class="orb" data-a="settings" aria-label="Einstellungen" style="--i:0">${ICON.gear()}</button>
        <button class="orb" data-a="build" aria-label="Mutationen" style="--i:1">${ICON.helix()}</button>
      </nav>
      <div class="build" data-r="build"></div>
      <section class="area" style="--i:3">
        <div class="area-pill glass"><span class="planet">${ICON.planet()}</span><div class="area-main"><b>Gebiet 1</b><div class="track"><i data-r="areaFill"></i></div></div></div>
        <div class="chips">
          <div class="chip glass" data-r="dnaChip">${ICON.dna()}<b data-r="dna">0</b></div>
          <div class="chip glass left" data-r="left">Noch 0 Gegner</div>
        </div>
      </section>
      <aside class="damage glass" data-r="damage" style="--i:4"><h4>Schaden</h4><div data-r="rows"></div></aside>
      <footer>
        <div class="actions" style="--i:5">
          <button class="act heal" data-a="heal" data-r="heal"><span class="ring"></span><span class="face">${ICON.heal()}</span><em>Heilung</em><u data-r="healT"></u></button>
          <button class="act split" data-a="split" data-r="split"><span class="ring"></span><span class="face">${ICON.split()}</span><em>Teilung</em><u data-r="splitT"></u></button>
          <button class="act order" data-a="order" data-r="order"><span class="ring"></span><span class="face">${ICON.target()}</span><em>Befehl</em></button>
        </div>
        <div class="bar xp" data-r="xpBar" style="--i:6"><i data-r="xpFill"></i><span data-r="xpText"></span><b data-r="lvl">1</b></div>
        <div class="bar hp" data-r="hpBar" style="--i:7"><s data-r="hpGhost"></s><i data-r="hpFill"></i><span>${ICON.heart()}<em data-r="hpText"></em></span></div>
        <div class="row" style="--i:8">
          <dl class="stats glass">
            <div>${ICON.heart()}<dt>Leben</dt><dd data-r="s0"></dd></div>
            <div>${ICON.sword()}<dt>Schaden</dt><dd data-r="s1"></dd></div>
            <div>${ICON.haste()}<dt>Angriffstempo</dt><dd data-r="s2"></dd></div>
            <div>${ICON.shield()}<dt>Verteidigung</dt><dd data-r="s3"></dd></div>
            <div>${ICON.crit()}<dt>Krit. Chance</dt><dd data-r="s4"></dd></div>
            <div>${ICON.boot()}<dt>Bewegung</dt><dd data-r="s5"></dd></div>
          </dl>
          <div class="time glass" data-r="time">00:00</div>
          <div class="speed glass"><span>1×</span><input type="range" min="1" max="2" step="0.05" value="1" aria-label="Tempo" data-r="speed"><span>2×</span><output data-r="speedOut">1×</output></div>
          <button class="orb pause" data-a="pause" aria-label="Pause">${ICON.pause()}</button>
        </div>
      </footer>
      <div class="toasts" data-r="toasts"></div>
    </div>`);
    host.appendChild(this.root);
    this.fx = new UiFx(host);
    this.lobby = new Lobby({
      audio, fx: this.fx, art,
      hooks: {
        // "Starten": the lobby fades out and the run starts, exactly as "Landen" did
        start: () => { this.close(false); this.h.start(); },
        gm: () => this.gm(),
        settings: () => this.settings(true),
        help: () => this.help(),
        page: (id) => this.page(id),
      },
    });
    this.root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => { this.refs[e.dataset.r!] = e; });
    this.toasts = this.refs.toasts;
    this.herald = new Herald(this.toasts);
    onAliens(() => this.sim?.refitEnemies());
    this.nums = new Floaters(this.root.querySelector<HTMLElement>('.labels')!);
    this.root.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (!b) return;
      const a = b.dataset.a!;
      const [x, y] = centre(b);
      this.fx.flash(x, y, 46, 40, '#ffd9ee', 0.7, 0.4);
      this.audio.play('tap', 0.7);
      if (a === 'heal') this.h.heal();
      else if (a === 'split') this.h.split();
      else if (a === 'order') this.commandMenu();
      else if (a === 'pause') this.pauseScreen();
      else if (a === 'settings') this.settings();
      else if (a === 'build') this.buildScreen();
    });
    const speed = this.refs.speed as HTMLInputElement;
    speed.addEventListener('input', () => {
      const v = Number(speed.value);
      this.h.speed(v);
      this.refs.speedOut.textContent = `${nice(v)}×`;
      speed.style.setProperty('--k', String(v - 1));
    });
  }

  show() { this.root.classList.remove('away'); }
  hide() { this.root.classList.add('away'); }

  private text(e: HTMLElement, v: string) {
    if (this.cache.get(e) === v) return false;
    this.cache.set(e, v);
    e.textContent = v;
    return true;
  }
  private css(e: HTMLElement, prop: string, v: string) {
    const k = e.dataset[`c${prop.length}${prop[prop.length - 1]}`];
    if (k === v) return;
    e.dataset[`c${prop.length}${prop[prop.length - 1]}`] = v;
    e.style.setProperty(prop, v);
  }

  update(sim: Sim, dt: number) {
    const r = this.refs, b = sim.main;
    const total = sim.total, left = sim.remaining;
    this.css(r.areaFill, '--k', clamp((total - left) / total).toFixed(3));
    this.text(r.left, left === 1 ? 'Noch 1 Gegner' : `Noch ${left} Gegner`);
    if (this.text(r.dna, String(sim.dna)) && sim.dna) this.bump(r.dnaChip);
    const hp = sim.blobs.reduce((s, v) => s + (v.alive ? v.hp : 0), 0), max = sim.blobs.reduce((s, v) => s + v.max, 0);
    const k = hp / max;
    this.css(r.hpFill, '--k', k.toFixed(3));
    this.css(r.hpGhost, '--k', k.toFixed(3));
    this.text(r.hpText, `Leben  ${Math.ceil(hp)} / ${max}`);
    r.hpBar.classList.toggle('low', k < 0.32);
    if (k < this.lastHp - 0.02) this.bump(r.hpBar, 'hit');
    this.lastHp = k;
    this.css(r.xpFill, '--k', clamp(sim.xp / sim.xpNeed).toFixed(3));
    this.text(r.xpText, `XP  ${sim.xp} / ${sim.xpNeed}`);
    this.text(r.lvl, String(sim.level));
    const s = sim.stats();
    const stats = [String(b.max), nice(Math.round(s.schaden)), `${nice(s.tempo / PARTS.tackle.cd * (sim.artefacts.has('zeit') ? 1.33 : 1))}/s`, String(s.vert), `${Math.round(s.krit * 100)} %`, nice(s.bew)];
    stats.forEach((v, i) => {
      const e = r[`s${i}`];
      const had = this.cache.get(e);
      if (this.text(e, v) && had !== undefined) { this.bump(e, 'up'); const [x, y] = centre(e); this.fx.burst(x, y, '#9dffb8', 8, 130); }
    });
    this.text(r.time, clock(sim.time));

    const quick = sim.artefacts.has('zeit') ? 0.75 : 1;
    const act = (btn: HTMLElement, label: HTMLElement, cd: number, full: number, running = 0) => {
      const ready = cd <= 0 && !running;
      this.css(btn, '--cd', (running ? 1 - running : clamp(cd / full)).toFixed(3));
      this.text(label, running ? `${Math.ceil(running * SPLIT_TIME)}s` : cd > 0 ? String(Math.ceil(cd)) : '');
      if (ready && btn.classList.contains('cooling')) { const [x, y] = centre(btn); this.fx.burst(x, y, '#ffe6a0', 20, 230); this.fx.flash(x, y, 60, 60, '#ffd070', 0.8); }
      btn.classList.toggle('cooling', !ready);
      btn.classList.toggle('running', !!running);
    };
    act(r.heal, r.healT, sim.healCd, HEAL_CD * quick);
    act(r.split, r.splitT, sim.splitCd, SPLIT_CD * quick, sim.splitLeft > 0 ? sim.splitLeft / SPLIT_TIME : 0);
    r.heal.classList.toggle('urge', k < 0.45 && sim.healCd <= 0);
    r.order.classList.toggle('set', sim.command !== 'nah' || sim.focus > 0);

    const key = [...sim.parts].join() + [...sim.artefacts].join();
    if (key !== this.buildKey) {
      this.buildKey = key;
      r.build.innerHTML = [...sim.parts].map(([p, l], i) => `<div class="mut glass" style="--c:${PARTS[p].colour};--i:${i}"><img src="${this.art.part[p]}" alt="${PARTS[p].name}"><b>${l}</b></div>`).join('')
        + [...sim.artefacts].map((a) => `<div class="mut glass relic" style="--c:${ARTEFACTS[a].colour}">${ICON[a]()}</div>`).join('');
    }

    // damage per body part, biggest first
    const entries = (Object.entries(sim.damage) as [Source, number][]).sort((a, c) => c[1] - a[1]);
    r.damage.classList.toggle('empty', !entries.length);
    const top = entries[0]?.[1] ?? 1;
    entries.forEach(([src, val], i) => {
      let row = this.damageRows.get(src);
      if (!row) {
        const icon = src === 'sterne' || src === 'glut' ? ICON[src]() : `<img src="${this.art.part[src]}" alt="">`;
        const colour = src === 'sterne' || src === 'glut' ? ARTEFACTS[src].colour : PARTS[src].colour;
        const e = el(`<div class="drow" style="--c:${colour}">${icon}<div><span>${SOURCE_NAMES[src]}</span><i></i></div><b>0</b></div>`);
        r.rows.appendChild(e);
        row = { row: e, num: e.querySelector('b')!, bar: e.querySelector('i')!, shown: 0 };
        this.damageRows.set(src, row);
      }
      row.shown += (val - row.shown) * Math.min(1, dt * 9);
      this.text(row.num, String(Math.round(row.shown + 0.4)));
      this.css(row.bar, '--k', (val / top).toFixed(2));
      row.row.style.order = String(i);
      row.row.style.display = i < 3 ? '' : 'none';
    });
  }

  private bump(e: HTMLElement, cls = 'bump') {
    e.classList.remove(cls);
    void e.offsetWidth;
    e.classList.add(cls);
  }

  // ---------------------------------------------------------------- over the world
  /** `name`: a guardian's (unique alien's) name, shown over its badge in gold-lilac; '' / missing = a plain one */
  label(id: number, x: number, y: number, k: number, level: number, dummy: boolean, focus: boolean, name = '') {
    let l = this.labels.get(id);
    if (!l) {
      l = this.labelPool.pop();
      if (!l) {
        const root = el('<div class="tag"><b></b><div><s></s><i></i></div></div>');
        l = { root, fill: root.querySelector('i')!, ghost: root.querySelector('s')!, badge: root.querySelector('b')!, k: -1, level: -1 };
        this.root.querySelector('.labels')!.appendChild(root);
      }
      l.k = -1; l.level = -1;
      l.root.style.display = 'flex';
      this.labels.set(id, l);
    }
    // crowded prey: a tag that would cover another moves up one step
    for (let i = 0; i < 3 && this.tags.some((t) => x - 22 < t.r && x + 22 > t.l && y - 22 < t.b && y > t.t); i++) y -= 21;
    l.root.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    if (l.k !== k) { l.k = k; l.fill.style.transform = l.ghost.style.transform = `scaleX(${k.toFixed(3)})`; }
    if (l.level !== level) { l.level = level; l.badge.textContent = dummy ? 'Echo' : `Lv ${level}`; l.root.classList.toggle('dummy', dummy); }
    l.root.classList.toggle('focus', focus);
    if ((l.name ?? '') !== name) {
      l.name = name;
      if (name && !l.who) { l.who = document.createElement('em'); l.who.className = 'who'; l.root.prepend(l.who); }
      if (l.who) { l.who.textContent = name; l.who.hidden = !name; }
      l.root.classList.toggle('unique', !!name);
    }
    const news = this.herald.box();
    l.root.style.visibility = news && x > news.l - 22 && x < news.r + 22 && y > news.t && y < news.b + 24 ? 'hidden' : '';
    this.tags.push({ l: x - 22, t: y - 22, r: x + 22, b: y });
  }

  keepLabels(ids: Set<number>) {
    for (const [id, l] of this.labels) {
      if (ids.has(id)) continue;
      l.root.style.display = 'none';
      this.labelPool.push(l);
      this.labels.delete(id);
    }
  }

  number(x: number, y: number, z: number, text: string, cls: string) { this.nums.add(x, y, z, text, cls); }

  /** moves the numbers round everything that already has its place */
  stepNumbers(dt: number, project: (x: number, y: number, z: number) => [number, number]) {
    const box = (e: Element): Box => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const taken: Box[] = [...this.tags];
    const message = this.herald.box();
    if (message) taken.push(message);
    for (const s of ['.encore', '.damage:not(.empty)', '.area', '.corner', '.build', 'footer']) {
      const e = this.root.querySelector(s);
      if (e) taken.push(box(e));
    }
    this.nums.step(dt, project, taken);
    this.tags = [];
  }

  /** where flying sparks of XP and DNA go */
  anchor(what: 'xp' | 'dna' | 'hp') { return () => centre(this.refs[what === 'xp' ? 'xpBar' : what === 'dna' ? 'dnaChip' : 'hpBar']); }

  hint(text: string, seconds = 3.2) {
    this.herald.say({ el: el(`<div class="msg hint">${text}</div>`), seconds, rank: 1, patience: 5 });
  }

  banner(title: string, sub: string, colour: string) {
    const b = el(`<div class="msg banner" style="--c:${colour}"><b>${title}</b><span>${sub}</span></div>`);
    this.herald.say({ el: b, seconds: 2.4, rank: 3, patience: 8, shown: () => {
      const [x, y] = centre(b.querySelector('b')!);
      this.fx.flash(x, y, 200, 46, colour, 0.9, 0.7);
      this.fx.burst(x, y, colour, 34, 420);
    } });
  }

  artefact(a: ArtefactId) {
    const d = ARTEFACTS[a];
    const t = el(`<div class="msg relic-toast glass" style="--c:${d.colour}"><div class="gem">${ICON[a]()}</div><div><small>Artefakt gefunden</small><b>${d.name}</b><span>${d.text}</span></div></div>`);
    this.herald.say({ el: t, seconds: 3, rank: 2, patience: 12, shown: () => requestAnimationFrame(() => {
      const [x, y] = centre(t.querySelector('.gem')!);
      this.fx.burst(x, y, d.colour, 44, 400);
      this.fx.flare(x, y, 120, d.colour, 0.7);
      this.fx.trace(t, d.colour, 0.6, 1.4);
    }) });
  }

  /** a quiet stage: only the world and, if there is one, the news */
  stage(on: boolean) { this.root.classList.toggle('stage', on); }

  // ---------------------------------------------------------------- overlays
  private open(html: string, cls: string, pauses: boolean) {
    // a new sheet takes the place of the old one (and of the lobby, which does not come back then)
    this.close(false, false, true);
    const o = el(`<div class="overlay ${cls}">${html}</div>`);
    this.root.parentElement!.appendChild(o);
    this.overlay = o;
    if (pauses) this.h.pause(true);
    o.dataset.pauses = pauses ? '1' : '';
    return o;
  }

  /** `back`: a sheet that was opened from the lobby (data-from-lobby) brings the lobby back; `swap`: another sheet takes its place at once, so it leaves quickly */
  close(resume = true, back = true, swap = false) {
    const o = this.overlay;
    if (!o) return;
    this.overlay = null;
    this.fx.forget('overlay');
    this.unmount?.();
    this.unmount = null;
    o.classList.add('leave');
    if (swap) o.classList.add('swap');
    // the lobby leaves more slowly than a sheet (it says how long in data-leave)
    setTimeout(() => o.remove(), swap ? 260 : Number(o.dataset.leave) || 260);
    if (resume && o.dataset.pauses) this.h.pause(false);
    // a sheet of the game master's area (the workshop) goes back there while this device is unlocked; every other one to the lobby
    if (back && o.dataset.fromLobby) { if (o.dataset.fromLobby === 'gm' && gmUnlocked()) this.gmArea(); else this.title(true); }
  }

  get blocked() { return !!this.overlay; }

  /** The start lobby (the title picture of old): the blob's board terminal with the planet, "Starten" and the tiles (src/ui/lobby.ts).
   * `back`: the player comes back from a sheet, so the build-up is short. */
  title(back = false) {
    const o = this.open('', 'lobby', false);
    try {
      this.unmount = this.lobby.mount(o, back);
    } catch (e) {
      // whatever breaks (a picture, a plug-in, something of a browser of its own), the player is never left without a way into the game
      console.error('lobby: could not be built, a plain start stands instead', e);
      this.unmount = null;
      this.lobbyFallback(o);
    }
  }

  /** the plainest lobby: the name, "Starten" and the stamp of this build, in case the real one cannot be built */
  private lobbyFallback(o: HTMLElement) {
    o.className = 'overlay sheet lobby-fallback';
    o.removeAttribute('data-leave');
    o.innerHTML = `<div class="card glass"><h2>UMA Blob</h2><p>Die Lobby konnte nicht ganz laden. Du kannst trotzdem spielen.</p>
      <button class="big" data-x="go"><span>${ICON.play()} Starten</span></button><small>${standStempel(typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : undefined)}</small></div>`;
    o.addEventListener('click', (ev) => {
      if (!(ev.target as HTMLElement).closest('[data-x="go"]') || this.overlay !== o) return;
      this.audio.play('tap');
      this.close(false);
      this.h.start();
    });
  }

  /** The hidden way to the game master (the brand held in the lobby, Ctrl/Cmd+Shift+G): straight into the area on an unlocked device, otherwise the code sheet first. */
  gm() {
    if (gmUnlocked()) this.gmArea(); else this.gmCode();
  }

  /** the code sheet (src/ui/gm.ts): "Abbrechen", Esc and a tap beside it go back to the lobby, the right code swaps it for the area */
  private gmCode() {
    const o = this.open('', 'gm gm-code', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountGmCode(o, { audio: this.audio, fx: this.fx, back: () => this.close(), open: () => this.gmArea() });
  }

  /** The game master's area (src/ui/gm.ts): "Monster-Regler" opens the alien workshop (its "Zurück" comes back here), "Abmelden" locks this device and goes
   * to the lobby, "Zurück" to the lobby. It takes the lobby's place like a preview page (the lobby is stopped, its 3D planet parked). */
  private gmArea() {
    const o = this.open('', 'gm gm-area', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountGmArea(o, {
      audio: this.audio, fx: this.fx,
      back: () => this.close(),
      monster: () => this.workshop(),
      encounters: () => this.gmEncounters(),
      logout: () => { gmLogout(); this.close(); },
    });
  }

  /** The game master's page "Begegnungen" (src/ui/gmbegegnungen.ts): stages, guardians, the encounter pool and its mutations. Only the area opens
   * it; "Zurück", Esc and a tap beside it go back there (`fromLobby = 'gm'`, like the workshop; a device locked meanwhile goes to the lobby). */
  private gmEncounters() {
    const o = this.open('', 'gm gm-beg', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmBegegnungen(o, { audio: this.audio, fx: this.fx, art: this.art, back: () => this.close() });
  }

  /** "So spielst du": the short help the title used to show under its button; opened from the lobby, it returns there */
  private help() {
    const row = (colour: string, icon: string, name: string, text: string, i: number) => `<div class="entry" style="--c:${colour};--i:${i}">${icon}<div><b>${name}</b><span>${text}</span></div></div>`;
    const o = this.open(`<div class="card glass wide"><h2>So spielst du</h2><p>Dein Blob jagt von allein. Du hilfst ihm nur:</p>
      ${row('#6affa0', ICON.heal(), 'Heilen', 'Füllt das Leben deines Blobs wieder auf.', 0)}
      ${row('#ff9ac0', ICON.split(), 'Teilen', 'Aus einem Blob werden drei, die zugleich jagen.', 1)}
      ${row('#ffc062', ICON.target(), 'Ziel antippen', 'Dein Blob geht zuerst auf den Gegner los, den du antippst.', 2)}
      ${row('#ffe27a', ICON.kraft(), 'Level-up', 'Du wählst, was deinem Blob wachsen soll.', 3)}
      <button class="big" data-x><span>Alles klar</span></button></div>`, 'sheet', false);
    o.dataset.fromLobby = '1';
    o.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-x]') || ev.target === o) { this.audio.play('tap'); this.close(); } });
  }

  /** A preview page of a lobby tile (Blobs, UMA-Dex, Freunde, Rangliste, Erfolge, Talentbaum, Punkte-Shop, Skin-Shop; src/ui/lobbyseiten.ts): it takes the lobby's place
   * like the help does (the lobby is stopped, its 3D planet parked) and "Zurück" brings the lobby back in its quick build-up. */
  private page(id: TileId) {
    if (!isSeite(id)) return;
    const o = this.open('', 'seite', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountSeite(o, id, { audio: this.audio, fx: this.fx, art: this.art, state: this.lobby.player, back: () => this.close() });
  }

  private commandMenu() {
    const sim = this.sim!;
    const items = (Object.keys(COMMANDS) as Command[]).map((c, i) => `<button class="cmd glass ${sim.command === c && !sim.focus ? 'on' : ''}" data-c="${c}" style="--i:${i}">${c === 'nah' ? ICON.boot() : c === 'fern' ? `<img src="${this.art.species.spucker}" alt="">` : c === 'heiler' ? `<img src="${this.art.species.heiler}" alt="">` : ICON.heart()}<span>${COMMANDS[c]}</span></button>`).join('');
    const o = this.open(`<div class="cmds"><h3>Wen zuerst?</h3>${items}<p>Oder tippe einen Gegner an.</p></div>`, 'sheet low', false);
    o.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-c]');
      if (b) {
        const c = b.dataset.c as Command;
        const [x, y] = centre(b);
        this.fx.burst(x, y, '#ffcf7a', 30, 320);
        this.audio.play('tap', 0.9, 1.3);
        this.h.command(c);
        this.hint(`Befehl: <b>${COMMANDS[c]}</b>`, 2.2);
      }
      this.close(false);
    });
  }

  private pauseScreen() {
    const sim = this.sim!;
    const o = this.open(`<div class="card glass pausecard"><img class="hero" src="${this.art.heroWith(sim.parts)}" alt=""><h2>Pause</h2><p>${clock(sim.time)} · Level ${sim.level} · ${sim.kills} besiegt</p>
      <button class="big" data-x="go"><span>${ICON.play()} Weiter</span></button><button class="soft" data-x="again">Neu beginnen</button>
      <button class="to-lobby" data-x="lobby"><span>${ICON.planet()}</span>Zur Lobby</button></div>`, 'sheet', true);
    o.addEventListener('click', (ev) => {
      const x = (ev.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x;
      if (!x) return;
      this.audio.play('tap');
      if (x === 'go') this.close();
      // leaves the run (like the end screen's "Zur Lobby"): a fresh world, the lobby on top
      else if (x === 'lobby') { this.close(); this.h.lobby(); }
      else { this.close(); this.h.restart(); }
    });
  }

  private settings(fromLobby = false) {
    const sw = (id: string, label: string, on: boolean) => `<label class="switch"><span>${label}</span><input type="checkbox" data-s="${id}" ${on ? 'checked' : ''}><i></i></label>`;
    const auto = gameStore.getItem('ab.auto') !== '0';
    const o = this.open(`<div class="card glass"><h2>Einstellungen</h2>
      ${sw('sfx', 'Geräusche', this.audio.sfxOn)}${sw('music', 'Musik', this.audio.musicOn)}
      <label class="slider"><span>Lautstärke</span><input type="range" min="0" max="1" step="0.05" value="${this.audio.volume}" data-s="vol"></label>
      ${sw('auto', 'Effekte an Gerät anpassen', auto)}${sw('fps', 'Bilder pro Sekunde zeigen', gameStore.getItem('ab.fps') !== '0')}
      <button class="big" data-x><span>Fertig</span></button></div>`, 'sheet', !fromLobby);
    if (fromLobby) o.dataset.fromLobby = '1';
    o.addEventListener('input', (ev) => {
      const i = ev.target as HTMLInputElement;
      const s = i.dataset.s;
      if (s === 'sfx') { this.audio.setSfx(i.checked); this.audio.play('xp'); }
      else if (s === 'music') this.audio.setMusic(i.checked);
      else if (s === 'vol') { this.audio.setVolume(Number(i.value)); this.audio.play('hit', 0.8); }
      else if (s === 'auto') { gameStore.setItem('ab.auto', i.checked ? '1' : '0'); this.h.quality(i.checked); }
      else if (s === 'fps') { gameStore.setItem('ab.fps', i.checked ? '1' : '0'); document.getElementById('fps')!.hidden = !i.checked; }
    });
    o.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-x]') || ev.target === o) { this.audio.play('tap'); this.close(); } });
  }

  private buildScreen() {
    const sim = this.sim!;
    const rows = [...sim.parts].map(([p, l], i) => `<div class="entry" style="--c:${PARTS[p].colour};--i:${i}"><img src="${this.art.part[p]}" alt=""><div><b>${PARTS[p].name} <small>Stufe ${l}</small></b><span>${PARTS[p].intro}</span></div><em>${sim.damage[p] ?? 0}</em></div>`).join('');
    const relics = [...sim.artefacts].map((a) => `<div class="entry" style="--c:${ARTEFACTS[a].colour}">${ICON[a]()}<div><b>${ARTEFACTS[a].name}</b><span>${ARTEFACTS[a].text}</span></div></div>`).join('');
    const o = this.open(`<div class="card glass wide"><h2>Dein Blob</h2><img class="hero" src="${this.art.heroWith(sim.parts)}" alt="">${rows}${relics}<button class="big" data-x><span>Zurück</span></button></div>`, 'sheet', true);
    o.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-x]') || ev.target === o) { this.audio.play('tap'); this.close(); } });
  }

  /** The alien workshop, the game master's "Monster-Regler": an overview of every species (life, damage) and, per species, a detail view ("Genauer").
   * Only the game master's area opens it (players have no way to it, not in the lobby and not in a run); "Zurück" goes back there. Both views live in
   * the same card, so the phone keeps one scroll area and a "back to overview" button instead of a second layer. */
  private workshop() {
    const sim = this.sim;
    let view: Species | null = null;
    let openSlot: SlotId | null = null;
    const back = () => { this.audio.play('tap'); this.close(); };
    const field = (sp: Species, f: FieldId, long = false) => {
      const d = FIELDS[f];
      const mode = d.digits ? 'decimal' : 'numeric';
      return `<div class="field${long ? ' long' : ''}" data-sp="${sp}" data-f="${f}">
        <div class="lab"><b>${d.label}</b><small data-base></small></div>
        <div class="step">
          <button class="pm" data-d="-1" aria-label="${d.label} weniger">−</button>
          <input type="number" inputmode="${mode}" min="${d.min}" max="${d.max}" step="${d.step}" aria-label="${d.label}" value="${valueOf(sp, f)}">
          <button class="pm" data-d="1" aria-label="${d.label} mehr">+</button>
        </div>${long ? `<p class="why">${d.why} <i>${d.min} – ${d.max}</i></p>` : ''}</div>`;
    };
    /** the picture of a species as the workshop has it now (with its changes); the factory picture when nothing is changed */
    const look = (sp: Species) => this.art.speciesWith(sp, SPECIES[sp].mods, !!SPECIES[sp].flies, { variant: SPECIES[sp].variant, farbe: SPECIES[sp].farbe });
    const head = (sp: Species) => {
      const d = SPECIES[sp];
      return `<div class="head"><img data-pic="${sp}" src="${look(sp)}" alt=""><div><b>${d.name}</b><span>Beute: ${PARTS[d.gives].name}${sim?.has(d.gives) ? ' ✓' : ''}</span></div><button class="mini" data-reset="${sp}">Zurücksetzen</button></div>`;
    };
    const listHtml = () => `<h2>Alien-Werkstatt</h2><p>Stelle Leben und Schaden der Gegner ein. Mit „Genauer“ ändert sich noch mehr, auch die sechs Plätze für Veränderungen (die Punkte zeigen, was belegt ist). Das gilt für alle Gegner und bleibt gespeichert.</p>
      <div class="aliens">${SPECIES_IDS.map((sp, i) => `<div class="alien" style="--c:${SPECIES[sp].colour};--i:${i}" data-sp="${sp}">
        ${head(sp)}${(['hp', 'dmg'] as const).map((f) => field(sp, f)).join('')}
        <button class="more" data-more="${sp}"><span>Genauer</span><i class="dot" aria-hidden="true"></i><span class="dots" data-dots="${sp}" role="img"></span><b aria-hidden="true">›</b></button></div>`).join('')}</div>
      <button class="soft" data-all>Alle zurücksetzen</button><button class="big" data-x><span>Zurück</span></button>`;
    const detailHtml = (sp: Species) => {
      const group = (title: string, ids: FieldId[]) => `<h4>${title}</h4>${ids.map((f) => field(sp, f, true)).join('')}`;
      const seg = BEHAVIOURS.map((b) => `<button class="opt" data-b="${b}" aria-pressed="false">${BEHAVIOUR_NAMES[b]}</button>`).join('');
      return `<button class="back" data-back><b aria-hidden="true">‹</b> Zurück zur Übersicht</button>
        <div class="alien one" style="--c:${SPECIES[sp].colour}" data-sp="${sp}">${head(sp)}</div>
        ${looksHtml(sp)}
        ${group('Kampfwerte', ['hp', 'dmg', 'speed', 'range', 'cd'])}
        ${group('Körper', ['r', 'xp'])}
        <h4>Verhalten</h4>
        <div class="field long behave" data-sp="${sp}">
          <div class="lab"><b>Kampfart</b><small data-base-b></small></div>
          <div class="seg" role="group" aria-label="Kampfart">${seg}</div>
          <p class="why" data-bhint></p><p class="why note" data-note></p>
        </div>
        <label class="switch field flag" data-sp="${sp}"><span class="lab"><b>Fliegt</b><small data-base-flag></small></span><input type="checkbox" data-flag="flies" aria-label="Fliegt"><i></i></label>
        <p class="why flag-why">Flieger schweben über niedrige Hindernisse (Büsche, Steine) und werden von ihnen nicht aufgehalten.</p>
        <h4>Veränderungen</h4>
        <p class="why slots-why">Je Platz eine Veränderung oder leer. Sie wirkt im Kampf, auch bei Gegnern, die schon da sind. Tippe einen Platz an.</p>
        <div class="slots" data-slots></div>
        <button class="soft" data-back>Zurück zur Übersicht</button>`;
    };
    /** step 3: the variant and the colour of a species that has them (the Nippelzwicker): big buttons with a colour dot and one line */
    const looksHtml = (sp: Species) => {
      if (!hasVariants(sp) && !hasFarben(sp)) return '';
      const variants = hasVariants(sp) ? `<h4>Variante</h4>
        <p class="why">Ein Aufschlag obendrauf: Aussehen und Wirkung. Die Plätze unten bleiben, wie sie sind, und lassen sich weiter einzeln ändern.</p>
        <div class="picks" role="group" aria-label="Variante">${VARIANT_IDS.map((v) => `<button class="pick" data-variant="${v}" aria-pressed="false" style="--a:${VARIANTS[v].colour};--b:${VARIANTS[v].colour2}"><i class="swatch${v === 'gemischt' ? ' two' : ''}">${signSvg(v)}</i><span><b>${VARIANTS[v].name}</b><small>${VARIANTS[v].text}</small></span></button>`).join('')}</div>` : '';
      const area = GEBIET_FARBE[gebietNow()] ?? 'pilz';
      const farben = hasFarben(sp) ? `<h4>Farbe</h4>
        <div class="picks farben" role="group" aria-label="Farbe">
          <button class="pick" data-farbe="gebiet" aria-pressed="false" style="--a:${FARBEN[area].dots[0]};--b:${FARBEN[area].dots[1]}"><i class="swatch two"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 1 6 6c0 4.5-6 11-6 11S6 13.5 6 9a6 6 0 0 1 6-6z" fill="#fff4f8" stroke="#3a0c30" stroke-width="1.4"/><circle cx="12" cy="9" r="2.2" fill="#3a0c30"/></svg></i><span><b>Nach Gebiet</b><small>Hier: ${planetName(gebietNow())} → ${FARBEN[area].name}</small></span></button>
          ${FARBE_IDS.map((f) => `<button class="pick" data-farbe="${f}" aria-pressed="false" style="--a:${FARBEN[f].dots[0]};--b:${FARBEN[f].dots[1]}"><i class="swatch two"></i><span><b>${FARBEN[f].name}</b><small>${FARBEN[f].sub}</small></span></button>`).join('')}
        </div>
        <p class="why" data-farbe-note></p>` : '';
      return `<div class="looks">${variants}${farben}</div>`;
    };
    const o = this.open(`<div class="card glass wide werk">${listHtml()}</div>`, 'sheet', false);
    o.dataset.fromLobby = 'gm';
    const card = o.querySelector<HTMLElement>('.werk')!;

    const show = (sp: Species | null) => {
      view = sp; openSlot = null;
      card.classList.toggle('detail', !!sp);
      if (sp) card.style.setProperty('--c', SPECIES[sp].colour);
      card.innerHTML = sp ? detailHtml(sp) : listHtml();
      card.scrollTop = 0;
      sync();
    };
    /** the six places of the open species: a row each, the open one shows its small list */
    const slotsHtml = (sp: Species) => SLOT_IDS.map((slot) => {
      const cur = modDef(slotOf(sp, slot)), open = openSlot === slot, fac = factorySlot(sp, slot);
      // a creature whose own traits sit in its slots (the Nippelzwicker): "ab Werk" marks its own, empty is then a change, too
      const own = (id: string) => (fac === id ? 'Ab Werk. ' : '');
      const list = open ? `<div class="mods" role="group" aria-label="${SLOT_NAMES[slot]}: Veränderung wählen">
        <button class="pickmod${cur ? '' : ' sel'}" data-in="${slot}" data-mod="" aria-pressed="${!cur}"><span class="shape">${shape(slot, null)}</span><span><b>Leer</b><small>${fac ? 'Nichts an diesem Platz (ab Werk trägt er hier etwas).' : 'Nichts verändert, so wie ab Werk.'}</small></span></button>
        ${MODS_BY_SLOT[slot].map((m) => `<button class="pickmod${cur?.id === m.id ? ' sel' : ''}" style="--m:${m.colour}" data-in="${slot}" data-mod="${m.id}" aria-pressed="${cur?.id === m.id}"><span class="shape">${shape(slot, m.colour)}</span><span><b>${m.name}</b><small>${own(m.id)}${m.text}</small></span></button>`).join('')}</div>` : '';
      return `<div class="slot${cur ? ' on' : ''}${open ? ' open' : ''}" style="--m:${cur?.colour ?? '#ffffff'}" data-slot-box="${slot}">
        <button class="slot-btn" data-slot="${slot}" aria-expanded="${open}"><span class="shape">${shape(slot, cur?.colour ?? null)}</span><span class="slot-txt"><small>${SLOT_NAMES[slot]}</small><b${cur ? '' : ' class="empty"'}>${cur ? cur.name : 'leer'}</b></span><i class="chev" aria-hidden="true">›</i></button>
        ${cur && !open ? `<p class="slot-text">${cur.text}</p>` : ''}${list}</div>`;
    }).join('');
    const sync = () => {
      for (const img of o.querySelectorAll<HTMLImageElement>('img[data-pic]')) {
        const url = look(img.dataset.pic as Species);
        if (img.getAttribute('src') !== url) img.src = url;
      }
      for (const d of o.querySelectorAll<HTMLElement>('[data-dots]')) {
        const sp = d.dataset.dots as Species;
        d.innerHTML = SLOT_IDS.map((slot) => shape(slot, modDef(slotOf(sp, slot))?.colour ?? null)).join('');
        d.setAttribute('aria-label', SLOT_IDS.map((slot) => `${SLOT_NAMES[slot]}: ${modDef(slotOf(sp, slot))?.name ?? 'leer'}`).join(', '));
      }
      for (const box of o.querySelectorAll<HTMLElement>('.field[data-f]')) {
        const sp = box.dataset.sp as Species, f = box.dataset.f as FieldId;
        const i = box.querySelector('input')!;
        if (document.activeElement !== i) i.value = String(valueOf(sp, f));
        const on = isChanged(sp, f);
        box.classList.toggle('on', on);
        box.querySelector<HTMLElement>('[data-base]')!.textContent = on ? `Grundwert ${baseValue(sp, f)}` : '';
        const [minus, plus] = box.querySelectorAll<HTMLButtonElement>('.pm');
        minus.disabled = valueOf(sp, f) <= FIELDS[f].min;
        plus.disabled = valueOf(sp, f) >= FIELDS[f].max;
      }
      for (const r of o.querySelectorAll<HTMLButtonElement>('[data-reset]')) r.disabled = !isChanged(r.dataset.reset as Species);
      for (const m of o.querySelectorAll<HTMLElement>('[data-more]')) {
        const sp = m.dataset.more as Species;
        m.classList.toggle('on', Object.keys(patchOf(sp)).some((k) => k !== 'hp' && k !== 'dmg'));
      }
      o.querySelector<HTMLButtonElement>('[data-all]')?.toggleAttribute('disabled', !anyChanged());
      if (!view) return;
      const sp = view;
      const slots = o.querySelector<HTMLElement>('[data-slots]');
      if (slots) slots.innerHTML = slotsHtml(sp);
      const b = behaviourOf(sp), bc = isBehaviourChanged(sp);
      const behave = o.querySelector<HTMLElement>('.behave')!;
      behave.classList.toggle('on', bc);
      for (const btn of behave.querySelectorAll<HTMLButtonElement>('.opt')) {
        const on = btn.dataset.b === b;
        btn.classList.toggle('sel', on);
        btn.setAttribute('aria-pressed', String(on));
      }
      behave.querySelector<HTMLElement>('[data-base-b]')!.textContent = bc ? `Grundwert ${BEHAVIOUR_NAMES[baseBehaviour(sp)]}` : '';
      behave.querySelector<HTMLElement>('[data-bhint]')!.textContent = BEHAVIOUR_HINTS[b];
      // the variant and colour buttons; the note says when the variant keeps its own colour (the rule: aliens.ts `paintOf`)
      const vNow = variantOf(sp), fNow = farbeChoiceOf(sp);
      for (const btn of o.querySelectorAll<HTMLButtonElement>('[data-variant]')) { const on = btn.dataset.variant === vNow; btn.classList.toggle('sel', on); btn.setAttribute('aria-pressed', String(on)); }
      for (const btn of o.querySelectorAll<HTMLButtonElement>('[data-farbe]')) { const on = btn.dataset.farbe === fNow; btn.classList.toggle('sel', on); btn.setAttribute('aria-pressed', String(on)); }
      const fnote = o.querySelector<HTMLElement>('[data-farbe-note]');
      if (fnote) {
        const name = FARBEN[farbeFor(SPECIES[sp].farbe)].name;
        fnote.textContent = vNow === 'elite' ? `Elite bleibt gold – die Farbe (${name}) gilt, sobald du eine andere Variante wählst.`
          : vNow === 'hypnose' ? `Hypnose bleibt lila – die Farbe (${name}) gilt, sobald du eine andere Variante wählst.`
            : vNow === 'gemischt' ? `Die Farbe (${name}) tragen Standard und Blutung; Elite bleibt gold, Hypnose lila.`
              : vNow === 'blutung' ? `Blutung trägt die Farbe (${name}), dazu Blut an den Zwickern.` : '';
        fnote.closest('.looks')?.classList.toggle('fixed', vNow === 'elite' || vNow === 'hypnose');
      }
      const fly = o.querySelector<HTMLInputElement>('[data-flag="flies"]')!;
      fly.checked = flagOf(sp, 'flies');
      const fc = isFlagChanged(sp, 'flies');
      fly.closest('.flag')!.classList.toggle('on', fc);
      o.querySelector<HTMLElement>('[data-base-flag]')!.textContent = fc ? `Grundwert ${baseFlag(sp, 'flies') ? 'ja' : 'nein'}` : '';
    };
    sync();

    const clearNote = () => { const n = o.querySelector('[data-note]'); if (n) n.textContent = ''; };
    const nudge = (box: HTMLElement, dir: number) => {
      const sp = box.dataset.sp as Species, f = box.dataset.f as FieldId;
      setField(sp, f, valueOf(sp, f) + dir * FIELDS[f].step);
      sync();
    };
    // press and hold keeps counting
    let hold = 0, held = 0;
    const stop = () => { clearTimeout(hold); clearInterval(held); };
    o.addEventListener('pointerdown', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.pm');
      if (!b || b.disabled) return;
      stop();
      const box = b.closest<HTMLElement>('.field')!, dir = Number(b.dataset.d);
      this.audio.play('tap', 0.6, dir > 0 ? 1.15 : 0.95);
      nudge(box, dir);
      hold = window.setTimeout(() => { held = window.setInterval(() => nudge(box, dir), 70); }, 420);
    });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) o.addEventListener(t, stop, true);
    o.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      const b = t.closest<HTMLButtonElement>('.pm');
      if (b) { if (ev.detail === 0 && !b.disabled) nudge(b.closest<HTMLElement>('.field')!, Number(b.dataset.d)); return; }
      const r = t.closest<HTMLElement>('[data-reset]');
      if (r) { this.audio.play('tap'); resetAlien(r.dataset.reset as Species); clearNote(); sync(); return; }
      if (t.closest('[data-all]')) { this.audio.play('tap'); resetAll(); clearNote(); sync(); return; }
      const more = t.closest<HTMLElement>('[data-more]');
      if (more) { this.audio.play('tap', 0.8, 1.1); show(more.dataset.more as Species); return; }
      if (t.closest('[data-back]')) { this.audio.play('tap', 0.8, 0.9); show(null); return; }
      const slotBtn = t.closest<HTMLElement>('[data-slot]');
      if (slotBtn && view) {
        const slot = slotBtn.dataset.slot as SlotId;
        this.audio.play('tap', 0.8, 1.1);
        openSlot = openSlot === slot ? null : slot;
        sync();
        if (openSlot) o.querySelector(`[data-slot-box="${slot}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
      const pickMod = t.closest<HTMLElement>('[data-mod]');
      if (pickMod && view) {
        this.audio.play(pickMod.dataset.mod ? 'pick' : 'tap', 0.7, 1.05);
        setSlot(view, pickMod.dataset.in as SlotId, pickMod.dataset.mod || null);
        openSlot = null;
        sync();
        return;
      }
      const pickV = t.closest<HTMLElement>('[data-variant]');
      if (pickV && view) {
        this.audio.play(pickV.dataset.variant === 'standard' ? 'tap' : 'pick', 0.7, 1.05);
        setVariant(view, pickV.dataset.variant as VariantChoice);
        sync();
        return;
      }
      const pickF = t.closest<HTMLElement>('[data-farbe]');
      if (pickF && view) {
        this.audio.play(pickF.dataset.farbe === 'gebiet' ? 'tap' : 'pick', 0.7, 1.1);
        setFarbe(view, pickF.dataset.farbe as FarbeChoice);
        sync();
        return;
      }
      const opt = t.closest<HTMLElement>('.opt');
      if (opt && view) {
        this.audio.play('tap', 0.8, 1.05);
        const before = valueOf(view, 'range');
        const range = setBehaviour(view, opt.dataset.b as Behaviour);
        o.querySelector<HTMLElement>('[data-note]')!.textContent = range !== before ? `Reichweite dazu passend auf ${range} gesetzt – du kannst sie ändern.` : '';
        sync();
        return;
      }
      if (t.closest('[data-x]') || t === o) back();
    });
    o.addEventListener('change', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (i.dataset.flag === 'flies' && view) { this.audio.play('tap', 0.7, i.checked ? 1.15 : 0.95); setFlag(view, 'flies', i.checked); sync(); return; }
      const box = i.closest<HTMLElement>('.field[data-f]');
      if (!box) return;
      const sp = box.dataset.sp as Species, f = box.dataset.f as FieldId, n = i.valueAsNumber;
      i.value = String(Number.isFinite(n) ? setField(sp, f, clampField(f, n)) : valueOf(sp, f));
      sync();
    });
    // typing: take a number as soon as it fits (the field is tidied when it is left)
    o.addEventListener('input', (ev) => {
      const i = ev.target as HTMLInputElement;
      const box = i.closest<HTMLElement>('.field[data-f]');
      if (!box || i.type !== 'number') return;
      const f = box.dataset.f as FieldId, n = i.valueAsNumber;
      if (Number.isFinite(n) && n >= FIELDS[f].min && n <= FIELDS[f].max) { setField(box.dataset.sp as Species, f, n); sync(); }
    });
    o.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.target as HTMLElement).matches('input[type="number"]')) (ev.target as HTMLElement).blur(); });
  }

  /** what a choice changes, in numbers */
  private card(o: Offer, sim: Sim) {
    if (o.kind === 'wert') {
      const p = PERKS[o.perk];
      const s = sim.stats();
      const change = o.perk === 'leben' ? [String(sim.main.max), String(sim.main.max + 35)] : o.perk === 'kraft' ? [nice(Math.round(s.schaden)), nice(Math.round(s.schaden + 2))] : o.perk === 'krit' ? [`${Math.round(s.krit * 100)} %`, `${Math.round(s.krit * 100 + 10)} %`] : [`${Math.round(s.tempo * 100)} %`, `${Math.round(s.tempo * 100 + 15)} %`];
      return { colour: p.colour, rank: 'Verstärkung', tier: 0, name: p.name, text: p.text, art: ICON[o.perk](), change };
    }
    const d = PARTS[o.part];
    const art = `<img src="${this.art.part[o.part]}" alt="">`;
    const dmg = (lv: number) => String(Math.round(sim.stats().schaden * d.power * (1 + 0.45 * (lv - 1))));
    if (o.kind === 'neu') return { colour: d.colour, rank: 'Neues Körperteil', tier: 2, name: d.name, text: d.intro, art, change: ['Schaden', dmg(1)] };
    return { colour: d.colour, rank: `Stufe ${o.to}`, tier: o.to === 3 ? 2 : 1, name: d.name, text: d.up[o.to - 2], art, change: [dmg(o.to - 1), dmg(o.to)] };
  }

  /** the treasure moment: three pods fall in, burst open, one is taken */
  levelUp(offers: Offer[], level: number, sim: Sim, done: (o: Offer) => void) {
    const cards = offers.map((of, i) => {
      const c = this.card(of, sim);
      return `<button class="pick t${c.tier}" style="--c:${c.colour};--i:${i}" data-i="${i}">
        <span class="rays"></span><span class="shine"></span>
        <span class="rank">${c.rank}</span>
        <span class="art">${c.art}</span>
        <span class="info"><b>${c.name}</b><span class="what">${c.text}</span>
        <span class="delta"><s>${c.change[0]}</s><i>›</i><u>${c.change[1]}</u></span></span>
      </button>`;
    }).join('');
    const o = this.open(`<div class="sunburst"></div><div class="lvlhead"><small>Level ${level}</small><h1>${'Level up!'.split('').map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('')}</h1><p>Was soll dir wachsen?</p></div><div class="picks">${cards}</div>`, 'levelup', false);
    const list = [...o.querySelectorAll<HTMLElement>('.pick')];
    this.root.classList.add('treasure');
    list.forEach((card, i) => {
      const colour = card.style.getPropertyValue('--c');
      setTimeout(() => {
        if (this.overlay !== o) return;
        this.audio.play('reveal', 0.8, 1 + i * 0.12);
        const [x, y] = centre(card);
        this.fx.flash(x, y, card.offsetWidth * 0.8, card.offsetHeight * 0.6, colour, 1.2, 0.6, 'overlay');
        this.fx.rim(card, colour, 46, 'overlay');
        this.fx.trace(card, colour, 0.55, 0.9, 0, 'overlay');
        this.fx.halo(card, colour, offers[i].kind === 'neu' ? 0.34 : 0.18, 'overlay', 0.2);
      }, 420 + i * 170);
    });
    let ready = false;
    setTimeout(() => { ready = true; }, 750);
    o.addEventListener('click', (ev) => {
      const card = (ev.target as HTMLElement).closest<HTMLElement>('.pick');
      if (!card || !ready) return;
      ready = false;
      const i = Number(card.dataset.i);
      const colour = card.style.getPropertyValue('--c');
      this.audio.play('pick');
      card.classList.add('chosen');
      list.forEach((c) => c !== card && c.classList.add('gone'));
      const [x, y] = centre(card);
      this.fx.forget('overlay');
      this.fx.burst(x, y, colour, 90, 640);
      this.fx.flare(x, y, 190, colour, 0.7);
      this.fx.rim(card, '#fff1c8', 40);
      setTimeout(() => {
        const [cx, cy] = centre(card);
        this.fx.fly([cx, cy], () => [window.innerWidth / 2, window.innerHeight * 0.46], colour, 60, '', 0.65);
        this.close(false);
        this.root.classList.remove('treasure');
        done(offers[i]);
      }, 430);
    });
  }

  /** the name of what just grew, while it shows itself */
  encore(o: Offer | null) {
    this.root.classList.toggle('cinema', !!o);
    this.root.classList.remove('treasure');
    this.root.querySelector('.encore')?.remove();
    if (!o) return;
    const name = o.kind === 'wert' ? PERKS[o.perk].name : PARTS[o.part].name;
    const colour = o.kind === 'wert' ? PERKS[o.perk].colour : PARTS[o.part].colour;
    const sub = o.kind === 'neu' ? 'gewachsen!' : o.kind === 'stufe' ? `Stufe ${o.to}!` : 'aktiviert!';
    const e = el(`<div class="encore" style="--c:${colour}"><b>${name}</b><span>${sub}</span></div>`);
    this.root.appendChild(e);
    requestAnimationFrame(() => {
      const [x, y] = centre(e);
      this.fx.flash(x, y, 190, 50, colour, 1, 0.8);
      this.fx.burst(x, y, colour, 30, 380);
    });
  }

  results(sim: Sim, win: boolean) {
    const entries = (Object.entries(sim.damage) as [Source, number][]).sort((a, c) => c[1] - a[1]);
    const top = entries[0]?.[1] ?? 1;
    const rows = entries.map(([s, v], i) => {
      const colour = s === 'sterne' || s === 'glut' ? ARTEFACTS[s].colour : PARTS[s].colour;
      const icon = s === 'sterne' || s === 'glut' ? ICON[s]() : `<img src="${this.art.part[s]}" alt="">`;
      return `<div class="rrow" style="--c:${colour};--i:${i};--k:${v / top}">${icon}<span>${SOURCE_NAMES[s]}</span><div><i></i></div><b data-n="${v}">0</b></div>`;
    }).join('');
    const o = this.open(`<div class="sunburst"></div><div class="card glass wide result ${win ? 'win' : 'lose'}">
      <h1>${win ? 'Gebiet erobert!' : 'Zerplatzt!'}</h1>
      <img class="hero" src="${this.art.heroWith(sim.parts)}" alt="">
      <div class="facts"><div><b>${clock(sim.time)}</b><span>Zeit</span></div><div><b>${sim.kills}</b><span>besiegt</span></div><div><b>${sim.level}</b><span>Level</span></div><div><b>${sim.dna}</b><span>DNA</span></div></div>
      <h4>Schaden je Körperteil</h4>${rows}
      <button class="big" data-x><span>Nochmal spielen</span></button>
      <button class="to-lobby" data-lobby><span>${ICON.planet()}</span>Zur Lobby</button></div>`, 'sheet end', false);
    const card = o.querySelector<HTMLElement>('.card')!;
    this.root.classList.add('treasure');
    this.herald.clear();
    this.nums.clear();
    setTimeout(() => {
      this.fx.trace(card, win ? '#ffd76a' : '#ff6a8a', 1.1, 1.2, 0, 'overlay');
      const w = window.innerWidth;
      if (win) for (let i = 0; i < 6; i++) this.fx.burst(w * (0.15 + Math.random() * 0.7), window.innerHeight * (0.1 + Math.random() * 0.3), ['#ffd76a', '#ff7ac0', '#7affd0', '#8ac8ff'][i % 4], 44, 480, 'overlay', i * 0.22);
    }, 250);
    const nums = [...o.querySelectorAll<HTMLElement>('[data-n]')];
    const t0 = performance.now();
    const count = () => {
      const k = Math.min(1, (performance.now() - t0 - 500) / 900);
      for (const n of nums) n.textContent = String(Math.round(Number(n.dataset.n) * Math.max(0, k)));
      if (k < 1 && this.overlay === o) requestAnimationFrame(count);
    };
    count();
    o.querySelector('[data-x]')!.addEventListener('click', () => { this.audio.play('tap'); this.close(false); this.h.restart(); });
    o.querySelector('[data-lobby]')!.addEventListener('click', () => { this.audio.play('tap'); this.close(false); this.h.lobby(); });
  }

  private sim: Sim | null = null;
  bind(sim: Sim) {
    this.sim = sim;
    this.cache.clear();
    this.damageRows.clear();
    this.refs.rows.innerHTML = '';
    this.buildKey = '';
    this.lastHp = 1;
    this.keepLabels(new Set());
    this.encore(null);
    this.stage(false);
    this.herald.clear();
    this.nums.clear();
  }

  /** effects keep running while an overlay stands */
  step(dt: number) {
    const c = this.root.classList;
    this.herald.step(dt, !!this.overlay || c.contains('treasure') || c.contains('cinema') || c.contains('away'));
    this.fx.step(dt);
  }
}
