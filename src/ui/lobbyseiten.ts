/** The preview pages of the start lobby: what a tile opens (Blobs, UMA-Dex, Freunde, Rangliste, Erfolge, Talentbaum, Punkte-Shop, Skin-Shop).
 *
 * Each page is a module in `src/ui/seiten/` (one `SeiteDef`: a sentence, what is coming, a sketch). This file is the frame that is the same for all of them
 * and the controller that runs it:
 *   - `SEITEN` is the list of pages; `seitenHtml` builds one (head with the big symbol and the name, "Das kommt hier hin", the sketch with its "Vorschau" sign
 *     and a note, the way back) as a plain string, so tools/seiten-check.mts can build every page in Node,
 *   - `mountSeite` puts a page into the overlay the HUD opened for it (`Hud.page`), listens for the way back (the button on top, the button at the foot,
 *     a tap beside the page, Esc) and returns the function that stops everything again,
 *   - a page with a part of its own (`SeiteDef.own`, so far only Blobs) fills the left card and the top of the right column itself; `mountSeite` runs
 *     its `mount`, hands it the keys other than Esc and stops it with the page. All other pages look and work exactly as before,
 *   - the HUD opens the page like the help or the workshop (`dataset.fromLobby`): the lobby steps aside (its 3D planet is parked there, src/ui/lobby3d.ts)
 *     and "Zurück" brings it back in its quick build-up.
 * Look: src/ui/lobbyseiten.css. A sketch has no buttons: a tap on a dimmed part only answers with a dull tick and a little shake. */
import type { Audio } from '../audio/audio.ts';
import type { Portraits } from './icons.ts';
import type { UiFx } from './uivfx/fx.ts';
import { TILES, type LobbyState, type TileDef } from './lobbydata.ts';
import { TILE_ICON, chevron } from './lobbyicons.ts';
import { seite as blobs } from './seiten/blobs.ts';
import { seite as erfolge } from './seiten/erfolge.ts';
import { seite as freunde } from './seiten/freunde.ts';
import { seite as punkteshop } from './seiten/punkteshop.ts';
import { esc, type SeiteDef, type SeitenId, type SeitenTeil } from './seiten/rahmen.ts';
import { seite as rangliste } from './seiten/rangliste.ts';
import { seite as skinshop } from './seiten/skinshop.ts';
import { seite as talente } from './seiten/talente.ts';
import { seite as uma } from './seiten/uma.ts';
import './lobbyseiten.css';

export type { SeitenId } from './seiten/rahmen.ts';

/** every tile with a preview page */
export const SEITEN: Readonly<Record<SeitenId, SeiteDef>> = { blobs, uma, freunde, rangliste, erfolge, talente, punkteshop, skinshop };
export const SEITEN_IDS = Object.keys(SEITEN) as SeitenId[];
export const isSeite = (id: string): id is SeitenId => Object.prototype.hasOwnProperty.call(SEITEN, id);

export interface SeitenDeps {
  audio: Audio;
  fx: UiFx;
  art: Portraits;
  /** name, level, points and crystals as the lobby knows them now */
  state: Readonly<LobbyState>;
  /** the way back: the HUD closes the page and the lobby comes up again */
  back(): void;
}

const tileOf = (id: SeitenId): TileDef => TILES.find((t) => t.id === id)!;
const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

/** the whole page as markup */
export function seitenHtml(id: SeitenId, d: Pick<SeitenDeps, 'art' | 'state'>): string {
  const def = SEITEN[id], tile = tileOf(id);
  const ctx = { art: d.art, state: d.state, colour: tile.colour };
  const back = (cls: string) => `<button class="${cls}" type="button" data-back data-tone="${tile.colour}" aria-label="Zurück in die Lobby"><span class="pg-back-ico">${chevron('left')}</span><span class="pg-back-txt">Zurück in die Lobby</span><kbd class="pg-key" aria-hidden="true">Esc</kbd></button>`;
  // a page with a part of its own (Blobs): that part fills the left card and tops the right column; "Das kommt hier hin" moves small into the Vorschau frame
  const own = def.own;
  const coming = own ? '' : `<div class="pg-coming"><h2>Das kommt hier hin</h2><ul>${def.coming.map((c, i) => `<li style="--i:${i}">${esc(c)}</li>`).join('')}</ul></div>`;
  const later = own ? `<ul class="pg-later">${def.coming.map((c, i) => `<li style="--i:${i}">${esc(c)}</li>`).join('')}</ul>` : '';
  return `<div class="pg-bg" aria-hidden="true"></div>
    <div class="pg-body${own ? ' pg-eigen' : ''}" data-body role="main" aria-labelledby="pg-title" style="--c:${tile.colour}">
      <div class="pg-top">${back('pg-back')}</div>
      <div class="pg-col">
        <section class="pg-card" aria-label="${esc(tile.name)}">
          <div class="pg-console"><span class="pg-leds" aria-hidden="true"><i></i><i></i><i></i></span><p class="pg-type" aria-hidden="true"><b>&gt;</b> ${esc(tile.name)} · ${own ? 'Übersicht' : 'Vorschau'}<i class="pg-caret"></i></p></div>
          <header class="pg-head">
            <span class="pg-symbol" aria-hidden="true">${TILE_ICON[id](d.art)}</span>
            <div class="pg-title"><h1 id="pg-title">${esc(tile.name)}</h1><p>${esc(def.lead)}</p></div>
          </header>
          ${own ? own.card(ctx) : coming}
        </section>
        <div class="pg-side">
        ${own ? own.side(ctx) : ''}
        <section class="pg-view" aria-label="Vorschau: ${esc(def.label)}">
          <div class="pg-bar"><h2>${own ? 'Das kommt hier hin' : 'Ausblick'}</h2><span class="pg-tag"><i></i>Vorschau</span></div>
          <div class="pg-stage" role="group" aria-label="${esc(def.label)} – noch nicht benutzbar">${later}${def.preview(ctx)}</div>
          <b class="pg-sign" aria-hidden="true">kommt bald</b>
        </section>
        ${def.note ? `<p class="pg-note"><span class="pg-note-dot" aria-hidden="true"></span>${esc(def.note)}</p>` : ''}
        </div>
        ${back('pg-down')}
      </div>
    </div>`;
}

/** Builds the page `id` into `root` (the overlay the HUD opened) and returns the function that stops what it started. */
export function mountSeite(root: HTMLElement, id: SeitenId, d: SeitenDeps): () => void {
  const { audio, fx } = d, tile = tileOf(id);
  const fine = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  root.innerHTML = seitenHtml(id, d);
  root.dataset.seite = id;
  const timers = new Set<number>();
  const later = (ms: number, fn: () => void) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  let leaving = false;
  const leave = (el: Element | null) => {
    if (leaving) return;
    leaving = true;
    audio.play('tap', 0.8);
    if (el) { const [x, y] = centre(el); fx.flash(x, y, 46, 40, tile.colour, 0.7, 0.4); fx.burst(x, y, tile.colour, 12, 240); }
    d.back();
  };
  const wake = () => { const c = audio.context; if (!c || c.state === 'suspended') audio.unlock(); };

  // a page with a part of its own (Blobs) runs it now; if it fails, the page stands without it
  let part: SeitenTeil | null = null;
  const own = SEITEN[id].own;
  if (own) {
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { part = own.mount(root, { audio, fx, colour: tile.colour, calm, later }); }
    catch (e) { console.warn(`lobbyseiten: der eigene Teil der Seite „${tile.name}“ ließ sich nicht starten`, e); part = null; }
  }

  const onClick = (ev: Event) => {
    const at = ev.target as Element;
    if (!root.contains(at) && at !== root) return;
    wake();
    const b = at.closest<HTMLElement>('[data-back]');
    if (b) { leave(b); return; }
    // a tap beside the page (on the dark room around it) goes back too
    if (at === root || at.hasAttribute('data-body') || at.classList.contains('pg-bg')) { leave(null); return; }
    // a dimmed part of the sketch: a dull tick and a little shake, nothing else
    const g = at.closest<HTMLElement>('[data-ghost]');
    if (g) {
      audio.play('tap', 0.35, 0.62);
      g.classList.remove('nope');
      void g.offsetWidth;
      g.classList.add('nope');
    }
  };
  root.addEventListener('click', onClick);

  const onKey = (ev: KeyboardEvent) => {
    if (ev.defaultPrevented) return;
    const t = ev.target as Node;
    if (t !== document.body && !root.contains(t)) return;
    if (ev.key === 'Escape') { leave(root.querySelector('.pg-back')); return; }
    // the page's own keys (Blobs: ←/→); never while leaving, never with a modifier
    if (!part?.key || leaving || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (part.key(ev.key)) ev.preventDefault?.();
  };
  window.addEventListener('keydown', onKey);

  // a mouse over the way back (and over a page's own buttons, `data-hover`): a light tick and a soft glow, as on the lobby's buttons
  let hovered: Element | null = null;
  const HOVER = '[data-back], [data-hover]';
  const onOver = (ev: Event) => {
    if (!fine || (ev as PointerEvent).pointerType !== 'mouse') return;
    const t = (ev.target as Element).closest<HTMLElement>(HOVER);
    if (!t || t === hovered) return;
    hovered = t;
    audio.play('tap', 0.16, 1.7);
    const [x, y] = centre(t);
    fx.flash(x, y, t.offsetWidth * 0.55, t.offsetHeight * 0.55, t.dataset.tone ?? tile.colour, 0.3, 0.45, 'overlay');
  };
  const onOut = (ev: Event) => {
    const t = (ev.target as Element).closest<HTMLElement>(HOVER);
    if (t && t === hovered && !t.contains((ev as PointerEvent).relatedTarget as Node | null)) hovered = null;
  };
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);

  // the way in: a soft chime, a ring of light round the head, a flare at the symbol
  audio.play('reveal', 0.22, 1.1);
  later(380, () => {
    const head = root.querySelector('.pg-card'), sym = root.querySelector('.pg-symbol');
    if (head) fx.trace(head, tile.colour, 0.8, 0.5, 0, 'overlay');
    if (sym) { const [x, y] = centre(sym); fx.flare(x, y, 120, tile.colour, 0.6, 'overlay'); }
  });
  // the first thing a keyboard finds is the way back
  (root.querySelector('.pg-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    if (part) { try { part.stop(); } catch (e) { console.warn('lobbyseiten: der eigene Teil hielt nicht sauber an', e); } part = null; }
    window.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    for (const t of timers) window.clearTimeout(t);
    timers.clear();
  };
}
