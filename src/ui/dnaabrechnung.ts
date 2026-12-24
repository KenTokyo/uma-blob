/** Runde 3, Phase 2/3: die DNA-Abrechnung im Ergebnisblatt (Sieg und Niederlage), unter „Beute des Laufs“ – woher die DNA kam (je Quelle
 * Anzahl × Wert), dann Konto vorher · verdient · neu. Die Zahlen kommen fertig aus src/game/dna.ts (`DnaAbrechnung`); hier nur das Bild. */
import { DNA_BELOHNUNG, DNA_NAMEN, DNA_QUELLEN, type DnaAbrechnung } from '../game/dna.ts';
import { ICON } from './icons.ts';
import './dna.css';

const de = (n: number) => n.toLocaleString('de-DE');

/** der Block als HTML (Überschrift + Karte); `verdient` zählt wie die anderen Zahlen von 0 hoch (`data-n`) */
export function abrechnungHtml(a: DnaAbrechnung): string {
  const zeilen = DNA_QUELLEN.filter((q) => (a.posten[q]?.dna ?? 0) > 0 || (a.posten[q]?.n ?? 0) > 0).map((q) => {
    const p = a.posten[q]!, [eins, viele] = DNA_NAMEN[q];
    const was = q === 'planetensieg' ? eins : `${de(p.n)}× ${p.n === 1 ? eins : viele}`;
    const je = q === 'planetensieg' || p.n <= 1 ? '' : `<small>je ${DNA_BELOHNUNG[q]}</small>`;
    return `<li class="r-dna-${q}" data-q="${q}"><span>${was}${je}</span><b>+${de(p.dna)}</b></li>`;
  }).join('');
  const liste = zeilen ? `<ul class="r-dna-posten">${zeilen}</ul>` : '<p class="r-dna-leer">Diesmal keine DNA – beim nächsten Lauf!</p>';
  return `<h4>DNA-Abrechnung</h4><div class="r-dna" aria-label="DNA-Abrechnung">${liste}`
    + `<div class="r-dna-konto">`
    + `<div data-k="vorher"><small>Vorher</small><b>${de(a.vorher)}</b></div>`
    + `<div data-k="verdient" class="plus"><small>Verdient</small><b>+<span data-n="${a.verdient}">0</span></b></div>`
    + `<div data-k="neu" class="neu"><small>Neuer Stand</small><b>${ICON.dna()}${de(a.neu)}</b></div>`
    + `</div></div>`;
}
