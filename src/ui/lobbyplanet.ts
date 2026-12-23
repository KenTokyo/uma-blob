/** The stand-in planet of the lobby: a sphere made of CSS and SVG. The real planet is 3D (src/gfx/planets.ts, src/ui/lobby3d.ts); this one shows only
 * while that is not ready and for good when WebGL is missing, so a locked planet looks locked here too (`shut`). It was the placeholder of step 1. Its surface slides under a light that stands still, which reads
 * as turning; a ring goes round it (the back half behind the ball, the front half in front) and a little moon floats beside it.
 * Only the slide of the surface and the float of the whole planet move, both by transform (see lobby.css).
 * The 3D planet takes the stage and hides this one (`LobbyView.hidePlaceholder`). */
import type { PlanetDef } from './lobbydata.ts';

let uid = 0;

/** a small seeded random: the same planet looks the same every time */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n1 = (v: number) => v.toFixed(1);

/** one square of surface, 200 × 200; nothing touches its left or right edge, so two squares side by side join without a seam */
function surface(def: PlanetDef, gid: string) {
  const { look } = def;
  const r = seeded(look.seed);
  const out: string[] = [];
  // a place for something rx wide, kept clear of the edges
  const at = (rx: number) => rx + 3 + r() * (194 - 2 * rx);
  for (let i = 0; i < 7; i++) {
    const rx = 20 + r() * 22, ry = 11 + r() * 14, x = at(Math.max(rx, ry)), y = 14 + ry + r() * (172 - 2 * ry);
    out.push(`<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" transform="rotate(${n1(r() * 180)} ${n1(x)} ${n1(y)})" fill="url(#${gid}d)"/>`);
  }
  for (let i = 0; i < 8; i++) {
    const rx = 14 + r() * 20, ry = 8 + r() * 11, x = at(Math.max(rx, ry)), y = 12 + ry + r() * (176 - 2 * ry);
    out.push(`<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" transform="rotate(${n1(r() * 180)} ${n1(x)} ${n1(y)})" fill="url(#${gid}l)"/>`);
  }
  for (let i = 0; i < 4; i++) {
    const k = 7 + r() * 8, x = at(k), y = 34 + k + r() * (132 - 2 * k);
    out.push(`<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(k)}" ry="${n1(k * 0.72)}" fill="${look.crater}" opacity=".78"/>`
      + `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(k)}" ry="${n1(k * 0.72)}" fill="none" stroke="${look.rim}" stroke-width="1.6" opacity=".7"/>`);
  }
  for (let i = 0; i < 9; i++) out.push(`<circle cx="${n1(at(3))}" cy="${n1(12 + r() * 176)}" r="${n1(1.5 + r() * 1.8)}" fill="${look.spot}" opacity=".9"/>`);
  return out.join('');
}

/** one half of the ring: the top arc runs behind the ball, the bottom arc in front of it (the ring is tilted, so the front end sits low) */
function ring(color: string, id: string, back: boolean) {
  const arc = back ? 'M3 60A72 17 0 0 1 147 60' : 'M3 60A72 17 0 0 0 147 60';
  return `<svg class="lob-ring ${back ? 'back' : 'front'}" viewBox="0 0 150 115" aria-hidden="true"><defs><linearGradient id="${id}r${back ? 'b' : 'f'}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#ff9a6a"/></linearGradient></defs>`
    + `<g transform="rotate(-15 75 60)"><path d="${arc}" fill="none" stroke="#2a0c38" stroke-opacity=".55" stroke-width="9" stroke-linecap="round"/><path d="${arc}" fill="none" stroke="url(#${id}r${back ? 'b' : 'f'})" stroke-width="5" stroke-linecap="round"/></g></svg>`;
}

export function planetMarkup(def: PlanetDef): string {
  const { look } = def;
  const id = `lp${uid++}`;
  const tile = surface(def, id);
  const soft = (name: string, color: string) => `<radialGradient id="${id}${name}"><stop offset="0" stop-color="${color}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  const style = `--p-light:${look.light};--p-mid:${look.mid};--p-dark:${look.dark};--p-glow:${look.glow}`;
  return `<div class="lob-planet${def.open ? '' : ' shut'}" data-planet="${def.id}" style="${style}">`
    + '<i class="lob-halo"></i>'
    + (look.ring ? ring(look.ring, id, true) : '')
    + `<div class="lob-ball"><svg class="lob-surface" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true"><defs>${soft('l', look.light)}${soft('d', look.patch)}</defs><g>${tile}</g><g transform="translate(200 0)">${tile}</g></svg><i class="lob-shade"></i></div>`
    + (look.ring ? ring(look.ring, id, false) : '')
    + '<i class="lob-moon"></i></div>';
}
