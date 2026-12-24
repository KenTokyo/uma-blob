/** Gespräch 6 (Overnight 2/3): die echte Erfolgsseite – Kategorien, Fortschritt, Belohnungen, Einlösen.
 * Eine Seite mit eigenem Teil (`SeiteDef.own`): links Filter, Zusammenfassung und „Alle einlösen“, rechts die Liste aller Erfolge.
 * Die Inhalte sind reine Funktionen (erfolgeKopfHtml, erfolgeListeHtml), damit tools/seiten-check.mts sie ohne Bild prüfen kann. */
import { ERFOLGE, KATEGORIEN, KATEGORIE_BY_ID, SELTENHEITEN, claimAlle, claimErfolg, erfolgAnheften, erfolgeEinloesbar, erfolgeTop3, erfolgeTopAuswahl, erfolgeUebersicht, type ErfolgKategorie, type ErfolgSicht } from '../../game/erfolge.ts';
import { onErfolge } from '../../game/erfolge.ts';
import { onFreischalt, sterneKonto } from '../../game/freischalt.ts';
import { ICON } from '../icons.ts';
import { esc, pill, type SeiteDef, type SeitenBuehne, type SeitenTeil } from './rahmen.ts';
import './erfolge.css';

export type FortschrittFilter = 'alle' | 'offen' | 'fertig' | 'eingeloest';
export const FORTSCHRITT_FILTER: readonly { id: FortschrittFilter; name: string }[] = [
  { id: 'alle', name: 'Alle' }, { id: 'offen', name: 'In Arbeit' }, { id: 'fertig', name: 'Geschafft' }, { id: 'eingeloest', name: 'Eingelöst' },
];
/** alte Abzeichen-Liste (für Tests/Anzeige der ersten sechs) */
export const BADGES = ERFOLGE.slice(0, 6).map((e) => ({ name: e.name, text: e.text }));

const SYMBOL: Record<string, () => string> = {
  heart: ICON.heart, sword: ICON.sword, helix: ICON.helix, boot: ICON.boot, haste: ICON.haste, dna: ICON.dna, crit: ICON.crit,
  kraft: ICON.kraft, shield: ICON.shield, zeit: ICON.zeit, sprout: ICON.sprout, target: ICON.target, split: ICON.split, heal: ICON.heal,
  planet: ICON.planet, sterne: ICON.sterne, stern: ICON.sterne,
};
const symbolHtml = (key: string): string => (SYMBOL[key] ?? ICON.sterne)();

export function erfolgSichtbar(s: ErfolgSicht, kat: ErfolgKategorie | 'alle', prog: FortschrittFilter): boolean {
  if (kat !== 'alle' && s.def.kategorie !== kat) return false;
  if (prog === 'offen') return !s.fertig;
  if (prog === 'fertig') return s.fertig && !s.eingeloest;
  if (prog === 'eingeloest') return s.eingeloest;
  return true;
}

function belohnungenHtml(s: ErfolgSicht): string {
  const b = s.belohnungen, teile: string[] = [];
  teile.push(`<span class="erf-b star" title="Sterne">${ICON.sterne()}<b>+${b.sterne}</b><small>Sterne</small></span>`);
  if (b.dna > 0) teile.push(`<span class="erf-b dna" title="DNA">${ICON.dna()}<b>+${b.dna}</b><small>DNA</small></span>`);
  if (b.kristalle > 0) teile.push(`<span class="erf-b kristall" title="Kristalle">${ICON.sterne()}<b>+${b.kristalle}</b><small>Kristalle</small></span>`);
  if (b.freischaltung) teile.push(`<span class="erf-b frei" title="Freischaltung">${ICON.planet()}<b>${esc(b.freischaltung.text)}</b><small>Freischaltung</small></span>`);
  return `<div class="erf-belohnung" aria-label="Belohnungen">${teile.join('')}</div>`;
}

/** eine Erfolgszeile: Symbol, Name, Seltenheit, Text, Fortschritt, Belohnungen und der ★-Knopf für die Top 3 */
export function erfolgZeileHtml(s: ErfolgSicht, angeheftet = false): string {
  const d = s.def, kat = KATEGORIE_BY_ID[d.kategorie], sel = SELTENHEITEN[d.seltenheit];
  const stand = s.eingeloest ? 'eingeloest' : s.fertig ? 'fertig' : 'offen';
  const farbe = d.farbe ?? kat.farbe;
  const pct = Math.round(s.anteil * 100);
  const knopf = s.eingeloest
    ? `<span class="erf-status ok">${ICON.sterne()}Eingelöst</span>`
    : s.fertig
      ? `<button type="button" class="erf-claim" data-erf-claim="${esc(d.id)}" data-hover data-tone="${sel.farbe}">Einlösen · +${d.sterne} ★</button>`
      : `<span class="erf-status">${esc(s.fehlt || 'Noch offen')}</span>`;
  return `<li class="erf-item ${stand}" data-erf="${esc(d.id)}" data-kat="${d.kategorie}" data-stand="${stand}" style="--z:${farbe};--rar:${sel.farbe}">
    <span class="erf-sym" aria-hidden="true">${symbolHtml(d.symbol)}</span>
    <div class="erf-mitte">
      <div class="erf-titel"><b>${esc(d.name)}</b><em class="erf-rar">${esc(sel.name)} · ${d.sterne} ★</em><small class="erf-kat">${esc(kat.name)}</small><button type="button" class="erf-pin${angeheftet ? ' an' : ''}" data-erf-pin="${esc(d.id)}" data-hover data-tone="#ffd35a" aria-pressed="${angeheftet}" title="${angeheftet ? 'Aus Top 3 abheften' : 'In Top 3 anheften'}" aria-label="${angeheftet ? 'Aus Top 3 abheften' : 'In Top 3 anheften'}">${angeheftet ? '★' : '☆'}</button></div>
      <p class="erf-text">${esc(d.text)}</p>
      <div class="erf-prog"><div class="erf-bar" role="progressbar" aria-label="Fortschritt ${esc(d.name)}" aria-valuemin="0" aria-valuemax="${s.ziel}" aria-valuenow="${s.wert}"><i style="width:${pct}%"></i></div><span class="erf-zahl">${esc(s.anzeige)}</span></div>
      ${belohnungenHtml(s)}
    </div>
    <div class="erf-aktion">${knopf}</div>
  </li>`;
}

export function erfolgeListeHtml(sicht: readonly ErfolgSicht[], kat: ErfolgKategorie | 'alle' = 'alle', prog: FortschrittFilter = 'alle', top3: readonly string[] = erfolgeTop3()): string {
  // offene zuerst (nach Kategorie, innerhalb chronologisch), Geschaffte ganz unten (chronologisch) – wie gewünscht
  const ci = new Map(KATEGORIEN.map((c, i) => [c.id, i]));
  const list = sicht.map((s, i) => ({ s, i })).filter(({ s }) => erfolgSichtbar(s, kat, prog))
    .sort((a, b) => {
      const fa = a.s.fertig ? 1 : 0, fb = b.s.fertig ? 1 : 0;
      if (fa !== fb) return fa - fb;
      if (!fa) { const ca = ci.get(a.s.def.kategorie) ?? 99, cb = ci.get(b.s.def.kategorie) ?? 99; if (ca !== cb) return ca - cb; }
      return a.i - b.i;
    }).map((x) => x.s);
  if (!list.length) return '<li class="erf-leer">Hier gibt es gerade nichts – wechsle den Filter.</li>';
  const pin = new Set(top3);
  return list.map((s) => erfolgZeileHtml(s, pin.has(s.def.id))).join('');
}

/** die 3 Erfolge für die linke Spalte (angeheftete zuerst, sonst die nächsten) */
export function erfolgeTopHtml(sicht: readonly ErfolgSicht[], top3: readonly string[] = erfolgeTop3()): string {
  const top = erfolgeTopAuswahl(sicht, 3, top3);
  if (!top.length) return '<section class="erf-top"><h3>Deine Top 3</h3><p class="erf-leer">Keine offenen Erfolge – alles geschafft!</p></section>';
  return `<section class="erf-top" aria-label="Deine Top 3"><h3>Deine Top 3</h3><ol class="erf-top-liste">${top.map((s) => {
    const d = s.def, pct = Math.round(s.anteil * 100), angeheftet = top3.includes(d.id);
    return `<li class="erf-top-item${s.fertig ? ' fertig' : ''}" data-erf-top="${esc(d.id)}" style="--z:${d.farbe ?? KATEGORIE_BY_ID[d.kategorie].farbe}">
      <div class="erf-top-kopf"><b>${esc(d.name)}</b><em>${angeheftet ? '★ ' : ''}${esc(s.anzeige)}</em></div>
      <div class="erf-bar" role="img" aria-label="Fortschritt ${esc(d.name)}"><i style="width:${pct}%"></i></div>
      <small>${esc(s.fehlt || 'Geschafft')}</small></li>`;
  }).join('')}</ol><p class="erf-top-hinweis">Mit ☆ in der Liste anheften – diese 3 stehen auch in der Pause.</p></section>`;
}

/** Kategorien und Fortschritt als Leiste über der rechten Liste */
export function erfolgeFilterHtml(sicht: readonly ErfolgSicht[], kat: ErfolgKategorie | 'alle' = 'alle', prog: FortschrittFilter = 'alle'): string {
  const cats = [{ id: 'alle' as const, name: 'Alle', farbe: '#ffd35a' }, ...KATEGORIEN];
  const catBtns = cats.map((c) => {
    const n = c.id === 'alle' ? sicht.length : sicht.filter((s) => s.def.kategorie === c.id).length;
    return `<button type="button" class="erf-chip${kat === c.id ? ' an' : ''}" data-erf-kat="${c.id}" data-hover data-tone="${c.farbe}" aria-pressed="${kat === c.id}" style="--z:${c.farbe}">${esc(c.name)} <small>${n}</small></button>`;
  }).join('');
  const progBtns = FORTSCHRITT_FILTER.map((p) => `<button type="button" class="erf-chip prog${prog === p.id ? ' an' : ''}" data-erf-prog="${p.id}" data-hover data-tone="#ffd35a" aria-pressed="${prog === p.id}">${esc(p.name)}</button>`).join('');
  return `<div class="erf-filter-leiste">
    <div class="erf-filter" role="group" aria-label="Nach Kategorie sortieren"><h3>Kategorie</h3><div class="erf-chips">${catBtns}</div></div>
    <div class="erf-filter" role="group" aria-label="Nach Fortschritt filtern"><h3>Fortschritt</h3><div class="erf-chips">${progBtns}</div></div>
  </div>`;
}

export function erfolgeKopfHtml(sicht: readonly ErfolgSicht[], sterne: number, top3: readonly string[] = erfolgeTop3()): string {
  const fertig = sicht.filter((s) => s.fertig).length, uneingeloest = sicht.filter((s) => s.fertig && !s.eingeloest).length;
  const offen = sicht.length - fertig;
  return `<div class="erf-kopf">
    <div class="erf-wallet"><span class="erf-stern" aria-hidden="true">${ICON.sterne()}</span><b data-erf-sterne>${sterne.toLocaleString('de-DE')}</b><small>Sterne</small><span class="erf-wallet-hint">aus Erfolgen · im Sternenshop ausgeben</span></div>
    <ul class="erf-summe" aria-label="Überblick">
      <li><b>${fertig}</b><small>geschafft</small></li><li><b>${uneingeloest}</b><small>uneingelöst</small></li><li><b>${offen}</b><small>offen</small></li>
    </ul>
    <button type="button" class="erf-alle" data-erf-alle-p${uneingeloest > 0 ? '' : ' disabled'} data-hover data-tone="#ffd35a">Alle ${uneingeloest > 0 ? `(${uneingeloest}) ` : ''}einlösen</button>
    ${erfolgeTopHtml(sicht, top3)}
    <p class="erf-tipp">Jeder Erfolg zählt Fortschritt über alle Läufe. Belohnungen gibt es genau einmal: Sterne, DNA, Kristalle und besondere Freischaltungen.</p>
  </div>`;
}

export const seite: SeiteDef = {
  id: 'erfolge',
  lead: 'Erfolge sammeln, Sterne verdienen und deinen Blob für immer stärker machen.',
  coming: ['Noch mehr seltene Abzeichen über alle Planeten', 'Eigene Titelkarten für besondere Erfolge', 'Neue Freischaltungen am Ende langer Reisen'],
  label: 'Erfolge, Belohnungen und Filter',
  preview: () => '',
  own: (() => {
    const aktuell = () => { const sicht = erfolgeUebersicht(), sterne = sterneKonto(), top3 = erfolgeTop3(); return { sicht, sterne, top3 }; };
    return {
      card() {
        const { sicht, sterne, top3 } = aktuell();
        return `<div data-erf-kopf-host>${erfolgeKopfHtml(sicht, sterne, top3)}</div>`;
      },
      side() {
        const { sicht, top3 } = aktuell();
        return `<div class="erf-rechts"><div data-erf-filter-host>${erfolgeFilterHtml(sicht)}</div><section class="erf-liste-host" aria-label="Erfolge"><ul class="erf-liste" data-erf-liste>${erfolgeListeHtml(sicht, 'alle', 'alle', top3)}</ul></section></div>`;
      },
      mount(root: HTMLElement, b: SeitenBuehne): SeitenTeil {
        let kat: ErfolgKategorie | 'alle' = 'alle', prog: FortschrittFilter = 'alle';
        const host = root.querySelector<HTMLElement>('[data-erf-kopf-host]');
        const filter = root.querySelector<HTMLElement>('[data-erf-filter-host]');
        const liste = root.querySelector<HTMLElement>('[data-erf-liste]');
        if (!host || !liste || !filter) return { stop() {} };
        const paint = () => {
          const { sicht, sterne, top3 } = aktuell();
          host.innerHTML = erfolgeKopfHtml(sicht, sterne, top3);
          filter.innerHTML = erfolgeFilterHtml(sicht, kat, prog);
          liste.innerHTML = erfolgeListeHtml(sicht, kat, prog, top3);
        };
        const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        const onClick = (ev: Event) => {
          const t = (ev.target as Element).closest<HTMLElement>('[data-erf-kat],[data-erf-prog],[data-erf-pin],[data-erf-claim],[data-erf-alle-p]');
          if (!t || !root.contains(t) || t.hasAttribute('disabled')) return;
          if (t.dataset.erfKat) {
            kat = t.dataset.erfKat as ErfolgKategorie | 'alle';
            b.audio.play('tap', 0.7, 1.05); paint(); return;
          }
          if (t.dataset.erfProg) {
            prog = t.dataset.erfProg as FortschrittFilter;
            b.audio.play('tap', 0.7, 0.95); paint(); return;
          }
          if (t.dataset.erfPin) {
            const an = erfolgAnheften(t.dataset.erfPin);
            b.audio.play('tap', an ? 0.8 : 0.45, an ? 1.25 : 0.85);
            paint(); return;
          }
          if (t.dataset.erfClaim) {
            const id = t.dataset.erfClaim;
            const r = claimErfolg(id);
            if (!r.ok) { b.audio.play('tap', 0.3, 0.6); paint(); return; }
            b.audio.play('grow', 0.9, 1.1);
            const [x, y] = centre(t);
            b.fx.burst(x, y, '#ffd35a', b.calm ? 0 : 24, 300, 'overlay');
            b.fx.flare(x, y, 140, '#ffd35a', 0.65, 'overlay');
            paint(); return;
          }
          if (t.dataset.erfAlleP !== undefined) {
            const res = claimAlle();
            if (!res.length) return;
            b.audio.play('grow', 0.95, 1.05);
            const [x, y] = centre(t);
            b.fx.flare(x, y, 180, '#ffd35a', 0.7, 'overlay');
            if (!b.calm) b.fx.burst(x, y, '#ffd35a', 34, 360, 'overlay');
            paint();
          }
        };
        root.addEventListener('click', onClick);
        const stopE = onErfolge(paint), stopF = onFreischalt(paint);
        return { stop() { root.removeEventListener('click', onClick); stopE(); stopF(); } };
      },
    };
  })(),
};

/** Lobby-Plug-in: ein goldener Punkt an der Erfolgs-Kachel, solange Erfolge auf das Einlösen warten */
export function erfolgePunkt(view: { stage: HTMLElement }): void {
  const tile = view.stage.closest?.('.lob-body')?.querySelector<HTMLElement>('[data-tile="erfolge"]');
  if (!tile) return;
  tile.querySelector('.erf-punkt')?.remove();
  const n = erfolgeEinloesbar();
  if (!n) return;
  const em = document.createElement('em');
  em.className = 'erf-punkt';
  em.setAttribute('aria-label', `${n} ${n === 1 ? 'Erfolg wartet' : 'Erfolge warten'} auf das Einlösen`);
  em.textContent = n > 9 ? '9+' : String(n);
  tile.appendChild(em);
}
