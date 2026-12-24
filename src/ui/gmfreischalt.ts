/** Die GM-Seite „Freischaltungen“ (Gespräch 1, Schritt 4): was der Spieler schon hat – einstellbar, ohne zu spielen.
 *
 * Der Weg hinein: Lobby → Schriftzug halten → Code → GM-Bereich → Kachel „Freischaltungen“ (`Hud.gmPage('freischalt')`). „Zurück“, Esc und
 * ein Tipp neben die Seite führen in den Bereich zurück. Gebaut mit dem gemeinsamen Baukasten (src/ui/gmseite.ts), Look aus gmbegegnungen.css
 * und gmfreischalt.css (eigene Klassen `gf-…`).
 *
 * Vier Reiter und unten der Speicher-Kasten:
 *  1. „Planeten & Lobby“: je Planet offen / gesperrt (wirkt über `PLANETS[].open` in der Lobby: Pille, Schloss, „Starten“); der letzte offene
 *     Planet bleibt offen (sonst ließe sich in der Lobby nichts starten). Darunter Level, Punkte und Kristalle für die Kopfzeile der Lobby:
 *     Regler (src/ui/gmregler.ts: Schiene, Zahlenfeld, Plus/Minus; Halten: je länger, desto größere Schritte; Doppeltipp: der Startwert der
 *     Lobby), „wie die Lobby“ = nicht gesetzt.
 *  2. „Mutationen“: welche Mutationen Gegner in Zufalls-Begegnungen bekommen können (`modFrei` in `rollMutations`), nach Platz, je Platz und
 *     gesamt „Alle frei“ / „Keine“.
 *  3. „Bestiarium“: je Art „getroffen: n×“ oder „noch nie getroffen“ (Silhouette), freischalten (mindestens 1), Zähler als Regler (1 bis
 *     99 999; auf 0 nur über den Schalter, der erst fragt), löschen mit Rückfrage.
 *  4. „Fortschritt“: der Stand in Kürze und die Vorlagen (`VORLAGEN`) Anfänger / Mitte / Alles frei / Werk, jede mit Rückfrage.
 *  Speicher: Werk / geändert, zurück auf Werk (mit Rückfrage), Export / Import als Text (nur ein Freischalt-Text wird genommen, immer über
 *  `sanitizeFreischalt`; Müll ändert nichts und sagt das).
 *
 * Jede Änderung läuft über `aendereFreischalt` / `speichereFreischalt` (bereinigt, gespeichert, Planeten angewandt, die Lobby benachrichtigt).
 * Ändert etwas anderes den Stand (die Kampfanalyse zählt einen Gegner), zeichnet sich die Seite neu (`onFreischalt`); beim Schließen abgemeldet.
 * Geprüft von tools/gmseiten/freischalt.mts (über tools/gmseiten-check.mts). */
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import { CURRENCY_ICON, lock } from './lobbyicons.ts';
import { CURRENCIES, PLANETS, START_STATE, planetTitle, type PlanetDef } from './lobbydata.ts';
import { BASE_SPECIES, type Species } from '../game/data.ts';
import { MODS, MODS_BY_SLOT, SLOT_IDS, SLOT_NAMES, type ModId, type SlotId } from '../game/aliens.ts';
import {
  ARTEN, FREI_GRENZEN, MOD_IDS, VORLAGEN, WERK_OFFEN, aendereFreischalt, freischalt, getroffen, istWerkFreischalt,
  lobbyWerte, modFrei, onFreischalt, planetOffen, speichereFreischalt, vorlage,
  type FreischaltSet, type VorlageId,
} from '../game/freischalt.ts';
import { gmVollzugriff } from '../game/gmrechte.ts';
import type { GmDeps } from './gm.ts';
import { esc, regler, seite, state, sw, type ReglerWert, type Seite } from './gmseite.ts';
import './gmfreischalt.css';

export interface GmFreischaltDeps extends GmDeps {
  /** die Bilder der Arten (die Porträts der HUD); ohne sie steht ein Farbpunkt da */
  art?: Pick<Portraits, 'species'>;
}

type Tab = 'planeten' | 'mutationen' | 'bestiarium' | 'fortschritt';
const TABS: readonly (readonly [Tab, string])[] = [
  ['planeten', 'Planeten & Lobby'], ['mutationen', 'Mutationen'], ['bestiarium', 'Bestiarium'], ['fortschritt', 'Fortschritt'],
];
/** der Reiter des letzten Besuchs (solange das Spiel offen ist) */
let lastTab: Tab = 'planeten';

const GRUEN = '#9aff6a';
const MINT = '#7affd8';
type Wert = 'level' | 'punkte' | 'kristalle';
const WERTE: readonly Wert[] = ['level', 'punkte', 'kristalle'];
const WERT_NAME: Record<Wert, string> = { level: 'Level', punkte: 'Punkte', kristalle: 'Kristalle' };
const WERT_FARBE: Record<Wert, string> = {
  level: '#9aff6a',
  punkte: CURRENCIES.find((c) => c.id === 'punkte')?.colour ?? '#ffd35a',
  kristalle: CURRENCIES.find((c) => c.id === 'kristalle')?.colour ?? '#6ee3ff',
};
const WERT_ICON: Record<Wert, () => string> = { level: () => ICON.sprout(), punkte: CURRENCY_ICON.punkte, kristalle: CURRENCY_ICON.kristalle };
/** Plus/Minus-Schritt und die größeren Schritte beim Halten (nach 10 und nach 30 Wiederholungen – so kommt man auch zu 999 999) */
const SCHRITT: Record<Wert | 'zaehler', number> = { level: 1, punkte: 100, kristalle: 10, zaehler: 1 };
const HALTEN: Record<Wert | 'zaehler', readonly [number, number]> = { level: [1, 5], punkte: [1000, 10000], kristalle: [100, 1000], zaehler: [10, 100] };
/** Exponent der Schiene: bei großen Bereichen unten feiner (die Mitte der Schiene ist ein Achtel) */
const KURVE: Record<Wert | 'zaehler', number | undefined> = { level: undefined, punkte: 3, kristalle: 3, zaehler: 3 };
/** im Bestiarium geht ein Zähler über den Regler nie unter 1 (auf 0 = löschen fragt erst: der Schalter) */
const ZAEHLER_MIN = 1;
/** „1.000“ beim Eintippen ist tausend (deutsche Tausenderpunkte), nicht eins */
const TAUSENDER = /^\s*\d{1,3}(?:\.\d{3})+\s*$/;

// ---------------------------------------------------------------- kleine Helfer
const zahl = (n: number) => n.toLocaleString('de-DE');
const pl = (n: number, one: string, many: string) => `${zahl(n)} ${n === 1 ? one : many}`;
const spName = (sp: Species) => BASE_SPECIES[sp].name;
const spColour = (sp: Species) => BASE_SPECIES[sp].colour;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const KEYS = ['planeten', 'level', 'punkte', 'kristalle', 'mods', 'bestiarium'];
const istWert = (k: string): k is Wert => (WERTE as readonly string[]).includes(k);
const freieMods = (set: FreischaltSet): ModId[] => set.mods ?? [...MOD_IDS];
/** übernahm das Bereinigen einen eingefügten Text so, wie er dasteht? (fehlende Teile zählen nicht; Werk-gleiche Planeten, die Reihenfolge
 * der Mutationen und Zähler 0 auch nicht – nur Weggelassenes oder Angepasstes) */
function unveraendert(raw: Record<string, unknown>, clean: FreischaltSet): boolean {
  if (Object.keys(raw).some((k) => k !== 'version' && !KEYS.includes(k))) return false;
  for (const w of ['level', 'punkte', 'kristalle'] as const) if (w in raw && raw[w] !== clean[w]) return false;
  if ('mods' in raw && raw.mods !== null) {
    if (!Array.isArray(raw.mods)) return false;
    const given = [...new Set(raw.mods)].map(String).sort().join(), kept = [...freieMods(clean)].sort().join();
    if (raw.mods.some((m) => typeof m !== 'string') || given !== kept) return false;
  }
  if ('planeten' in raw) {
    if (!isObj(raw.planeten)) return false;
    for (const [id, v] of Object.entries(raw.planeten)) if (!(id in WERK_OFFEN) || typeof v !== 'boolean' || (clean.planeten[id] ?? WERK_OFFEN[id]) !== v) return false;
  }
  if ('bestiarium' in raw) {
    if (!isObj(raw.bestiarium)) return false;
    for (const [sp, v] of Object.entries(raw.bestiarium)) if (!ARTEN.includes(sp as Species) || (clean.bestiarium[sp as Species] ?? 0) !== v) return false;
  }
  return true;
}

/** Baut die Seite in `root` (das Overlay, das die HUD öffnete); gibt die Funktion zurück, die alles beendet. */
export function mountGmFreischalt(root: HTMLElement, d: GmFreischaltDeps): () => void {
  const ui = { io: '' };
  /** eigene Änderung: der Zuhörer zeichnet dann nicht (die Seite zeichnet selbst, ein gehaltener Knopf bleibt derselbe) */
  let own = false;
  // die Seite steht erst nach dem ersten Zeichnen (`seite` zeichnet sofort): bis dahin gibt es keine Rückfrage
  let S = null as unknown as Seite;
  const ask = (key: string, question: string, yes: string) => ((S as Seite | null) ? S.ask(key, question, yes) : '');
  const offen = (key: string) => (S as Seite | null)?.confirm === key;

  const aendere = (fn: (dr: FreischaltSet) => void): FreischaltSet => { own = true; try { return aendereFreischalt(fn); } finally { own = false; } };
  const setze = (set: unknown): FreischaltSet => { own = true; try { return speichereFreischalt(set); } finally { own = false; } };

  // ------------------------------------------------------------ Bausteine
  const pic = (sp: Species, seen: boolean) => {
    const url = d.art?.species?.[sp];
    const cls = `gb-face gf-face${seen ? '' : ' gf-unseen'}`;
    return url ? `<img class="${cls}" src="${esc(url)}" alt="" style="--c:${spColour(sp)}">` : `<i class="${cls} gb-nopic" style="--c:${spColour(sp)}" aria-hidden="true"></i>`;
  };
  const ball = (p: PlanetDef) => `<i class="gf-ball" style="--l:${p.look.light};--m:${p.look.mid};--d:${p.look.dark};--g:${p.look.glow}" aria-hidden="true"></i>`;
  const tag = (text: string) => `<i class="gf-tag">${text}</i>`;

  // ------------------------------------------------------------ Reiter 1: Planeten & Lobby
  const planetRow = (set: FreischaltSet, p: PlanetDef) => {
    const open = planetOffen(p.id), werk = WERK_OFFEN[p.id] ?? false, changed = p.id in set.planeten;
    return `<div class="gf-planet${open ? '' : ' locked'}" data-planet="${esc(p.id)}">
      ${ball(p)}
      <div class="gf-ptxt"><b>${esc(planetTitle(p))}${open ? '' : `<span class="gf-lock">${lock()}</span>`}</b><small>${esc(p.sub)}</small>
        <span class="gf-meta"><small>ab Werk ${werk ? 'offen' : 'gesperrt'}</small>${changed ? tag('geändert') : ''}</span></div>
      ${sw(open, 'planet', p.id, open ? 'offen' : 'gesperrt', open ? 'In der Lobby startbar' : 'Lobby zeigt das Schloss')}
    </div>`;
  };
  const wertHtml = (set: FreischaltSet, w: Wert) => {
    const [lo, hi] = FREI_GRENZEN[w], gesetzt = set[w] !== null;
    return `<div class="gf-wert" style="--k:${WERT_FARBE[w]}">
      <div class="gf-whead"><span class="gf-wico" aria-hidden="true">${WERT_ICON[w]()}</span><span class="gf-wtxt"><b>${WERT_NAME[w]}</b><small>${gesetzt ? 'gesetzt' : 'nicht gesetzt – wie die Lobby'} · ab Werk: ${zahl(START_STATE[w])}</small></span>${gesetzt ? tag('geändert') : ''}</div>
      ${regler(w, wertRegler(w), { label: 'Wert', sub: `${zahl(lo)} bis ${zahl(hi)} · länger halten: größere Schritte · Doppeltipp: ${zahl(START_STATE[w])}` })}
      <button type="button" class="gb-btn gf-unset" data-act="unset" data-t="${w}"${gesetzt ? '' : ' disabled'}>Wie die Lobby (nicht gesetzt)</button>
    </div>`;
  };
  const planetenHtml = (set: FreischaltSet) => {
    const offen = PLANETS.filter((p) => planetOffen(p.id)).length;
    return `<p class="gb-lead">Was der Spieler schon erreicht hat – hier gesetzt, ohne zu spielen. Alles gilt nur auf diesem Gerät.</p>
      <section class="gb-card gf-card"><div class="gb-in">
        <div class="gb-sec"><h4>Planeten <small>${offen} von ${PLANETS.length} offen</small></h4>
          <p class="gb-hint">Wirkt in der Lobby: Pille „offen/gesperrt“, Schloss und „Starten“. Gesperrte Planeten kannst du als Game Master trotzdem auf der Seite „Planeten“ als Testlauf starten.</p>
          ${gmVollzugriff() ? '<p class="gf-note" data-vollzugriff>Vollzugriff ist an: In der Lobby sind gerade alle Planeten offen, solange du angemeldet bist. Die Schalter hier gelten für den Spieler-Stand – den siehst du, wenn du „Vollzugriff“ im GM-Bereich ausschaltest oder dich abmeldest.</p>' : ''}
          ${offen ? '' : '<p class="gb-warn">Kein Planet ist offen – in der Lobby lässt sich gerade nichts starten.</p>'}
          <div class="gf-plist">${PLANETS.map((p) => planetRow(set, p)).join('')}</div>
        </div>
      </div></section>
      <section class="gb-card gf-card"><div class="gb-in">
        <div class="gb-sec"><h4>Lobby-Werte</h4>
          <p class="gb-hint">Die Lobby speichert Level und Währungen heute selbst nicht: was du hier setzt, zeigt sie oben an (nur auf diesem Gerät). „Nicht gesetzt“ heißt: sie zeigt, womit sie startet.</p>
          <div class="gf-werte">${WERTE.map((w) => wertHtml(set, w)).join('')}</div>
        </div>
      </div></section>`;
  };

  // ------------------------------------------------------------ Reiter 2: Mutationen
  const modGroup = (slot: SlotId) => {
    const list = MODS_BY_SLOT[slot], frei = list.filter((m) => modFrei(m.id)).length;
    return `<fieldset class="gb-mgroup gf-mgroup"><legend>${SLOT_NAMES[slot]} <small>${frei} von ${list.length} frei</small></legend>
      <div class="gf-mrow"><button type="button" class="gb-btn gf-mini" data-act="mods-all" data-t="${slot}"${frei === list.length ? ' disabled' : ''}>Alle frei</button><button type="button" class="gb-btn gf-mini" data-act="mods-none" data-t="${slot}"${frei === 0 ? ' disabled' : ''}>Keine</button></div>
      ${list.map((m) => { const on = modFrei(m.id); return `<button type="button" class="gb-check gb-mcheck${on ? ' sel' : ''}" style="--m:${m.colour}" data-act="mod" data-t="${m.id}" aria-pressed="${on}"><i class="gb-box" aria-hidden="true"></i><span><b>${m.name}</b><small>${m.text}</small></span><i class="gf-swatch" aria-hidden="true"></i></button>`; }).join('')}
    </fieldset>`;
  };
  const mutationenHtml = () => {
    const frei = MODS.filter((m) => modFrei(m.id)).length;
    return `<section class="gb-card gf-card"><div class="gb-in">
        <div class="gb-sec"><h4>Mutationen <small data-count>${frei} von ${MODS.length} frei</small></h4>
          <p class="gf-note">Freigeschaltet heißt: nur diese Mutationen können Gegner in Zufalls-Begegnungen bekommen. Wächter und Anführer behalten ihre; der Charaktereditor ist davon nicht betroffen.</p>
          ${frei ? '' : '<p class="gb-warn">Keine Mutation frei: Gegner in Zufalls-Begegnungen kommen ohne Mutation.</p>'}
          <div class="gb-row gf-allrow"><button type="button" class="gb-btn" data-act="mods-all" data-t=""${frei === MODS.length ? ' disabled' : ''}>Alle frei</button><button type="button" class="gb-btn" data-act="mods-none" data-t=""${frei === 0 ? ' disabled' : ''}>Keine</button></div>
        </div>
      </div></section>
      <div class="gf-mgrid">${SLOT_IDS.map(modGroup).join('')}</div>`;
  };

  // ------------------------------------------------------------ Reiter 3: Bestiarium
  const beastHtml = (sp: Species) => {
    const n = getroffen(sp), seen = n > 0, hi = FREI_GRENZEN.zaehler[1];
    return `<article class="gb-card gf-beast${seen ? ' seen' : ''}" data-sp="${sp}" style="--c:${spColour(sp)}">
      <div class="gf-bhead">${pic(sp, seen)}<span class="gf-btxt"><b>${seen ? spName(sp) : `${spName(sp)}?`}</b><small data-seen>${seen ? `getroffen: ${zahl(n)}×` : 'noch nie getroffen'}</small></span></div>
      ${sw(seen, 'beast', sp, seen ? 'freigeschaltet' : 'freischalten', seen ? 'Aus löscht den Zähler' : 'Zählt als 1× getroffen')}
      ${seen ? regler(`z:${sp}`, zaehlerRegler(sp), { label: `Getroffen <span class="gf-rname">${esc(spName(sp))}</span>`, sub: `${zahl(ZAEHLER_MIN)} bis ${zahl(hi)} · länger halten: größere Schritte` }) : ''}
      ${ask(`del:${sp}`, `Bestiarium-Eintrag „${spName(sp)}“ löschen? Der Zähler (${zahl(n)}×) ist dann weg.`, 'Ja, löschen')}
    </article>`;
  };
  const bestiariumHtml = () => {
    const seen = ARTEN.filter((sp) => getroffen(sp) > 0).length;
    return `<section class="gb-card gf-card"><div class="gb-in">
        <div class="gb-sec"><h4>Bestiarium <small>${seen} von ${ARTEN.length} Arten getroffen</small></h4>
          <p class="gb-hint">Gezählt wird jeder Gegner, der im echten Spiel auf dem Feld steht (Kampfanalyse) – nicht im Schnelltest, nicht die kleinen Helfer aus „Teilen“ und „Ruft Hilfe“. Die Lobby-Kachel „UMA-Dex“ zeigt das noch nicht.</p>
          <div class="gb-row gf-allrow"><button type="button" class="gb-btn" data-act="beasts-all"${seen === ARTEN.length ? ' disabled' : ''}>Alle freischalten</button><button type="button" class="gb-btn gb-danger" data-act="ask" data-v="beasts-none"${seen ? '' : ' disabled'}>Alle löschen</button></div>
          ${ask('beasts-none', 'Alle Bestiarium-Einträge löschen? Die Zähler sind dann weg.', 'Ja, alle löschen')}
        </div>
      </div></section>
      <div class="gf-beasts">${ARTEN.map(beastHtml).join('')}</div>`;
  };

  // ------------------------------------------------------------ Reiter 4: Fortschritt
  const sumHtml = (set: FreischaltSet) => {
    const offen = PLANETS.filter((p) => planetOffen(p.id)), w = lobbyWerte();
    const seen = ARTEN.filter((sp) => getroffen(sp) > 0), total = seen.reduce((k, sp) => k + getroffen(sp), 0);
    const row = (k: string, v: string) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const wie = (x: Wert) => (set[x] === null ? ' <small>(wie die Lobby)</small>' : '');
    return `<dl class="gf-sum">
      ${row('Planeten', `${offen.length} von ${PLANETS.length} offen${offen.length ? ` <small>(${offen.map((p) => esc(p.name)).join(', ')})</small>` : ''}`)}
      ${row('Level', `${zahl(w.level)}${wie('level')}`)}
      ${row('Punkte', `${zahl(w.punkte)}${wie('punkte')}`)}
      ${row('Kristalle', `${zahl(w.kristalle)}${wie('kristalle')}`)}
      ${row('Mutationen', `${freieMods(set).length} von ${MODS.length} frei`)}
      ${row('Bestiarium', `${seen.length} von ${ARTEN.length} Arten, ${pl(total, 'Gegner', 'Gegner')}`)}
    </dl>`;
  };
  const fortschrittHtml = (set: FreischaltSet) => {
    const now = JSON.stringify(set);
    return `<section class="gb-card gf-card"><div class="gb-in">
        <div class="gb-sec"><h4>Jetzt</h4>${sumHtml(set)}</div>
      </div></section>
      <section class="gb-card gf-card"><div class="gb-in">
        <div class="gb-sec"><h4>Fortschritt simulieren</h4>
          <p class="gb-hint">Eine Vorlage ersetzt alle Freischaltungen auf einmal – Planeten, Lobby-Werte, Mutationen und Bestiarium.</p>
          <div class="gf-presets">${VORLAGEN.map((v) => {
            const gilt = JSON.stringify(vorlage(v.id)) === now;
            return `<div class="gf-pwrap"><button type="button" class="gf-preset${gilt ? ' on' : ''}${v.id === 'werk' ? ' werk' : ''}" data-act="ask" data-v="vorlage:${v.id}" aria-expanded="${offen(`vorlage:${v.id}`)}"><b>${esc(v.name)}</b><small>${esc(v.text)}</small>${gilt ? '<em>gilt gerade</em>' : ''}</button>
              ${ask(`vorlage:${v.id}`, `„${esc(v.name)}“ ersetzt alle Freischaltungen. Weiter?`, 'Ja, ersetzen')}</div>`;
          }).join('')}</div>
        </div>
      </div></section>`;
  };

  // ------------------------------------------------------------ Speicher-Kasten
  const toolsHtml = () => {
    const fac = istWerkFreischalt();
    return `<h3>Speichern und teilen</h3>
      ${state(fac, 'Geändert – gilt sofort auf diesem Gerät')}
      <p class="gb-hint">Jede Änderung ist sofort gespeichert (nur in diesem Browser) und wird dabei geprüft: Unbekanntes fällt weg, Zahlen bleiben in ihren Grenzen.</p>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset"${fac ? ' disabled' : ''}>Zurücksetzen auf Werk</button>
      ${ask('reset', 'Alle Freischaltungen auf die Werkseinstellung zurücksetzen?', 'Ja, zurücksetzen')}
      <h4>Als Text</h4>
      <div class="gb-row"><button type="button" class="gb-btn" data-act="export">Text zeigen</button><button type="button" class="gb-btn" data-act="copy">Kopieren</button><button type="button" class="gb-btn" data-act="import">Text übernehmen</button></div>
      <textarea class="gb-io" data-io rows="6" spellcheck="false" autocomplete="off" aria-label="Freischaltungen als Text" placeholder="Hier erscheint der Text – oder füge einen ein und tippe „Text übernehmen“.">${esc(ui.io)}</textarea>`;
  };

  // ------------------------------------------------------------ Regler (src/ui/gmregler.ts)
  /** Level, Punkte, Kristalle: was die Lobby jetzt zeigt; Werk = womit die Lobby startet (nicht gesetzt) */
  function wertRegler(w: Wert): ReglerWert {
    const [lo, hi] = FREI_GRENZEN[w], gesetzt = freischalt()[w] !== null;
    return {
      v: lobbyWerte()[w], lo, hi, s: SCHRITT[w], fein: 1, werk: START_STATE[w], stellen: 0, sHalten: HALTEN[w], kurve: KURVE[w], farbe: WERT_FARBE[w],
      wort: () => (gesetzt ? '' : 'wie die Lobby'),
    };
  }
  /** der Zähler einer getroffenen Art (ab Werk: nie getroffen – das macht der Schalter, nicht der Regler) */
  function zaehlerRegler(sp: Species): ReglerWert {
    return { v: getroffen(sp), lo: ZAEHLER_MIN, hi: FREI_GRENZEN.zaehler[1], s: SCHRITT.zaehler, fein: 1, stellen: 0, einheit: '×', sHalten: HALTEN.zaehler, kurve: KURVE.zaehler, farbe: spColour(sp) };
  }
  const reglerArt = (key: string): Species | null => {
    if (!key.startsWith('z:')) return null;
    const sp = key.slice(2) as Species;
    return ARTEN.includes(sp) ? sp : null;
  };
  const wert = (key: string): ReglerWert | null => {
    if (istWert(key)) return wertRegler(key);
    const sp = reglerArt(key);
    return sp && getroffen(sp) > 0 ? zaehlerRegler(sp) : null;
  };
  /** v liegt schon auf dem Raster und in den Grenzen (der Regler sorgt dafür); die Seite zeichnet erst nach dem Loslassen */
  const setzeWert = (key: string, v: number): boolean => {
    if (istWert(key)) {
      if (freischalt()[key] === v) return false;
      aendere((dr) => { dr[key] = v; });
      return true;
    }
    const sp = reglerArt(key);
    if (!sp || getroffen(sp) <= 0 || getroffen(sp) === v || v < ZAEHLER_MIN) return false;
    aendere((dr) => { dr.bestiarium[sp] = v; });
    const seen = root.querySelector(`.gf-beast[data-sp="${sp}"] [data-seen]`);
    if (seen) seen.textContent = `getroffen: ${zahl(getroffen(sp))}×`;
    return true;
  };
  /** deutsche Tausenderpunkte im Zahlenfeld („12.345“ → 12345), bevor der Regler die Zahl liest (er nähme den Punkt als Komma) */
  const onTausender = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (!el.matches?.('[data-rg-feld]') || !TAUSENDER.test(el.value)) return;
    el.value = el.value.replace(/[\s.]/g, '');
  };
  root.addEventListener('input', onTausender);

  // ------------------------------------------------------------ Tipps
  const act = (a: string, el: HTMLElement) => {
    const t = el.dataset.t ?? '';
    const set = freischalt();
    switch (a) {
      case 'planet': {
        const p = PLANETS.find((x) => x.id === t);
        if (!p) return;
        const open = planetOffen(p.id);
        if (open && PLANETS.filter((x) => planetOffen(x.id)).length <= 1) { S.refuse('Ein Planet bleibt offen – sonst kann in der Lobby niemand starten.', el); return; }
        aendere((dr) => { dr.planeten[p.id] = !open; });
        if (open) S.audio.play('tap', 0.7, 0.8); else { S.audio.play('pick', 0.7, 1.1); S.spark(el, p.look.glow); }
        S.say(`${planetTitle(p)}: ${open ? 'gesperrt' : 'offen'}${(WERK_OFFEN[p.id] ?? false) === !open ? ' (wie ab Werk)' : ''}.`, 'good');
        S.render();
        return;
      }
      case 'unset': {
        const w = t as Wert;
        if (!WERTE.includes(w) || set[w] === null) return;
        S.audio.play('tap', 0.7, 0.9);
        aendere((dr) => { dr[w] = null; });
        S.say(`${WERT_NAME[w]}: nicht gesetzt – die Lobby zeigt ${zahl(lobbyWerte()[w])}.`, 'good');
        S.render();
        return;
      }
      case 'mod': {
        const id = t as ModId;
        if (!MOD_IDS.includes(id)) return;
        const on = modFrei(id);
        aendere((dr) => { const l = freieMods(dr); dr.mods = on ? l.filter((m) => m !== id) : [...l, id]; });
        S.audio.play(on ? 'tap' : 'pick', 0.6, on ? 0.9 : 1.15);
        S.render();
        return;
      }
      case 'mods-all': case 'mods-none': {
        const ids = t ? (MODS_BY_SLOT[t as SlotId] ?? []).map((m) => m.id) : [...MOD_IDS];
        const all = a === 'mods-all';
        aendere((dr) => { const l = new Set(freieMods(dr)); for (const id of ids) { if (all) l.add(id); else l.delete(id); } dr.mods = MOD_IDS.filter((m) => l.has(m)); });
        S.audio.play(all ? 'grow' : 'tap', 0.5, all ? 1.2 : 0.85);
        if (all) S.spark(el, MINT);
        S.say(`${t ? SLOT_NAMES[t as SlotId] : 'Alle Plätze'}: ${all ? 'alle Mutationen frei' : 'keine Mutation frei'}.`, all ? 'good' : 'warn');
        S.render();
        return;
      }
      case 'beast': {
        const sp = t as Species;
        if (!ARTEN.includes(sp)) return;
        if (getroffen(sp) > 0) { S.audio.play('tap', 0.7, 0.9); S.confirm = S.confirm === `del:${sp}` ? null : `del:${sp}`; S.render(); return; }
        aendere((dr) => { dr.bestiarium[sp] = 1; });
        S.audio.play('reveal', 0.6, 1.2);
        S.spark(el, spColour(sp));
        S.say(`${spName(sp)} freigeschaltet (1× getroffen).`, 'good');
        S.render();
        return;
      }
      case 'beasts-all': {
        aendere((dr) => { for (const sp of ARTEN) dr.bestiarium[sp] = Math.max(1, dr.bestiarium[sp] ?? 0); });
        S.audio.play('reveal', 0.6, 1.1);
        S.spark(el, MINT);
        S.say('Alle Arten freigeschaltet – getroffene behalten ihren Zähler.', 'good');
        S.render();
        return;
      }
      case 'export':
        S.audio.play('tap', 0.7);
        ui.io = JSON.stringify(freischalt(), null, 2);
        S.render();
        S.say('Der Text steht im Feld – kopieren und aufheben oder weitergeben.', 'good');
        return;
      case 'copy': {
        S.audio.play('tap', 0.7);
        ui.io = JSON.stringify(freischalt(), null, 2);
        S.render();
        const clip = (globalThis.navigator as Navigator | undefined)?.clipboard;
        if (!clip?.writeText) { S.say('Kopieren geht hier nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); return; }
        clip.writeText(ui.io).then(() => { if (!S.stopped) S.say('Kopiert.', 'good'); }, () => { if (!S.stopped) S.say('Kopieren ging nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); });
        return;
      }
      case 'import': return doImport(el);
    }
  };

  const doImport = (el: Element) => {
    const area = S.root.querySelector('[data-io]');
    const text = ui.io.trim();
    if (!text) { S.refuse('Erst einen Text ins Feld einfügen.', area ?? el); return; }
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { S.refuse('Das ist kein gültiger Freischalt-Text – nichts geändert.', area ?? el); return; }
    if (!isObj(parsed) || !KEYS.some((k) => k in parsed)) { S.refuse('Darin stehen keine Freischaltungen – nichts geändert.', area ?? el); return; }
    const clean = setze(parsed);
    const same = unveraendert(parsed, clean);
    S.audio.play('reveal', 0.5, 1.1);
    ui.io = JSON.stringify(clean, null, 2);
    S.say(same ? 'Übernommen.' : 'Übernommen und bereinigt: Unbekanntes fiel weg, Zahlen wurden angepasst.', same ? 'good' : 'warn');
    S.render();
  };

  const answer = (key: string, el: Element) => {
    if (key === 'reset') {
      S.audio.play('crack', 0.5, 0.9);
      S.spark(el, MINT);
      setze(vorlage('werk'));
      S.say('Zurück auf der Werkseinstellung.', 'good');
      return;
    }
    if (key === 'beasts-none') {
      S.audio.play('crack', 0.5, 0.75);
      aendere((dr) => { dr.bestiarium = {}; });
      S.say('Bestiarium geleert.', 'good');
      return;
    }
    const [what, id] = key.split(':');
    if (what === 'del' && ARTEN.includes(id as Species)) {
      S.audio.play('crack', 0.45, 0.8);
      aendere((dr) => { delete dr.bestiarium[id as Species]; });
      S.say(`${spName(id as Species)}: Eintrag gelöscht – noch nie getroffen.`, 'good');
      return;
    }
    if (what === 'vorlage') {
      const v = VORLAGEN.find((x) => x.id === id);
      if (!v) return;
      setze(vorlage(v.id as VorlageId));
      S.audio.play(v.id === 'alles' ? 'levelup' : v.id === 'werk' ? 'tap' : 'grow', 0.55, 1);
      S.spark(el, GRUEN);
      S.say(`Vorlage „${v.name}“ gilt jetzt.`, 'good');
    }
  };

  S = seite(root, d, {
    colour: GRUEN,
    icon: lock(),
    title: 'Freischaltungen',
    lead: 'Was der Spieler schon hat: offene Planeten, Level und Währung in der Lobby, Mutationen der Zufalls-Gegner, das Bestiarium. Fortschritt simulieren, ohne zu spielen.',
    line: 'Game Master · Freischaltungen',
    tabs: TABS,
    tab: lastTab,
  }, {
    draw(tab) {
      const set = freischalt();
      return tab === 'mutationen' ? mutationenHtml() : tab === 'bestiarium' ? bestiariumHtml() : tab === 'fortschritt' ? fortschrittHtml(set) : planetenHtml(set);
    },
    tools: toolsHtml,
    act: (a, el) => act(a, el),
    wert,
    setze: setzeWert,
    answer,
    input(el) { if (el.matches?.('[data-io]')) ui.io = el.value; },
    escape: () => false,
    tabbed(tab) { lastTab = (TABS.find(([v]) => v === tab)?.[0]) ?? 'planeten'; },
    closing() { stopListen(); root.removeEventListener('input', onTausender); },
  });
  // ein anderer Teil des Spiels änderte den Stand (die Kampfanalyse zählt einen Gegner, eine andere Seite setzt zurück): zeigen
  const stopListen = onFreischalt(() => { if (!own && !S.stopped) S.render(); });
  return () => S.stop();
}
