/** Skin-Shop: look cards (the blob's picture tinted another colour) with a price in crystals. Only to look at: no buttons, no payment, no money prices. */
import { CURRENCY_ICON } from '../lobbyicons.ts';
import { esc, ghost, type SeiteDef } from './rahmen.ts';

/** `turn`: how far the picture's colours are turned (degrees) to give the look its tone; `tone`: the glow behind it */
export const SKINS: readonly { name: string; turn: number; tone: string; crystals: number }[] = [
  { name: 'Minzfrisch', turn: 190, tone: '#5affd0', crystals: 40 },
  { name: 'Sonnengold', turn: 75, tone: '#ffd84a', crystals: 40 },
  { name: 'Himmelblau', turn: -125, tone: '#6ab8ff', crystals: 60 },
  { name: 'Nachtviolett', turn: -60, tone: '#b890ff', crystals: 90 },
];

export const seite: SeiteDef = {
  id: 'skinshop',
  lead: 'Neue Looks für deinen Blob – gleiche Stärke, anderes Kleid.',
  coming: ['Looks für den Blob in vielen Farben', 'Eine Vorschau am echten Blob, bevor du wählst', 'Looks gegen Kristalle tauschen'],
  label: 'Vier Beispiel-Looks mit Preis in Kristallen',
  note: 'Nur zum Ansehen: Der Shop ist noch nicht geöffnet, Namen und Preise sind Beispiele.',
  preview: ({ art, state }) => `<p class="pg-wallet"><span class="pg-cico">${CURRENCY_ICON.kristalle()}</span>Dein Stand: <b>${state.kristalle.toLocaleString('de-DE')}</b> Kristalle</p>
    <ul class="pg-skins">
    ${SKINS.map((s, i) => `<li class="pg-skin"${ghost(i, `--t:${s.tone}`)}><span class="pg-pic"><img src="${art.hero}" alt="" style="filter:hue-rotate(${s.turn}deg) saturate(1.15)"></span><b>${esc(s.name)}</b><span class="pg-price"><span class="pg-cico">${CURRENCY_ICON.kristalle()}</span><b>${s.crystals}</b><small>Kristalle</small></span></li>`).join('')}
  </ul>`,
};
