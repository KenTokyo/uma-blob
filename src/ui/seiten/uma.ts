/** UMA-Dex: the six alien species of the game (five beetles and Lowkey's Nippelzwicker), with the columns the dex will fill. */
import { BASE_SPECIES, PARTS, type Species } from '../../game/data.ts';
import { PLANETS } from '../lobbydata.ts';
import { dash, esc, ghost, type SeiteDef } from './rahmen.ts';

/** the column heads: met · defeated · where to find · mutations */
export const UMA_COLUMNS = ['Getroffen', 'Besiegt', 'Fundort', 'Mutationen'] as const;
export const UMA_SPECIES = Object.keys(BASE_SPECIES) as Species[];
/** all six live on the one planet that is open today */
const WHERE = PLANETS[0].name;

export const seite: SeiteDef = {
  id: 'uma',
  lead: 'Dein Alienbuch: wen du getroffen hast, wo er lebt und was in ihm steckt.',
  coming: ['Wie oft du jeder Art begegnet bist und wie viele du besiegt hast', 'Wo du sie findest: Planet und Gegend', 'Welche Mutationen sie tragen und was du von ihnen bekommst'],
  label: 'Die sechs Alien-Arten mit leeren Zählern',
  preview: ({ art }) => `<ul class="pg-uma">
    <li class="pg-uma-head" aria-hidden="true"><span></span><span></span>${UMA_COLUMNS.map((c) => `<span>${c}</span>`).join('')}</li>
    ${UMA_SPECIES.map((sp, i) => {
      const d = BASE_SPECIES[sp], part = PARTS[d.gives];
      return `<li class="pg-alien"${ghost(i, `--c:${d.colour}`)}><span class="pg-pic"><img src="${art.species[sp]}" alt=""></span><b class="pg-name">${esc(d.name)}</b>
      <span class="pg-cells">
        <span class="pg-cell"><small>${UMA_COLUMNS[0]}</small><b>${dash()}</b></span>
        <span class="pg-cell"><small>${UMA_COLUMNS[1]}</small><b>${dash()}</b></span>
        <span class="pg-cell"><small>${UMA_COLUMNS[2]}</small><b>${esc(WHERE)}</b></span>
        <span class="pg-cell"><small>${UMA_COLUMNS[3]}</small><b class="pg-chip" style="--p:${part.colour}">${esc(part.name)}</b></span>
      </span></li>`;
    }).join('')}
  </ul>`,
};
