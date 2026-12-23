/** Erfolge: six locked badges with names that fit the game. */
import { lock, TILE_ICON } from '../lobbyicons.ts';
import { esc, ghost, type SeiteDef } from './rahmen.ts';

export const BADGES: readonly { name: string; text: string }[] = [
  { name: 'Erste Landung', text: 'Starte deinen ersten Lauf.' },
  { name: 'Fünf Käfer besiegt', text: 'Besiege fünf Gegner in einem Lauf.' },
  { name: 'Geteilt und gewonnen', text: 'Gewinne einen Lauf, nachdem du dich geteilt hast.' },
  { name: 'Frisch geflickt', text: 'Heile deinen Blob, wenn es knapp wird.' },
  { name: 'Alle Arten getroffen', text: 'Begegne allen sechs Alien-Arten.' },
  { name: 'Volle Ausrüstung', text: 'Trage sechs Teile zugleich.' },
];

export const seite: SeiteDef = {
  id: 'erfolge',
  lead: 'Abzeichen für das, was du im Spiel schaffst.',
  coming: ['Abzeichen mit kleinen Aufgaben', 'Was schon geschafft ist und was noch fehlt', 'Belohnungen für besondere Abzeichen'],
  label: 'Sechs gesperrte Abzeichen',
  preview: ({ art }) => `<ul class="pg-badges">
    ${BADGES.map((b, i) => `<li class="pg-badge"${ghost(i)}><span class="pg-medal2"><span class="pg-badge-ico">${TILE_ICON.erfolge(art)}</span><span class="pg-lockbadge">${lock()}</span></span><b>${esc(b.name)}</b><small>${esc(b.text)}</small></li>`).join('')}
  </ul>`,
};
