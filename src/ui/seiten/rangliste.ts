/** Rangliste: example places; the real one needs a sign-in, which comes later. */
import { dash, esc, ghost, pill, type SeiteDef } from './rahmen.ts';

export const RANK_ROWS = 4;

export const seite: SeiteDef = {
  id: 'rangliste',
  lead: 'Wer ist vorn? Die besten Läufe im Vergleich.',
  coming: ['Die besten Läufe aller Spieler', 'Eine Liste nur mit deinen Freunden', 'Dein eigener Platz, immer im Blick'],
  label: 'Vier Beispielplätze und deine Zeile',
  note: 'Für den Vergleich kommt später eine Anmeldung. Die Namen sind erfunden.',
  preview: ({ state }) => `<ol class="pg-ranks">
    ${Array.from({ length: RANK_ROWS }, (_, k) => `<li class="pg-rank place${k + 1}"${ghost(k)}><span class="pg-place">${k + 1}</span><span class="pg-who"><b>Spieler ${k + 1}</b><small>Bester Lauf: ${dash()}</small></span>${pill('Beispiel')}</li>`).join('')}
    <li class="pg-rank own" style="--i:${RANK_ROWS}"><span class="pg-place">${dash()}</span><span class="pg-who"><b>${esc(state.name)} (du)</b><small>Bester Lauf: ${dash()}</small></span></li>
  </ol>`,
};
