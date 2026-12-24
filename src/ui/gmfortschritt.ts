/** Isoliertes Rechenblatt. Nur die Testauswahl darf die Seite überleben. */
import {
  annahmen, fortschrittProjektion, inventur, overnight02Aenderungen, overnight02Stand,
  setzeOvernight02, sternbudget, sternziele, STUNDEN, vergleicheAB, type Annahmen, type Variante,
} from '../game/fortschritt.ts';
import { ladeTestkampf, testkampfOptionen, type TestkampfKonfig } from '../game/testkampf.ts';
import { gmUnlocked, MINT, type GmDeps } from './gm.ts';
import { de, esc, regler, seite, sw, type ReglerWert } from './gmseite.ts';
import { ICON } from './icons.ts';
import './gmfortschritt.css';

type Inventur = ReturnType<typeof inventur>;
type Modell = ReturnType<typeof fortschrittProjektion>;
type Paar = ReturnType<typeof vergleicheAB>[number];

const karte = (titel: string, html: string) =>
  `<section class="gb-card fp-card"><h2>${esc(titel)}</h2>${html}</section>`;
const details = (titel: string, html: string) => `<details><summary>${esc(titel)}</summary>${html}</details>`;
const liste = (texte: string[]) => `<ul>${texte.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
function tabelle(kopf: string[], zeilen: (string | number)[][]) {
  return `<table><thead><tr>${kopf.map(k => `<th scope="col">${esc(k)}</th>`).join('')}</tr></thead>
    <tbody>${zeilen.map(([titel, ...werte]) => `<tr><th scope="row">${esc(String(titel))}</th>${werte.map(w =>
      `<td>${esc(String(w))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function inventar(i: Inventur) {
  const { dna, groessterVorteil: g } = i;
  const wert = i.shop.find(s => s.id === g.wert)!;
  const blob = i.blobs.find(b => b.name === g.blob)!;
  const einzel = blob.einzeln.find(e => e.wert === g.wert)!;
  const shop = i.shop.map(s => {
    const preise = s.raenge.map(r => r.preis);
    return `<li><b>${esc(s.name)}</b> · ${esc(s.wirkung)}<br>
      Rang 1–${s.max} · ${preise.join(' + ')} = ${preise.reduce((a,b) => a+b,0)} ${esc(s.waehrung)}</li>`;
  }).join('');
  const knoten = i.knoten.map(k => {
    const voraus = k.voraus.map(v => v.name + ' ' + v.stufe).join(' + ') || 'frei';
    const wirkung = k.raenge.map(r => r.rang + ' · ' + r.wirkung).join(' / ');
    return details(k.name + ' · ' + k.max + ' × ' + k.raenge[0].preis + ' ' + k.waehrung,
      `<p>${esc(k.pfad)} · Voraussetzung ${esc(voraus)} · ${esc(k.bedingung)}</p>
       <p>${k.implementiert ? esc(wirkung) : 'Noch nicht verfügbar'}</p>`);
  }).join('');
  const vergleich = i.blobs.map(b => {
    const staende = [b.vorher, b.ersterRang, b.maximal, b.maximalB];
    type Werte = typeof b.vorher;
    const zeile = (titel: string, key: keyof Werte) => [titel, ...staende.map(v => de(v[key], 3))];
    return `<h3>${esc(b.name)}</h3>${tabelle(['Level 1','Start','Je 1','Voll A','Voll B'],[
      zeile('HP','hp'), zeile('Festung','schild'), zeile('AGI','agi'), zeile('Rüstung','armour'),
      zeile('Primär/s','primaerJeSekunde'), zeile('Heilung','wirksam'), zeile('Überschuss','rest'), zeile('Biomasse','biomasse'),
    ])}<p>Erster Punkt · ${b.ersterPunktFrei.hp} HP frei, ${b.ersterKnoten.hp} HP mit ${esc(i.beispielKnoten)}.</p>`;
  }).join('');
  return karte('Größter Einzelvorteil · Modell A', `
    <p class="fp-result">${esc(g.blob)} · ${esc(wert.name)} Rang ${wert.max} · ×${de(g.faktor)}</p>
    <p>${esc(g.kennzahl)} · ${de(g.vorher)} → ${de(g.nachher)}.
    Ein normaler 5er-Treffer kostet ${blob.vorher.treffer} → ${einzel.maximal.treffer} HP, mit Shop und Baum ${blob.maximal.treffer} HP.</p>`)
    + karte('Permanente Käufe', `<p>${dna.max} Skillpunkte für ${dna.von} mögliche Ränge.
      Kaufe jeden Rang in Reihenfolge. Shopboni kommen vor den Talentprozenten.</p>
      ${details('Sternenshop · ' + i.shop.length + ' Werte in A', `<ul>${shop}</ul>`)}
      ${details('DNA · ' + dna.max + ' Punkte', `<p>${esc(dna.wirkung)} pro Kauf.
        Gesamt A ${de(dna.kosten)} DNA · B ${de(dna.kostenB)} DNA.</p>
        ${tabelle(['Punkt','DNA A','DNA B'],dna.punkte.map(p => [p.rang,de(p.preis),de(p.preisB)]))}`)}
      ${details('Skillbaum · ' + i.knoten.length + ' Knoten', knoten)}`)
    + karte('Startblobs · Werkwerte', `<p>Je 1 = Rang 1 aller Shopwerte in A. Voll = maximaler Shop mit legalem Testbaum.
      Heilprobe bei 10 fehlenden HP.</p>${vergleich}
      <h3>Doppelwirkungen</h3>${liste(i.doppelwirkung)}`);
}

function sterne() {
  const b = sternbudget();
  const namen = (es: typeof b.erfolge) => es.map(e => e.name).join(', ') || 'keine gefunden';
  const posten = (es: typeof b.erfolge) => liste(es.map(e => `${e.name} · ${e.sterne} ★ · ${e.voraus} · ${e.grund}`));
  const planet = b.planeten[0];
  const regel = planet && sternziele({ planet, grad: 'leicht', modus: 'planet', abgeschlossen: false, kampfzeit: 0, werte: {} });
  return karte('Sternbudget · Modell', `<p>${b.planeten.length} Planeten × ${b.proPlanet} Sterne = <b>${b.planetensterne} dauerhafte Planetensterne</b>.</p>
    <p>Ausgebbares Guthaben bei allen belegten Zielen</p>
    <p class="fp-result">${b.planetensterne} + ${b.erfolgssterne} einmalige Erfolgssterne = ${b.erreichbar} erreichbar</p>
    <p class="fp-result">${b.kosten} Shopkosten · ${b.fehlbetrag ? b.fehlbetrag + ' Fehlbetrag' : b.rest + ' Rest'}</p>
    <p>${esc(b.empfehlung)} Die Rechnung ändert keine Preise. Käufe lassen Galaxiefortschritt und Freischaltungen unberührt.</p>`)
    + karte('Planetensterne', `<p>${b.grade.length} Schwierigkeitsgrade (${b.grade.join(', ')}) × ${b.ziele.length} Ziele.
      Erneute Abschlüsse zahlen nur neue Ziele aus. Einzelbosse bringen keine Planetensterne.</p>
      ${liste(b.ziele)}
      ${regel ? details('Beispiel · ' + planet + ' leicht', `<p>Zeitlimit ${de(regel.limit)} s simulierte Kampfzeit, auch bei 2×.</p>${liste(regel.ziele.map(z => z.text))}`) : ''}`)
    + karte('Einmalige Erfolge', `<p>Gegenseitige Ausschlüsse · ${esc(namen(b.ausschluesse))}</p>
      <p>Eigene Belohnung als Kaufvoraussetzung · ${esc(namen(b.eigenbedarf))}</p>
      ${liste(b.hinweise)}
      ${details('Erreichbar · ' + b.erfolgssterne + ' Sterne', posten(b.erfolge.filter(e => e.erreichbar)))}
      ${details('Ungeprüft oder gesperrt · ' + b.ungepruefteSterne + ' Sterne ausgeschlossen', posten(b.ungeprueft))}
      ${details('Weitere ungeprüfte Sets · ausgeschlossen', liste(b.weitereUngeprueft.map(s => `${s.name} · ${s.sterne} ★ · ${s.grund}`)))}`);
}

const felder = {
  sekundenJeWahl: 'Sekunden je Wahl',
  sekundenJeStart: 'Sekunden je Start',
  streuung: 'Abweichung der DNA-Rate',
};
type Feld = keyof typeof felder;
const keys = Object.keys(felder) as Feld[];
function wert(a: Annahmen, k: Feld): ReglerWert {
  return { v: a[k], werk: annahmen[k], lo: 0, ...(k === 'streuung'
    ? { hi: 1, s: 0.01, mal: 100, einheit: '%' }
    : { hi: 120, s: 1, fein: 0.1, einheit: 's' }) };
}
const dauer = (h: number | 'unbekannt') => typeof h === 'number' ? de(h,1) + ' h' : h;
function zeit(m: Modell, max: number, aktiv: Variante) {
  const a = m.annahmen;
  const kurven = m.kurven.filter(k => k.variante === aktiv);
  const tempo = kurven.map(k => {
    const h = k.bisGrenze;
    return `<div><b>${k.tempo}× · ${dauer(h)}</b><p>${de(k.dnaProStunde,0)} DNA/h</p>
      <p>${dauer(k.schnell)} – ${dauer(k.langsam)}</p>
      <p>${typeof h === 'number' ? h > 200 ? 'Über 200 h' : 'Bis 200 h' : 'Dauer offen'}</p></div>`;
  }).join('');
  return karte(`Bis ${max} Skillpunkte · ${aktiv} geschätzt`, `
    <div class="fp-grid fp-result">${tempo}</div>
    <p>Spanne bei ±${de(a.streuung*100)} % DNA/h. Preis für alle Punkte · ${de(kurven[0].kosten)} DNA.</p>
    <p>${esc(m.hinweis)}</p>`)
    + karte('Annahmen ändern', `<p>Moosmond · wiederholter Mix aus ${m.siege} Siegen und ${m.niederlagen} Niederlagen.
      Nur die Kampfzeit wird bei 2× halbiert.</p>
      <div class="gb-fields">${keys.map(k => regler(k,wert(a,k),{ label: felder[k] })).join('')}
      ${sw(a.serienClaims,'serie','','Einmalprämien aus Serien','Erreichte Zählerschwellen des Mixes einlösen')}
      ${sw(!!a.claims.length,'claims','','Startprämien','Belegte Erfolge in Stunde 1 einlösen')}</div>
      ${details('Stichprobe und Rechnung', liste(a.proben.map(p =>
        `${p.siege} Siege, ${p.niederlagen} Niederlagen · ${de(p.kampfsekunden)} s · ${p.wahlen} Wahlen · ${p.dna} DNA`))
        + liste(kurven.map(k => `${k.tempo}× · ${a.proben.reduce((n,p) => n+p.dna,0)} DNA × 3.600 / ${de(k.aktivSekunden)} s = ${de(k.dnaProStunde)} DNA/h`)))}`)
    + karte('Projektion · aktive Stunden', `<p>Skillpunkte und Shopränge bei 1× und 2×. Der günstigste nächste Rang kommt zuerst.
      Ohne weitere belegte Sternziele bleibt die Zeit bis zum letzten Shopkauf unbekannt.</p>
      <div class="fp-grid">${kurven.map(k => {
        const b = m.kurven.find(c => c.tempo === k.tempo && c.variante !== aktiv)!;
        return `<div data-tempo="${k.tempo}"><h3>${k.tempo}× · ${de(k.dnaProStunde,0)} DNA/h</h3>
          ${tabelle(['Zeit','Punkte '+aktiv,'Punkte '+b.variante,'Ränge','Rest ★'], STUNDEN.map((h,n) => {
            const s = k.projektion[n];
            return [h+' h',s.punkte,b.projektion[n].punkte,s.shopraenge,s.guthaben];
          }))}</div>`;
      }).join('')}</div>`);
}

// Aus Teil 1 nur die tatsächlich gestarteten Wertungsläufe verwenden.
function planAB() {
  const e = ladeTestkampf();
  const plan: TestkampfKonfig[] = e?.laeufe.filter(l => !l.probelauf && l.status !== 'abbruch' && l.status !== 'fehler')
    .map(l => ({ ...l.konfig, seed: l.seed, anzahlSeeds: 1, blob: l.held, profil: l.profil })) ?? [];
  if (plan.length) return { plan, quelle: 'Wertungsläufe aus Testkampf' };
  const k = testkampfOptionen().standard;
  plan.push({ ...k, seed: 13, anzahlSeeds: 1, blob: 'uma', profil: 'D', schwierigkeit: 'normal' });
  return { plan, quelle: 'Keine gespeicherten Wertungsläufe · Beispiel' };
}

function vergleich(m: Modell, aktiv: Variante, test: boolean, shop: Inventur['shop']) {
  const kauf = m.ersterKauf;
  const starts = kauf.dnaProStartversuch;
  const reicht = starts.filter(n => n >= kauf.preisPunkt).length;
  const stand = m.kurven.find(k => k.tempo === 1 && k.variante === aktiv)!.projektion.find(s => s.stunden === 10)!;
  const neu = aktiv === 'A' ? 'B' : 'A';
  return karte('A/B · Overnight 02', `<p>A · aktuelle Konfiguration. B · separat gespeicherte Testvariante.
      Der Wechsel gilt nur im Testmodus und verändert kein echtes Balancing.</p>
      ${sw(test,'test','','Testmodus', test ? 'An · Auswahl lokal auf diesem Gerät' : 'Aus · aktiviere den Testmodus zum Wechseln')}
      <p class="fp-result">Aktiv · ${aktiv}</p>
      <button type="button" class="gb-btn" data-act="variante" data-v="${neu}"${test ? '' : ' disabled'}>${test && aktiv === 'B' ? 'Zurück zu A' : 'B aktivieren'}</button>
      <p>Gleicher Teststand nach 10 h bei 1× · gekaufte Ränge und Guthaben bleiben beim Wechsel erhalten.</p>
      <p data-stand>${stand.shopraenge} Shopränge · ${stand.ausgegeben} ★ ausgegeben · ${stand.guthaben} ★ Guthaben</p>
      ${details('Gekaufte Testränge',liste(shop.map(s => s.name + ' · ' + stand.raenge[s.id])))}
      ${tabelle(['Variante','Preis DNA','1× bis Limit','2× bis Limit'], ['A','B'].map(v => {
        const ks = m.kurven.filter(k => k.variante === v);
        return [v,de(ks[0].kosten),...ks.map(k => dauer(k.bisGrenze))];
      }))}`)
    + karte('Erster Kauf · frisches Profil', `<p>Reichen 1–2 Versuche? In ${reicht} von ${starts.length} simulierten Starts reichte bereits ein Sieg für einen Punkt zu ${kauf.preisPunkt} DNA.</p>
      <p>DNA je Versuch · ${starts.join(' / ')}. ${esc(kauf.hinweis)}</p>
      <p>${kauf.sterneBeimStart} ★ bei Einlösung · HP-Rang für ${kauf.preisHp} ★ ${kauf.sterneBeimStart >= kauf.preisHp ? 'bezahlbar' : 'noch offen'} · A +${kauf.hp} HP, B +${kauf.hpB} HP.</p>`)
    + karte('Änderungen · A → B', `<div data-werte>${tabelle(['Wert','Alt → Neu','Begründung'],
      overnight02Aenderungen().map(x => [x.name,de(x.alt)+' → '+de(x.neu),x.grund]))}</div>`);
}

function paare(liste: Paar[]) {
  const ergebnis = (p: Paar['A']) => `${p.status} · ${de(p.kampfzeit)} s · ${de(p.restHp)}/${de(p.maxHp)} HP · ${p.dna} DNA`;
  return tabelle(['Seed · Blob · Profil','A','B'],liste.map(p =>
    [`${p.seed} · ${p.held.toUpperCase()} · ${p.profil}`,ergebnis(p.A),ergebnis(p.B)]));
}

export function mountGmFortschritt(root: HTMLElement, deps: GmDeps) {
  const i = inventur();
  const eingabe = { ...annahmen };
  let modell = fortschrittProjektion(eingabe);
  let test = false;
  const { plan, quelle } = planAB();
  const k = plan[0];
  const resultate: Paar[] = [];
  let frame = 0, meldung = '';
  function stop() {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    meldung = 'Abgebrochen';
  }
  function status() {
    return `<button class="gb-btn" type="button" data-act="vergleich">${frame ? 'Abbrechen' : 'A/B simulieren'}</button>
      <p role="status">${resultate.length}/${plan.length} Paare · ${meldung || (frame ? 'läuft' : 'gleiche Seeds')}</p>
      ${!frame && resultate.length ? paare(resultate) : ''}`;
  }
  function tick() {
    if (page.stopped || page.tab !== 'ab') return;
    try {
      const [paar] = vergleicheAB(plan[resultate.length]);
      if (!paar) throw new Error();
      resultate.push(paar);
      frame = resultate.length < plan.length ? requestAnimationFrame(tick) : 0;
    } catch {
      frame = 0;
      meldung = 'Simulation fehlgeschlagen. Prüfe die Testkampf-Auswahl.';
    }
    // Während der Serie bleibt der Abbruchknopf unter dem Finger stehen.
    if (frame) {
      root.querySelector('[data-paare] [role="status"]')!.textContent = resultate.length + '/' + plan.length + ' Paare · läuft';
    } else page.render();
  }
  const page = seite(root, deps, {
    colour: MINT, icon: ICON.sterne(), title: 'Fortschritt', line: 'Game Master · Balancing · Fortschritt',
    lead: 'Prüfe Käufe und das 200-Stunden-Ziel im Modell. Dein Spielstand bleibt unverändert.',
    tabs: [['inventur','Inventur'],['sterne','Sterne'],['zeit','DNA / Zeit'],['ab','A/B · Overnight 02']],
  }, {
    draw(tab) {
      const aktiv = overnight02Stand(test && gmUnlocked());
      if (tab === 'inventur') return inventar(i);
      if (tab === 'sterne') return sterne();
      if (tab === 'zeit') {
        modell = fortschrittProjektion(eingabe);
        return zeit(modell,i.dna.max,aktiv);
      }
      return vergleich(modell,aktiv,test && gmUnlocked(),i.shop)
        + karte('Testkampf · simuliert', `<p>${quelle} · ${esc(k.station ?? k.planet)} · ${k.schwierigkeit} · Automatik ${k.automatik ? 'an' : 'aus'}.</p>
          <p>Beide Varianten nutzen dasselbe Profil. Nur C und D besitzen Shopränge. DNA-Preise wirken in der Zeitrechnung.</p>
          <div data-paare>${status()}</div>`);
    },
    wert: key => keys.includes(key as Feld) ? wert(eingabe,key as Feld) : null,
    setze(key,v) {
      if (!keys.includes(key as Feld)) return false;
      eingabe[key as Feld] = v;
      return true;
    },
    act(action,el) {
      switch (action) {
        case 'serie': eingabe.serienClaims = !eingabe.serienClaims; break;
        case 'claims': eingabe.claims = eingabe.claims.length ? [] : annahmen.claims; break;
        case 'test':
          if (!gmUnlocked()) return page.refuse('Testmodus nur im entsperrten Game Master.');
          test = !test;
          break;
        case 'variante': {
          const v = el.dataset.v;
          if (!test || !gmUnlocked() || (v !== 'A' && v !== 'B')) return;
          if (!setzeOvernight02(v,test)) return page.refuse('Testauswahl konnte nicht gespeichert werden.');
          page.say('Testvariante ' + v + ' gespeichert.', 'good');
          break;
        }
        case 'vergleich':
          if (frame) stop();
          else {
            resultate.length = 0;
            meldung = '';
            frame = requestAnimationFrame(tick);
          }
          break;
        default: return;
      }
      page.render();
    },
    tabbed: stop,
    closing: stop,
  });
  return () => page.stop();
}
