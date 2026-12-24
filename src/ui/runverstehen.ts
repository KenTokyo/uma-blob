import type { DnaAbrechnung } from '../game/dna.ts';
import type { Sim } from '../game/sim.ts';
import { GRAD_IDS, GRAD_INFO, ZIEL_IDS, ZIEL_INFO, zeitlimitFuer, zusatzZielFuer, type ZusatzWerte, type ZusatzArt } from '../game/galaxien.ts';
import { planetName } from '../game/stationen.ts';
import { PART_HERO } from '../game/helden.ts';
import { PARTS } from '../game/data.ts';
import type { RunErgebnis, Treffer } from '../game/runverstehen.ts';

const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const n = (wert: number) => wert > 0 && wert < 0.005 ? '&lt;0,01' : format.format(wert);
const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function heilstand(t: Treffer) {
  if (t.bereit) return 'Heilung bereit';
  return t.cooldown > 0 ? `Heilung in ${n(t.cooldown)} s` : 'Heilung gesperrt';
}

function letzte(r: RunErgebnis, sieg: boolean) {
  const tod = sieg ? undefined : r.verlauf.find(e => e.treffer?.ausgang === 'Tödlich')?.treffer;
  const kopf = tod ? `<div class="rv-tod"><strong>Tödlicher Treffer · ${esc(tod.gegner)} · ${esc(tod.angriff)}</strong>
    <div>${n(tod.vorher)} HP davor · ${n(tod.verloren)} HP verloren</div>
    <div>Schild fing ${n(tod.schild)} ab · ${heilstand(tod)}</div></div>` : '';
  const liste = r.verlauf.map(e => {
    const t = e.treffer;
    let text = esc(e.name);
    if (t) {
      text += ` · ${esc(t.angriff)} · −${n(t.verloren)} HP`;
      if (t.schild) text += ` · Schild −${n(t.schild)}`;
      if (t.ausgang === 'Lazarus') text += ` · <b>Lazarus hat dich gerettet</b> · ${n(t.vorher)} HP davor · ${heilstand(t)}`;
      else if (t.ausgang) text += ' · ' + t.ausgang;
    } else if (e.art === 'Heilung') text += ` · +${n(e.menge!)} HP`;
    else if (e.art === 'Schaden') text += ` · ${n(e.menge!)} ausgeteilt`;
    else if (e.art === 'Schild') text += ` · ${n(e.menge!)}`;
    const sek = r.zeit - e.zeit;
    const bis = e.bis && e.bis > e.zeit ? ` bis ${e.bis < r.zeit ? '−' : ''}${n(r.zeit - e.bis)} s` : '';
    return `<li data-art="${e.art}"><small>${sek ? '−' : ''}${n(sek)} s${bis}</small><span>${e.gemeinsam ? 'Gemeinsam · ' : e.teil ? 'Teilstück · ' : ''}${text}</span></li>`;
  }).join('');
  return kopf + (r.rettungen && !r.verlauf.some(e => e.treffer?.ausgang === 'Lazarus') ? '<p>Lazarus hat früher im Lauf einen Treffer abgefangen.</p>' : '') +
    '<h4>Gespeicherte Ereignisse · 0 s ist das Ende</h4>' +
    (r.begrenzt ? '<p>Speichergrenze erreicht. Älteste Einträge fehlen.</p>' : '') +
    (liste ? `<ol>${liste}</ol>` : '<p>Keine Ereignisse im Zeitfenster.</p>');
}

function build(r: RunErgebnis) {
  const zeilen = r.zeilen.map(q => `<div class="rv-quelle" style="--anteil:${q.zehntel / 10}%">
    <span>${esc(q.name)}</span><b>${n(q.wert)} · ${n(q.zehntel / 10)} %</b></div>`).join('');
  const teile = r.teile.map(w => {
    const d = PARTS[w.id], werte: string[] = [];
    if (w.schaden) werte.push(n(w.schaden) + ' Schaden');
    if (w.heilung) werte.push(n(w.heilung) + ' HP geheilt');
    if (w.kontakte) werte.push(`${w.kontakte}× verlangsamt · insgesamt ${n(w.langsam)} s`);
    if (w.schutz) werte.push(n(w.schutz) + ' vor Rüstung abgewehrt');
    if (w.ausgewichen) werte.push(w.ausgewichen + '× ausgewichen');
    if (w.verstaerkt) werte.push(w.verstaerkt + ' Treffer vor Abwehr verstärkt');
    if (d.passiv && w.bonus) {
      const art = d.passiv.art;
      const einheit = { regen: 'HP/s', krit: 'Prozentpunkte Krit', schaden: '% Angriff', tempo: '% Angriffstempo',
        ausweichen: '% Ausweichen', vert: 'Verteidigung', knock: '% Rückstoß', kritmul: 'Krit-Multiplikator' }[art];
      const faktor = ['regen', 'vert', 'kritmul'].includes(art) ? 1 : 100;
      werte.push('Bonus +' + n(w.bonus * faktor) + ' ' + einheit);
    } else if (w.id === 'schere') werte.push('+' + n(PART_HERO.schereKrit * 100) + ' Prozentpunkte Krit');
    else if (w.id === 'panzer') werte.push('+' + n(4 + w.rang - 1) + ' Verteidigung');
    else if (d.wert && !d.power && w.id !== 'schimmerbeine' && w.id !== 'dornenpanzer')
      werte.push('Rangbonus ' + esc(d.wert(w.rang)));
    return `<div class="rv-teil"><b>${esc(d.name)}</b> · ${werte.join(' · ') || 'Keine eigene Wirkung gemessen'}</div>`;
  }).join('');
  return `<h4>Top 3 · ${n(r.gesamt)} Schaden ausgeteilt</h4>${zeilen}
    <p>Ohne Umweltschaden · Overkill separat ${n(r.overkill)}</p>
    <h4>Heilung und Schutz</h4>
    <div>Effektive Heilung · ${n(r.heilung)} HP</div><div>Überheilung · ${n(r.ueberheilung)} HP</div>
    <div>Verhindert · ${n(r.schild + r.panzerhaut + r.mana)} Schaden</div>
    <p>Schild ${n(r.schild)} · Panzerhaut ${n(r.panzerhaut)} · Manamembran ${n(r.mana)}</p>
    <p>Separat vor Rüstung · ${r.ausgewichen}× ausgewichen (${n(r.rohAusgewichen)} Rohschaden)</p>
    <h4>Deine Mutationen</h4>${teile || '<p>Keine ausgerüstet</p>'}`;
}

function klappe(id: string, titel: string, inhalt: string) {
  return `<section class="rv"><button type="button" data-bericht="${id}" aria-controls="rv-${id}" aria-expanded="false">${titel}</button>
    <div id="rv-${id}" hidden>${inhalt}</div></section>`;
}
export function berichtHtml(r: RunErgebnis, sieg: boolean) {
  return klappe('ende', 'Letzte 10 Sekunden', letzte(r, sieg)) +
    klappe('build', 'Was hat mein Build gebracht?', build(r));
}
export function berichtBinden(card: HTMLElement) {
  for (const knopf of card.querySelectorAll<HTMLButtonElement>('[data-bericht]')) {
    const feld = card.querySelector<HTMLElement>('#' + knopf.getAttribute('aria-controls'))!;
    knopf.addEventListener('click', () => {
      const auf = knopf.getAttribute('aria-expanded') !== 'true';
      knopf.setAttribute('aria-expanded', String(auf));
      feld.toggleAttribute('hidden', !auf);
      if (auf) knopf.scrollIntoView?.({ block: 'start' });
    });
  }
}

// Nur die Messwerte erklären. Ob das Ziel zählt, entscheidet die Buchung einschließlich Ersatzregel.
function zusatzMesswert(art: ZusatzArt, w: ZusatzWerte): string {
  const wert = (v?: number) => v == null ? '–' : n(v);
  const hp = `Restleben nach dem Bosskampf · ${wert(w.bossHpPct)} %`;
  switch (art) {
    case 'bossOhneHeilung': return `Aktive Heilungen im Bosskampf · ${wert(w.bossHeilungen)}`;
    case 'gesamtOhneHeilung': return `Aktive Heilungen im Versuch · ${wert(w.heilungen)}`;
    case 'bossZeit': return `Bosskampf · ${wert(w.bossKampfzeit)} s`;
    case 'bossOhneArtefakt':
    case 'bossMaxArtefakte': return `Aktive Artefakte beim Boss · ${wert(w.artefakteBoss)}`;
    case 'bossMaxMutationen': return `Ausgerüstete Mutationen beim Boss · ${wert(w.mutationenBoss)}`;
    case 'alleKaempfeRestHp': return `Niedrigstes Restleben · ${wert(w.minStationHpPct)} % · ${hp}`;
    case 'eliteTagNacht': return `Elite besiegt bei Tag · ${wert(w.eliteTag)}, bei Nacht · ${wert(w.eliteNacht)} · ${hp}`;
    case 'markierteKills': return `Markierte Gegner besiegt · ${wert(w.markierteKills)} · ${hp}`;
    case 'impulszyklen': return `Impulszyklen · ${wert(w.impulszyklen)} · ${hp}`;
    case 'wetterphase': return `Bossphase · ${wert(w.bossPhase)} · ${hp}`;
    default: return hp;
  }
}

export function sternzieleHtml(sim: Sim, dna: DnaAbrechnung | null) {
  const stern = dna?.planetenSterne;
  const planet = dna?.planet ?? sim.startWahl?.planet ?? sim.planet.id;
  const grad = stern?.grad ?? sim.startWahl?.grad;
  const gradName = grad && GRAD_IDS.includes(grad) ? GRAD_INFO[grad].name : '';
  const versuch = stern?.grad && gradName ? stern.versuch : undefined;
  const ziel = zusatzZielFuer(planet);
  const regel = esc(ziel.text) + (ziel.ersatz ? `<br>${esc(ziel.ersatz)}` : '');
  const hinweis = ziel.art === 'bossOhneHeilung' ? ' Passive Regeneration und Heilung in früheren Stationen sind erlaubt.' : '';
  const grund = versuch && !versuch.zusatz ? `<div class="sz-grund">${zusatzMesswert(ziel.art, versuch.werte)}</div>` : '';
  const limit = versuch?.zeitlimit ?? zeitlimitFuer(planet);
  const texte = {
    sieg: ZIEL_INFO.sieg.text,
    zeit: `Kampfzeit ${n(versuch?.kampfzeit ?? sim.time)} s · Zielzeit ${limit ? n(limit) + ' s' : '–'}`,
    zusatz: regel + '.' + hinweis + grund,
  };
  const zeilen = ZIEL_IDS.map(id => {
    const status = !versuch ? 'In diesem Modus nicht verfügbar' : stern?.ziele.includes(id) ? 'Neu verdient'
      : stern?.erreicht?.includes(id) ? 'Bereits erreicht' : 'Verfehlt';
    return `<div data-sternziel="${id}"><div class="sz-kopf"><b>${ZIEL_INFO[id].name}</b><strong data-status="${status}">${status}</strong></div>${texte[id]}</div>`;
  }).join('');
  return `<details class="r-sternziele"${versuch ? ' open' : ''}>
    <summary>Sternziele · ${esc(planetName(planet))}${gradName ? ' · ' + gradName : ''}</summary>${zeilen}</details>`;
}
