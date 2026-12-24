/** UMA-Dex: the six alien species of the game (five beetles and Lowkey's Nippelzwicker), with the columns the dex will fill.
 * Below them the free places of Lowkey's name list (src/game/namen.ts) as hidden "???" places: so a player sees that more aliens are coming,
 * without their names or characters (only the game master sees those, src/ui/gmnamen.ts). */
import { BASE_SPECIES, PARTS, type Species } from '../../game/data.ts';
import { freiePlaetze } from '../../game/namen.ts';
import { PLANETS } from '../lobbydata.ts';
import { dash, esc, ghost, type SeiteDef } from './rahmen.ts';

/** the column heads: met · defeated · where to find · mutations */
export const UMA_COLUMNS = ['Getroffen', 'Besiegt', 'Fundort', 'Mutationen'] as const;
export const UMA_SPECIES = Object.keys(BASE_SPECIES) as Species[];
/** all six live on the one planet that is open today */
const WHERE = PLANETS[0].name;
/** how many aliens are still hidden: the free places of the name list (no names, no characters) */
export const UMA_HIDDEN = () => freiePlaetze().length;
/** a hidden alien: a blob shadow with a question mark (the same for every place, it tells nothing) */
const HIDDEN_SIL = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 52C8 51 9 43 13 38C14 26 22 17 32 15C42 17 50 26 51 38C55 43 56 51 50 52C46 55 43 51 39 54C36 56 34 51 32 54C30 56 28 51 25 54C21 55 18 53 14 52Z" fill="#1a0b2e" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/><path d="M26 30C26 25 29 23 32.5 23C36 23 39 25 39 29C39 33 33 33.5 33 38" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/><circle cx="33" cy="44.5" r="2.4" fill="currentColor"/></svg>';

export const seite: SeiteDef = {
  id: 'uma',
  lead: 'Dein Alienbuch: wen du getroffen hast, wo er lebt und was in ihm steckt.',
  coming: ['Wie oft du jeder Art begegnet bist und wie viele du besiegt hast', 'Wo du sie findest: Planet und Gegend', 'Welche Mutationen sie tragen und was du von ihnen bekommst'],
  label: 'Die sechs Alien-Arten mit leeren Zählern und die noch unentdeckten',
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
  </ul>
  <div class="pg-uma-more">
    <p class="pg-uma-mtitle"><b>Noch nicht entdeckt</b><small>${UMA_HIDDEN()} weitere Aliens warten irgendwo da draußen</small></p>
    <ul class="pg-unknowns" aria-label="${UMA_HIDDEN()} unentdeckte Aliens">${Array.from({ length: UMA_HIDDEN() }, (_, k) => `<li class="pg-unknown"${ghost(6 + Math.floor(k / 3))}><span class="pg-qsil">${HIDDEN_SIL}</span><b aria-label="unbekannt">???</b></li>`).join('')}</ul>
  </div>`,
};
