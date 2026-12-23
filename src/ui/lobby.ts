/** The start lobby: the blob's board terminal before a run (it replaces the title picture).
 *
 * This file is the controller. The HUD opens an overlay for it (`Hud.title`), `mount` builds the screen into that overlay and hands back
 * the function that stops everything again, so nothing runs while the lobby is closed: the terminal line, the entrance sparks and the
 * plug-ins are stopped there, and the CSS loops end because the element is removed.
 *
 * The planet choice lives here: the arrows, a swipe on the planet (the plug-in asks for it with `view.go`), the dots and the arrow keys all end in
 * `choose`, which changes the name, the line, the "offen / gesperrt" pill, the lock plaque, the dots and the "Starten" button, lets the terminal
 * say a word and tells the plug-ins. A locked planet cannot be started: the button shows a padlock and answers with a hint in the terminal.
 *
 * Where others attach:
 *   - the planet stage (`.lob-stage`, `data-stage`): the 3D planet (src/ui/lobby3d.ts) is a plug-in; it puts its canvas on the stage, calls
 *     `view.hidePlaceholder()` once it draws, and learns about the arrows through `view.onPlanet`. The planets themselves are `PLANETS` in lobbydata.ts.
 *   - the tiles (`TILES` in lobbydata.ts): a tile with an action loses its "bald" sign and a tap runs the action instead of the terminal notice.
 *     Every tile has one from the start: the help opens its sheet, all the others ask `hooks.page` for their preview page
 *     (src/ui/lobbyseiten.ts, one module per page in src/ui/seiten/). The alien workshop is no player tile: it lives in the game master's area.
 *   - the game master (`hooks.gm`, src/ui/gm.ts): no button shows the way. Holding the brand for about 1.2 s (a ring fills; letting go or moving away
 *     stops it) or Ctrl/Cmd+Shift+G on a desk asks the HUD for the game master's area (the code sheet first, unless this device is unlocked). `setAction(id, open)` swaps a tile's page for another; `null` takes it away (the tile
 *     shows "bald" and the terminal says what is coming).
 *   - the player (`setProfile`, `setWallet`): name, level, unlocked blobs, points and crystals.
 * The big "Starten" button does exactly what "Landen" did on the title (`hooks.start`), on an open planet. */
import type { Audio } from '../audio/audio.ts';
import { ICON, type Portraits } from './icons.ts';
import type { UiFx } from './uivfx/fx.ts';
import { CURRENCIES, PLANETS, START_STATE, TERMINAL, TILES, canStart, planetTitle, standStempel, stepIndex, stepsTo, tileAlone, tileSlot, unlockHint, type CurrencyId, type LobbyState, type PlanetDef, type TileDef, type TileId } from './lobbydata.ts';
import { CURRENCY_ICON, TILE_ICON, chevron, lock, speaker } from './lobbyicons.ts';
import { planetMarkup } from './lobbyplanet.ts';
import './lobby.css';

export interface LobbyHooks {
  /** the big button: closes the lobby and starts the run, as "Landen" always did */
  start(): void;
  /** the hidden way to the game master (holding the brand, Ctrl/Cmd+Shift+G): the code sheet or, when this device is unlocked, the area itself */
  gm(): void;
  /** the settings sheet; "Fertig" brings the player back here */
  settings(): void;
  /** the short help "So spielst du" */
  help(): void;
  /** the preview page of a tile (src/ui/lobbyseiten.ts); its "Zurück" brings the player back here */
  page(id: TileId): void;
}

export interface LobbyDeps { audio: Audio; fx: UiFx; art: Portraits; hooks: LobbyHooks }

/** what a plug-in gets each time the lobby is built */
export interface LobbyView {
  /** the planet stage: put the 3D planet in here */
  readonly stage: HTMLElement;
  /** the planet that is chosen now */
  readonly planet: PlanetDef;
  /** its place in `PLANETS` */
  readonly index: number;
  /** the stand-in planet steps aside (the 3D planet has taken over) */
  hidePlaceholder(): void;
  /** ... and comes back (the 3D planet cannot draw any more) */
  showPlaceholder(): void;
  /** another planet was chosen (arrows, swipe, dots or keys); `dir` is -1 / +1 for the way the arrow pointed, 0 for a jump */
  onPlanet(fn: (planet: PlanetDef, index: number, dir: number) => void): void;
  /** ask for the next (+1) or the previous (-1) planet, as a swipe on the planet does */
  go(dir: number): void;
  /** the terminal prints a short line */
  say(text: string): void;
}
/** may return a function that is called when the lobby goes away (stop drawing there) */
export type LobbyPlugin = (view: LobbyView) => void | (() => void);

interface Live { stop(): void; paint(): void }

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const nice = (n: number) => n.toLocaleString('de-DE');
const subOf = (t: TileDef, s: Readonly<LobbyState>) => (typeof t.sub === 'function' ? t.sub(s) : t.sub);

/** "Stand 13.12. 16:40": when this build was made (vite writes the time in, vite.config.ts); the tools in Node have none */
const STAMP = standStempel(typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : undefined);
/** how long the brand has to be held for the game master */
export const GM_HOLD_MS = 1200;
/** the ring that fills round the brand while it is held (a capsule drawn with one stroke; CSS lets its dash run out in GM_HOLD_MS) */
const HOLD_RING = '<svg class="lob-hold" viewBox="0 0 230 64" preserveAspectRatio="none" aria-hidden="true"><rect x="3" y="3" width="224" height="58" rx="29" pathLength="100"/></svg>';

/** what the sound button gives back when it switches the sound on again: the music setting from before */
let musicBefore = false;

export class Lobby {
  private state: LobbyState = { ...START_STATE };
  private actions = new Map<TileId, () => void>();
  private plugs = new Set<LobbyPlugin>();
  private at = 0;
  private live: Live | null = null;
  private d: LobbyDeps;

  constructor(d: LobbyDeps) {
    this.d = d;
    // the real sheet, then a preview page for every other tile
    this.actions.set('hilfe', () => d.hooks.help());
    for (const t of TILES) if (!this.actions.has(t.id)) this.actions.set(t.id, () => d.hooks.page(t.id));
  }

  get isOpen() { return !!this.live; }
  /** what the lobby knows about the player now (the preview pages read the name and the wallet from it) */
  get player(): Readonly<LobbyState> { return this.state; }
  /** the planet that is chosen now */
  get planet() { return PLANETS[this.at]; }

  setProfile(p: Partial<Pick<LobbyState, 'name' | 'level' | 'blobs'>>) { Object.assign(this.state, p); this.live?.paint(); }
  setWallet(w: Partial<Record<CurrencyId, number>>) { Object.assign(this.state, w); this.live?.paint(); }
  /** gives a tile its page; `null` takes it away again (the tile shows "bald" once more) */
  setAction(id: TileId, action: (() => void) | null) {
    if (action) this.actions.set(id, action); else this.actions.delete(id);
    this.live?.paint();
  }
  /** a plug-in runs each time the lobby is built; the returned function undoes it again. */
  plug(fn: LobbyPlugin) { this.plugs.add(fn); return () => { this.plugs.delete(fn); }; }

  private html(on: boolean) {
    const s = this.state, pl = this.planet, art = this.d.art, n = TILES.length;
    const tiles = TILES.map((t, i) => {
      const slot = tileSlot(i, n);
      return `<button class="lob-tile${tileAlone(i, n) ? ' lob-alone' : ''}${this.actions.has(t.id) ? '' : ' soon'}" type="button" data-tile="${t.id}" data-tone="${t.colour}" style="--c:${t.colour};--i:${i};--col:${slot.col};--row:${slot.row}">`
        + `<span class="lob-ico">${TILE_ICON[t.id](art)}</span><span class="lob-txt"><b>${t.name}</b><small>${esc(subOf(t, s))}</small></span><em class="lob-soon">bald</em></button>`;
    }).join('');
    const wallet = CURRENCIES.map((c) => `<button class="lob-cur glass" type="button" data-cur="${c.id}" data-tone="${c.colour}" style="--c:${c.colour}" aria-label="${c.name}: ${nice(s[c.id])}">`
      + `<span class="lob-cico">${CURRENCY_ICON[c.id]()}</span><span class="lob-num"><b data-n>${nice(s[c.id])}</b><small>${c.name}</small></span></button>`).join('');
    // the dots under the planet: one per planet, the chosen one lies long and glows; a locked planet's dot is dimmer
    const dots = PLANETS.map((p, i) => `<button class="lob-dot${i === this.at ? ' on' : ''}${p.open ? '' : ' shut'}" type="button" data-lob="goto" data-i="${i}" data-tone="${p.look.glow}" style="--c:${p.look.glow}" aria-label="${esc(planetTitle(p))}${p.open ? '' : ' (gesperrt)'}"${i === this.at ? ' aria-current="true"' : ''}><i></i></button>`).join('');
    return `<div class="lob-bg" aria-hidden="true"></div>
      <div class="lob-body" role="main" aria-label="Start-Lobby">
        <header class="lob-head">
          <div class="lob-profile glass"><span class="lob-avatar"><img src="${art.hero}" alt=""></span><span class="lob-who"><b data-name>${esc(s.name)}</b><em data-level>Stufe ${s.level}</em></span></div>
          <div class="lob-wallet" role="group" aria-label="Währungen">${wallet}</div>
          <div class="lob-brand" data-gm-hold aria-hidden="true">UMA <b>Blob</b>${HOLD_RING}</div>
          <div class="lob-tools">
            <button class="lob-orb${on ? '' : ' off'}" type="button" data-lob="sound" data-tone="#ffd9ee" aria-pressed="${on}" aria-label="${on ? 'Ton ausschalten' : 'Ton einschalten'}">${speaker(on)}</button>
            <button class="lob-orb" type="button" data-lob="settings" data-tone="#ffd9ee" aria-label="Einstellungen">${ICON.gear()}</button>
          </div>
        </header>
        <div class="lob-main" style="--rows:${tileSlot(0, n).rows}">
          <div class="lob-center">
            <section class="lob-screen" aria-label="Planetenwahl">
              <div class="lob-console">
                <span class="lob-leds" aria-hidden="true"><i></i><i></i><i></i></span>
                <p class="lob-type"><span class="lob-sr" role="status" data-said></span><span aria-hidden="true"><b>&gt;</b> <span data-type></span><i class="lob-caret"></i></span></p>
              </div>
              <div class="lob-stage" data-stage data-planet="${pl.id}" data-open="${pl.open}" style="--p-glow:${pl.look.glow}">
                <button class="lob-arrow" type="button" data-lob="prev" data-tone="#b8fff0" aria-label="Voriger Planet">${chevron('left')}</button>
                ${planetMarkup(pl)}
                <button class="lob-arrow" type="button" data-lob="next" data-tone="#b8fff0" aria-label="Nächster Planet">${chevron('right')}</button>
                <i class="lob-corner tl"></i><i class="lob-corner tr"></i><i class="lob-corner bl"></i><i class="lob-corner br"></i>
                <div class="lob-lock${pl.open ? '' : ' on'}" data-lock><span class="lob-lock-ico">${lock()}</span><span class="lob-lock-txt" data-lockhint>${esc(unlockHint(pl))}</span></div>
                <div class="lob-dots" role="group" aria-label="Planeten">${dots}</div>
              </div>
              <div class="lob-name"><b data-pname>${planetTitle(pl)}</b><p><span class="lob-open${pl.open ? '' : ' shut'}"><i></i>${pl.open ? 'offen' : 'gesperrt'}</span><small data-psub>${pl.sub}</small></p></div>
            </section>
            <button class="lob-go${canStart(pl) ? '' : ' locked'}" type="button" data-go data-tone="#ff7ab0" aria-disabled="${!canStart(pl)}"><span class="lob-go-face"><span class="lob-go-skin" aria-hidden="true"><i></i></span><span class="lob-go-text"><span class="lob-go-ico" data-goico>${canStart(pl) ? ICON.play() : lock()}</span>Starten</span></span></button>
          </div>
          ${tiles}
        </div>
        <footer class="lob-foot"><span class="lob-mark" data-gm-hold aria-hidden="true">UMA <b>Blob</b>${HOLD_RING}</span><small class="lob-stamp" data-stamp>${esc(STAMP)}</small></footer>
      </div>`;
  }

  /** Builds the lobby into `root` (the overlay the HUD opened). `quick`: the player comes back from a sheet, so the build-up is short and the terminal does not type.
   * Returns the function that stops everything the lobby started. */
  mount(root: HTMLElement, quick = false): () => void {
    this.live?.stop();
    const d = this.d, { audio, fx } = d;
    const fine = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
    const soundOn = () => audio.sfxOn || audio.musicOn;
    root.dataset.leave = '620';
    root.classList.toggle('quick', quick);
    root.innerHTML = this.html(soundOn());
    const one = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
    const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
    const stage = one('[data-stage]');

    const timers = new Set<number>();
    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    };

    // ---- the terminal line: types, then waits; a notice goes back to the quiet line after a while
    const typed = one('[data-type]'), said = one('[data-said]'), line = one('.lob-type');
    let typing = 0, revert = 0, follow = 0;
    const idle = () => TERMINAL.idle(this.planet);
    const say = (text: string, o: { instant?: boolean; back?: number; tone?: string } = {}) => {
      window.clearInterval(typing);
      window.clearTimeout(revert);
      window.clearTimeout(follow);
      said.textContent = text;
      if (o.tone) line.style.setProperty('--tone', o.tone); else line.style.removeProperty('--tone');
      line.classList.remove('flash');
      if (!o.instant) { void line.offsetWidth; line.classList.add('flash'); }
      if (o.instant) typed.textContent = text;
      else {
        let k = 0;
        typed.textContent = '';
        typing = window.setInterval(() => {
          typed.textContent = text.slice(0, ++k);
          if (k >= text.length) { window.clearInterval(typing); typing = 0; }
        }, 24);
      }
      if (o.back) revert = window.setTimeout(() => say(idle()), o.back);
    };
    if (quick) say(idle(), { instant: true });
    else { say(TERMINAL.greeting); follow = window.setTimeout(() => say(idle()), 2200); }

    // ---- sound button
    const paintSound = () => {
      const b = one('[data-lob="sound"]'), on = soundOn();
      b.innerHTML = speaker(on);
      b.classList.toggle('off', !on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Ton ausschalten' : 'Ton einschalten');
    };
    const toggleSound = () => {
      if (soundOn()) { musicBefore = audio.musicOn; audio.setSfx(false); audio.setMusic(false); }
      else { audio.setSfx(true); audio.setMusic(musicBefore); audio.play('xp', 0.8); }
      paintSound();
    };

    // ---- planet choice: the arrows, a swipe, the dots and the keys all end in `choose` (with one planet the arrows only answer)
    const listeners: ((p: PlanetDef, i: number, dir: number) => void)[] = [];
    const paintPlanet = (dir: number) => {
      const pl = this.planet;
      one('.lob-planet').outerHTML = planetMarkup(pl);
      stage.dataset.planet = pl.id;
      stage.dataset.open = String(pl.open);
      stage.style.setProperty('--p-glow', pl.look.glow);
      // the name and the line slide in from the side the planet comes from
      const box = one('.lob-name');
      box.style.setProperty('--dir', String(dir || 1));
      box.classList.remove('swap');
      void box.offsetWidth;
      box.classList.add('swap');
      one('[data-pname]').textContent = planetTitle(pl);
      one('[data-psub]').textContent = pl.sub;
      const open = one('.lob-open');
      open.classList.toggle('shut', !pl.open);
      open.lastChild!.textContent = pl.open ? 'offen' : 'gesperrt';
      // the plaque on the stage, the dots and the "Starten" button follow
      const plaque = one('[data-lock]');
      plaque.classList.toggle('on', !pl.open);
      plaque.classList.remove('pop');
      void plaque.offsetWidth;
      if (!pl.open) plaque.classList.add('pop');
      one('[data-lockhint]').textContent = unlockHint(pl);
      const go = one('[data-go]');
      go.classList.toggle('locked', !canStart(pl));
      go.setAttribute('aria-disabled', String(!canStart(pl)));
      one('[data-goico]').innerHTML = canStart(pl) ? ICON.play() : lock();
      all('.lob-dot').forEach((d, i) => {
        d.classList.toggle('on', i === this.at);
        if (i === this.at) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
      });
    };
    const choose = (i: number, dir: number) => {
      if (i === this.at) return;
      this.at = i;
      paintPlanet(dir);
      const pl = this.planet;
      // an open planet gets a bright chime (a little higher with each), a locked one a low, muted tick
      if (pl.open) audio.play('reveal', 0.3, 0.95 + 0.06 * i); else audio.play('tap', 0.35, 0.62);
      say(TERMINAL.arrive(pl), { back: 3800, tone: pl.open ? undefined : '#ffb4c8' });
      for (const fn of listeners) fn(pl, i, dir);
    };
    const turn = (dir: number) => {
      const n = PLANETS.length;
      if (n < 2) {
        const p = one('.lob-planet');
        p.style.setProperty('--dir', String(dir));
        p.classList.remove('bump');
        void p.offsetWidth;
        p.classList.add('bump');
        say(TERMINAL.onlyOne, { back: 3800 });
        return;
      }
      choose(stepIndex(this.at, dir, n), dir);
    };
    /** "Starten" on a locked planet: a dull knock, a few red sparks, a shake and the reason in the terminal */
    const blocked = (el: HTMLElement, x: number, y: number) => {
      audio.play('crack', 0.5, 0.62);
      fx.burst(x, y, '#ff7a9a', 14, 260);
      fx.flash(x, y, 70, 40, '#ff7a9a', 0.7, 0.4);
      say(TERMINAL.blocked(this.planet), { back: 4600, tone: '#ffb4c8' });
      el.classList.remove('nope');
      void el.offsetWidth;
      el.classList.add('nope');
    };

    // ---- tiles: with a page they open it, without one the terminal says what is coming
    const tile = (id: TileId, el: HTMLElement) => {
      const act = this.actions.get(id);
      if (act) { act(); return; }
      const def = TILES.find((t) => t.id === id)!;
      say(TERMINAL.soon(def), { back: 4600, tone: def.colour });
      el.classList.remove('nope');
      void el.offsetWidth;
      el.classList.add('nope');
    };

    // the first touch has to unlock the sound (the browser asks for it)
    const wake = () => { const c = audio.context; if (!c || c.state === 'suspended') audio.unlock(); };

    const onClick = (ev: Event) => {
      const t = (ev.target as Element).closest<HTMLElement>('[data-go], [data-tile], [data-lob], [data-cur]');
      if (!t || !root.contains(t)) return;
      wake();
      const [x, y] = centre(t);
      if (t.hasAttribute('data-go')) {
        if (!canStart(this.planet)) { blocked(t, x, y); return; }
        // exactly what "Landen" did: sparks, a flash, then the HUD closes the lobby and the run starts
        fx.forget('overlay');
        fx.burst(x, y, '#ffd27a', 70, 600);
        fx.flash(x, y, 220, 90, '#ff8ac0', 1.2, 0.7);
        d.hooks.start();
        return;
      }
      const tone = t.dataset.tone ?? '#ffd9ee';
      audio.play('tap', 0.8);
      fx.flash(x, y, 46, 40, tone, 0.7, 0.4);
      fx.burst(x, y, tone, 12, 240);
      const id = t.dataset.tile as TileId | undefined;
      if (id) { tile(id, t); return; }
      const cur = CURRENCIES.find((c) => c.id === t.dataset.cur);
      if (cur) { say(TERMINAL.currency(cur), { back: 4200, tone: cur.colour }); return; }
      switch (t.dataset.lob) {
        case 'prev': turn(-1); break;
        case 'next': turn(1); break;
        case 'goto': { const i = Number(t.dataset.i); if (Number.isInteger(i) && i >= 0 && i < PLANETS.length) choose(i, Math.sign(stepsTo(this.at, i))); break; }
        case 'sound': toggleSound(); break;
        case 'settings': d.hooks.settings(); break;
      }
    };
    root.addEventListener('click', onClick);

    // hover: a light tick and a soft glow, for a mouse only (a finger has no hover)
    let hovered: Element | null = null;
    const hoverable = '.lob-tile, .lob-orb, .lob-arrow, .lob-go, .lob-cur';
    const onOver = (ev: Event) => {
      if (!fine || (ev as PointerEvent).pointerType !== 'mouse') return;
      const t = (ev.target as Element).closest<HTMLElement>(hoverable);
      if (!t || t === hovered) return;
      hovered = t;
      audio.play('tap', 0.16, 1.7);
      const [x, y] = centre(t);
      fx.flash(x, y, t.offsetWidth * 0.55, t.offsetHeight * 0.55, t.dataset.tone ?? '#ffd9ee', 0.3, 0.45, 'overlay');
    };
    const onOut = (ev: Event) => {
      const t = (ev.target as Element).closest<HTMLElement>(hoverable);
      if (t && t === hovered && !t.contains((ev as PointerEvent).relatedTarget as Node | null)) hovered = null;
    };
    root.addEventListener('pointerover', onOver);
    root.addEventListener('pointerout', onOut);
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as Node;
      if (t !== document.body && !root.contains(t)) return;
      // the game master's keys on a desk (never while a field of somebody else, the chat, has the focus: that is caught above)
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.key === 'g' || ev.key === 'G')) { ev.preventDefault?.(); if (!ev.repeat) d.hooks.gm(); return; }
      if (ev.key === 'ArrowLeft') turn(-1);
      else if (ev.key === 'ArrowRight') turn(1);
      else if (ev.key === 'Enter' && t === document.body) one('[data-go]').click();
    };
    window.addEventListener('keydown', onKey);

    // ---- the build-up: a ring of light round the screen, a flare where the planet comes up, a few sparks on the tiles
    if (!quick) {
      later(780, () => {
        fx.trace(one('.lob-screen'), '#7affd8', 0.8, 0.5, 0, 'overlay');
        // the middle of the stage (the stand-in planet may be hidden by now, and the 3D one is a canvas)
        const [x, y] = centre(stage);
        fx.flare(x, y - stage.clientHeight * 0.05, 150, '#b8fff0', 0.7, 'overlay');
      });
      all('.lob-tile').forEach((el, i) => later(560 + i * 55, () => {
        const [x, y] = centre(el);
        fx.burst(x, y, el.dataset.tone ?? '#ffffff', 7, 200, 'overlay');
      }));
    }
    // the big button breathes a light (it stands until the lobby closes)
    fx.halo(one('[data-go]'), '#ff7ab0', 0.5, 'overlay', quick ? 0.2 : 0.9);

    // ---- the hidden way to the game master: hold the brand (a ring fills); letting go, moving away or another finger stops it
    let holdTimer = 0, holdEl: HTMLElement | null = null, holdX = 0, holdY = 0;
    const holdStop = () => {
      window.clearTimeout(holdTimer);
      holdTimer = 0;
      holdEl?.classList.remove('holding');
      holdEl = null;
    };
    const onHoldDown = (ev: Event) => {
      const p = ev as PointerEvent;
      const el = (ev.target as Element).closest<HTMLElement>('[data-gm-hold]');
      if (!el || !root.contains(el) || (typeof p.button === 'number' && p.button > 0)) { holdStop(); return; }
      holdStop();
      holdEl = el; holdX = p.clientX ?? 0; holdY = p.clientY ?? 0;
      el.classList.add('holding');
      holdTimer = window.setTimeout(() => {
        const at = holdEl;
        holdStop();
        if (!at) return;
        wake();
        audio.play('reveal', 0.5, 0.8);
        const [x, y] = centre(at);
        fx.flash(x, y, 140, 60, '#7affd8', 0.8, 0.5);
        fx.burst(x, y, '#7affd8', 16, 260);
        d.hooks.gm();
      }, GM_HOLD_MS);
    };
    const onHoldMove = (ev: Event) => {
      if (!holdEl) return;
      const p = ev as PointerEvent;
      if (Math.hypot((p.clientX ?? holdX) - holdX, (p.clientY ?? holdY) - holdY) > 14) holdStop();
    };
    const onHoldEnd = () => { if (holdEl) holdStop(); };
    const onHoldOut = (ev: Event) => {
      if (!holdEl) return;
      const to = (ev as PointerEvent).relatedTarget as Node | null;
      if ((ev.target as Element).closest('[data-gm-hold]') === holdEl && !holdEl.contains(to)) holdStop();
    };
    // a long touch would open the phone's menu or pick the text: not on the brand
    const onMenu = (ev: Event) => { if ((ev.target as Element).closest?.('[data-gm-hold]')) ev.preventDefault(); };
    const HOLD_EVENTS: [string, (ev: Event) => void][] = [['pointerdown', onHoldDown], ['pointermove', onHoldMove], ['pointerup', onHoldEnd], ['pointercancel', onHoldEnd], ['pointerout', onHoldOut], ['contextmenu', onMenu]];
    for (const [type, fn] of HOLD_EVENTS) root.addEventListener(type, fn);

    // ---- plug-ins (the 3D planet)
    const current = () => this.planet;
    const atNow = () => this.at;
    const view: LobbyView = {
      stage,
      get planet() { return current(); },
      get index() { return atNow(); },
      hidePlaceholder: () => stage.classList.add('taken'),
      showPlaceholder: () => stage.classList.remove('taken'),
      onPlanet: (fn) => { listeners.push(fn); },
      go: (dir) => turn(dir),
      say: (text) => say(text, { back: 3600 }),
    };
    const gone: (() => void)[] = [];
    // a plug-in that fails (the 3D planet in a browser that cannot) never takes the lobby with it: the CSS planet stays
    for (const p of this.plugs) {
      try { const g = p(view); if (typeof g === 'function') gone.push(g); }
      catch (e) { console.warn('lobby: a plug-in failed, the CSS planet stays', e); stage.classList.remove('taken'); }
    }

    // ---- when the player, the wallet or a tile's page changes while the lobby stands
    const paint = () => {
      const s = this.state;
      one('[data-name]').textContent = s.name;
      one('[data-level]').textContent = `Stufe ${s.level}`;
      for (const c of CURRENCIES) {
        const b = one(`[data-cur="${c.id}"]`);
        b.querySelector('[data-n]')!.textContent = nice(s[c.id]);
        b.setAttribute('aria-label', `${c.name}: ${nice(s[c.id])}`);
      }
      for (const el of all('[data-tile]')) {
        const t = TILES.find((v) => v.id === el.dataset.tile)!;
        el.classList.toggle('soon', !this.actions.has(t.id));
        el.querySelector('small')!.textContent = subOf(t, s);
      }
    };

    const live: Live = {
      paint,
      stop: () => {
        window.clearInterval(typing);
        window.clearTimeout(revert);
        window.clearTimeout(follow);
        window.removeEventListener('keydown', onKey);
        root.removeEventListener('click', onClick);
        root.removeEventListener('pointerover', onOver);
        root.removeEventListener('pointerout', onOut);
        holdStop();
        for (const [type, fn] of HOLD_EVENTS) root.removeEventListener(type, fn);
        for (const id of timers) window.clearTimeout(id);
        timers.clear();
        for (const g of gone) { try { g(); } catch (e) { console.warn('lobby: a plug-in did not stop cleanly', e); } }
        if (this.live === live) this.live = null;
      },
    };
    this.live = live;
    return live.stop;
  }
}
