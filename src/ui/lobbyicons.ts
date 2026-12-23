/** The lobby's pictograms, in the look of the rest of the game (gradient body, dark contour, a glint): one per tile,
 * the two currencies, the sound button, the planet arrows and the padlock of the locked planets. The Blobs and UMA-Dex tiles show the game's own 3D pictures instead. */
import { ICON, glint, svg, type Portraits } from './icons.ts';
import type { CurrencyId, TileId } from './lobbydata.ts';

const picture = (url: string) => `<img src="${url}" alt="">`;

const gem = () => svg('#c8f6ff', '#38b8f0',
  '<path d="M14 8h20l9 12-19 23L5 20Z"/><path d="M5 20h38M17 8l-4 12 11 23M31 8l4 12-11 23" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>',
  glint('M12 17c2-4 4-6 7-7'));

export const TILE_ICON: Record<TileId, (art: Portraits) => string> = {
  blobs: (art) => picture(art.hero),
  uma: (art) => picture(art.species.falter),
  // two figures, the one behind in pink
  freunde: () => svg('#fff0b0', '#ffb43a',
    '<circle cx="33" cy="15" r="6.5" fill="#ffb8d8"/><path d="M24 32c2-2.5 5.5-4 9-4 6.5 0 11 4.5 11 11v2H26Z" fill="#ff8ac0"/>'
    + '<circle cx="19" cy="17" r="8"/><path d="M5 43v-3c0-7.5 6-12 14-12s14 4.5 14 12v3Z"/>',
    glint('M14 13c1-2.500 3-4 5.500-4')),
  // a podium with a star over the winner
  rangliste: () => svg('#ffd9a0', '#ff8a2a',
    '<path d="M5 43V31h11v12ZM18.500 43V21h11v22ZM32 43V34h11v9Z"/>'
    + '<path transform="translate(15.400 0.500) scale(.36)" d="M24 3l6 14 15 1-12 10 4 15-13-8-13 8 4-15L3 18l15-1Z" fill="#fff6b0"/>',
    glint('M8 34v5M21 24v8')),
  // a medal on two ribbons
  erfolge: () => svg('#fff0a0', '#ffb020',
    '<path d="M12 3h9.500l5.500 15h-9.500Z" fill="#ff7aa8"/><path d="M36 3h-9.500l-5.500 15h9.500Z" fill="#7ad0ff"/>'
    + '<circle cx="24" cy="31" r="13"/><path d="M24 23.500l2.600 5.300 5.800.8-4.200 4.100 1 5.800-5.200-2.800-5.200 2.800 1-5.800-4.200-4.100 5.800-.8Z" fill="#fff6c8" stroke-width="1.6"/>',
    glint('M15 28c1.500-4 4.500-6 8-6.500')),
  // a small tree: trunk, three branches, three buds
  talente: () => svg('#d8ff8a', '#4fbf4a',
    '<ellipse cx="24" cy="43" rx="10" ry="3" fill="#2a0c38" stroke="none" opacity=".4"/>'
    + '<path d="M24 43V27M24 31L12 21M24 29l12-9M24 27V13" fill="none" stroke-width="8"/><path d="M24 43V27M24 31L12 21M24 29l12-9M24 27V13" fill="none" stroke="#9ae85a" stroke-width="3.600"/>'
    + '<circle cx="11" cy="19" r="6.500"/><circle cx="37" cy="18" r="6.500"/><circle cx="24" cy="10" r="7"/>',
    glint('M20 7c1-1.500 3-2 5-1.500')),
  // a bag with a star
  punkteshop: () => svg('#e0c8ff', '#9a5cf0',
    '<path d="M17 19v-4a7 7 0 0 1 14 0v4" fill="none" stroke-width="3.400"/>'
    + '<path d="M8 17h32l-2 24c-.2 2-1.500 3-3.500 3h-21c-2 0-3.300-1-3.500-3Z"/>'
    + '<path transform="translate(15.800 23) scale(.34)" d="M24 3l6 14 15 1-12 10 4 15-13-8-13 8 4-15L3 18l15-1Z" fill="#fff6b0"/>',
    glint('M12 24l-1 12')),
  // a wrapped present (looks to unwrap)
  skinshop: () => svg('#ffb8ec', '#e83cb8',
    '<rect x="8" y="23" width="32" height="20" rx="3.500"/><rect x="5" y="16" width="38" height="9" rx="3.500"/>'
    + '<path d="M21 16h6v27h-6Z" fill="#fff0a0"/>'
    + '<path d="M24 16c-4-9-13-9-12-3.500.8 3.500 8 3.500 12 3.500Zm0 0c4-9 13-9 12-3.500-.8 3.500-8 3.500-12 3.500Z" fill="#ffe27a"/>',
    glint('M11 28v10')),
  // a round badge with a question mark
  hilfe: () => svg('#fff4e6', '#ffb88a',
    '<circle cx="24" cy="24" r="19"/><path d="M17.500 19c0-4.200 3-7 6.800-7 4 0 6.700 2.800 6.700 6.200 0 4.800-5.500 5.200-5.500 10" fill="none" stroke="#2a0c38" stroke-width="4.200"/><circle cx="25.500" cy="35.500" r="2.700" fill="#2a0c38" stroke="none"/>',
    glint('M11 17c2-4 5-6.500 9-7.500')),
};

export const CURRENCY_ICON: Record<CurrencyId, () => string> = {
  punkte: () => ICON.sterne(),
  kristalle: () => gem(),
};

/** the speaker of the sound button: with waves when the sound is on, with a cross when it is off */
export const speaker = (on: boolean) => svg('#ffffff', '#f0cbe4',
  '<path d="M5 19h8l10-8v26l-10-8H5Z"/>'
  + (on
    ? '<path d="M30 17c3.500 4.500 3.500 9.500 0 14M36 11c6.500 7.500 6.500 18.500 0 26" fill="none" stroke-width="6.400"/><path d="M30 17c3.500 4.500 3.500 9.500 0 14M36 11c6.500 7.500 6.500 18.500 0 26" fill="none" stroke="#fff" stroke-width="3"/>'
    : '<path d="M30 18l12 12M42 18L30 30" fill="none" stroke-width="6.400"/><path d="M30 18l12 12M42 18L30 30" fill="none" stroke="#ff7a9a" stroke-width="3"/>'));

/** a padlock: the sign of a locked planet (on the plaque over the planet and on the "Starten" button) */
export const lock = () => svg('#ffe6f4', '#b898d8',
  '<path d="M16 22v-6a8 8 0 0 1 16 0v6" fill="none" stroke-width="7.400"/><path d="M16 22v-6a8 8 0 0 1 16 0v6" fill="none" stroke="#efe0fb" stroke-width="3.200"/>'
  + '<rect x="8.500" y="21" width="31" height="22" rx="6.500"/>'
  + '<circle cx="24" cy="29.500" r="3.400" fill="#2a0c38" stroke="none"/><path d="M24 30v6" fill="none" stroke="#2a0c38" stroke-width="3.600"/>',
  glint('M13.500 27v8'));

/** the arrows of the planet choice */
export const chevron = (dir: 'left' | 'right') =>
  `<svg class="lob-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="${dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
