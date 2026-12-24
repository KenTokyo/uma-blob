/** Blobs: die drei spielbaren Blobs UMA, PIP und BORK – aufgebaut wie die Planetenwahl der Lobby.
 *
 *  - links der Blob-Wähler: ein großer Blob zwischen zwei Pfeilen ‹ ›, darunter Punkte (einer je Blob), Name, Rolle und die Pillen
 *    „freigeschaltet“ / „gewählt“. Durchklicken mit den Pfeilen, den Punkten, Wischen über den Blob und ←/→ (rundherum, wie bei den Planeten);
 *    jeder Wechsel klingt wie ein Planetenwechsel und sprüht Funken in der Farbe des Blobs. Start auf dem gewählten Blob (`currentHero()`).
 *  - rechts das Profil des gezeigten Blobs: die sieben Werte als Balken (dieselben Zahlen und Balken wie die Karten der Heldenwahl, `heroCard`)
 *    und „Besonderheiten“: Angriff (Name, Nah/Fern, Schaden und Takt), Spezial (Name, Wirkung, Mana und Abklingzeit), Passiv (nur wo es eins gibt).
 *  - „Das kommt hier hin“ steht klein unter dem Profil (der Rahmen legt es dorthin, `SeiteDef.own`).
 * Gewählt (für den Lauf) wird weiter nach „Starten“ in der Heldenwahl (src/ui/heldenwahl.ts); diese Seite zeigt nur und speichert nichts.
 *
 * Der große Blob ist die 3D-Vorschau der Heldenwahl (src/ui/heldenwahl3d.ts) im Einzelmodus (`solo`: nur der gezeigte Blob wird gezeichnet,
 * ein WebGL-Kontext, frei beim Schließen der Seite). Ohne WebGL (oder bis das erste Bild steht) steht dort der CSS-Blob (`cssBlobStyle`).
 * Die Inhalte sind reine Funktionen (`pickerHtml`, `profileHtml`), damit tools/seiten-check.mts sie in Node prüfen kann. */
import { HEROES, HERO_IDS, currentHero, isHero, type HeroId } from '../../game/helden.ts';
import { cssBlobStyle, heroCard, type HeroCard } from '../heldenwahl.ts';
import { startPreviews, type Previews } from '../heldenwahl3d.ts';
import { stepIndex, stepsTo } from '../lobbydata.ts';
import { chevron } from '../lobbyicons.ts';
import { esc, pill, type SeiteDef, type SeitenBuehne, type SeitenTeil } from './rahmen.ts';

const N = HERO_IDS.length;
/** die Farbe der Pfeile (wie in der Lobby) */
const ARROW_TONE = '#b8fff0';
const cardOf = (id: HeroId) => heroCard(HEROES[id]);
const eyes = (c: HeroCard) => '<i></i>'.repeat(c.eyes);
/** der nächste (+1) oder vorige (-1) Blob, rundherum */
export const stepHero = (id: HeroId, dir: number): HeroId => HERO_IDS[stepIndex(HERO_IDS.indexOf(id), Math.sign(dir) || 1, N)];

/** „freigeschaltet“ (alle drei), „gewählt“ nur beim Blob, der in den nächsten Lauf geht */
const tagsHtml = (id: HeroId, chosen: HeroId) => `${pill('freigeschaltet', 'ok')}${id === chosen ? pill('gewählt', 'tip') : ''}`;

/** Der Wähler (linke Karte): großer Blob zwischen den Pfeilen, Punkte, Name, Rolle, Pillen. */
export function pickerHtml(shown: HeroId, chosen: HeroId = currentHero()): string {
  const c = cardOf(shown);
  const dots = HERO_IDS.map((id, i) => {
    const h = cardOf(id), on = id === shown;
    return `<button class="pg-dot${on ? ' on' : ''}" type="button" data-pick-to="${i}" data-hover data-tone="${h.colour}" style="--t:${h.colour}" aria-label="${esc(h.name)} zeigen"${on ? ' aria-current="true"' : ''}><i></i></button>`;
  }).join('');
  const canvases = HERO_IDS.map((id) => `<canvas class="pg-gl${id === shown ? ' on' : ''}" data-pick-gl="${id}"></canvas>`).join('');
  return `<div class="pg-pick" data-pick data-hero="${shown}" style="${cssBlobStyle(c)}">`
    + '<div class="pg-pickstage" data-pick-stage>'
    + `<button class="pg-arrow" type="button" data-pick-go="-1" data-hover data-tone="${ARROW_TONE}" aria-label="Voriger Blob">${chevron('left')}</button>`
    + `<span class="pg-bigblob" data-pick-pic aria-hidden="true"><span class="pg-hero"><span class="pg-hero-body" data-pick-body>${eyes(c)}</span></span>${canvases}</span>`
    + `<button class="pg-arrow" type="button" data-pick-go="1" data-hover data-tone="${ARROW_TONE}" aria-label="Nächster Blob">${chevron('right')}</button>`
    + `<div class="pg-dots" role="group" aria-label="Blobs">${dots}</div>`
    + '</div>'
    + `<div class="pg-pickname" data-pick-name aria-live="polite"><b data-pick-title>${esc(c.name)}</b><small class="pg-role" data-pick-role>${esc(c.role)}</small>`
    + `<span class="pg-tags" data-pick-tags>${tagsHtml(shown, chosen)}</span></div>`
    + '</div>';
}

/** die Besonderheiten: Angriff, Spezial, Passiv (falls vorhanden) */
export function traitsHtml(c: HeroCard): string {
  return `<div class="pg-trait"><small class="pg-trait-k">Angriff</small><p class="pg-trait-n"><b>${esc(c.primary.name)}</b><em class="pg-range">${c.primary.range}</em></p><p class="pg-trait-l">${esc(c.primary.line)}</p></div>`
    + `<div class="pg-trait sp"><small class="pg-trait-k">Spezial</small><p class="pg-trait-n"><b>${esc(c.special.name)}</b></p><p class="pg-trait-l">${esc(c.special.line)}</p><p class="pg-trait-c">${esc(c.special.cost)}</p></div>`
    + (c.passive ? `<div class="pg-trait ps"><small class="pg-trait-k">Passiv</small><p class="pg-trait-n"><b>${esc(c.passive)}</b></p></div>` : '');
}

/** Das Profil (rechte Spalte): Name, Satz, die sieben Werte als Balken, Besonderheiten. */
export function profileHtml(shown: HeroId): string {
  const c = cardOf(shown);
  const rows = c.stats.map((r) => `<li data-stat="${r.key}"><abbr title="${esc(r.name)}">${esc(r.label)}</abbr><span class="pg-meter" aria-hidden="true"><i style="--k:${r.share.toFixed(3)}"></i></span><b>${esc(r.text)}</b></li>`).join('');
  return `<section class="pg-prof" data-prof aria-labelledby="blob-profil" style="${cssBlobStyle(c)}">`
    + `<div class="pg-prof-head"><small class="pg-prof-k">Profil</small><h2 id="blob-profil" data-prof-name>${esc(c.name)}</h2><p data-prof-text>${esc(c.text)}</p></div>`
    + `<div class="pg-prof-sec"><h3>Werte</h3><ul class="pg-stats" data-prof-stats>${rows}</ul></div>`
    + `<div class="pg-prof-sec"><h3>Besonderheiten</h3><div class="pg-traits" data-prof-traits>${traitsHtml(c)}</div></div>`
    + '</section>';
}

const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
/** cssBlobStyle as pairs, to set them on a living element */
const vars = (c: HeroCard) => cssBlobStyle(c).split(';').map((p) => { const at = p.indexOf(':'); return [p.slice(0, at), p.slice(at + 1)] as const; });
/** restarts a CSS animation class */
const replay = (el: HTMLElement, cls: string) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

/** Macht Wähler und Profil lebendig (die Seite steht schon). */
function mountBlobs(root: HTMLElement, b: SeitenBuehne): SeitenTeil {
  const one = (sel: string) => root.querySelector<HTMLElement>(sel);
  const pick = one('[data-pick]'), stage = one('[data-pick-stage]'), pic = one('[data-pick-pic]'), prof = one('[data-prof]');
  if (!pick || !stage || !pic || !prof) return { stop() {} };
  const chosen = currentHero();
  let shown: HeroId = isHero(pick.dataset.hero) ? pick.dataset.hero : chosen;

  // ---- the big 3D blob (one context, only the shown blob is drawn); without it the CSS blob stays
  let previews: Previews | null = null;
  try {
    previews = startPreviews({
      cards: HERO_IDS.map((id) => ({ id, canvas: one(`[data-pick-gl="${id}"]`) as HTMLCanvasElement })),
      css: pic.clientWidth, calm: b.calm, picked: shown, solo: true, maxSide: 420,
      onReady: () => pick.classList.add('gl'),
      onFail: () => { previews = null; pick.classList.remove('gl'); },
    });
  } catch (e) { console.warn('blobs: die 3D-Vorschau ließ sich nicht starten, es bleibt der CSS-Blob', e); previews = null; }
  const onResize = () => previews?.resize(pic.clientWidth);
  window.addEventListener('resize', onResize);

  // ---- painting the shown blob: the chooser, then the profile (bars grow or shrink, the texts slide in from the side the blob comes from)
  const paint = (dir: number) => {
    const c = cardOf(shown);
    for (const el of [pick, prof]) for (const [k, v] of vars(c)) el.style.setProperty(k, v);
    pick.dataset.hero = shown;
    one('[data-pick-body]')!.innerHTML = eyes(c);
    root.querySelectorAll<HTMLElement>('[data-pick-gl]').forEach((cv) => cv.classList.toggle('on', cv.dataset.pickGl === shown));
    root.querySelectorAll<HTMLElement>('[data-pick-to]').forEach((d, i) => {
      const on = HERO_IDS[i] === shown;
      d.classList.toggle('on', on);
      if (on) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
    one('[data-pick-title]')!.textContent = c.name;
    one('[data-pick-role]')!.textContent = c.role;
    one('[data-pick-tags]')!.innerHTML = tagsHtml(shown, chosen);
    one('[data-prof-name]')!.textContent = c.name;
    one('[data-prof-text]')!.textContent = c.text;
    for (const r of c.stats) {
      const row = one(`[data-prof-stats] [data-stat="${r.key}"]`);
      if (!row) continue;
      row.querySelector<HTMLElement>('i')?.style.setProperty('--k', r.share.toFixed(3));
      const v = row.querySelector('b');
      if (v) v.textContent = r.text;
    }
    one('[data-prof-traits]')!.innerHTML = traitsHtml(c);
    for (const el of [pic, one('[data-pick-name]')!, prof]) { el.style.setProperty('--dir', String(dir || 1)); replay(el, 'swap'); }
  };

  /** the CSS blob hops (the 3D one bounces) */
  const hop = () => {
    previews?.select(shown);
    if (!b.calm) { pic.style.setProperty('--dir', '0'); pic.classList.remove('swap'); replay(pic, 'hop'); }
  };

  /** shows blob `i`; `dir` is the way the arrow pointed (-1 / +1). The same blob again only hops. */
  const show = (i: number, dir: number) => {
    const id = HERO_IDS[i];
    if (!id) return false;
    if (id === shown) { hop(); return false; }
    shown = id;
    paint(dir);
    const tone = HEROES[id].look.skin;
    // a bright chime, a little higher with each blob (as with the planets), a flash and sparks in the blob's colour
    b.audio.play('reveal', 0.3, 0.95 + 0.06 * i);
    const [x, y] = centre(pic);
    b.fx.flash(x, y, pic.offsetWidth * 0.45, pic.offsetHeight * 0.45, tone, 0.6, 0.4, 'overlay');
    if (!b.calm) b.fx.burst(x, y, tone, 14, 260, 'overlay');
    previews?.select(id);
    return true;
  };
  const step = (dir: number) => show(HERO_IDS.indexOf(stepHero(shown, dir)), Math.sign(dir) || 1);

  // ---- the arrows and the dots (a tick and a few sparks on the button, as in the lobby)
  const onClick = (ev: Event) => {
    const t = (ev.target as Element).closest<HTMLElement>('[data-pick-go], [data-pick-to]');
    if (!t || !pick.contains(t)) return;
    const tone = t.dataset.tone ?? ARROW_TONE;
    b.audio.play('tap', 0.8);
    const [x, y] = centre(t);
    b.fx.flash(x, y, 46, 40, tone, 0.7, 0.4, 'overlay');
    if (!b.calm) b.fx.burst(x, y, tone, 10, 220, 'overlay');
    if (t.dataset.pickGo) { step(Number(t.dataset.pickGo)); return; }
    const i = Number(t.dataset.pickTo);
    if (Number.isInteger(i) && i >= 0 && i < N) show(i, Math.sign(stepsTo(HERO_IDS.indexOf(shown), i, N)) || 1);
  };
  pick.addEventListener('click', onClick);

  // ---- a swipe over the stage: far enough sideways (or quick) shows the next / the previous blob; a tap on the blob lets it hop
  let down: { id: number; x: number; y: number; t: number } | null = null;
  const stamp = (ev: Event) => ev.timeStamp || (typeof performance === 'object' ? performance.now() : 0);
  const onDown = (ev: Event) => {
    const p = ev as PointerEvent;
    if ((ev.target as Element).closest('button') || (p.pointerType === 'mouse' && p.button > 0)) return;
    down = { id: p.pointerId, x: p.clientX, y: p.clientY, t: stamp(ev) };
    try { stage.setPointerCapture?.(p.pointerId); } catch { /* nothing to capture */ }
  };
  const onUp = (ev: Event) => {
    const p = ev as PointerEvent;
    if (!down || p.pointerId !== down.id) return;
    const dx = p.clientX - down.x, dy = p.clientY - down.y, span = Math.max(1, stamp(ev) - down.t);
    down = null;
    const w = Math.max(1, stage.clientWidth), quick = Math.abs(dx) > 30 && Math.abs(dx) / span > 0.6;
    if ((Math.abs(dx) > Math.max(36, w * 0.16) || quick) && Math.abs(dx) > Math.abs(dy) * 1.2) step(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 8 && pic.contains(ev.target as Node)) { b.audio.play('tap', 0.4, 1.3); hop(); }
  };
  const onCancel = () => { down = null; };
  const SWIPE: [string, (ev: Event) => void][] = [['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onCancel]];
  for (const [type, fn] of SWIPE) stage.addEventListener(type, fn);

  return {
    key(key) {
      if (key === 'ArrowLeft') { step(-1); return true; }
      if (key === 'ArrowRight') { step(1); return true; }
      return false;
    },
    stop() {
      pick.removeEventListener('click', onClick);
      for (const [type, fn] of SWIPE) stage.removeEventListener(type, fn);
      window.removeEventListener('resize', onResize);
      previews?.stop();
      previews = null;
      down = null;
    },
  };
}

export const seite: SeiteDef = {
  id: 'blobs',
  lead: 'Klick dich durch deine Blobs und sieh dir ihre Werte und Besonderheiten an.',
  coming: ['Eigene Namen und Looks für jeden Blob', 'Neue Blobs, die du dir erst verdienen musst', 'Werte, die mit jedem Lauf wachsen'],
  label: 'Was für deine Blobs noch kommt',
  note: 'Gewählt wird nach „Starten“: dort tippst du deinen Blob an und gehst mit „Los“ in den Lauf.',
  // the real part of the page is `own`; the Vorschau frame only holds "Das kommt hier hin"
  preview: () => '',
  own: {
    card: () => pickerHtml(currentHero()),
    side: () => profileHtml(currentHero()),
    mount: mountBlobs,
  },
};
