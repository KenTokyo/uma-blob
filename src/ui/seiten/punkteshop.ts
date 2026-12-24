/** Gespräch 6 (Overnight 3/3): der echte Sternenshop – zehn dauerhafte Grundwerte mit je zehn Rängen, bezahlt mit Sternen aus Erfolgen.
 * Eine Seite mit eigenem Teil (`SeiteDef.own`): links das Sternenkonto und die Übersicht, rechts die zehn Werte mit Rang-Pips, Preis und Kaufen.
 * Reine Inhaltsfunktionen (shopKopfHtml, shopListeHtml) für tools/seiten-check.mts. */
import { onFreischalt, sterneKonto } from '../../game/freischalt.ts';
import { kaufeRang, onSternshop, shopZeilen, type ShopZeile } from '../../game/sternshop.ts';
import { SHOP_MAX_RANG } from '../../game/sternshopWerte.ts';
import { ICON } from '../icons.ts';
import { esc, type SeiteDef, type SeitenBuehne, type SeitenTeil } from './rahmen.ts';
import './punkteshop.css';

/** alte Beispiel-Liste (Name + Wirkungstext + Symbol), für Übersichten/Tests */
export const PUNKTE_ITEMS = shopZeilen(0).map((z) => ({ name: z.def.name, text: z.def.text, price: z.kosten ?? 0, icon: z.def.icon, colour: z.def.farbe }));
const ico = (key: string) => (ICON[key as keyof typeof ICON] ?? ICON.sterne)();

export function rangPips(rang: number, max: number = SHOP_MAX_RANG): string {
  return `<span class="shp-pips" aria-label="Rang ${rang} von ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < rang ? 'an' : ''}"></i>`).join('')}</span>`;
}

/** eine Zeile: Symbol, Name, Wirkung, Rang-Pips, nächster Preis und Kaufen-Knopf */
export function shopZeileHtml(z: ShopZeile): string {
  const d = z.def, max = z.rang >= z.max, preis = z.kosten;
  const knopf = max ? '<span class="shp-max">Maximalrang</span>'
    : `<button type="button" class="shp-kauf" data-shp-kauf="${d.id}"${z.kaufbar ? '' : ' disabled'} data-hover data-tone="${d.farbe}">${ico('sterne')}${preis} <small>holen</small></button>`;
  const gesamt = z.rang > 0 ? `Bisher: +${(z.rang * wertProRang(z)).toLocaleString('de-DE')}${einheit(z)}` : z.naechsteWirkung;
  return `<li class="shp-item${max ? ' max' : ''}" data-shop="${d.id}" data-rang="${z.rang}" style="--z:${d.farbe}">
    <span class="shp-ico" aria-hidden="true">${ico(d.icon)}</span>
    <div class="shp-mitte">
      <div class="shp-titel"><b>${esc(d.name)}</b><em>Rang ${z.rang}/${z.max}</em></div>
      <p class="shp-text">${esc(d.text)}</p>
      ${rangPips(z.rang, z.max)}
      <small class="shp-wirk">${esc(gesamt)} · je Rang ${esc(d.proRang)}</small>
    </div>
    <div class="shp-preis">${knopf}</div>
  </li>`;
}
function wertProRang(z: ShopZeile): number {
  const m = z.def.id === 'maxHp' ? 5 : z.def.id === 'mana' ? 3 : z.def.id === 'tempo' ? 1 : z.def.id === 'krit' || z.def.id === 'kritSchaden' ? (z.def.id === 'krit' ? 0.5 : 1) : z.def.id === 'manaRegen' ? 0.1 : 0.5;
  return m;
}
function einheit(z: ShopZeile): string {
  const id = z.def.id;
  return id === 'maxHp' ? ' HP' : id === 'mana' ? ' Mana' : id === 'tempo' ? ' Bewegungstempo' : id === 'krit' ? ' %-Punkte Krit' : id === 'kritSchaden' ? ' %-Punkt Krit-Schaden' : id === 'ruestung' ? ' Rüstung' : id === 'manaRegen' ? ' Mana/s' : id === 'intelligenz' ? ' Intelligenz' : id === 'beweglichkeit' ? ' Beweglichkeit' : ' Schaden';
}

export function shopListeHtml(zeilen: readonly ShopZeile[]): string {
  return zeilen.map(shopZeileHtml).join('');
}

export function shopKopfHtml(sterne: number, zeilen: readonly ShopZeile[]): string {
  const investiert = zeilen.reduce((n, z) => n + z.rang, 0), max = zeilen.length * SHOP_MAX_RANG;
  const naechste = zeilen.filter((z) => z.kosten !== null).sort((a, b) => (a.kosten ?? 0) - (b.kosten ?? 0))[0];
  return `<div class="shp-kopf">
    <div class="shp-wallet"><span class="shp-wico" aria-hidden="true">${ico('sterne')}</span><b data-shp-sterne>${sterne.toLocaleString('de-DE')}</b><small>Sterne</small></div>
    <p class="shp-lead">Sterne kommen aus Erfolgen. Jeder Rang gilt für immer für alle drei Helden und jeden Lauf.</p>
    <div class="shp-summe"><span>Ränge <b>${investiert}/${max}</b></span><span>Nächster Rang ab <b>${naechste?.kosten ?? 0} ★</b></span></div>
    <div class="shp-hinweis">${sterne < 1 ? 'Löse zuerst auf der Erfolge-Seite Sterne ein.' : 'Hol dir rechts den nächsten Rang.'}</div>
  </div>`;
}

export const seite: SeiteDef = {
  id: 'punkteshop',
  lead: 'Sterne aus Erfolgen werden hier zu dauerhaften Werten – für alle Helden.',
  coming: ['Neue Werte wie Heilkraft und Schildstärke', 'Sternen-Rabatte an besonderen Spieltagen', 'Eigene Ränge und Abzeichen für maximierte Werte'],
  label: 'Sternenshop: zehn Werte mit je zehn Rängen',
  preview: () => '',
  own: (() => {
    const daten = () => { const sterne = sterneKonto(); return { sterne, zeilen: shopZeilen(sterne) }; };
    return {
      card() {
        const { sterne, zeilen } = daten();
        return `<div data-shp-kopf-host>${shopKopfHtml(sterne, zeilen)}</div>`;
      },
      side() {
        const { zeilen } = daten();
        return `<section class="shp-shop" aria-label="Sternenshop"><ul class="shp-liste" data-shp-liste>${shopListeHtml(zeilen)}</ul></section>`;
      },
      mount(root: HTMLElement, b: SeitenBuehne): SeitenTeil {
        const kopf = root.querySelector<HTMLElement>('[data-shp-kopf-host]');
        const liste = root.querySelector<HTMLElement>('[data-shp-liste]');
        if (!kopf || !liste) return { stop() {} };
        const paint = () => { const { sterne, zeilen } = daten(); kopf.innerHTML = shopKopfHtml(sterne, zeilen); liste.innerHTML = shopListeHtml(zeilen); };
        const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        const onClick = (ev: Event) => {
          const t = (ev.target as Element).closest<HTMLElement>('[data-shp-kauf]');
          if (!t || !root.contains(t) || t.hasAttribute('disabled')) return;
          const id = t.dataset.shpKauf as Parameters<typeof kaufeRang>[0];
          const r = kaufeRang(id, sterneKonto());
          if (!r.ok) {
            b.audio.play('tap', 0.35, 0.6);
            t.classList.remove('nein'); void t.offsetWidth; t.classList.add('nein');
            paint(); return;
          }
          b.audio.play('grow', 0.9, 1.05);
          const [x, y] = centre(t);
          const row = t.closest<HTMLElement>('[data-shop]');
          const farbe = row?.style.getPropertyValue('--z') || '#ffd35a';
          b.fx.flare(x, y, 130, farbe.trim() || '#ffd35a', 0.65, 'overlay');
          if (!b.calm) b.fx.burst(x, y, farbe.trim() || '#ffd35a', 22, 300, 'overlay');
          paint();
        };
        root.addEventListener('click', onClick);
        const stopS = onSternshop(paint), stopF = onFreischalt(paint);
        return { stop() { root.removeEventListener('click', onClick); stopS(); stopF(); } };
      },
    };
  })(),
};
