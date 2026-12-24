/** Die GM-Seite „Artefakte“ (Gespräch 1, Welle 2): je Artefakt (Sternenkranz, Glutkern, Zeitperle) Effektstärke, Dropchance, Seltenheit und
 * die Planeten, auf denen es fallen kann – dazu die Matrix Planet × Artefakt zum schnellen Umschalten.
 *
 * Der Weg hinein: Lobby → Marke halten → Code → GM-Bereich → Kachel „Artefakte“ (`Hud.gmPage('artefakte')`). „Zurück“, Esc und ein Tipp daneben
 * führen in den Bereich zurück. Gebaut mit dem gemeinsamen Baukasten (src/ui/gmseite.ts) und den Bauteilen aus gmbegegnungen.css; eigenes
 * Aussehen in gmartefakte.css (Klassen `ga-…`).
 *
 * Die Daten: `currentPlanets().artefacts` (src/game/planetprofile.ts). Jede Änderung geht über `updatePlanets` (bereinigt und gespeichert);
 * eine Änderung von woanders (`onPlanets`) zeichnet die Seite neu. Die WIRKLICHE Chance je Meteor ist `dropChance` = Dropchance × Faktor der
 * Seltenheit. Ehrlich dazu: Jeder der drei Meteore trägt ein Artefakt – sein eigenes, wenn es auf dem Planeten fallen darf, sonst ein anderes,
 * das dort fällt und noch frei ist, sonst nichts (`planMeteors`). Geprüft von tools/gmseiten/artefakte.mts. */
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import { ARTEFACTS, type ArtefactId } from '../game/data.ts';
import { METEORS } from '../game/layout.ts';
import { PLANETS } from './lobbydata.ts';
import {
  ARTEFACT_IDS, FACTORY_PLANETS, LIMITS, SELTENHEITEN, SELTENHEIT_NAMES, artefactsOn, currentPlanets, dropChance, factoryPlanets, onPlanets,
  planMeteors, rarityFactor, updatePlanets, type ArtefactSetting, type PlanetSet, type Seltenheit,
} from '../game/planetprofile.ts';
import type { GmDeps } from './gm.ts';
import { check, de, esc, liste, pct, regler, seite, state, type ReglerWert, type Seite } from './gmseite.ts';
import './gmartefakte.css';

export interface GmArtefakteDeps extends GmDeps {
  art?: Pick<Portraits, 'species'>;
}

const GOLD = '#ffd35a';
const MINT = '#7affd8';
type Feld = 'staerke' | 'chance';
/** Plus/Minus-Schritt und feines Raster (Ziehen, Eintippen) je Zahl */
const SCHRITT: Record<Feld, number> = { staerke: 0.05, chance: 5 };
const FEIN: Record<Feld, number> = { staerke: 0.01, chance: 1 };
/** Farbe je Seltenheit (Punkt in der Auswahlliste) */
const SELT_FARBE: Record<Seltenheit, string> = { gewoehnlich: '#cfe8ff', selten: '#6fb6ff', episch: '#c08aff', legendaer: '#ffb347' };
/** was die drei Meteore von sich aus tragen (layout.ts) – die Reihenfolge, in der `planMeteors` verteilt */
const EIGENE = METEORS.map((m) => m.artefact) as ArtefactId[];

const name = (a: ArtefactId) => ARTEFACTS[a].name;
const farbe = (a: ArtefactId) => ARTEFACTS[a].colour;
const isArt = (v: string): v is ArtefactId => (ARTEFACT_IDS as readonly string[]).includes(v);
const isSelt = (v: string): v is Seltenheit => (SELTENHEITEN as readonly string[]).includes(v);
const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name ?? id;

/** „×1,2“ */
export const staerkeText = (k: number) => `×${de(k)}`;
/** „120 % der Wirkung“ (0: wirkt nicht) */
export const staerkeWorte = (k: number) => (k <= 0 ? 'wirkt gar nicht' : `${de(Math.round(k * 100), 0)} % der Wirkung`);
/** die wirkliche Chance je Meteor in Prozent als Text („27 %“) */
export const echteChance = (s: ArtefactSetting) => pct(dropChance(s));
/** sind die Artefakte noch wie ab Werk? */
export const artefakteAbWerk = (set: PlanetSet = currentPlanets()) => JSON.stringify(set.artefacts) === JSON.stringify(FACTORY_PLANETS.artefacts);

/** Baut die Seite in `root` (das Overlay der HUD) und gibt zurück, was alles beendet. */
export function mountGmArtefakte(root: HTMLElement, d: GmArtefakteDeps): () => void {
  const { audio } = d;
  /** die Seite (erst nach dem ersten Zeichnen da: der Baukasten zeichnet schon beim Bauen) */
  let S: Seite | null = null;
  /** eigene Änderungen zeichnen nicht doppelt (und nicht unter dem gehaltenen Finger) */
  let own = false;
  const set = () => currentPlanets();
  const change = (fn: (draft: PlanetSet) => void) => { own = true; try { updatePlanets(fn); } finally { own = false; } };
  const ask = (key: string, q: string, yes: string) => S?.ask(key, q, yes) ?? '';

  // ------------------------------------------------------------ Markup
  /** der Regler-Wert einer Zahl (Effektstärke: ×, Dropchance: %, unten feiner) */
  const reglerWert = (a: ArtefactId, f: Feld): ReglerWert => {
    const s = set().artefacts[a], [lo, hi] = LIMITS[f];
    return f === 'staerke'
      ? { v: s.staerke, lo, hi, s: SCHRITT.staerke, fein: FEIN.staerke, werk: FACTORY_PLANETS.artefacts[a].staerke, vor: '×', stellen: 2, farbe: farbe(a) }
      : { v: s.chance, lo, hi, s: SCHRITT.chance, fein: FEIN.chance, werk: FACTORY_PLANETS.artefacts[a].chance, einheit: '%', kurve: 1.6, farbe: farbe(a) };
  };
  const echtText = (s: ArtefactSetting) => `= ${echteChance(s)} je Meteor nach Seltenheit`;
  const formel = (s: ArtefactSetting) => `${de(s.chance)} % × ${SELTENHEIT_NAMES[s.seltenheit]} ×${de(rarityFactor[s.seltenheit])}`;
  const karte = (a: ArtefactId) => {
    const s = set().artefacts[a];
    const nirgends = s.planeten.length === 0;
    const hinweis = nirgends ? '<p class="gb-warn">Auf keinem Planeten angehakt – es fällt nirgends.</p>'
      : dropChance(s) <= 0 ? '<p class="gb-warn">Chance 0 – der Meteor gibt es nie.</p>' : '';
    return `<article class="gb-card ga-card open" style="--c:${farbe(a)}" data-art="${a}">
      <header class="ga-head"><span class="ga-sym" aria-hidden="true">${ICON[a]()}</span><span class="gb-htxt"><b>${name(a)}</b><small>${ARTEFACTS[a].text}</small></span></header>
      <div class="gb-in">
        <div class="ga-real" role="status" aria-label="Wirkliche Chance je Meteor"><span>Wirkliche Chance<small>je Meteor, der es trägt</small></span><strong class="ga-big" data-real="${a}">${echteChance(s)}</strong><small class="ga-formel" data-formel="${a}">${formel(s)}</small></div>
        ${hinweis}
        <div class="ga-nums">
          ${regler(`staerke:${a}`, reglerWert(a, 'staerke'), { label: 'Effektstärke', sub: `Werk ×${de(FACTORY_PLANETS.artefacts[a].staerke)} · Doppeltipp: Werk`, extra: `<em class="ga-worte" data-worte="${a}">${staerkeWorte(s.staerke)}</em>` })}
          ${regler(`chance:${a}`, reglerWert(a, 'chance'), { label: 'Dropchance', sub: 'vor der Seltenheit · Schiene unten feiner', extra: `<em class="ga-echt" data-echt="${a}">${echtText(s)}</em>` })}
        </div>
        <section class="gb-sec"><h4>Seltenheit</h4>
          ${liste('selt', a, s.seltenheit, SELTENHEITEN.map((x) => ({ v: x, name: SELTENHEIT_NAMES[x], farbe: SELT_FARBE[x], text: `×${de(rarityFactor[x])} · wirkliche Chance ${pct(dropChance({ ...s, seltenheit: x }))}` })), `Seltenheit ${name(a)}`, 'ga-rar')}
        </section>
        <section class="gb-sec"><h4>Fällt auf <small>${s.planeten.length} von ${PLANETS.length}</small></h4>
          <div class="ga-planets">${PLANETS.map((p) => check(s.planeten.includes(p.id), 'planet', `${a}:${p.id}`, `<i class="ga-dot" style="--g:${p.look.glow}" aria-hidden="true"></i>${esc(p.name)}`, `Planet ${p.nr}`)).join('')}</div>
        </section>
      </div>
    </article>`;
  };

  const matrix = () => {
    const st = set();
    const kopf = `<div class="ga-mrow ga-mhead" role="row"><span class="ga-mname" role="columnheader">Planet</span>${ARTEFACT_IDS.map((a) => `<span class="ga-mico" role="columnheader" style="--c:${farbe(a)}" title="${name(a)}" aria-label="${name(a)}">${ICON[a]()}</span>`).join('')}</div>`;
    const zeilen = PLANETS.map((p) => {
      const hier = artefactsOn(p.id, st);
      const plan = planMeteors(EIGENE, p.id, st);
      const traegt = plan.map((m) => (m.loot > 0 ? name(m.artefact) : 'leer')).join(', ');
      const zahl = hier.length ? `${hier.length} von ${ARTEFACT_IDS.length}` : 'keins';
      return `<div class="ga-mrow${hier.length ? '' : ' leer'}" role="row" style="--g:${p.look.glow}">
        <span class="ga-mname" role="rowheader"><b><i class="ga-dot" aria-hidden="true"></i>${esc(p.name)}</b><small class="ga-count">${zahl} · Meteore: ${traegt}</small></span>
        ${ARTEFACT_IDS.map((a) => {
          const on = hier.includes(a);
          return `<button type="button" class="ga-cell${on ? ' on' : ''}" role="gridcell" style="--c:${farbe(a)}" data-act="zelle" data-t="${p.id}:${a}" aria-pressed="${on}" aria-label="${name(a)} auf ${esc(p.name)}"><i class="ga-tick" aria-hidden="true"></i></button>`;
        }).join('')}
      </div>`;
    }).join('');
    return `<section class="gb-card ga-mcard" aria-label="Matrix Planet mal Artefakt"><div class="gb-in">
      <h3 class="ga-mtitle">Planet × Artefakt</h3>
      <p class="gb-hint">Tippe ein Feld: Artefakt auf diesem Planeten an oder aus. Rechts daneben, was die drei Meteore dort tragen.</p>
      <div class="ga-matrix" role="grid" aria-label="Welche Artefakte auf welchem Planeten fallen">${kopf}${zeilen}</div>
    </div></section>`;
  };

  const draw = () => `<p class="gb-lead">Jeder der drei Meteore trägt ein Artefakt. <b>Darf seines auf dem Planeten nicht fallen, trägt er ein anderes, das dort fällt und noch frei ist – sonst nichts.</b> Ob er es beim Platzen auch gibt, entscheidet die wirkliche Chance: Dropchance × Seltenheit.</p>
    <div class="ga-cards">${ARTEFACT_IDS.map(karte).join('')}</div>
    ${matrix()}`;

  const tools = () => {
    const fac = artefakteAbWerk();
    return `<h3>Speichern</h3>
      ${state(fac)}
      <p class="gb-hint">Jede Änderung ist sofort gespeichert (nur in diesem Browser) und geprüft: Zahlen bleiben in ihren Grenzen, unbekannte Planeten fallen weg.</p>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset"${fac ? ' disabled' : ''}>Artefakte zurücksetzen</button>
      ${ask('reset', 'Nur die Artefakte (Stärke, Chance, Seltenheit, Planeten) auf Werk zurücksetzen? Planeten-Profile und Seed bleiben.', 'Ja, zurücksetzen')}`;
  };

  // ------------------------------------------------------------ Regler
  const lesen = (key: string): { f: Feld; a: ArtefactId } | null => {
    const [f, a] = key.split(':');
    if ((f !== 'staerke' && f !== 'chance') || !isArt(a)) return null;
    return { f, a };
  };
  /** während des Ziehens und Haltens folgen die große Chance und die Worte gleich mit (die Seite baut erst beim Loslassen neu) */
  const nachziehen = (a: ArtefactId) => {
    const s = set().artefacts[a];
    const real = root.querySelector(`[data-real="${a}"]`), form = root.querySelector(`[data-formel="${a}"]`), worte = root.querySelector(`[data-worte="${a}"]`), echt = root.querySelector(`[data-echt="${a}"]`);
    if (real) real.textContent = echteChance(s);
    if (form) form.textContent = formel(s);
    if (worte) worte.textContent = staerkeWorte(s.staerke);
    if (echt) echt.textContent = echtText(s);
  };

  S = seite(root, d, {
    colour: GOLD,
    icon: ICON.sterne(),
    title: 'Artefakte',
    lead: 'Wirkung, Dropchance, Seltenheit und Planeten von Sternenkranz, Glutkern und Zeitperle. Neue Läufe spielen mit diesem Stand.',
    line: 'Game Master · Artefakte',
  }, {
    draw,
    tools,
    wert(key) {
      const r = lesen(key);
      return r ? reglerWert(r.a, r.f) : null;
    },
    setze(key, v) {
      const r = lesen(key);
      if (!r || set().artefacts[r.a][r.f] === v) return false;
      change((dr) => { dr.artefacts[r.a][r.f] = v; });
      nachziehen(r.a);
      return true;
    },
    act(a, el) {
      const t = el.dataset.t ?? '', v = el.dataset.v ?? '';
      if (a === 'selt') {
        if (!isArt(t) || !isSelt(v) || set().artefacts[t].seltenheit === v) return;
        audio.play('artefact', 0.3, 0.8 + rarityFactor[v] * 0.5);
        change((dr) => { dr.artefacts[t].seltenheit = v; });
        S?.render();
        return;
      }
      if (a === 'planet' || a === 'zelle') {
        const [x, y] = t.split(':');
        const [art, planet] = a === 'planet' ? [x, y] : [y, x];
        if (!isArt(art) || !PLANETS.some((p) => p.id === planet)) return;
        const on = set().artefacts[art].planeten.includes(planet);
        audio.play('pick', 0.5, on ? 0.9 : 1.15);
        change((dr) => {
          const l = dr.artefacts[art].planeten;
          dr.artefacts[art].planeten = on ? l.filter((p) => p !== planet) : [...l, planet];
        });
        if (!on) S?.spark(el, farbe(art));
        S?.render();
        S?.say(`${name(art)} ${on ? 'fällt nicht mehr' : 'fällt jetzt'} auf ${planetName(planet)}.`, on ? '' : 'good');
      }
    },
    answer(key, el) {
      if (key !== 'reset') return;
      audio.play('reveal', 0.5, 0.9);
      change((dr) => { dr.artefacts = factoryPlanets().artefacts; });
      S?.spark(el, MINT);
      S?.say('Artefakte zurück auf der Werkseinstellung.', 'good');
    },
  });

  // eine Änderung von woanders (z. B. ein geladenes Testprofil): neu zeichnen
  const stopListen = onPlanets(() => { if (!own && S && !S.stopped) S.render(); });
  const page = S;
  return () => { stopListen(); page.stop(); };
}
