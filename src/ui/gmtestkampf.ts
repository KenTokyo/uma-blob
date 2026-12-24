/** Balancing im GM. Auswahl für die nächste Serie und letzte Messung bleiben getrennt. */
import { SOURCE_NAMES, type Source } from '../game/data.ts';
import {
  fasseTestkampfZusammen, gleicherKampf, ladeTestkampf, speichereTestkampf, testkampfCsv,
  TestkampfLauf, testkampfOptionen, testkampfSeed, type TestkampfEintrag, type TestkampfErgebnis,
  type TestkampfKonfig, type Testprofil,
} from '../game/testkampf.ts';
import { MINT, type GmDeps } from './gm.ts';
import { de, esc, liste, regler, seite, sw, type AuswahlEintrag, type ReglerWert } from './gmseite.ts';
import { ICON, type Portraits } from './icons.ts';
import './gmtestkampf.css';

type Optionen = ReturnType<typeof testkampfOptionen>;
type Gruppe = ReturnType<typeof fasseTestkampfZusammen>[number];
const grad = { leicht: 'Leicht', normal: 'Normal', schwer: 'Schwer' };
const status = {
  sieg: 'Sieg', niederlage: 'Niederlage', abbruch: 'Abbruch',
  zeitlimit: 'Zeitlimit', stillstand: 'Stillstand', fehler: 'Technischer Fehler',
};
const wert = (n: number | null, einheit = 's') => n === null ? '–' : `${de(n)} ${einheit}`;
const knopf = (act: string, text: string, cls = '') =>
  `<button type="button" class="gb-btn ${cls}" data-act="${act}">${text}</button>`;
const warnung = (text: string) => text ? `<p class="gb-warn" role="alert">${esc(text)}</p>` : '';
const theorie = 'Theoretischer Belastungstest';
export const profilTitel = (p: Testprofil) => `${p.id} · ${esc(p.name)}${p.theoretisch ? ` <span class="tk-theorie">${theorie}</span>` : ''}`;
const anzahl = (k: TestkampfKonfig, o: Optionen) =>
  (k.blob === 'alle' ? o.blobs.length : 1) * (k.profil === 'alle' ? o.profile.length : 1) * (1 + k.anzahlSeeds);

function zahl(k: TestkampfKonfig, key: string): ReglerWert | null {
  if (key === 'seed') return { v: k.seed, lo: 1, hi: 999_999_999, s: 1, kurve: 5, sHalten: [10, 1000] };
  if (key === 'anzahlSeeds') return { v: k.anzahlSeeds, lo: 1, hi: 10, s: 1, werk: 10 };
  return null;
}

function auswahl(k: TestkampfKonfig, o: Optionen, hinweis: string) {
  const feld = (key: keyof TestkampfKonfig, label: string, listeWerte: AuswahlEintrag[]) =>
    `<div class="gb-field"><span>${label}</span>${liste('pick', key, String(k[key]), listeWerte, label)}</div>`;
  const schwierigkeiten = o.schwierigkeiten.map(s => ({
    v: s.id, name: grad[s.id], text: `Leben ×${de(s.leben)} · Schaden ×${de(s.schaden)} · Tempo ×${de(s.tempo)}`,
  }));
  const profile = o.profile.map(p => ({
    v: p.id, name: profilTitel(p), text: esc(p.beschreibung.replace(theorie + ' · ', '')),
  }));
  return `<section class="gb-card tk-block gb-fields">
    <div class="tk-grid">
      ${feld('planet', 'Planet', o.planeten.map(p => ({ v: p.id, name: esc(p.name) })))}
      <div class="gb-fields">
        ${o.stationen.length ? feld('station', 'Station', o.stationen.map(s => ({ v: s.id, name: s.nr + ' · ' + esc(s.name) }))) : ''}
        ${warnung(hinweis)}
      </div>
      ${feld('schwierigkeit', 'Schwierigkeit · nur für Testgegner', schwierigkeiten)}
      ${feld('blob', 'Blob', [{ v: 'alle', name: 'Alle verfügbaren (' + o.blobs.join(', ').toUpperCase() + ')' },
        ...o.blobs.map(v => ({ v, name: v.toUpperCase() }))])}
    </div>
    ${feld('profil', 'Testprofil', [{ v: 'alle', name: 'Alle vier (A–D)' }, ...profile])}
    ${k.profil === 'alle' ? `<div class="tk-profile">${profile.map(p => `<p><b>${p.name}</b> · ${p.text}</p>`).join('')}</div>` : ''}
    <div class="tk-grid">
      <div class="gb-fields">${regler('seed', zahl(k, 'seed')!, { label: 'Zufallsstartwert', sub: 'Enter startet' })}
        ${knopf('zufall', 'Zufall')}</div>
      ${regler('anzahlSeeds', zahl(k, 'anzahlSeeds')!, { label: 'Anzahl Seeds', sub: '1–10 je Kombination' })}
    </div>
    ${sw(k.automatik, 'automatik', '', 'Testautomatik', k.automatik
      ? 'An · heilt unter 40 %, Spezial bei Ziel, erste Karte'
      : 'Aus · keine automatischen Entscheidungen. Offene Wahlen stoppen den Kampf.')}
    <p class="gb-hint">${anzahl(k, o)} Kämpfe · je Blob und Profil ein Probelauf, dann ${k.anzahlSeeds === 1 ? 'ein Seed' : k.anzahlSeeds + ' gleiche Seeds'}.</p>
    ${knopf('start', 'Serie starten', 'gb-big tk-start')}
  </section>`;
}

function messwerte(m: Gruppe | TestkampfEintrag) {
  const quellen = Object.entries(m.schadenJeQuelle).sort((a,b) => b[1] - a[1])
    .map(([q, n]) => esc(SOURCE_NAMES[q as Source] ?? q) + ' ' + de(n));
  return `<div class="tk-messung">
    <p><b>Schaden je Quelle</b> · ${quellen.join(' · ') || '–'}</p>
    <p><b>Wirksame Heilung ${de(m.wirksameHeilung)}</b> · Heilknopf ${de(m.heilknopf)} · Leuchtfühler ${de(m.leuchtfuehler)}</p>
    <p>Vom Schild absorbiert ${de(m.schildAbsorbiert)} · Stillstände ${m.stillstand.anzahl} (${wert(m.stillstand.sekunden)})</p>
  </div>`;
}

function lauf(l: TestkampfEintrag, i: number) {
  const entscheidungen = l.entscheidungen.map(e => `<li>${wert(e.zeit)} · ${e.art} · ${esc(e.wert)}</li>`).join('');
  return `<details class="tk-lauf">
    <summary>${l.probelauf ? 'Probelauf · ' : ''}${l.held.toUpperCase()} · ${l.profil} · Seed ${l.seed} · ${status[l.status]} · ${wert(l.kampfzeit)}</summary>
    ${warnung(l.fehler)}
    <p class="gb-hint">Simuliert · Level ${l.level} · ${l.besiegt} besiegt · Rest-HP ${wert(l.restHpProzent, '%')}</p>
    ${messwerte(l)}
    <button type="button" class="gb-btn" data-act="gleich" data-v="${i}">Gleicher Kampf nochmal</button>
    <details><summary>Entscheidungen (${l.entscheidungen.length})</summary><ol>${entscheidungen}</ol></details>
  </details>`;
}

function gruppe(g: Gruppe, o: Optionen, laeufe: TestkampfEintrag[]) {
  const p = o.profile.find(p => p.id === g.profil)!;
  const extra = `Abbrüche ${g.abbrueche} · Zeitlimits ${g.zeitlimits} · Durch Stillstand beendet ${g.blockiert} · Technische Fehler ${g.fehler}`;
  return `<section class="gb-card tk-block tk-gruppe">
    <h3>${g.held.toUpperCase()} · ${profilTitel(p)}</h3>
    <dl>
      <div><dt>Siege / Versuche</dt><dd>${g.siege} / ${g.versuche}</dd></div>
      <div><dt>Ø Rest-HP bei Sieg</dt><dd>${wert(g.restHpProzent, '%')}</dd></div>
      <div><dt>Siegzeit · Median</dt><dd>${wert(g.siegzeit)}</dd></div>
      <div><dt>Todeszeit · Median</dt><dd>${wert(g.todeszeit)}</dd></div>
    </dl>
    ${messwerte(g)}
    <p class="${g.abbrueche + g.zeitlimits + g.blockiert + g.fehler ? 'gb-warn' : 'gb-hint'}">${extra}</p>
    <details><summary>Einzelne Läufe</summary>${laeufe.map((l, i) =>
      !l.probelauf && l.held === g.held && l.profil === g.profil ? lauf(l, i) : '').join('')}</details>
  </section>`;
}

function vergleich(e: TestkampfErgebnis, o: Optionen, abbruch: boolean, gespeichert: boolean) {
  const { konfig: k, laeufe, einzeln } = e;
  const gruppen = fasseTestkampfZusammen(laeufe);
  const proben = laeufe.map((l,i) => l.probelauf ? lauf(l,i) : '').join('');
  const gesamt = einzeln ? 1 : anzahl(k, o);
  const fertig = laeufe.filter(l => l.status !== 'abbruch').length;
  const fehler = laeufe.filter(l => l.status === 'fehler').length;
  const ort = o.planeten.find(p => p.id === k.planet)?.name ?? k.planet;
  const station = o.stationen.find(s => s.id === k.station)?.name ?? k.station ?? 'Planetenlauf';
  return `<section class="gb-card tk-block gb-fields">
    <h2>${einzeln ? 'Einzelkampf' : 'Vergleich'} · simuliert · ${fertig}/${gesamt}</h2>
    <p class="gb-lead">${esc(ort)} · ${esc(station)} · ${grad[k.schwierigkeit]} · Automatik ${k.automatik ? 'an' : 'aus'} · ${einzeln && laeufe.length ? 'Seed ' + laeufe[0].seed : 'Startwert ' + k.seed}</p>
    ${warnung(abbruch || fertig < gesamt ? 'Abgebrochen. Nur abgeschlossene Siege und Niederlagen zählen.' : '')}
    ${warnung(fehler ? 'Technische Fehler inkl. Probeläufe: ' + fehler + '. Öffne den Lauf für Details.' : '')}
    ${warnung(gespeichert ? '' : 'Speichern fehlgeschlagen. Sichere die Ergebnisse als CSV.')}
    <div class="gb-row gb-tools-row">${knopf('wiederholen', 'Wiederholen')}
      ${laeufe.length ? knopf('export', 'CSV exportieren') + knopf('kopieren', 'CSV kopieren') : ''}</div>
    <div data-csv></div>
    ${proben ? `<details class="tk-proben"><summary>Probeläufe · ohne Wertung</summary>${proben}</details>` : ''}
    <p class="gb-hint">${gruppen.length ? 'Versuche und Kampfsummen zählen nur Siege und Niederlagen.' : 'Keine Läufe in der Wertung.'}</p>
  </section>
  <div class="tk-grid">${gruppen.map(g => gruppe(g, o, laeufe)).join('')}</div>`;
}

function download(csv: string) {
  const a = document.createElement('a');
  if (!('download' in a)) throw new Error('Download nicht verfügbar');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  try {
    a.href = url;
    a.download = 'testkampf.csv';
    document.body.appendChild(a);
    a.click();
  } finally {
    a.remove();
    URL.revokeObjectURL(url);
  }
}

export function mountGmTestkampf(root: HTMLElement, deps: GmDeps & { art: Portraits }) {
  root.classList.add('gm-testkampf');
  let ergebnis = ladeTestkampf();
  let optionen = testkampfOptionen(ergebnis?.konfig.planet);
  let k = { ...(ergebnis?.konfig ?? optionen.standard) };
  let hinweis = optionen.hinweis;
  let job: TestkampfLauf | undefined;
  let frame = 0;
  const ausgabe = document.createElement('div');
  ausgabe.className = 'tk-ausgabe gb-fields';

  function konfiguration(konfig: TestkampfKonfig, wechsel = false) {
    k = { ...konfig };
    optionen = testkampfOptionen(k.planet);
    hinweis = optionen.hinweis;
    if (wechsel) k.station = optionen.standard.station;
    if (!optionen.stationen.some(s => s.id === k.station)) {
      k.station = optionen.standard.station;
      hinweis ||= 'Station fehlt oder ist inaktiv – erste aktive Station gewählt.';
    }
  }
  if (ergebnis) konfiguration(ergebnis.konfig);

  async function csv(e: TestkampfErgebnis, kopieren: boolean) {
    const text = testkampfCsv(e);
    const box = ausgabe.querySelector<HTMLElement>('[data-csv]')!;
    box.textContent = '';
    try {
      if (kopieren) await navigator.clipboard.writeText(text);
      else download(text);
      if (!page.stopped && ausgabe.contains(box)) page.say(kopieren ? 'CSV kopiert.' : 'Download angefordert.', 'good');
    } catch {
      if (page.stopped || !ausgabe.contains(box)) return;
      box.innerHTML = '<label class="gb-field"><span>CSV zum manuellen Kopieren</span><textarea class="gb-input" readonly rows="5"></textarea></label>';
      const feld = box.querySelector('textarea')!;
      feld.value = text;
      feld.focus();
      feld.select();
    }
  }

  function fortschritt(j: TestkampfLauf) {
    const a = j.aktuell!;
    return `<progress max="1" value="${j.fortschritt}"></progress>
      <p class="gb-lead">${j.laeufe.length}/${j.gesamt} · ${a.probelauf ? 'Probelauf · ' : ''}Seed ${a.seed} · ${a.held.toUpperCase()} · Profil ${a.profil} · ${wert(a.kampfzeit)}</p>`;
  }

  function beenden(j: TestkampfLauf) {
    cancelAnimationFrame(frame);
    ergebnis = j.ergebnis();
    // Vor dem ersten Tick eines Einzelkampfs existiert noch kein speicherbarer Eintrag.
    const gespeichert = (ergebnis.einzeln && !ergebnis.laeufe.length) || speichereTestkampf(ergebnis);
    page.render();
    ausgabe.innerHTML = vergleich(ergebnis, optionen, j.abgebrochen, gespeichert);
    ausgabe.scrollIntoView?.({ block: 'start' });
  }

  function starten(j: TestkampfLauf) {
    job = j;
    konfiguration(j.konfig);
    hinweis = j.hinweis || hinweis;
    ausgabe.textContent = '';
    page.render();
    page.body.scrollTop = 0;
    root.querySelector<HTMLElement>('[data-act="stop"]')?.focus();
    const box = root.querySelector<HTMLElement>('[data-progress]')!;
    const tick = () => {
      if (page.stopped || j.fertig) return;
      if (j.schritt(8)) return beenden(j);
      box.innerHTML = fortschritt(j);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  function enter(ev: KeyboardEvent) {
    if (ev.key === 'Enter' && (ev.target as Element).matches('[data-rg-feld="seed"]') && (!job || job.fertig)) {
      starten(new TestkampfLauf(k));
    }
  }

  const page = seite(root, deps, {
    colour: MINT, icon: ICON.target(), title: 'Testkampf', line: 'Game Master · Balancing · Testkampf',
    lead: 'Vergleiche Profile mit denselben Seeds. Die Kämpfe sind simuliert und dein Spielstand bleibt unverändert.',
  }, {
    draw() {
      if (!job || job.fertig) return auswahl(k, optionen, hinweis);
      return `<section class="gb-card tk-block gb-fields">
        ${warnung(hinweis)}<div data-progress>${fortschritt(job)}</div>
        ${knopf('stop', 'Abbrechen', 'gb-danger')}</section>`;
    },
    wert: key => zahl(k, key),
    setze(key, v) {
      if ((job && !job.fertig) || (key !== 'seed' && key !== 'anzahlSeeds') || k[key] === v) return false;
      k[key] = v;
      return true;
    },
    act(action, el) {
      if (job && !job.fertig) {
        if (action === 'stop') { job.abbrechen(); beenden(job); }
        return;
      }
      const { t, v } = el.dataset;
      switch (action) {
        case 'pick':
          if (t === 'planet' && v) konfiguration({ ...k, planet: v }, true);
          if (t === 'station' && v) { k.station = v; hinweis = ''; }
          if (t === 'schwierigkeit') k.schwierigkeit = optionen.schwierigkeiten.find(s => s.id === v)!.id;
          if (t === 'blob') k.blob = optionen.blobs.find(b => b === v) ?? 'alle';
          if (t === 'profil') k.profil = optionen.profile.find(p => p.id === v)?.id ?? 'alle';
          break;
        case 'automatik': k.automatik = !k.automatik; break;
        case 'zufall': k.seed = testkampfSeed(); break;
        case 'start': return starten(new TestkampfLauf(k));
        case 'wiederholen':
          if (job) return starten(job.wiederholen());
          if (ergebnis) starten(ergebnis.einzeln ? gleicherKampf(ergebnis.laeufe[0]) : new TestkampfLauf(ergebnis.konfig));
          return;
        case 'gleich': {
          const l = ergebnis?.laeufe[Number(v)];
          if (l) starten(gleicherKampf(l));
          return;
        }
        case 'export': case 'kopieren':
          if (ergebnis) void csv(ergebnis, action === 'kopieren');
          return;
        default: return;
      }
      page.render();
    },
    closing() {
      cancelAnimationFrame(frame);
      job?.abbrechen();
      root.removeEventListener('keydown', enter);
    },
  });
  // Eigener Bereich, damit Regleränderungen offene Messwerte und Entscheidungslisten erhalten.
  const unten = root.querySelector<HTMLElement>('.gm-down')!;
  unten.parentElement!.insertBefore(ausgabe, unten);
  ausgabe.innerHTML = ergebnis ? vergleich(ergebnis, optionen, false, true) : '<p class="gb-hint">Noch keine Testkämpfe. Starte eine Serie.</p>';
  root.addEventListener('keydown', enter);
  return () => page.stop();
}

