/** Talentbaum: a small tree of locked knots (the knots are round boxes with the game's own pictograms, the lines are one SVG under them). */
import { ICON } from '../icons.ts';
import { lock } from '../lobbyicons.ts';
import { esc, ghost, type SeiteDef } from './rahmen.ts';

type Icon = keyof typeof ICON;
interface Branch { name: string; colour: string; /** the three knots from the root upwards: place in per cent of the picture and pictogram */ knots: readonly [number, number, Icon][] }

/** the root stands at the foot; three branches grow from it: Leben, Schaden, Tempo (the colours are the ones of the perks in data.ts) */
export const ROOT = { x: 50, y: 87, icon: 'sprout' as Icon };
export const BRANCHES: readonly Branch[] = [
  { name: 'Leben', colour: '#46e07a', knots: [[20, 64, 'heart'], [13, 40, 'shield'], [21, 15, 'heal']] },
  { name: 'Schaden', colour: '#ffb02e', knots: [[50, 63, 'kraft'], [50, 39, 'sword'], [50, 14, 'crit']] },
  { name: 'Tempo', colour: '#7aa8ff', knots: [[80, 64, 'haste'], [87, 40, 'boot'], [79, 15, 'zeit']] },
];

export const seite: SeiteDef = {
  id: 'talente',
  lead: 'Hier wird dein Blob dauerhaft stärker – Knoten für Knoten.',
  coming: ['Drei Äste: Leben, Schaden, Tempo', 'Knoten freischalten, die in jedem Lauf wirken', 'Ein Weg nach oben, den du selbst wählst'],
  label: 'Ein kleiner Baum aus gesperrten Knoten',
  preview: () => {
    const knot = (x: number, y: number, icon: Icon, colour: string, i: number, root = false) =>
      `<span class="pg-knot${root ? ' root' : ''}"${ghost(i, `left:${x}%;top:${y}%;--b:${colour}`)}>${ICON[icon]()}<span class="pg-lockbadge">${lock()}</span></span>`;
    const lines = BRANCHES.map((b) => {
      const pts = [[ROOT.x, ROOT.y], ...b.knots.map(([x, y]) => [x, y])];
      return `<path d="M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}" style="--b:${b.colour}"/>`;
    }).join('');
    const knots = knot(ROOT.x, ROOT.y, ROOT.icon, '#9aff6a', 0, true) + BRANCHES.map((b, bi) => b.knots.map(([x, y, icon], k) => knot(x, y, icon, b.colour, 1 + bi * 3 + k)).join('')).join('');
    const legend = BRANCHES.map((b) => `<li style="--b:${b.colour}"><i></i>${esc(b.name)}</li>`).join('');
    return `<div class="pg-tree"><svg class="pg-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${knots}</div><ul class="pg-legend" aria-label="Die drei Äste">${legend}</ul>`;
  },
};
