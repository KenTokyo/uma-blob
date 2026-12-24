/** Die GM-Seite „Kampfanalyse“ (Gespräch 1, Schritt 7): was die letzten Läufe gezeigt haben und ein Schnelltest ohne Bild.
 *
 * Der Weg hin: Lobby → Schriftzug halten → Code → Game-Master-Bereich → Kachel „Kampfanalyse“ (`Hud.gmKampf`). „Zurück“, Esc und ein Tipp
 * neben die Seite führen zurück in den Bereich (`fromLobby = 'gm'`, wie bei „Begegnungen“). Spieler sehen sie nie.
 *
 * Zwei Reiter (bleiben Reiter: zwei Bereiche, keine Liste):
 *  1. „Letzte Läufe“: die bis zu 10 gespeicherten Läufe (src/game/kampfanalyse.ts, `ab.kampf.v1`) und ein noch laufender oder unterbrochener
 *     Lauf in der AUSWAHLLISTE „Lauf“ (Farbpunkt = Ergebnis, Planet und Zeit, darunter Ergebnis · Dauer · Ø DPS · Level · besiegt; neuester
 *     oben, vorgewählt). Darunter die Auswertung des gewählten Laufs: Kennzahlen, der Verlauf „Schaden pro Sekunde“ (SVG: Fläche je Sekunde,
 *     Schnitt als Strichlinie, Spitze markiert, Abschnittsgrenzen), Balken „Schaden je Fähigkeit“ (mit Treffern und Krit-Anteil), „Erlittener
 *     Schaden je Gegner“ (Wächter und Anführer mit Namen), Todesursache und letzter Treffer, „Dauer je Abschnitt“ (Stufen, Begegnungen, Finale),
 *     besiegte Gegner je Art. „Alle Läufe löschen“ fragt erst.
 *  2. „Schnelltest“: Anzahl 1–50 und Start-Seed als REGLER (Schiene + Zahlenfeld + Plus/Minus, Werk 10 bzw. 1; Anzahl mit Schnellwahl
 *     1/5/10/25/50, Seed mit „Zufall“; Enter im Seed-Feld startet), Planet als AUSWAHLLISTE (Farbe und Untertitel des Planeten), mit/ohne
 *     Heilen und Teilen als Schalter; rechnet in Häppchen pro Bild (`Schnelltest.schritt`, ~8 ms), mit Fortschritt und „Abbrechen“ (solange
 *     gesperrt: Regler und Liste); danach Siegquote, Ø Dauer, Ø DPS, Ø Spitze, Ø Level, Ø erlittener Schaden, häufigste Todesursache, Ø Schaden je
 *     Fähigkeit und die AUSWAHLLISTE „Einzelner Kampf“ (Seed, Planet, Ergebnis; gewählt = dieselbe Ansicht wie ein Lauf). Schnelltests werden
 *     nicht unter „Letzte Läufe“ gespeichert; das Ergebnis bleibt, solange die Seite in diesem Besuch wieder geöffnet wird.
 * Regler und Listen sind die gemeinsamen Bauteile aus src/ui/gmregler.ts (Ziehen schreibt nur `merk`, neu gezeichnet wird beim Loslassen;
 * eine Wahl zeichnet neu). Gegnerart- und Fähigkeits-Auswahl oder Filter gibt es auf dieser Seite nicht – sie zeigt alle.
 *
 * Aussehen: src/ui/gmkampf.css auf gm.css, gmregler.css und den Bedienelementen von gmbegegnungen.css (Reiter, Knöpfe, Schalter, Meldung).
 * Geprüft von tools/kampfanalyse-check.mts. */
import { ICON } from './icons.ts';
import { chevron } from './lobbyicons.ts';
import { PLANETS } from './lobbydata.ts';
import { ARTEFACTS, BASE_SPECIES, PARTS, SOURCE_NAMES, type Source } from '../game/data.ts';
import {
  ENDE_TEXT, KAMPF_MAX, QUELLEN, Schnelltest, TEST_MAX, fasse, kampf, ladeLaeufe, loescheLaeufe, spName, todText,
  type KampfLauf, type TestErgebnis,
} from '../game/kampfanalyse.ts';
import { centre, consoleLine, frame, type GmDeps } from './gm.ts';
import { auswahl, auswahlSteuerung, regler, reglerSteuerung, type AuswahlEintrag, type ReglerWert } from './gmregler.ts';
import './gmbegegnungen.css';
import './gmkampf.css';

type Tab = 'laeufe' | 'test';
type Tone = '' | 'good' | 'bad' | 'warn';
const ORANGE = '#ffc062';
/** der Start-Seed: bis zu 9 Ziffern (wie das Feld vorher), Werk 1 */
export const SEED_MAX = 999_999_999;
/** Werkswerte des Schnelltests (wie `merk` beim ersten Öffnen) */
const N_WERK = 10, SEED_WERK = 1;
const ENDE_FARBE = { sieg: '#8dffb8', niederlage: '#ff8aa8', abbruch: '#ffd35a', laeuft: '#8fd8ff' } as const;

/** was zwischen zwei Besuchen der Seite bleibt (nur in diesem Tab des Browsers) */
const merk = {
  tab: 'laeufe' as Tab,
  n: 10, seed: 1, hilfe: false, planet: 'moosmond',
  ergebnis: null as { laeufe: KampfLauf[]; e: TestErgebnis; opts: string } | null,
};

// ---------------------------------------------------------------- kleine Helfer
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const de = (n: number, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const zeit = (s: number) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name ?? (id || 'Moosmond');
const datum = (at: number) => {
  if (!at) return '–';
  const d = new Date(at);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const quelleFarbe = (q: Source) => (q === 'sterne' || q === 'glut' ? ARTEFACTS[q].colour : PARTS[q].colour);
const spFarbe = (sp: string | null) => (sp && Object.hasOwn(BASE_SPECIES, sp) ? BASE_SPECIES[sp as keyof typeof BASE_SPECIES].colour : '#b9b2c8');
const ABSCHNITT_FARBE = { stufe: '#7affd8', begegnung: '#ff9ac0', finale: '#ffd35a', boss: '#ff7a3a' } as const;
const ABSCHNITT_TEXT = { stufe: 'Stufe', begegnung: 'Begegnung', finale: 'Finale', boss: 'Boss' } as const;

/** ein waagrechter Balken mit Name, Wert und Zusatz */
const balken = (name: string, wert: string, anteil: number, farbe: string, zusatz = '') =>
  `<li class="gk-bar" style="--c:${farbe}"><div class="gk-bar-t"><b>${name}</b><span>${wert}</span></div><div class="gk-bar-b"><i style="width:${Math.max(1.5, Math.min(100, anteil)).toFixed(1)}%"></i></div>${zusatz ? `<small>${zusatz}</small>` : ''}</li>`;

/** der Verlauf „Schaden pro Sekunde“ als SVG: eine Säule je Sekunde (als eine Fläche), Schnitt gestrichelt, Spitze markiert, Abschnitte als Linien */
export function dpsSvg(l: KampfLauf): string {
  const W = 320, H = 120, P = 4;
  const n = Math.max(1, l.dps.length);
  const max = Math.max(1, l.spitze);
  const x = (i: number) => r2(P + ((W - 2 * P) * i) / n);
  const y = (v: number) => r2(H - P - ((H - 2 * P) * v) / max);
  let d = `M${x(0)},${y(0)}`;
  l.dps.forEach((v, i) => { d += ` L${x(i)},${y(v)} L${x(i + 1)},${y(v)}`; });
  d += ` L${x(n)},${y(0)} Z`;
  const spitzeAt = l.dps.indexOf(l.spitze);
  const grenzen = l.abschnitte.slice(1).map((a) => { const gx = x(Math.min(n, a.start)); return `<line class="gk-g-sec" x1="${gx}" y1="${P}" x2="${gx}" y2="${H - P}" style="stroke:${ABSCHNITT_FARBE[a.art]}"/>`; }).join('');
  const avg = l.schnitt > 0 ? `<line class="gk-g-avg" x1="${P}" y1="${y(l.schnitt)}" x2="${W - P}" y2="${y(l.schnitt)}"/>` : '';
  const peak = spitzeAt >= 0 && l.spitze > 0 ? `<circle class="gk-g-peak" cx="${r2((x(spitzeAt) + x(spitzeAt + 1)) / 2)}" cy="${y(l.spitze)}" r="3.2"/>` : '';
  return `<figure class="gk-graph"><svg class="gk-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Schaden pro Sekunde über ${zeit(l.dauer)} Minuten, Spitze ${de(l.spitze, 0)}, Schnitt ${de(l.schnitt)}">
      <line class="gk-g-base" x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}"/>${grenzen}
      <path class="gk-g-area" d="${d}"/>${avg}${peak}
    </svg>
    <figcaption class="gk-axis"><span>0:00</span><span><i class="gk-k-avg"></i>Schnitt ${de(l.schnitt)} · <i class="gk-k-peak"></i>Spitze ${de(l.spitze, 0)}${spitzeAt >= 0 && l.spitze > 0 ? ` bei ${zeit(spitzeAt)}` : ''}</span><span>${zeit(l.dauer)}</span></figcaption></figure>`;
}

/** Kennzahlen eines Laufs */
const kachel = (label: string, wert: string) => `<div class="gk-stat"><small>${label}</small><b>${wert}</b></div>`;

/** die ganze Auswertung eines Laufs */
export function laufHtml(l: KampfLauf): string {
  const gesamt = Math.max(1, l.gesamt);
  const quellen = QUELLEN.map((q) => ({ q, s: l.schaden[q] })).filter((x) => x.s && (x.s.sum > 0 || x.s.n > 0)).sort((a, b) => b.s!.sum - a.s!.sum);
  const maxQ = Math.max(1, ...quellen.map((x) => x.s!.sum));
  const maxE = Math.max(1, ...l.erlitten.map((e) => e.sum));
  const maxA = Math.max(1, ...l.abschnitte.map((a) => a.dauer));
  const kills = Object.entries(l.kills).filter(([, k]) => (k ?? 0) > 0).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const geheilt = l.heilung.heilen + l.heilung.fuehler;
  return `<div class="gk-detail">
    <div class="gk-stats">
      ${kachel('Dauer', zeit(l.dauer))}${kachel('Ø DPS', de(l.schnitt))}${kachel('Spitze', `${de(l.spitze, 0)}/s`)}
      ${kachel('Schaden', de(l.gesamt, 0))}${kachel('Erlitten', de(l.erlittenGesamt, 0))}${kachel('Geheilt', de(geheilt, 0))}
      ${kachel('Besiegt', String(l.besiegt))}${kachel('Level', String(l.level))}${kachel('Seed', l.seed === null ? '–' : String(l.seed))}
    </div>
    <section class="gk-sec"><h4>Schaden pro Sekunde</h4>${l.dps.length ? dpsSvg(l) : '<p class="gb-hint">Noch kein Schaden ausgeteilt.</p>'}</section>
    <section class="gk-sec"><h4>Schaden je Fähigkeit <small>${de(l.gesamt, 0)} gesamt</small></h4>
      ${quellen.length ? `<ul class="gk-bars">${quellen.map(({ q, s }) => balken(SOURCE_NAMES[q], `${de(s!.sum, 0)} · ${pct(s!.sum, gesamt)} %`, (s!.sum / maxQ) * 100, quelleFarbe(q), `${s!.n} Treffer${s!.n ? ` · ${pct(s!.krit, s!.n)} % Krit` : ''}`)).join('')}</ul>` : '<p class="gb-hint">Kein Schaden.</p>'}
    </section>
    <section class="gk-sec"><h4>Erlittener Schaden je Gegner <small>${de(l.erlittenGesamt, 0)} gesamt</small></h4>
      ${l.erlitten.length ? `<ul class="gk-bars">${l.erlitten.map((e) => balken(esc(e.name ? `${e.name}` : spName(e.sp)) + (e.name && e.sp ? ` <em>${esc(spName(e.sp))}</em>` : ''), `${de(e.sum, 0)} · ${pct(e.sum, l.erlittenGesamt)} %`, (e.sum / maxE) * 100, e.name ? '#c08aff' : spFarbe(e.sp), `${e.n}× getroffen`)).join('')}</ul>` : '<p class="gb-hint">Kein Schaden genommen.</p>'}
      ${geheilt > 0 ? `<p class="gb-hint">Geheilt: Heilen ${de(l.heilung.heilen, 0)}, Leuchtfühler ${de(l.heilung.fuehler, 0)} (Nennwerte, ohne die langsame Erholung).</p>` : ''}
    </section>
    <section class="gk-sec"><h4>Todesursache</h4>
      <p class="gk-cause ${l.ende}">${l.ende === 'niederlage' ? esc(todText(l.tod)) : l.ende === 'sieg' ? 'Kein Tod – gewonnen.' : l.ende === 'laeuft' ? 'Der Lauf ist noch nicht vorbei.' : 'Kein Tod – abgebrochen.'}${l.ende === 'niederlage' && l.tod ? ` <small>(${de(l.tod.menge, 0)} Schaden bei ${zeit(l.tod.zeit)})</small>` : ''}</p>
      ${l.letzter && l.ende !== 'niederlage' ? `<p class="gb-hint">Letzter Treffer: ${esc(todText(l.letzter))} bei ${zeit(l.letzter.zeit)}.</p>` : ''}
    </section>
    ${l.boss ? `<section class="gk-sec"><h4>Boss <small>${esc(l.boss.name)}</small></h4>
      <p class="gb-hint">${l.boss.besiegt ? 'Besiegt' : 'Nicht besiegt'} nach ${zeit(l.boss.dauer)} · Phase ${l.boss.phasen} von ${l.boss.von} erreicht · ${de(l.boss.schaden, 0)} Schaden an ihm · ${de(l.boss.erlitten, 0)} Schaden von ihm</p>
    </section>` : ''}
    <section class="gk-sec"><h4>Dauer je Abschnitt</h4>
      ${l.abschnitte.length ? `<ul class="gk-bars">${l.abschnitte.map((a) => balken(`${esc(a.name)} <em>${ABSCHNITT_TEXT[a.art]}</em>`, zeit(a.dauer), (a.dauer / maxA) * 100, ABSCHNITT_FARBE[a.art], `ab ${zeit(a.start)}`)).join('')}</ul>` : '<p class="gb-hint">Keine Abschnitte.</p>'}
    </section>
    <section class="gk-sec"><h4>Besiegt <small>${l.besiegt}</small></h4>
      ${kills.length ? `<div class="gk-chips">${kills.map(([sp, k]) => `<span class="gk-chip" style="--c:${spFarbe(sp)}"><i></i>${esc(spName(sp as never))} ×${k}</span>`).join('')}</div>` : '<p class="gb-hint">Noch niemand.</p>'}
      ${l.namen.length ? `<p class="gb-hint">Wächter und Anführer: ${l.namen.map(esc).join(', ')}</p>` : ''}
    </section>
  </div>`;
}

/** die Auswertung des gewählten Laufs als Karte: Ergebnis-Marke, Titel, Kurzwerte, darunter alles */
const laufKarte = (l: KampfLauf, titel: string) => `<article class="gb-card gk-run open" data-ende="${l.ende}" data-lauf="${esc(l.id)}">
    <div class="gk-kopf">
      <span class="gk-end ${l.ende}">${ENDE_TEXT[l.ende]}</span>
      <span class="gb-htxt"><b>${titel}</b><small>${zeit(l.dauer)} · Ø ${de(l.schnitt)} DPS · Level ${l.level} · ${l.besiegt} besiegt</small></span>
    </div>
    <div class="gb-in">${laufHtml(l)}</div>
  </article>`;

/** ein Lauf als Eintrag einer Auswahlliste: Farbpunkt = Ergebnis, Name, kurz die Werte */
const laufEintrag = (l: KampfLauf, name: string): AuswahlEintrag => ({
  v: l.id, name: esc(name), farbe: ENDE_FARBE[l.ende],
  text: `${ENDE_TEXT[l.ende]} · ${zeit(l.dauer)} · Ø ${de(l.schnitt)} DPS · Level ${l.level} · ${l.besiegt} besiegt`,
});
/** die Planeten als Einträge (Farbe der Oberfläche, Untertitel) */
const planetEintraege = (): AuswahlEintrag[] => PLANETS.map((p) => ({ v: p.id, name: esc(p.name), text: esc(p.sub), farbe: p.look.mid }));

// ---------------------------------------------------------------- die Seite
/** Baut die Seite in `root` (das Overlay, das das HUD geöffnet hat) und gibt die Funktion zurück, die alles Gestartete beendet. */
export function mountGmKampf(root: HTMLElement, d: GmDeps): () => void {
  const { audio, fx } = d;
  const ui = {
    tab: merk.tab,
    /** der gewählte Lauf (Id): unter „Letzte Läufe“ immer einer (Standard: der neueste), im Schnelltest null = nur das Ergebnis */
    sel: null as string | null,
    confirm: false,
  };
  let test: Schnelltest | null = null;
  let raf = 0;

  const back = (cls: string) => `<button class="${cls}" type="button" data-back aria-label="Zurück zum Game Master"><span class="gm-back-ico">${chevron('left')}</span><span class="gm-back-txt">Zurück zum Game Master</span><kbd class="gm-key" aria-hidden="true">Esc</kbd></button>`;
  root.innerHTML = `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-body gb-body" data-body role="main" aria-labelledby="gk-title">
      <div class="gm-top">${back('gm-back')}</div>
      <div class="gm-col gb-col gk-col first">
        <section class="gm-card">
          ${consoleLine('Game Master · Kampfanalyse')}
          <header class="gm-head">
            <span class="gm-symbol" aria-hidden="true">${ICON.sword()}</span>
            <div class="gm-title"><h1 id="gk-title">Kampfanalyse</h1><p>Schaden pro Sekunde, Schaden je Fähigkeit, erlittener Schaden, Todesursachen und Dauer – aus den letzten ${KAMPF_MAX} Läufen oder einem Schnelltest ohne Bild.</p></div>
          </header>
        </section>
        <div class="gb-tabs" role="tablist" aria-label="Bereich">
          <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="laeufe">Letzte Läufe</button>
          <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="test">Schnelltest</button>
        </div>
        <div class="gb-pane" role="tabpanel" data-pane></div>
        ${back('gm-down')}
      </div>
    </div>
    <p class="gb-toast" role="status" aria-live="polite" data-toast></p>`;
  const f = frame(root, d);
  const body = root.querySelector<HTMLElement>('.gm-body')!;
  const pane = root.querySelector<HTMLElement>('[data-pane]')!;
  const toast = root.querySelector<HTMLElement>('[data-toast]')!;
  let stopped = false, toastN = 0;

  const say = (text: string, tone: Tone = '') => {
    toast.textContent = text;
    toast.dataset.tone = tone;
    toast.classList.add('show');
    const n = ++toastN;
    f.later(tone === 'bad' || tone === 'warn' ? 4200 : 2600, () => { if (n === toastN) toast.classList.remove('show'); });
  };

  // ------------------------------------------------------------ Reiter 1: die letzten Läufe (Auswahlliste „Lauf“, darunter seine Auswertung)
  /** alle wählbaren Läufe: ein laufender / unterbrochener zuerst, dann die gespeicherten, neuester oben */
  const alleLaeufe = () => {
    const live = kampf.jetzt();
    return { live, list: ladeLaeufe() };
  };
  const laeufeHtml = () => {
    const { live, list } = alleLaeufe();
    const alle = [...(live ? [live] : []), ...list];
    if (!alle.some((l) => l.id === ui.sel)) ui.sel = alle[0]?.id ?? null;
    const name = (l: KampfLauf) => `${planetName(l.planet)} · ${l === live ? 'jetzt' : datum(l.at)}`;
    const titel = (l: KampfLauf) => `${esc(planetName(l.planet))} <small>${l === live ? 'jetzt' : datum(l.at)}</small>`;
    const sel = alle.find((l) => l.id === ui.sel) ?? null;
    const wahl = alle.length ? `<section class="gb-card gk-wahl"><div class="gb-in">
        <div class="gb-num gb-pick"><span>Lauf <small>${list.length ? `die letzten ${list.length} auf diesem Gerät, neuester oben` : 'noch keiner gespeichert'}${live ? ' · dazu der laufende' : ''}</small></span>
          ${auswahl('lauf', ui.sel ?? '', alle.map((l) => laufEintrag(l, name(l))), { label: 'Lauf' })}</div>
      </div></section>` : '';
    const karte = sel ? laufKarte(sel, titel(sel)) : '';
    if (!list.length) {
      return `${wahl}${karte}<section class="gb-card gk-empty"><p class="gb-lead">Noch keine Läufe gespeichert. Spiel einen Lauf bis zum Sieg oder zur Niederlage – er erscheint hier. Oder rechne im Reiter „Schnelltest“ Kämpfe ohne Bild durch.</p></section>`;
    }
    return `${wahl}${karte}
      <section class="gb-card gb-store">
        ${ui.confirm
          ? `<div class="gb-ask" role="alertdialog" aria-label="Alle Läufe löschen?"><p>Alle ${list.length} gespeicherten Läufe löschen?</p><div class="gb-row"><button type="button" class="gb-btn" data-act="no">Abbrechen</button><button type="button" class="gb-btn gb-danger" data-act="clear">Ja, löschen</button></div></div>`
          : '<button type="button" class="gb-btn gb-danger gb-wide" data-act="ask">Alle Läufe löschen</button>'}
      </section>`;
  };

  // ------------------------------------------------------------ Reiter 2: der Schnelltest
  const fortschritt = () => {
    if (!test) return '';
    const p = test.fortschritt;
    return `<div class="gk-progress" data-progress role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-label="Fortschritt">
        <div class="gk-bar-b"><i style="width:${(p * 100).toFixed(1)}%"></i></div><small>Kampf ${Math.min(test.n, test.laeufe.length + 1)} von ${test.n} · ${Math.round(p * 100)} %</small></div>`;
  };
  const ergebnisHtml = () => {
    const r = merk.ergebnis;
    if (!r) return '';
    const e = r.e;
    const sel = r.laeufe.find((l) => l.id === ui.sel) ?? null;
    const maxQ = Math.max(1, ...Object.values(e.schaden).map((v) => v ?? 0));
    const quellen = QUELLEN.filter((q) => (e.schaden[q] ?? 0) > 0).sort((a, b) => (e.schaden[b] ?? 0) - (e.schaden[a] ?? 0));
    const sum = quellen.reduce((n, q) => n + (e.schaden[q] ?? 0), 0);
    return `<section class="gb-card gk-result">
        <div class="gb-in">
          <h3 class="gk-h3">Ergebnis <small>${esc(r.opts)}</small></h3>
          <div class="gk-stats">
            ${kachel('Siegquote', `${Math.round(e.quote * 100)} %`)}${kachel('Siege', `${e.siege} / ${e.n}`)}${kachel('Ø Dauer', zeit(e.dauer))}
            ${kachel('Ø DPS', de(e.dps))}${kachel('Ø Spitze', de(e.spitze, 0))}${kachel('Ø Level', de(e.level))}
            ${kachel('Ø Erlitten', de(e.erlitten, 0))}${kachel('Zeit um', String(e.zeitUm))}
          </div>
          <div class="gk-sec"><h4>Häufigste Todesursache</h4><p class="gk-cause ${e.tod ? 'niederlage' : 'sieg'}">${e.tod ? `${esc(e.tod.text)} <small>(${e.tod.n}×)</small>` : 'Keine – kein Kampf verloren.'}</p></div>
          <div class="gk-sec"><h4>Ø Schaden je Fähigkeit</h4>
            ${quellen.length ? `<ul class="gk-bars">${quellen.map((q) => balken(SOURCE_NAMES[q], `${de(e.schaden[q] ?? 0, 0)} · ${pct(e.schaden[q] ?? 0, sum)} %`, ((e.schaden[q] ?? 0) / maxQ) * 100, quelleFarbe(q))).join('')}</ul>` : '<p class="gb-hint">Kein Schaden.</p>'}
          </div>
        </div>
      </section>
      <section class="gb-card gk-wahl"><div class="gb-in">
        <div class="gb-num gb-pick"><span>Einzelner Kampf <small>${r.laeufe.length} gerechnet</small></span>
          ${auswahl('kampf', sel ? sel.id : '', [
            { v: '', name: 'Nur das Ergebnis', text: 'kein einzelner Kampf offen', farbe: ORANGE },
            ...r.laeufe.map((l) => laufEintrag(l, `Seed ${l.seed ?? '–'} · ${planetName(l.planet)}`)),
          ], { label: 'Einzelner Kampf' })}</div>
      </div></section>
      ${sel ? laufKarte(sel, `Seed ${sel.seed ?? '–'} <small>${esc(planetName(sel.planet))}</small>`) : ''}`;
  };
  const busy = () => !!test && !test.fertig;
  const testHtml = () => {
    const aus = busy();
    const presets = `<div class="gb-seg gk-presets" role="group" aria-label="Schnellwahl">${[1, 5, 10, 25, 50].map((k) => `<button type="button" class="gb-opt${merk.n === k ? ' sel' : ''}" data-act="nset" data-v="${k}"${aus ? ' disabled' : ''}>${k}</button>`).join('')}</div>`;
    const zufall = `<button type="button" class="gb-btn gk-zufall" data-act="zufall"${aus ? ' disabled' : ''}>Zufall</button>`;
    return `<section class="gb-card gk-setup">
        <div class="gb-in">
          <p class="gb-lead gk-pad">Rechnet Kämpfe ohne Bild mit der echten Spiellogik durch: beim Level-up immer die erste Karte, sonst greift niemand ein. Seeds: Start-Seed, +1, +2 … – gleicher Seed, gleicher Kampf.</p>
          ${regler('n', nWert(), { label: 'Anzahl Kämpfe', sub: `1–${TEST_MAX}`, extra: presets })}
          ${regler('seed', seedWert(), { label: 'Start-Seed', sub: 'Enter startet', extra: zufall })}
          <div class="gb-num gb-pick"><span>Planet</span>${auswahl('planet', merk.planet, planetEintraege(), { label: 'Planet', aus })}</div>
          <button type="button" class="gb-switch${merk.hilfe ? ' on' : ''}" data-act="hilfe" aria-pressed="${merk.hilfe}"${aus ? ' disabled' : ''}><i aria-hidden="true"></i><span><b>Mit Heilen und Teilen</b><small>Heilt unter 50 % Leben, teilt sich bei 3 wachen Gegnern (wie die Prüfung).</small></span></button>
          ${aus ? `${fortschritt()}<button type="button" class="gb-btn gb-danger gb-wide" data-act="stop">Abbrechen</button>` : '<button type="button" class="gb-btn gb-big gb-wide gk-go" data-act="start">Schnelltest starten</button>'}
        </div>
      </section>
      ${aus ? '' : ergebnisHtml()}`;
  };

  // ------------------------------------------------------------ die Zahlen als Regler (Anzahl, Start-Seed), Grenzen wie vorher
  function nWert(): ReglerWert { return { v: merk.n, lo: 1, hi: TEST_MAX, s: 1, werk: N_WERK, aus: busy() }; }
  function seedWert(): ReglerWert {
    // 0 … 999 999 999 wie die 9 Ziffern des Felds vorher; die Schiene ist unten fein (Kurve), oben grob; Halten wird schneller
    return { v: merk.seed, lo: 0, hi: SEED_MAX, s: 1, werk: SEED_WERK, stellen: 0, kurve: 5, sHalten: [10, 1000], aus: busy() };
  }

  const render = () => {
    if (stopped) return;
    const top = body.scrollTop;
    pane.innerHTML = ui.tab === 'laeufe' ? laeufeHtml() : testHtml();
    for (const b of root.querySelectorAll<HTMLElement>('.gb-tab')) { const on = b.dataset.v === ui.tab; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
    body.scrollTop = top;
  };

  // ------------------------------------------------------------ der Schnelltest läuft in Häppchen, eins pro Bild
  const nextFrame = (fn: () => void) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : window.setTimeout(fn, 16));
  const cancelFrame = (id: number) => { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id); else window.clearTimeout(id); };
  const tick = () => {
    raf = 0;
    if (!test || stopped) return;
    const fertig = test.schritt(8);
    if (fertig) {
      const t = test;
      test = null;
      if (t.laeufe.length) {
        merk.ergebnis = { laeufe: t.laeufe, e: fasse(t.laeufe), opts: `${t.laeufe.length} Kämpfe · Seed ${t.seed}–${t.seed + t.laeufe.length - 1} · ${planetName(t.planet ?? '')}${t.hilfe ? ' · mit Hilfe' : ''}${t.abgebrochen ? ' · abgebrochen' : ''}` };
      }
      ui.sel = null;
      if (ui.tab === 'test') render();
      if (t.abgebrochen) say(`Abgebrochen nach ${t.laeufe.length} von ${t.n} Kämpfen.`, 'warn');
      else { say(`Fertig: ${t.laeufe.length} Kämpfe durchgerechnet.`, 'good'); audio.play('reveal', 0.4, 1.2); }
      return;
    }
    // nur der Balken wird neu gezeichnet, nicht die ganze Seite
    const box = root.querySelector<HTMLElement>('[data-progress]');
    if (box) box.outerHTML = fortschritt();
    raf = nextFrame(tick);
  };
  const start = () => {
    if (test) return;
    test = new Schnelltest({ n: merk.n, seed: merk.seed, hilfe: merk.hilfe, planet: merk.planet });
    merk.ergebnis = null;
    ui.sel = null;
    audio.play('tap', 0.8, 1.2);
    render();
    raf = nextFrame(tick);
  };

  // ------------------------------------------------------------ Regler und Auswahllisten (src/ui/gmregler.ts)
  const rg = reglerSteuerung(root, {
    wert: (key) => (key === 'n' ? nWert() : key === 'seed' ? seedWert() : null),
    setze(key, v) {
      if (stopped || f.leaving || busy()) return false;
      if (key === 'n') merk.n = Math.min(TEST_MAX, Math.max(1, Math.round(v)));
      else if (key === 'seed') merk.seed = Math.min(SEED_MAX, Math.max(0, Math.round(v)));
      else return false;
      return true;
    },
    // eine Bedienung ist vorbei (Loslassen, Enter, Taste, Doppeltipp): jetzt folgt die Seite (Schnellwahl)
    fertig: () => render(),
    hinweis: (text, _el, ton) => say(text, ton === 'gut' ? 'good' : 'warn'),
  }, { audio });
  const al = auswahlSteuerung(root, {
    waehle(key, v) {
      if (stopped || f.leaving) return;
      if (key === 'lauf' || key === 'kampf') {
        ui.sel = v || null;
        audio.play('tap', 0.6, ui.sel ? 1.15 : 0.9);
        render();
        const card = ui.sel ? root.querySelector('.gk-run.open') : null;
        if (card) { const [x, y] = centre(card); fx.burst(x, y, ORANGE, 10, 200); }
      } else if (key === 'planet') {
        if (busy() || !PLANETS.some((p) => p.id === v)) return;
        merk.planet = v;
        audio.play('tap', 0.5, 1.05);
        render();
      }
    },
  }, { audio });
  /** Regler und Listen bedienen sich selbst (ihre Zusätze – Schnellwahl, „Zufall“ – laufen über data-act) */
  const eigen = (t: Element) => !!t.closest?.('[data-rg-pm], [data-rg-bahn], [data-rg-feld], [data-al], [data-al-lage]');

  // ------------------------------------------------------------ Tipps
  const onClick = (ev: Event) => {
    const t0 = ev.target as Element;
    if (f.besideClick(t0)) return;
    const backBtn = t0.closest?.('[data-back]');
    if (backBtn) { f.leave(backBtn); return; }
    if (f.leaving || stopped || eigen(t0)) return;
    const b = t0.closest?.<HTMLElement>('[data-act]');
    if (!b || b.hasAttribute('disabled') || (b as HTMLButtonElement).disabled) return;
    const v = b.dataset.v ?? '';
    switch (b.dataset.act) {
      case 'tab':
        if (v !== 'laeufe' && v !== 'test') return;
        ui.tab = merk.tab = v; ui.sel = null; ui.confirm = false;
        audio.play('tap', 0.6, 1.1);
        render();
        break;
      case 'ask': ui.confirm = true; audio.play('tap', 0.6, 0.9); render(); break;
      case 'no': ui.confirm = false; audio.play('tap', 0.5, 0.9); render(); break;
      case 'clear':
        loescheLaeufe();
        ui.confirm = false; ui.sel = null;
        audio.play('crack', 0.45, 0.8);
        render();
        say('Alle gespeicherten Läufe sind gelöscht.', 'good');
        break;
      case 'nset': merk.n = Math.min(TEST_MAX, Math.max(1, Number(v) || 1)); audio.play('tap', 0.5, 1.1); render(); break;
      case 'zufall': merk.seed = Math.floor(Math.random() * 999_999) + 1; audio.play('pick', 0.5, 1.2); render(); break;
      case 'hilfe': merk.hilfe = !merk.hilfe; audio.play('tap', 0.6, merk.hilfe ? 1.2 : 0.9); render(); break;
      case 'start': start(); break;
      case 'stop': if (test) { test.stopp(); audio.play('tap', 0.6, 0.8); } break;
    }
  };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, el = k.target as HTMLElement;
    // Enter im Seed-Feld: der Regler hat die Zahl schon übernommen (er lauscht vorher) – jetzt starten, wie früher
    if (k.key === 'Enter' && el.matches?.('[data-rg-feld="seed"]')) { start(); return; }
    // Regler und Listen haben eigene Tasten (Esc im Zahlenfeld oder in der offenen Liste bleibt dort)
    if (eigen(el) || k.defaultPrevented) return;
    // Esc schließt zuerst die offene Frage, dann die Seite
    if (k.key === 'Escape' && ui.confirm) { k.preventDefault(); ui.confirm = false; render(); }
  };

  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);

  render();
  audio.play('reveal', 0.22, 1.1);
  f.later(380, () => {
    const card = root.querySelector('.gm-card'), sym = root.querySelector('.gm-head .gm-symbol');
    if (card) fx.trace(card, ORANGE, 0.8, 0.5, 0, 'overlay');
    if (sym) { const [x, y] = centre(sym); fx.flare(x, y, 120, ORANGE, 0.6, 'overlay'); }
  });
  f.later(1200, () => root.querySelector('.gk-col')?.classList.remove('first'));
  (root.querySelector('.gm-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    if (stopped) return;
    stopped = true;
    if (raf) cancelFrame(raf);
    raf = 0;
    // ein Schnelltest endet mit der Seite (was schon gerechnet ist, bleibt als Ergebnis)
    if (test) { test.stopp(); if (test.laeufe.length) merk.ergebnis = { laeufe: test.laeufe, e: fasse(test.laeufe), opts: `${test.laeufe.length} Kämpfe · abgebrochen` }; test = null; }
    // ein Regler unter dem Finger hört auf, eine offene Liste schließt
    rg.stop();
    al.stop();
    f.stop();
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
  };
}
