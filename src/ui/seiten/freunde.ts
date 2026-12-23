/** Freunde: a few example lines; the real list needs a sign-in, which comes later. */
import { ghost, pill, type SeiteDef } from './rahmen.ts';

export const FRIEND_ROWS = 3;

export const seite: SeiteDef = {
  id: 'freunde',
  lead: 'Sieh, wer mit dir spielt und wie weit er gekommen ist.',
  coming: ['Deine Freunde mit Stufe und Planet', 'Freunde finden und einladen', 'Was sie zuletzt geschafft haben'],
  label: 'Drei Beispielzeilen mit erfundenen Namen',
  note: 'Dafür kommt später eine Anmeldung. Bis dahin sind das nur Beispiele.',
  preview: ({ art }) => `<ul class="pg-people">
    ${Array.from({ length: FRIEND_ROWS }, (_, k) => `<li class="pg-person"${ghost(k)}><span class="pg-pic sil small"><img src="${art.hero}" alt=""></span><span class="pg-who"><b>Freund ${k + 1}</b><small>Stufe – · Planet –</small></span>${pill('Beispiel')}</li>`).join('')}
  </ul>`,
};
