/** Blobs: the blob you own, and empty places for the ones that will come. */
import { lock } from '../lobbyicons.ts';
import { esc, ghost, pill, type SeiteDef } from './rahmen.ts';

/** how many empty places the sketch shows after the blob you own */
export const BLOB_PLACES = 3;

export const seite: SeiteDef = {
  id: 'blobs',
  lead: 'Alle Blobs, die du freigeschaltet hast – und die, die noch auf dich warten.',
  coming: ['Jeder Blob mit eigenem Namen und Aussehen', 'Den Blob wählen, der in den Lauf geht', 'Gesperrte Blobs zeigen, wie du sie bekommst'],
  label: 'Dein Blob und drei gesperrte Plätze',
  preview: ({ art, state }) => `<ul class="pg-blobs">
    <li class="pg-blob own" style="--i:0"><span class="pg-pic"><img src="${art.hero}" alt=""></span><b>${esc(state.name)}</b>${pill('freigeschaltet', 'ok')}</li>
    ${Array.from({ length: BLOB_PLACES }, (_, k) => `<li class="pg-blob shut"${ghost(k + 1)}><span class="pg-pic sil"><img src="${art.hero}" alt=""><span class="pg-lockbadge">${lock()}</span></span><b>Platz ${k + 2}</b>${pill('gesperrt', 'off')}</li>`).join('')}
  </ul>`,
};
