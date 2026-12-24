import { ARTEFACTS, PARTS, type ArtefactId, type PartId } from '../game/data.ts';
import {
  resetRunOptionen, runOptionen, runOptionenGespeichert, setzeRunOptionen, STANDARD_RUNOPTIONEN, type RunOptionen,
} from '../game/runoptionen.ts';
import type { GmDeps } from './gm.ts';
import { choice, esc, liste, regler, seite, sw, type ReglerWert, type Seite } from './gmseite.ts';
import { ICON } from './icons.ts';
import './gmrun.css';

const schalter = [
  ['cooldownsBehalten', 'Abklingzeiten behalten', 'Die Restzeit läuft weiter.', 'Alle Fähigkeiten sind wieder bereit.'],
  ['buffsUeberStationen', 'Stationsübergreifende Buffs', 'Verstärkungen laufen weiter.', 'Verstärkungen enden beim Wechsel.'],
  ['autoSpeichern', 'Automatische Speicherung', 'Der Run wird nach Stationen und Entscheidungen gespeichert.', 'Der Run wird nicht automatisch gespeichert.'],
] as const;

function wert(key: string, o: RunOptionen): ReglerWert | null {
  switch (key) {
    case 'heilungZwischenStationen':
    case 'manaRegenZwischenStationen':
      return { v: o[key], lo: 0, hi: 100, s: 1, werk: STANDARD_RUNOPTIONEN[key], einheit: '%',
        farbe: key === 'heilungZwischenStationen' ? '#7affb5' : '#66dcff' };
    case 'testStartLevel':
      return { v: o[key], lo: 1, hi: 10, s: 1, werk: STANDARD_RUNOPTIONEN[key], farbe: '#ffd35a' };
    default: return null;
  }
}

function startauswahl() {
  const mutationen = Object.entries(PARTS).filter(([id]) => id !== 'tackle')
    .map(([v, p]) => ({ v, name: esc(p.name), text: esc(p.intro), farbe: p.colour }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const artefakte = Object.entries(ARTEFACTS)
    .map(([v, a]) => ({ v, name: esc(a.name), text: esc(a.text), farbe: a.colour }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  return (o: RunOptionen) => {
    const teile = Object.keys(o.testStartTeile) as PartId[];
    const items = o.testStartArtefakte;
    const frei = mutationen.filter(({ v }) => !o.testStartTeile[v as PartId]);
    const verfuegbar = artefakte.filter(({ v }) => !items.includes(v as ArtefactId));
    const entfernen = (art: string, id: string, name: string) =>
      `<button type="button" class="gb-x" data-act="${art}" data-t="${esc(id)}" aria-label="${esc(name)} entfernen">×</button>`;
    return `<h3>Startmutationen <small>${teile.length || 'Keine'}</small></h3>
      ${frei.length ? liste('teil', '', '', frei, 'Startmutation', 'gb-al-add', 'Mutation hinzufügen') : ''}
      ${teile.map(id => `<div class="grun-wahl">
        <b>${esc(PARTS[id].name)} · Stufe ${o.testStartTeile[id]}</b>
        ${choice('stufe', id, String(o.testStartTeile[id]), [['1', '1'], ['2', '2'], ['3', '3']], 'Stufe für ' + PARTS[id].name)}
        ${entfernen('ohneTeil', id, PARTS[id].name)}
      </div>`).join('')}
      <h3>Startartefakte <small>${items.length || 'Keine'}</small></h3>
      ${verfuegbar.length ? liste('artefakt', '', '', verfuegbar, 'Startartefakt', 'gb-al-add', 'Artefakt hinzufügen') : ''}
      ${items.map(id => `<div class="grun-wahl"><b>${esc(ARTEFACTS[id].name)}</b>
        ${entfernen('ohneArt', id, ARTEFACTS[id].name)}</div>`).join('')}`;
  };
}

function inhalt(o: RunOptionen, auswahl: (o: RunOptionen) => string): string {
  return `<div class="grun-grid">
    <section class="gb-card gb-in">
      <h2>Planeten-Run</h2>
      <p class="gb-hint">Zwischen zwei Stationen erhältst du diesen Anteil deiner Höchstwerte zurück. Bei 0 % kommt nichts dazu.</p>
      ${regler('heilungZwischenStationen', wert('heilungZwischenStationen', o)!, { label: 'Heilung', sub: 'vom maximalen Leben' })}
      ${regler('manaRegenZwischenStationen', wert('manaRegenZwischenStationen', o)!, { label: 'Manaregeneration', sub: 'vom maximalen Mana' })}
      ${schalter.map(([key, label, an, aus]) => sw(o[key], 'regel', key, label, o[key] ? 'An · ' + an : 'Aus · ' + aus)).join('')}
    </section>
    <section class="gb-card gb-in">
      <h2>Testkämpfe</h2>
      <p class="gb-hint">Diese Startwerte gelten nur für Testkämpfe im Game Master.</p>
      ${regler('testStartLevel', wert('testStartLevel', o)!, { label: 'Startlevel' })}
      ${auswahl(o)}
    </section>
  </div>`;
}

export function mountGmRun(root: HTMLElement, d: GmDeps): () => void {
  const farbe = root.style.getPropertyValue('--c');
  root.classList.add('gm-beg', 'gm-run');
  const auswahl = startauswahl();
  let S: Seite;
  S = seite(root, d, {
    colour: '#7affd8', icon: ICON.planet(), title: 'Run & Testkämpfe', line: 'Game Master · Run-Regeln',
    lead: 'Änderungen gelten auf diesem Gerät ab dem nächsten Run oder Testkampf.',
  }, {
    draw: () => inhalt(runOptionen(), auswahl),
    wert: key => wert(key, runOptionen()),
    setze(key, v) {
      const w = wert(key, runOptionen());
      if (!w || w.v === v) return false;
      setzeRunOptionen({ [key]: v });
      return true;
    },
    act(a, el) {
      const o = runOptionen();
      const { t = '', v = '' } = el.dataset;
      const teile = o.testStartTeile;
      let fokus = '';
      switch (a) {
        case 'regel': {
          const key = schalter.find(([k]) => k === t)?.[0];
          if (!key) return;
          setzeRunOptionen({ [key]: !o[key] });
          break;
        }
        case 'teil':
          if (v === 'tackle' || !Object.hasOwn(PARTS, v)) return;
          setzeRunOptionen({ testStartTeile: { ...teile, [v]: 1 } });
          S.say(PARTS[v as PartId].name + ' · Stufe 1 hinzugefügt', 'good');
          break;
        case 'stufe':
          setzeRunOptionen({ testStartTeile: { ...teile, [t]: Number(v) } });
          break;
        case 'ohneTeil':
          delete teile[t as PartId];
          setzeRunOptionen({ testStartTeile: teile });
          fokus = 'teil';
          break;
        case 'artefakt':
          if (!Object.hasOwn(ARTEFACTS, v)) return;
          setzeRunOptionen({ testStartArtefakte: [...o.testStartArtefakte, v as ArtefactId] });
          S.say(ARTEFACTS[v as ArtefactId].name + ' hinzugefügt', 'good');
          break;
        case 'ohneArt':
          setzeRunOptionen({ testStartArtefakte: o.testStartArtefakte.filter(id => id !== t) });
          fokus = 'artefakt';
          break;
        default: return;
      }
      d.audio.play('tap', 0.65);
      S.render();
      if (fokus) root.querySelector<HTMLElement>(`[data-al-knopf="${fokus}|"]`)?.focus();
    },
    tools: () => `${runOptionenGespeichert() ? '' : '<p class="gb-warn" role="status">Speicher nicht verfügbar. Änderungen gelten nur bis zum Neuladen.</p>'}
      <button type="button" class="gb-btn" data-act="ask" data-v="werk">Zurückstellen</button>
      ${S?.ask('werk', 'Run-Regeln und Testwerte auf Werkseinstellungen zurückstellen?', 'Ja, zurückstellen') ?? ''}`,
    answer(key) {
      if (key !== 'werk') return;
      resetRunOptionen();
      S.say('Werkseinstellungen wiederhergestellt.', 'good');
    },
  });
  return () => {
    S.stop();
    root.classList.remove('gm-beg', 'gm-run');
    root.style.setProperty('--c', farbe);
  };
}
