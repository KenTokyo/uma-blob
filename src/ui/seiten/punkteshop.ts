/** Punkte-Shop: example values with their price in points, greyed out. Nothing here can be bought; the wallet shows what you really have. */
import { ICON } from '../icons.ts';
import { CURRENCY_ICON } from '../lobbyicons.ts';
import { esc, ghost, pill, type SeiteDef } from './rahmen.ts';

export const PUNKTE_ITEMS: readonly { name: string; text: string; price: number; icon: keyof typeof ICON; colour: string }[] = [
  { name: 'Leben', text: '+5 Leben', price: 100, icon: 'heart', colour: '#46e07a' },
  { name: 'Schaden', text: '+1 Schaden', price: 150, icon: 'kraft', colour: '#ffb02e' },
  { name: 'Tempo', text: '+3 % Angriffstempo', price: 120, icon: 'haste', colour: '#7aa8ff' },
  { name: 'Krit. Chance', text: '+2 % Krit. Chance', price: 200, icon: 'crit', colour: '#ff5f8f' },
];

export const seite: SeiteDef = {
  id: 'punkteshop',
  lead: 'Tausche Punkte gegen Werte, die dein Blob für immer behält.',
  coming: ['Leben, Schaden, Tempo und mehr als dauerhafte Werte', 'Jede Stufe etwas teurer als die davor', 'Dein Punktestand immer im Blick'],
  label: 'Vier Beispielwerte mit Preis in Punkten',
  note: 'Werte und Preise sind Beispiele und noch nicht festgelegt.',
  preview: ({ state }) => `<p class="pg-wallet"><span class="pg-cico">${CURRENCY_ICON.punkte()}</span>Dein Stand: <b>${state.punkte.toLocaleString('de-DE')}</b> Punkte</p>
    <ul class="pg-items">
    ${PUNKTE_ITEMS.map((it, i) => `<li class="pg-item"${ghost(i, `--b:${it.colour}`)}><span class="pg-ico">${ICON[it.icon]()}</span><span class="pg-who"><b>${esc(it.name)}</b><small>${esc(it.text)}</small><span class="pg-pips" aria-label="Stufe 0 von 5">${'<i></i>'.repeat(5)}</span></span><span class="pg-price"><span class="pg-cico">${CURRENCY_ICON.punkte()}</span><b>${it.price}</b><small>Punkte</small></span>${pill('Beispiel')}</li>`).join('')}
  </ul>`,
};
