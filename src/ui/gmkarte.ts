/** Die GM-Seite „Karten-Editor“ (Gespräch 8, Schritt 1): die Karte eines Planeten als Kästchenfeld von oben, wie Minecraft in flach.
 *
 * Der Weg hin: Lobby → Schriftzug halten → Code → Game-Master-Bereich → Kachel „Karten-Editor“. Der Bereich (src/ui/gm.ts) baut die Seite in sein
 * eigenes Blatt; „Zurück“, Esc und ein Tipp neben die Seite führen zurück in den Bereich. Spieler sehen sie nie.
 *
 * Oben: Planet, Schalter „Eigene Karte“ (aus = der Planet spielt die Werkskarte, die Zeichnung bleibt), „Aus Werkskarte übernehmen“, „Leere Karte“,
 * „Zurücksetzen“ (fragt; danach spielt der Planet wieder die Werkskarte), „Export / Import“ als Text.
 * Reiter „Karte“: Werkzeuge Pinsel (Boden, 1/3/5), Füllen, Radierer (Objekte weg), Objekt setzen, Auswählen (Antippen öffnet die Einstellungen,
 *   Ziehen verschiebt), Verschieben, Rückgängig/Wiederholen (60 Schritte je Planet, auch Strg/Cmd+Z, Strg+Y). Zoom: zwei Finger, Mausrad;
 *   Verschieben: zwei Finger, Leertaste oder mittlere Maustaste + Ziehen, oder das Werkzeug „Verschieben“.
 * Reiter „Größe“: Breite/Höhe in Kästchen (Inhalt bleibt, mittig verankert). Reiter „Wetter & Umwelt“: Werte des Planetenprofils
 *   (src/game/planetprofile.ts, `updatePlanets`) – keine zweite Kopie.
 * Gespeichert wird von selbst (entprellt) über src/game/karte.ts (`ab.karte.v1`). Im Spiel wirkt die Karte erst mit Schritt 2.
 * Tasten im Editor erreichen das Spiel nicht (nur Esc und F-Tasten gehen weiter).
 * Aussehen: src/ui/gmkarte.css auf gm.css und den Bedienelementen von gmbegegnungen.css. Geprüft von tools/karte-check.mts. */
import { ICON } from './icons.ts';
import { chevron } from './lobbyicons.ts';
import { PLANETS } from './lobbydata.ts';
import { ARTEFACTS, BASE_SPECIES, type ArtefactId, type Species } from '../game/data.ts';
import {
  ARTEFAKT_IDS, ARTEN, AUSSEHEN, AUSSEHEN_NAMEN, BELOHNUNGEN, BELOHNUNG_NAMEN, BODEN_INFO, BODEN_LIST, FANGPFLANZE, STRAHLSTEIN, DEKO_ARTEN, DEKO_NAMEN,
  FELS_GROESSEN, FELS_NAMEN, LIMITS, OBJEKT_NAMEN, OBJEKT_TYPEN, SICHTBARKEITEN, SICHTBARKEIT_NAMEN, WERK, ZELLE,
  bodenOf, currentKarten, entferneObjekt, exportKarten, fuellen, groesseAendern, importKarten, leereKarte, malen, neuesObjekt, objektAt, setKarte,
  setzeObjekt, verschiebeObjekt, werkskarte, zaehle,
  type Boden, type Karte, type KartenObjekt, type ObjektTyp,
} from '../game/karte.ts';
import {
  LIMITS as PL, TAGNACHT, TAGNACHT_NAMES, TEILCHEN, TEILCHEN_NAMES, factoryProfile, profileOf, updatePlanets,
} from '../game/planetprofile.ts';
import { centre, consoleLine, frame, type GmDeps } from './gm.ts';
import { stationenVon } from '../game/stationen.ts';
import { standardStationKarte } from '../game/stationkarten.ts';
import './gmbegegnungen.css';
import './gmkarte.css';

type Tab = 'karte' | 'groesse' | 'welt';
type Tool = 'pinsel' | 'fuellen' | 'radierer' | 'objekt' | 'auswahl' | 'hand';
type Tone = '' | 'good' | 'bad' | 'warn';
interface At { cx: number; cz: number }
const VIOLETT = '#b48aff';
const UNDO_MAX = 60;

/** was zwischen zwei Besuchen bleibt (nur in diesem Tab des Browsers): Reiter, Werkzeug, Verlauf je Planet */
const merk = {
  planet: 'moosmond', station: null as string | null, tab: 'karte' as Tab, tool: 'pinsel' as Tool, boden: 'sand' as Boden, pinsel: 1, objekt: 'sporenpflanze' as ObjektTyp,
  verlauf: new Map<string, { undo: string[]; redo: string[] }>(),
};
/** Gespräch 2: der Schlüssel der bearbeiteten Karte – Planetenkarte (`planet`) oder Stationskarte (`planet::station`) */
const ortKey = () => (merk.station ? `${merk.planet}::${merk.station}` : merk.planet);
const ortName = () => { const st = merk.station ? stationenVon(merk.planet).find((s) => s.id === merk.station) : null; return st ? `${planetName(merk.planet)} · Station ${st.nr}: ${st.name}` : planetName(merk.planet); };

// ---------------------------------------------------------------- kleine Helfer
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const de = (n: number, d = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name ?? id;
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Farbe und Zeichen je Objekt (Karte und Knöpfe sprechen dieselbe Sprache) */
export function glyphOf(o: Pick<KartenObjekt, 'typ'> & Partial<KartenObjekt>): { farbe: string; z: string } {
  switch (o.typ) {
    case 'strahlstein': return { farbe: STRAHLSTEIN.farbe, z: '☢︎' };
    case 'fangpflanze': return { farbe: FANGPFLANZE.farbe, z: 'Ψ' };
    case 'sporenpflanze': return { farbe: '#d8ff5a', z: 'P' };
    case 'stengel': return { farbe: '#9be37a', z: 'I' };
    case 'deko': return (o as { art?: string }).art === 'blume' ? { farbe: '#ff8ad0', z: '*' } : { farbe: '#2f9a4a', z: 'B' };
    case 'felsen': return { farbe: '#b4aec4', z: '' };
    case 'raupe': return { farbe: '#8fe05a', z: 'R' };
    case 'meteor': { const a = (o as { artefakt?: ArtefactId }).artefakt; return { farbe: a && ARTEFACTS[a] ? ARTEFACTS[a].colour : '#ffb04a', z: 'M' }; }
    case 'landeplatz': return { farbe: '#7affd8', z: 'L' };
    case 'spawn': return { farbe: '#ff5a6e', z: String((o as { anzahl?: number }).anzahl ?? 'G') };
    case 'geheimnis': return { farbe: VIOLETT, z: '?' };
  }
}
const wirkung: Partial<Record<ObjektTyp, string>> = {
  strahlstein: `Radioaktiv! Im Umkreis von ${de(STRAHLSTEIN.radius)} m verlieren Blob und Gegner jede Sekunde ${STRAHLSTEIN.schaden} LP pro Stein. Maximal ${LIMITS.strahlsteine} pro Karte.`,
  fangpflanze: `Packt laufende Blobs im Umkreis von ${de(FANGPFLANZE.radius)} m und bremst sie für ${de(FANGPFLANZE.dauer)} s auf ${FANGPFLANZE.tempo * 100} % Tempo. Nach ${FANGPFLANZE.pause} s wieder bereit. Maximal ${LIMITS.fangpflanzen} pro Karte.`,
};
const chip = (farbe: string, z: string) => `<i class="gk2-g" style="--g:${farbe}" aria-hidden="true">${esc(z)}</i>`;

const svgI = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const TOOLS: [Tool, string, string][] = [
  ['pinsel', 'Pinsel', 'M4 20c3 0 5-1.5 5-4l-2-2c-2.5 0-3 3-3 6ZM9 14L19 4l1.5 1.5-10 10'],
  ['fuellen', 'Füllen', 'M4 11l7-7 8 8-7 7ZM4 11h15M20 15c1.2 2 2 3.2 2 4.2a2 2 0 0 1-4 0c0-1 .8-2.2 2-4.2Z'],
  ['radierer', 'Radierer', 'M3 16l9-9 7 7-6 6H8ZM8 11l7 7M10 21h11'],
  ['objekt', 'Objekt', 'M12 4v16M4 12h16'],
  ['auswahl', 'Auswählen', 'M5 3l14 8-6.5 1.8L10 19Z'],
  ['hand', 'Verschieben', 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3'],
];
const UNDO_I = 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3';
const REDO_I = 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h3';

/** Wetter-Regler: Pfad im Profil, Name, Grenzen, Schritt, Einheit */
const REGLER: { p: string; name: string; lim: readonly [number, number]; step: number; unit?: string }[] = [
  { p: 'welt.wind.staerke', name: 'Wind: Stärke', lim: PL.wind, step: 0.05 },
  { p: 'welt.wind.richtung', name: 'Wind: Richtung', lim: PL.richtung, step: 5, unit: '°' },
  { p: 'welt.wind.boeen', name: 'Wind: Böen', lim: PL.boeen, step: 0.05 },
  { p: 'welt.schwerkraft', name: 'Schwerkraft', lim: PL.schwerkraft, step: 0.05, unit: '×' },
  { p: 'welt.eis', name: 'Eis (Rutschen überall)', lim: PL.eis, step: 0.05 },
  { p: 'welt.strahlung.dps', name: 'Strahlung: Schaden/s', lim: PL.dps, step: 1 },
  { p: 'welt.tagNacht.dauer', name: 'Tag und Nacht: Dauer', lim: PL.dauer, step: 10, unit: ' s' },
  { p: 'klima.nebelK', name: 'Nebel: Stärke', lim: PL.nebelK, step: 0.05 },
  { p: 'klima.bodenK', name: 'Boden-Farbe: Stärke', lim: PL.bodenK, step: 0.05 },
];
const FARBEN: { p: string; name: string }[] = [
  { p: 'klima.nebel', name: 'Nebel' }, { p: 'klima.licht', name: 'Licht' }, { p: 'klima.boden', name: 'Boden' }, { p: 'klima.himmel', name: 'Himmel' },
];
const getPath = (o: unknown, p: string): unknown => p.split('.').reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[k] : undefined), o);
const setPath = (o: Record<string, unknown>, p: string, v: unknown) => {
  const ks = p.split('.'), last = ks.pop()!;
  let a: Record<string, unknown> = o;
  for (const k of ks) a = a[k] as Record<string, unknown>;
  a[last] = v;
};
const richtungText = (deg: number) => ['nach vorn', 'nach rechts vorn', 'nach rechts', 'nach rechts hinten', 'nach hinten', 'nach links hinten', 'nach links', 'nach links vorn'][Math.round(deg / 45) % 8];

// ---------------------------------------------------------------- die Seite
export function mountGmKarte(root: HTMLElement, d: GmDeps): () => void {
  const { audio, fx } = d;
  const back = (cls: string) => `<button class="${cls}" type="button" data-back aria-label="Zurück zum Game Master"><span class="gm-back-ico">${chevron('left')}</span><span class="gm-back-txt">Zurück zum Game Master</span><kbd class="gm-key" aria-hidden="true">Esc</kbd></button>`;
  root.innerHTML = `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-body gb-body gk2-body" data-body role="main" aria-labelledby="gkk-title">
      <div class="gm-top">${back('gm-back')}</div>
      <div class="gm-col gb-col gk2-col first">
        <section class="gm-card gk2-head">
          ${consoleLine('Game Master · Karten-Editor')}
          <header class="gm-head">
            <span class="gm-symbol" aria-hidden="true">${ICON.planet()}</span>
            <div class="gm-title"><h1 id="gkk-title">Karten-Editor</h1><p>Male die Karte eines Planeten in Kästchen: Boden, Pflanzen, Felsen, Gegner, Geheimnisse, Größe und Wetter.</p></div>
          </header>
        </section>
        <div class="gk2-main">
          <div class="gk2-side">
            <section class="gb-card gk2-top" data-top></section>
            <div class="gb-tabs gk2-tabs" role="tablist" aria-label="Bereich">
              <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="karte">Karte</button>
              <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="groesse">Größe</button>
              <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="welt">Wetter &amp; Umwelt</button>
            </div>
            <div class="gk2-pane" role="tabpanel" data-pane></div>
            <section class="gb-card gk2-sel" data-sel hidden></section>
            <section class="gb-card gb-store gk2-io" data-io hidden></section>
          </div>
          <div class="gk2-stage" data-stage>
            <div class="gk2-wrap" data-wrap>
              <canvas class="gk2-canvas" data-canvas tabindex="0" aria-label="Karte: tippen oder ziehen malt"></canvas>
              <p class="gk2-off" data-off hidden></p>
            </div>
            <p class="gk2-count" data-count></p>
            <p class="gk2-hint">Zoom: zwei Finger oder Mausrad · Verschieben: zwei Finger, Leertaste oder mittlere Maustaste + Ziehen</p>
          </div>
        </div>
        ${back('gm-down')}
      </div>
    </div>
    <p class="gb-toast" role="status" aria-live="polite" data-toast></p>`;
  const f = frame(root, d);
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const top = $('[data-top]'), pane = $('[data-pane]'), selBox = $('[data-sel]'), io = $('[data-io]'), toast = $('[data-toast]');
  const canvas = $<HTMLCanvasElement>('[data-canvas]'), wrap = $('[data-wrap]'), off = $('[data-off]'), count = $('[data-count]');
  const ctx: CanvasRenderingContext2D | null = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;

  const ui = { confirm: false, ioOpen: false, sel: null as At | null, saveN: 0, dirty: false, textBefore: null as string | null };
  let work: Karte | null = null;
  let werkBild: Karte | null = null;
  let stopped = false, toastN = 0, raf = 0;

  const say = (text: string, tone: Tone = '') => {
    toast.textContent = text;
    toast.dataset.tone = tone;
    toast.classList.add('show');
    const n = ++toastN;
    f.later(tone === 'bad' || tone === 'warn' ? 4200 : 2600, () => { if (n === toastN) toast.classList.remove('show'); });
  };

  // ------------------------------------------------------------ Karte, Verlauf, Speichern
  const verlauf = () => {
    const key = ortKey();
    let v = merk.verlauf.get(key);
    if (!v) { v = { undo: [], redo: [] }; merk.verlauf.set(key, v); }
    return v;
  };
  const snap = () => JSON.stringify(work);
  const laden = () => {
    werkBild = null;
    const k = currentKarten().karten[ortKey()];
    work = k ? copy(k) : null;
    ui.sel = null;
  };
  const flush = () => {
    if (!ui.dirty) return;
    ui.dirty = false;
    const saved = setKarte(ortKey(), work).karten[ortKey()];
    // sanitize may have tidied something (a text, an id): the page goes on with what was saved
    if (JSON.stringify(saved) !== snap()) { work = saved ? copy(saved) : null; paint(); refreshSel(); }
  };
  const save = () => {
    ui.dirty = true;
    const n = ++ui.saveN;
    f.later(350, () => { if (n === ui.saveN) flush(); });
  };
  /** eine Änderung ist fertig: in den Verlauf (wenn sich etwas tat), speichern, neu zeichnen */
  const commit = (before: string) => {
    if (before === snap()) return false;
    const v = verlauf();
    v.undo.push(before);
    if (v.undo.length > UNDO_MAX) v.undo.shift();
    v.redo.length = 0;
    save();
    paint();
    renderCount();
    refreshUndo();
    return true;
  };
  const step = (dir: 'undo' | 'redo') => {
    const v = verlauf(), from = dir === 'undo' ? v.undo : v.redo, to = dir === 'undo' ? v.redo : v.undo;
    const s = from.pop();
    if (s === undefined) { say(dir === 'undo' ? 'Nichts mehr rückgängig zu machen.' : 'Nichts zum Wiederholen.', 'warn'); return; }
    to.push(snap());
    work = JSON.parse(s) as Karte | null;
    if (ui.sel && !(work && objektAt(work, ui.sel.cx, ui.sel.cz))) ui.sel = null;
    audio.play('tap', 0.45, dir === 'undo' ? 0.9 : 1.1);
    save();
    renderAll();
  };
  /** eine Änderung an der Karte in einem Zug (Knöpfe, Felder) */
  const change = (fn: (k: Karte) => void, needSel = false) => {
    if (!work) { say('Schalte zuerst „Eigene Karte“ an.', 'warn'); return false; }
    const before = snap();
    fn(work);
    const did = commit(before);
    if (needSel) refreshSel();
    return did;
  };

  // ------------------------------------------------------------ Blick: Zoom und Verschieben
  const view = { zoom: 1, px: 0, py: 0 };
  const vorlage = (): Karte => werkBild ??= merk.station ? standardStationKarte(merk.planet, merk.station) : werkskarte();
  const shown = (): Karte => work ?? vorlage();
  const box = () => { const r = canvas.getBoundingClientRect(); return { l: r.left, t: r.top, w: Math.max(1, r.width), h: Math.max(1, r.height) }; };
  const geo = () => {
    const k = shown(), b = box();
    const base = Math.min(b.w / k.breite, b.h / k.hoehe);
    const cs = base * view.zoom;
    return { k, b, cs, ox: b.w / 2 + view.px - (k.breite * cs) / 2, oy: b.h / 2 + view.py - (k.hoehe * cs) / 2 };
  };
  const cellAt = (clientX: number, clientY: number): At | null => {
    const g = geo();
    const cx = Math.floor((clientX - g.b.l - g.ox) / g.cs), cz = Math.floor((clientY - g.b.t - g.oy) / g.cs);
    return cx >= 0 && cz >= 0 && cx < g.k.breite && cz < g.k.hoehe ? { cx, cz } : null;
  };
  const zoomAt = (z: number, px: number, py: number) => {
    const g = geo(), nz = clampN(z, 1, 8);
    const u = (px - g.ox) / g.cs, w = (py - g.oy) / g.cs;
    const ncs = (g.cs / view.zoom) * nz;
    view.zoom = nz;
    view.px = px - u * ncs - g.b.w / 2 + (g.k.breite * ncs) / 2;
    view.py = py - w * ncs - g.b.h / 2 + (g.k.hoehe * ncs) / 2;
    clampView();
    paint();
  };
  const clampView = () => {
    const g = geo(), mx = Math.max(0, (g.k.breite * g.cs - g.b.w) / 2) + g.b.w * 0.3, my = Math.max(0, (g.k.hoehe * g.cs - g.b.h) / 2) + g.b.h * 0.3;
    view.px = clampN(view.px, -mx, mx);
    view.py = clampN(view.py, -my, my);
    if (view.zoom <= 1.001) { view.px = 0; view.py = 0; }
  };

  // ------------------------------------------------------------ Zeichnen (nur wenn sich etwas ändert, kein Dauerlauf)
  const paint = () => { if (!raf && ctx && !stopped) raf = requestAnimationFrame(draw); };
  const draw = () => {
    raf = 0;
    if (!ctx || stopped) return;
    const g = geo(), dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = Math.round(g.b.w * dpr), H = Math.round(g.b.h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.b.w, g.b.h);
    const { k, cs, ox, oy } = g;
    ctx.globalAlpha = work && work.an ? 1 : 0.5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(cs * 0.85)}px sans-serif`;
    for (let z = 0; z < k.hoehe; z++) {
      for (let x = 0; x < k.breite; x++) {
        const info = BODEN_INFO[bodenOf(k, x, z)!];
        ctx.fillStyle = info.farbe;
        ctx.fillRect(ox + x * cs, oy + z * cs, cs + 0.6, cs + 0.6);
        if (info.glyph && cs >= 8) {
          ctx.fillStyle = 'rgba(26, 8, 48, 0.65)';
          ctx.fillText(info.glyph, ox + (x + 0.5) * cs, oy + (z + 0.5) * cs);
        }
      }
    }
    if (cs >= 7) {
      ctx.strokeStyle = 'rgba(20, 4, 34, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < k.breite; x++) { ctx.moveTo(ox + x * cs, oy); ctx.lineTo(ox + x * cs, oy + k.hoehe * cs); }
      for (let z = 1; z < k.hoehe; z++) { ctx.moveTo(ox, oy + z * cs); ctx.lineTo(ox + k.breite * cs, oy + z * cs); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(170, 255, 232, 0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, k.breite * cs, k.hoehe * cs);
    for (const o of k.objekte) {
      const radius = o.typ === 'strahlstein' ? STRAHLSTEIN.radius : o.typ === 'fangpflanze' ? FANGPFLANZE.radius : 0;
      if (!radius) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ox + (o.cx + 0.5) * cs, oy + (o.cz + 0.5) * cs, radius * cs / ZELLE, 0, Math.PI * 2);
      ctx.setLineDash([cs * 0.22, cs * 0.12]);
      ctx.lineWidth = Math.max(2, cs * 0.12);
      ctx.strokeStyle = '#1a0830';
      ctx.stroke();
      ctx.lineWidth *= 0.56;
      ctx.strokeStyle = glyphOf(o).farbe;
      ctx.stroke();
      ctx.restore();
    }
    for (const o of k.objekte) drawObj(o, ox + (o.cx + 0.5) * cs, oy + (o.cz + 0.5) * cs, cs);
    if (ui.sel && work) {
      ctx.strokeStyle = '#ffd35a';
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + ui.sel.cx * cs - 2, oy + ui.sel.cz * cs - 2, cs + 4, cs + 4);
    }
    ctx.globalAlpha = 1;
  };
  const drawObj = (o: KartenObjekt, x: number, y: number, cs: number) => {
    const c = ctx!, gl = glyphOf(o);
    c.save();
    if (o.typ === 'geheimnis' && o.sichtbarkeit === 'halb') c.globalAlpha *= 0.75;
    c.fillStyle = gl.farbe;
    c.strokeStyle = '#1a0830';
    c.lineWidth = Math.max(1, cs * 0.08);
    c.beginPath();
    if (o.typ === 'raupe') {
      const l = x - 2.4 * cs, w = 4.8 * cs, h = cs * 0.8, r = h / 2;
      c.moveTo(l + r, y - r); c.lineTo(l + w - r, y - r); c.arc(l + w - r, y, r, -Math.PI / 2, Math.PI / 2); c.lineTo(l + r, y + r); c.arc(l + r, y, r, Math.PI / 2, Math.PI * 1.5);
    } else if (o.typ === 'geheimnis') {
      const r = cs * 0.44;
      c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
    } else if (o.typ === 'stengel') {
      c.rect(x - cs * 0.12, y - cs * 0.4, cs * 0.24, cs * 0.8);
    } else {
      const r = o.typ === 'felsen' ? cs * { klein: 0.26, mittel: 0.34, gross: 0.44 }[o.groesse] : o.typ === 'deko' ? cs * 0.28 : cs * 0.4;
      c.arc(x, y, r, 0, Math.PI * 2);
    }
    if (o.typ === 'geheimnis' && o.sichtbarkeit === 'unsichtbar') { c.setLineDash([cs * 0.12, cs * 0.1]); c.strokeStyle = gl.farbe; c.lineWidth = Math.max(1.5, cs * 0.1); c.stroke(); }
    else { c.fill(); c.stroke(); }
    if (o.typ === 'landeplatz') { c.beginPath(); c.arc(x, y, cs * 0.26, 0, Math.PI * 2); c.strokeStyle = '#1a0830'; c.stroke(); }
    if (gl.z && cs >= 9) {
      c.setLineDash([]);
      c.fillStyle = o.typ === 'geheimnis' && o.sichtbarkeit === 'unsichtbar' ? gl.farbe : '#1a0830';
      c.font = `700 ${Math.round(cs * 0.55)}px Fredoka, sans-serif`;
      c.fillText(gl.z, x, y + cs * 0.03);
    }
    c.restore();
  };

  // ------------------------------------------------------------ Teile der Seite
  const renderTop = () => {
    const on = !!work?.an;
    const planets = PLANETS.map((p) => `<button type="button" class="gb-opt${merk.planet === p.id ? ' sel' : ''}" data-act="planet" data-v="${esc(p.id)}" aria-pressed="${merk.planet === p.id}">${esc(p.name)}</button>`).join('');
    // Gespräch 2: eigene Karte wahlweise für den ganzen Planeten oder für eine einzelne Station
    const stat = stationenVon(merk.planet).filter((s) => s.aktiv);
    const statBtns = stat.map((s) => `<button type="button" class="gb-opt${merk.station === s.id ? ' sel' : ''}" data-act="station" data-v="${esc(s.id)}" aria-pressed="${merk.station === s.id}">${s.nr}. ${esc(s.name)}</button>`).join('');
    const stationRow = stat.length ? `<div class="gb-field"><span>Station</span><div class="gb-seg gk2-planets gk2-stationen" role="group" aria-label="Station">`
      + `<button type="button" class="gb-opt${merk.station === null ? ' sel' : ''}" data-act="station" data-v="" aria-pressed="${merk.station === null}">Ganze Planetenkarte</button>${statBtns}</div></div>` : '';
    const state = !work ? 'spielt die Werkskarte' : work.an ? `spielt seine eigene Karte (${work.breite} × ${work.hoehe})` : 'eigene Karte aus – es spielt die Werkskarte';
    top.innerHTML = `
      <div class="gb-field"><span>Planet</span><div class="gb-seg gk2-planets" role="group" aria-label="Planet">${planets}</div></div>
      ${stationRow}
      <button type="button" class="gb-switch${on ? ' on' : ''}" data-act="an" role="switch" aria-checked="${on}"><i aria-hidden="true"></i><span><b>Eigene Karte</b><small>${esc(ortName())} ${state}</small></span></button>
      <div class="gb-row gk2-row">
        <button type="button" class="gb-btn" data-act="werk">Aus Werkskarte übernehmen</button>
        <button type="button" class="gb-btn" data-act="leer">Leere Karte</button>
        <button type="button" class="gb-btn gb-danger" data-act="reset"${work ? '' : ' disabled'}>Zurücksetzen</button>
        <button type="button" class="gb-btn${ui.ioOpen ? ' gb-add sel' : ''}" data-act="io" aria-expanded="${ui.ioOpen}">Export / Import</button>
      </div>
      ${ui.confirm ? `<div class="gb-ask" role="alertdialog" aria-label="Karte zurücksetzen?"><p>Die eigene Karte von ${esc(ortName())} löschen? Danach spielt wieder die Werkskarte. (Rückgängig geht.)</p><div class="gb-row"><button type="button" class="gb-btn" data-act="no">Abbrechen</button><button type="button" class="gb-btn gb-danger" data-act="reset-ja">Ja, zurücksetzen</button></div></div>` : ''}`;
  };

  const toolsHtml = () => {
    const v = verlauf();
    const tools = TOOLS.map(([id, name, ic]) => `<button type="button" class="gk2-tool${merk.tool === id ? ' sel' : ''}" data-act="tool" data-v="${id}" aria-pressed="${merk.tool === id}" title="${name}">${svgI(ic)}<span>${name}</span></button>`).join('');
    const undo = `<button type="button" class="gk2-tool gk2-undo" data-act="undo" title="Rückgängig (Strg/Cmd+Z)"${v.undo.length ? '' : ' disabled'}>${svgI(UNDO_I)}<span>Zurück</span></button><button type="button" class="gk2-tool gk2-undo" data-act="redo" title="Wiederholen (Strg+Y)"${v.redo.length ? '' : ' disabled'}>${svgI(REDO_I)}<span>Vor</span></button>`;
    let opts = '';
    if (merk.tool === 'pinsel' || merk.tool === 'fuellen') {
      opts += `<div class="gk2-sws" role="group" aria-label="Boden">${BODEN_LIST.map((b) => `<button type="button" class="gk2-sw${merk.boden === b ? ' sel' : ''}" data-act="boden" data-v="${b}" aria-pressed="${merk.boden === b}" title="${esc(BODEN_INFO[b].text)}"><i style="--g:${BODEN_INFO[b].farbe}" aria-hidden="true">${BODEN_INFO[b].glyph ?? ''}</i><span>${esc(BODEN_INFO[b].name)}</span></button>`).join('')}</div>`;
      opts += `<p class="gb-hint">${esc(BODEN_INFO[merk.boden].name)}: ${esc(BODEN_INFO[merk.boden].text)}${merk.tool === 'fuellen' ? ' · Füllen färbt die ganze gleiche Fläche' : ''}</p>`;
    }
    if (merk.tool === 'pinsel' || merk.tool === 'radierer') {
      opts += `<div class="gb-row gk2-size"><span>Pinselgröße</span><div class="gb-seg" role="group" aria-label="Pinselgröße">${[1, 3, 5].map((n) => `<button type="button" class="gb-opt${merk.pinsel === n ? ' sel' : ''}" data-act="pinsel" data-v="${n}" aria-pressed="${merk.pinsel === n}">${n}</button>`).join('')}</div></div>`;
    }
    if (merk.tool === 'radierer') opts += `<p class="gb-hint">Nimmt Objekte weg (Pflanzen, Felsen, Gegner, Geheimnisse). Der Landeplatz bleibt immer.</p>`;
    if (merk.tool === 'objekt') {
      opts += `<div class="gk2-objs" role="group" aria-label="Objekt">${OBJEKT_TYPEN.map((t) => { const g = glyphOf(neuesObjekt(t, 0, 0)); return `<button type="button" class="gk2-obj${merk.objekt === t ? ' sel' : ''}" data-act="objekt" data-v="${t}" aria-pressed="${merk.objekt === t}">${chip(g.farbe, g.z)}<span>${esc(OBJEKT_NAMEN[t])}</span></button>`; }).join('')}</div>`;
      if (wirkung[merk.objekt]) opts += `<p class="gb-hint">${wirkung[merk.objekt]}</p>`;
      opts += `<p class="gb-hint">Tippen setzt${['sporenpflanze', 'stengel', 'deko', 'felsen'].includes(merk.objekt) ? ', Ziehen setzt viele' : ''}. Ein Tipp auf ein Objekt öffnet seine Einstellungen.</p>`;
    }
    if (merk.tool === 'auswahl') opts += `<p class="gb-hint">Objekt antippen: Einstellungen öffnen. Ziehen: auf ein freies Kästchen verschieben.</p>`;
    if (merk.tool === 'hand') opts += `<p class="gb-hint">Ziehen verschiebt den Blick. Zoom mit zwei Fingern oder dem Mausrad.</p>`;
    return `<div class="gk2-tools" role="toolbar" aria-label="Werkzeuge">${tools}<span class="gk2-gap"></span>${undo}</div>${opts ? `<div class="gk2-opts">${opts}</div>` : ''}`;
  };
  const refreshUndo = () => {
    const v = verlauf();
    const u = root.querySelector<HTMLButtonElement>('[data-act="undo"]'), r = root.querySelector<HTMLButtonElement>('[data-act="redo"]');
    if (u) { u.disabled = !v.undo.length; u.toggleAttribute('disabled', !v.undo.length); }
    if (r) { r.disabled = !v.redo.length; r.toggleAttribute('disabled', !v.redo.length); }
  };

  const groesseHtml = () => {
    if (!work) return `<section class="gb-card gk2-card"><p class="gb-lead">${esc(planetName(merk.planet))} spielt die Werkskarte (${WERK.breite} × ${WERK.hoehe} Kästchen). Schalte „Eigene Karte“ an, um die Größe zu ändern.</p></section>`;
    const reg = (id: 'breite' | 'hoehe', name: string, v: number, lim: readonly [number, number]) => `
      <div class="gb-num gk2-num"><span>${name} <small>${lim[0]}–${lim[1]} Kästchen</small></span>
        <div class="gb-step"><button type="button" class="gb-pm" data-act="gr" data-v="${id}" data-d="-1" aria-label="${name} kleiner"${v <= lim[0] ? ' disabled' : ''}>−</button><b class="gb-val">${v}</b><button type="button" class="gb-pm" data-act="gr" data-v="${id}" data-d="1" aria-label="${name} größer"${v >= lim[1] ? ' disabled' : ''}>+</button></div>
        <input class="gk2-range" type="range" min="${lim[0]}" max="${lim[1]}" step="1" value="${v}" data-gr="${id}" aria-label="${name}">
      </div>`;
    return `<section class="gb-card gk2-card">
      <p class="gb-lead">Ein Kästchen ist ${de(ZELLE)} m groß. Heute ist das Feld ${WERK.breite} × ${WERK.hoehe} Kästchen. Beim Ändern bleibt der Inhalt mittig; was nicht mehr passt, fällt weg.</p>
      ${reg('breite', 'Breite', work.breite, LIMITS.breite)}
      ${reg('hoehe', 'Höhe', work.hoehe, LIMITS.hoehe)}
      <p class="gb-hint" data-grtxt>${work.breite} × ${work.hoehe} Kästchen = ${de(work.breite * ZELLE)} × ${de(work.hoehe * ZELLE)} m</p>
      <button type="button" class="gb-btn" data-act="gr-werk">Werkgröße ${WERK.breite} × ${WERK.hoehe}</button>
    </section>`;
  };

  const weltHtml = () => {
    const p = profileOf(merk.planet);
    const reg = (r: typeof REGLER[number]) => {
      const v = Number(getPath(p, r.p)) || 0;
      const extra = r.p === 'welt.wind.richtung' ? ` <em data-rt>${richtungText(v)}</em>` : '';
      const dis = r.p === 'welt.tagNacht.dauer' && p.welt.tagNacht.modus !== 'wechsel';
      return `<label class="gb-field gk2-reg"><span>${r.name} <b data-wv="${r.p}">${de(v)}${r.unit ?? ''}</b>${extra}</span><input class="gk2-range" type="range" min="${r.lim[0]}" max="${r.lim[1]}" step="${r.step}" value="${v}" data-w="${r.p}"${dis ? ' disabled' : ''}></label>`;
    };
    const seg = <T extends string>(path: string, list: readonly T[], names: Record<T, string>, val: T) =>
      `<div class="gb-seg gk2-wrapseg" role="group">${list.map((t) => `<button type="button" class="gb-opt${val === t ? ' sel' : ''}" data-act="wseg" data-p="${path}" data-v="${t}" aria-pressed="${val === t}">${esc(names[t])}</button>`).join('')}</div>`;
    const farben = FARBEN.map((c) => `<label class="gk2-col-f"><input type="color" value="${esc(String(getPath(p, c.p)))}" data-w="${c.p}" aria-label="${c.name}"><span>${c.name}</span></label>`).join('');
    const r = (path: string) => reg(REGLER.find((x) => x.p === path)!);
    return `<section class="gb-card gk2-card">
      <p class="gb-lead">Wetter und Umwelt von ${esc(planetName(merk.planet))}. Das sind die Werte des Planetenprofils – sie gelten schon im nächsten Lauf, auch mit der Werkskarte.</p>
      <div class="gb-sec"><h4>Teilchen</h4>${seg('klima.teilchen', TEILCHEN, TEILCHEN_NAMES, p.klima.teilchen)}</div>
      <div class="gb-sec"><h4>Wind</h4>${r('welt.wind.staerke')}${r('welt.wind.richtung')}${r('welt.wind.boeen')}</div>
      <div class="gb-sec"><h4>Welt</h4>${r('welt.schwerkraft')}${r('welt.eis')}${r('welt.strahlung.dps')}
        <button type="button" class="gb-switch${p.welt.strahlung.ueberall ? ' on' : ''}" data-act="ueberall" role="switch" aria-checked="${p.welt.strahlung.ueberall}"><i aria-hidden="true"></i><span><b>Strahlung überall</b><small>${p.welt.strahlung.ueberall ? 'auf dem ganzen Feld' : `nur in ${p.welt.strahlung.zonen.length} Zonen`}${p.welt.strahlung.dps ? '' : ' (Schaden 0 = aus)'}</small></span></button></div>
      <div class="gb-sec"><h4>Tag und Nacht</h4>${seg('welt.tagNacht.modus', TAGNACHT, TAGNACHT_NAMES, p.welt.tagNacht.modus)}${r('welt.tagNacht.dauer')}</div>
      <div class="gb-sec"><h4>Nebel, Licht, Boden</h4><div class="gk2-farben">${farben}</div>${r('klima.nebelK')}${r('klima.bodenK')}</div>
      <button type="button" class="gb-btn gb-danger" data-act="welt-werk">Wetter &amp; Umwelt auf Werk</button>
    </section>`;
  };

  const renderPane = () => {
    for (const b of root.querySelectorAll<HTMLElement>('.gb-tab')) { const on = b.dataset.v === merk.tab; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
    pane.innerHTML = merk.tab === 'karte' ? toolsHtml() : merk.tab === 'groesse' ? groesseHtml() : weltHtml();
  };

  const renderCount = () => {
    const k = work, n = zaehle(k ?? shown());
    count.innerHTML = `${k ? '' : '<b>Werkskarte</b> · '}<span>${chip(VIOLETT, '?')} ${n.geheimnisse} Geheimnisse</span><span>${chip('#ff5a6e', 'G')} ${n.spawns} Spawnpunkte (${n.gegner} Gegner)</span><span>${chip('#d8ff5a', 'P')} ${n.pflanzen} Pflanzen</span><span>${chip('#b4aec4', '')} ${n.felsen} Felsen</span>`;
    const k2 = shown();
    wrap.style.setProperty('--ar', `${k2.breite} / ${k2.hoehe}`);
    off.toggleAttribute('hidden', !!work?.an);
    off.textContent = !work ? `${planetName(merk.planet)} spielt die Werkskarte. Schalte oben „Eigene Karte“ an, dann kannst du malen.` : 'Eigene Karte ist aus: der Planet spielt die Werkskarte. Malen geht trotzdem.';
  };

  // the selected object's settings ("kleines Fenster")
  const selHtml = (o: KartenObjekt) => {
    const g = glyphOf(o);
    const seg = <T extends string>(key: string, list: readonly T[], names: Record<T, string>, val: T) =>
      `<div class="gb-seg gk2-wrapseg" role="group" aria-label="${key}">${list.map((t) => `<button type="button" class="gb-opt${val === t ? ' sel' : ''}" data-act="oset" data-k="${key}" data-v="${t}" aria-pressed="${val === t}">${esc(names[t])}</button>`).join('')}</div>`;
    const artName = Object.fromEntries(ARTEFAKT_IDS.map((a) => [a, ARTEFACTS[a].name])) as Record<ArtefactId, string>;
    let body = '';
    switch (o.typ) {
      case 'spawn': {
        const arten = ARTEN.map((sp) => { const on = o.arten.includes(sp); return `<button type="button" class="gb-check gk2-art${on ? ' sel' : ''}" data-act="art" data-v="${sp}" aria-pressed="${on}" style="--c:${BASE_SPECIES[sp].colour}"><i class="gb-box" aria-hidden="true"></i><span><b>${esc(BASE_SPECIES[sp].name)}</b></span></button>`; }).join('');
        body = `<div class="gb-sec"><h4>Arten <small>1–${LIMITS.arten}, abwechselnd</small></h4><div class="gk2-arten">${arten}</div></div>
          <div class="gb-num"><span>Anzahl</span><div class="gb-step"><button type="button" class="gb-pm" data-act="anz" data-d="-1"${o.anzahl <= LIMITS.anzahl[0] ? ' disabled' : ''} aria-label="weniger">−</button><b class="gb-val">${o.anzahl}</b><button type="button" class="gb-pm" data-act="anz" data-d="1"${o.anzahl >= LIMITS.anzahl[1] ? ' disabled' : ''} aria-label="mehr">+</button></div></div>
          <div class="gb-field"><span>Stufe</span><div class="gb-seg" role="group" aria-label="Stufe">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<button type="button" class="gb-opt${o.stufe === n ? ' sel' : ''}" data-act="stufe" data-v="${n}" aria-pressed="${o.stufe === n}">${n}</button>`).join('')}</div></div>`;
        break;
      }
      case 'geheimnis':
        body = `<div class="gb-field"><span>Aussehen</span>${seg('aussehen', AUSSEHEN, AUSSEHEN_NAMEN, o.aussehen)}</div>
          <div class="gb-field"><span>Sichtbarkeit</span>${seg('sichtbarkeit', SICHTBARKEITEN, SICHTBARKEIT_NAMEN, o.sichtbarkeit)}</div>
          <label class="gb-field"><span>Text beim Finden <small data-tlen>${o.text.length}/${LIMITS.text}</small></span><textarea class="gb-input gk2-text" rows="2" maxlength="${LIMITS.text}" data-text placeholder="z. B. Hier hat ein alter Blob geschlafen …">${esc(o.text)}</textarea></label>
          <div class="gb-field"><span>Belohnung</span>${seg('belohnung', BELOHNUNGEN, BELOHNUNG_NAMEN, o.belohnung)}</div>
          ${o.belohnung === 'artefakt' ? `<div class="gb-field"><span>Artefakt</span>${seg('artefakt', ARTEFAKT_IDS, artName, o.artefakt)}</div>` : ''}
          ${o.belohnung === 'erfahrung' || o.belohnung === 'heilung' || o.belohnung === 'kristalle' ? `<div class="gb-num"><span>Menge <small>${o.belohnung === 'heilung' ? 'Lebenspunkte' : o.belohnung === 'erfahrung' ? 'Erfahrung' : 'Kristalle'}, 0–${LIMITS.menge[1]}</small></span><div class="gb-step"><button type="button" class="gb-pm" data-act="menge" data-d="-5" aria-label="weniger">−</button><input class="gb-input gk2-menge" type="number" inputmode="numeric" min="0" max="${LIMITS.menge[1]}" value="${o.menge}" data-menge aria-label="Menge"><button type="button" class="gb-pm" data-act="menge" data-d="5" aria-label="mehr">+</button></div></div>` : ''}
          <p class="gb-hint">Kennung: ${esc(o.id)}</p>`;
        break;
      case 'strahlstein': case 'fangpflanze': body = `<p class="gb-hint">${wirkung[o.typ]}</p>`; break;
      case 'meteor': body = `<div class="gb-field"><span>Artefakt im Meteor</span>${seg('artefakt', ARTEFAKT_IDS, artName, o.artefakt)}</div>`; break;
      case 'felsen': body = `<div class="gb-field"><span>Größe</span>${seg('groesse', FELS_GROESSEN, FELS_NAMEN, o.groesse)}</div>`; break;
      case 'deko': body = `<div class="gb-field"><span>Art</span>${seg('art', DEKO_ARTEN, DEKO_NAMEN, o.art)}</div>`; break;
      case 'landeplatz': body = `<p class="gb-hint">Hier landet der Blob. Es gibt immer genau einen; mit „Auswählen“ ziehen verschiebt ihn.</p>`; break;
      case 'raupe': body = `<p class="gb-hint">Die Riesenraupe liegt quer über etwa fünf Kästchen und versperrt den Weg. Es gibt höchstens eine.</p>`; break;
      default: body = `<p class="gb-hint">Mit „Auswählen“ ziehen verschiebt es.</p>`;
    }
    return `<div class="gk2-selhead">${chip(g.farbe, g.z)}<span class="gb-htxt"><b>${esc(OBJEKT_NAMEN[o.typ])}</b><small>Kästchen ${o.cx + 1} / ${o.cz + 1}</small></span>
        ${o.typ === 'landeplatz' ? '' : '<button type="button" class="gb-btn gb-danger" data-act="odel">Löschen</button>'}
        <button type="button" class="gb-x" data-act="sel-zu" aria-label="Schließen">×</button></div>
      <div class="gk2-selbody">${body}</div>`;
  };
  const selObj = (): KartenObjekt | null => (ui.sel && work ? objektAt(work, ui.sel.cx, ui.sel.cz) : null);
  const refreshSel = () => {
    const o = selObj();
    if (!o) ui.sel = null;
    selBox.toggleAttribute('hidden', !o);
    selBox.innerHTML = o ? selHtml(o) : '';
  };
  const select = (c: At | null) => { ui.sel = c && work && objektAt(work, c.cx, c.cz) ? c : null; ui.textBefore = null; refreshSel(); paint(); };

  const renderIo = () => {
    io.toggleAttribute('hidden', !ui.ioOpen);
    io.innerHTML = ui.ioOpen ? `<h3>Export / Import</h3>
      <p class="gb-hint">Alle Karten als Text. Zum Übernehmen Text einfügen und „Übernehmen“ tippen – er wird immer bereinigt; Unsinn ändert nichts.</p>
      <textarea class="gb-io" data-iotext spellcheck="false" aria-label="Karten als Text">${esc(exportKarten())}</textarea>
      <div class="gb-row"><button type="button" class="gb-btn" data-act="copy">Kopieren</button><button type="button" class="gb-btn" data-act="import">Übernehmen</button></div>` : '';
  };
  const renderAll = () => { renderTop(); renderPane(); refreshSel(); renderIo(); renderCount(); paint(); };

  // ------------------------------------------------------------ Malen mit Finger, Maus, Stift
  const pointers = new Map<number, { x: number; y: number }>();
  let stroke: null | { before: string; last: At | null; id: number; kind: 'mal' | 'pan' | 'move'; sx: number; sy: number; vx: number; vy: number } = null;
  let pinch: null | { d: number; mx: number; my: number; zoom: number; px: number; py: number } = null;
  let space = false;

  const lineCells = (a: At, b: At): At[] => {
    const out: At[] = [], n = Math.max(Math.abs(b.cx - a.cx), Math.abs(b.cz - a.cz));
    for (let i = 1; i <= n; i++) out.push({ cx: Math.round(a.cx + ((b.cx - a.cx) * i) / n), cz: Math.round(a.cz + ((b.cz - a.cz) * i) / n) });
    return out;
  };
  /** what the tool does on one cell (inside a stroke) */
  const apply = (c: At, first: boolean) => {
    const k = work!;
    switch (merk.tool) {
      case 'pinsel': malen(k, c.cx, c.cz, merk.boden, merk.pinsel); break;
      case 'radierer': {
        if (entferneObjekt(k, c.cx, c.cz, merk.pinsel) && ui.sel && !objektAt(k, ui.sel.cx, ui.sel.cz)) { ui.sel = null; refreshSel(); }
        else if (first && merk.pinsel === 1 && objektAt(k, c.cx, c.cz)?.typ === 'landeplatz') say('Der Landeplatz bleibt. Verschieb ihn mit „Auswählen“.', 'warn');
        break;
      }
      case 'fuellen': if (first) fuellen(k, c.cx, c.cz, merk.boden); break;
      case 'objekt': {
        const there = objektAt(k, c.cx, c.cz);
        if (there) { if (first) select(c); break; }
        const many = ['sporenpflanze', 'stengel', 'deko', 'felsen'].includes(merk.objekt);
        if (!first && !many) break;
        const o = neuesObjekt(merk.objekt, c.cx, c.cz, k);
        if (!setzeObjekt(k, o)) {
          if (first) {
            const grund: Partial<Record<ObjektTyp, string>> = {
              spawn: `Höchstens ${LIMITS.spawns} Spawnpunkte.`, geheimnis: `Höchstens ${LIMITS.geheimnisse} Geheimnisse.`,
              strahlstein: `Höchstens ${LIMITS.strahlsteine} Strahlsteine.`, fangpflanze: `Höchstens ${LIMITS.fangpflanzen} Fangpflanzen.`,
            };
            say(k.objekte.length >= LIMITS.objekte ? 'Die Karte ist voll.' : grund[o.typ] ?? 'Hier geht das nicht.', 'warn');
          }
          break;
        }
        if (!many || first) { ui.sel = c; refreshSel(); }
        if (merk.objekt === 'landeplatz' || merk.objekt === 'raupe') say(merk.objekt === 'landeplatz' ? 'Landeplatz versetzt (es gibt genau einen).' : 'Raupe versetzt (es gibt höchstens eine).', 'good');
        break;
      }
      default: break;
    }
  };
  const local = (ev: PointerEvent) => { const b = box(); return { x: ev.clientX - b.l, y: ev.clientY - b.t }; };
  const onDown = (ev: PointerEvent) => {
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { canvas.setPointerCapture?.(ev.pointerId); } catch { /* not every pointer can be captured */ }
    ev.preventDefault?.();
    canvas.focus?.({ preventScroll: true });
    if (pointers.size === 2) {
      // a second finger: what the first began is undone, the two fingers zoom and move
      if (stroke?.kind === 'mal' && stroke.before !== snap()) { work = JSON.parse(stroke.before) as Karte | null; refreshSel(); renderCount(); }
      stroke = null;
      const [a, b] = [...pointers.values()], bx = box();
      pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - bx.l, my: (a.y + b.y) / 2 - bx.t, zoom: view.zoom, px: view.px, py: view.py };
      paint();
      return;
    }
    if (pointers.size > 2) return;
    const p = local(ev);
    const panning = merk.tool === 'hand' || space || ev.button === 1;
    if (panning) { stroke = { before: '', last: null, id: ev.pointerId, kind: 'pan', sx: p.x, sy: p.y, vx: view.px, vy: view.py }; return; }
    if (ev.button !== undefined && ev.button > 0) return;
    const c = cellAt(ev.clientX, ev.clientY);
    if (!work) { say('Schalte zuerst oben „Eigene Karte“ an.', 'warn'); return; }
    if (merk.tool === 'auswahl') {
      select(c);
      stroke = { before: snap(), last: c, id: ev.pointerId, kind: 'move', sx: p.x, sy: p.y, vx: 0, vy: 0 };
      return;
    }
    stroke = { before: snap(), last: c, id: ev.pointerId, kind: 'mal', sx: p.x, sy: p.y, vx: 0, vy: 0 };
    if (c) { apply(c, true); paint(); }
  };
  const onMove = (ev: PointerEvent) => {
    if (!pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()], bx = box();
      const dd = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx = (a.x + b.x) / 2 - bx.l, my = (a.y + b.y) / 2 - bx.t;
      view.zoom = pinch.zoom; view.px = pinch.px; view.py = pinch.py;
      zoomAt(pinch.zoom * (dd / pinch.d), pinch.mx, pinch.my);
      view.px += mx - pinch.mx; view.py += my - pinch.my;
      clampView();
      paint();
      return;
    }
    if (!stroke || stroke.id !== ev.pointerId) return;
    const p = local(ev);
    if (stroke.kind === 'pan') { view.px = stroke.vx + p.x - stroke.sx; view.py = stroke.vy + p.y - stroke.sy; clampView(); paint(); return; }
    const c = cellAt(ev.clientX, ev.clientY);
    if (!c || !work || (stroke.last && c.cx === stroke.last.cx && c.cz === stroke.last.cz)) return;
    if (stroke.kind === 'move') {
      if (ui.sel && stroke.last && verschiebeObjekt(work, ui.sel, c)) { ui.sel = c; stroke.last = c; refreshSel(); paint(); }
      return;
    }
    for (const cc of stroke.last ? lineCells(stroke.last, c) : [c]) apply(cc, false);
    stroke.last = c;
    paint();
  };
  const onUp = (ev: PointerEvent) => {
    pointers.delete(ev.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    if (!stroke || stroke.id !== ev.pointerId) return;
    const s = stroke;
    stroke = null;
    if (s.kind !== 'pan' && commit(s.before)) { if (s.kind === 'move') say('Verschoben.', 'good'); }
  };
  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault?.();
    const b = box();
    zoomAt(view.zoom * Math.exp(-clampN(ev.deltaY, -300, 300) * 0.0018), ev.clientX - b.l, ev.clientY - b.t);
  };
  canvas.addEventListener('pointerdown', onDown as EventListener);
  canvas.addEventListener('pointermove', onMove as EventListener);
  canvas.addEventListener('pointerup', onUp as EventListener);
  canvas.addEventListener('pointercancel', onUp as EventListener);
  canvas.addEventListener('wheel', onWheel as EventListener, { passive: false });
  const onResize = () => paint();
  window.addEventListener('resize', onResize);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  ro?.observe(wrap);

  // ------------------------------------------------------------ Knöpfe
  const setTool = (t: Tool) => { merk.tool = t; renderPane(); };
  const switchPlanet = (id: string) => {
    weltFlush();
    flush();
    merk.planet = id;
    merk.station = null;
    ui.confirm = false;
    view.zoom = 1; view.px = 0; view.py = 0;
    laden();
    renderAll();
  };
  /** Gespräch 2: auf eine Station desselben Planeten wechseln (null = die ganze Planetenkarte) */
  const switchStation = (id: string | null) => {
    weltFlush();
    flush();
    merk.station = id;
    ui.confirm = false;
    view.zoom = 1; view.px = 0; view.py = 0;
    laden();
    renderAll();
  };
  const onClick = (ev: Event) => {
    const t = ev.target as Element;
    if (f.besideClick(t)) return;
    const b = t.closest<HTMLElement>('[data-back]');
    if (b) { flush(); f.leave(b); return; }
    const a = t.closest<HTMLElement>('[data-act]');
    if (!a || f.leaving || (a as HTMLButtonElement).disabled || a.hasAttribute('disabled')) return;
    const v = a.dataset.v ?? '';
    const o = selObj();
    switch (a.dataset.act) {
      case 'tab': if (v === 'karte' || v === 'groesse' || v === 'welt') { merk.tab = v; audio.play('tap', 0.5, 1.05); renderPane(); } break;
      case 'planet': if (PLANETS.some((p) => p.id === v) && v !== merk.planet) { audio.play('tap', 0.5, 1.05); switchPlanet(v); } break;
      case 'station': { const next = v && stationenVon(merk.planet).some((s) => s.id === v && s.aktiv) ? v : null; if (next !== merk.station) { audio.play('tap', 0.5, 1.05); switchStation(next); } break; }
      case 'an': {
        const before = snap();
        if (!work) { work = copy(vorlage()); say('Eigene Karte an – sie beginnt als Kopie der Werkskarte.', 'good'); }
        else { work.an = !work.an; say(work.an ? 'Eigene Karte an.' : 'Eigene Karte aus – deine Zeichnung bleibt, gespielt wird die Werkskarte.', work.an ? 'good' : ''); }
        audio.play('tap', 0.6, work.an ? 1.15 : 0.9);
        commit(before);
        renderAll();
        break;
      }
      case 'werk': case 'leer': {
        const before = snap(), keep = work?.an ?? true;
        work = a.dataset.act === 'werk' ? copy(vorlage()) : leereKarte(work?.breite ?? WERK.breite, work?.hoehe ?? WERK.hoehe);
        work.an = keep;
        ui.sel = null;
        commit(before);
        audio.play('reveal', 0.35, 1.1);
        const [x, y] = centre(a); fx.burst(x, y, VIOLETT, 14, 220);
        say(a.dataset.act === 'werk' ? 'Werkskarte übernommen. Rückgängig geht.' : 'Leere Karte: nur Gras und der Landeplatz.', 'good');
        renderAll();
        break;
      }
      case 'reset': ui.confirm = true; audio.play('tap', 0.5, 0.9); renderTop(); break;
      case 'no': ui.confirm = false; renderTop(); break;
      case 'reset-ja': {
        const before = snap();
        work = null; ui.confirm = false; ui.sel = null;
        commit(before);
        flush();
        audio.play('crack', 0.4, 0.8);
        say(`${ortName()} spielt wieder die Werkskarte.`, 'good');
        renderAll();
        break;
      }
      case 'io': ui.ioOpen = !ui.ioOpen; flush(); audio.play('tap', 0.5); renderTop(); renderIo(); break;
      case 'copy': {
        const text = exportKarten();
        const n = navigator as Navigator | undefined;
        if (n?.clipboard?.writeText) n.clipboard.writeText(text).then(() => say('Kopiert.', 'good'), () => say('Kopieren ging nicht – markier den Text selbst.', 'warn'));
        else say('Kopieren ging nicht – markier den Text selbst.', 'warn');
        break;
      }
      case 'import': {
        const ta = root.querySelector<HTMLTextAreaElement>('[data-iotext]');
        flush();
        const r = importKarten(ta?.value ?? '');
        if (!r) { say('Das ist kein Kartentext. Nichts geändert.', 'bad'); audio.play('crack', 0.4, 0.7); break; }
        merk.verlauf.clear();
        laden();
        say('Übernommen (bereinigt).', 'good');
        audio.play('reveal', 0.35, 1.1);
        renderAll();
        break;
      }
      case 'tool': if (TOOLS.some(([id]) => id === v)) { audio.play('tap', 0.45, 1.05); setTool(v as Tool); } break;
      case 'boden': if ((BODEN_LIST as readonly string[]).includes(v)) { merk.boden = v as Boden; if (merk.tool !== 'fuellen') merk.tool = 'pinsel'; audio.play('tap', 0.4, 1.1); renderPane(); } break;
      case 'pinsel': merk.pinsel = Number(v) === 3 ? 3 : Number(v) === 5 ? 5 : 1; audio.play('tap', 0.4); renderPane(); break;
      case 'objekt': if ((OBJEKT_TYPEN as readonly string[]).includes(v)) { merk.objekt = v as ObjektTyp; audio.play('tap', 0.4, 1.1); renderPane(); } break;
      case 'undo': step('undo'); break;
      case 'redo': step('redo'); break;
      case 'gr': {
        if (!work) break;
        const id = v === 'hoehe' ? 'hoehe' : 'breite', dd = Number(a.dataset.d) || 0;
        resize(id === 'breite' ? work.breite + dd : work.breite, id === 'hoehe' ? work.hoehe + dd : work.hoehe);
        break;
      }
      case 'gr-werk': if (work) resize(WERK.breite, WERK.hoehe); break;
      case 'wseg': { const p = a.dataset.p ?? ''; if (p === 'klima.teilchen' || p === 'welt.tagNacht.modus') { welt(p, v); audio.play('tap', 0.4); renderPane(); } break; }
      case 'ueberall': welt('welt.strahlung.ueberall', !profileOf(merk.planet).welt.strahlung.ueberall); audio.play('tap', 0.5); renderPane(); break;
      case 'welt-werk': {
        const fac = factoryProfile(merk.planet);
        updatePlanets((dd) => { const p = dd.planets[merk.planet]; if (p) { p.klima = fac.klima; p.welt = fac.welt; } });
        audio.play('tap', 0.5, 0.9);
        say('Wetter & Umwelt wie ab Werk.', 'good');
        renderPane();
        break;
      }
      // the selected object
      case 'sel-zu': select(null); break;
      case 'odel': if (o && o.typ !== 'landeplatz') { change((k) => { const x = objektAt(k, o.cx, o.cz); k.objekte = k.objekte.filter((y) => y !== x); }); select(null); audio.play('tap', 0.5, 0.8); } break;
      case 'oset': {
        const key = a.dataset.k ?? '';
        if (!o) break;
        change((k) => {
          const x = objektAt(k, o.cx, o.cz) as unknown as Record<string, unknown> | null;
          if (!x || !(key in x)) return;
          const lists: Record<string, readonly string[]> = { aussehen: AUSSEHEN, sichtbarkeit: SICHTBARKEITEN, belohnung: BELOHNUNGEN, artefakt: ARTEFAKT_IDS, groesse: FELS_GROESSEN, art: DEKO_ARTEN };
          if (lists[key]?.includes(v)) x[key] = v;
          if (key === 'belohnung' && v !== 'keine' && v !== 'artefakt' && !Number(x.menge)) x.menge = v === 'heilung' ? 30 : 20;
        }, true);
        audio.play('tap', 0.4, 1.1);
        break;
      }
      case 'art': {
        if (o?.typ !== 'spawn' || !(ARTEN as string[]).includes(v)) break;
        const has = o.arten.includes(v as Species);
        if (has && o.arten.length <= 1) { say('Mindestens eine Art bleibt.', 'warn'); break; }
        if (!has && o.arten.length >= LIMITS.arten) { say(`Höchstens ${LIMITS.arten} Arten je Spawnpunkt.`, 'warn'); break; }
        change((k) => { const x = objektAt(k, o.cx, o.cz); if (x?.typ === 'spawn') x.arten = has ? x.arten.filter((s) => s !== v) : [...x.arten, v as Species]; }, true);
        audio.play('tap', 0.4, 1.1);
        break;
      }
      case 'anz': if (o?.typ === 'spawn') { change((k) => { const x = objektAt(k, o.cx, o.cz); if (x?.typ === 'spawn') x.anzahl = clampN(x.anzahl + (Number(a.dataset.d) || 0), LIMITS.anzahl[0], LIMITS.anzahl[1]); }, true); audio.play('tap', 0.4); } break;
      case 'stufe': if (o?.typ === 'spawn') { change((k) => { const x = objektAt(k, o.cx, o.cz); if (x?.typ === 'spawn') x.stufe = clampN(Number(v) || 1, 1, 10); }, true); audio.play('tap', 0.4); } break;
      case 'menge': if (o?.typ === 'geheimnis') { change((k) => { const x = objektAt(k, o.cx, o.cz); if (x?.typ === 'geheimnis') x.menge = clampN(x.menge + (Number(a.dataset.d) || 0), LIMITS.menge[0], LIMITS.menge[1]); }, true); audio.play('tap', 0.4); } break;
    }
  };
  const resize = (b: number, h: number) => {
    if (!work) return;
    const nb = clampN(Math.round(b), LIMITS.breite[0], LIMITS.breite[1]), nh = clampN(Math.round(h), LIMITS.hoehe[0], LIMITS.hoehe[1]);
    if (nb === work.breite && nh === work.hoehe) return;
    const before = snap(), n0 = work.objekte.length;
    work = groesseAendern(work, nb, nh);
    if (ui.sel && !objektAt(work, ui.sel.cx, ui.sel.cz)) ui.sel = null;
    view.zoom = 1; view.px = 0; view.py = 0;
    commit(before);
    const lost = n0 - work.objekte.length;
    if (lost > 0) say(`${lost} Objekt${lost === 1 ? '' : 'e'} lag${lost === 1 ? '' : 'en'} außerhalb und ${lost === 1 ? 'ist' : 'sind'} weg. Rückgängig geht.`, 'warn');
    audio.play('tap', 0.4);
    renderPane(); refreshSel(); renderCount(); renderTop();
  };

  // the world rules: straight into the planet profile (short wait while a slider moves)
  const pending = new Map<string, unknown>();
  let weltN = 0;
  const weltFlush = () => {
    if (!pending.size) return;
    const list = [...pending];
    pending.clear();
    updatePlanets((dd) => { const p = dd.planets[merk.planet] as unknown as Record<string, unknown> | undefined; if (p) for (const [path, val] of list) setPath(p, path, val); });
  };
  const welt = (path: string, val: unknown, wait = false) => {
    pending.set(path, val);
    if (!wait) { weltFlush(); return; }
    const n = ++weltN;
    f.later(160, () => { if (n === weltN) weltFlush(); });
  };

  const onInput = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('[data-w]')) {
      const path = el.dataset.w ?? '';
      if (el.getAttribute('type') === 'color') { welt(path, el.value, true); return; }
      const val = Number(el.value);
      if (!Number.isFinite(val)) return;
      const r = REGLER.find((x) => x.p === path);
      const lab = root.querySelector(`[data-wv="${path}"]`);
      if (lab) lab.textContent = `${de(val)}${r?.unit ?? ''}`;
      if (path === 'welt.wind.richtung') { const rt = root.querySelector('[data-rt]'); if (rt) rt.textContent = richtungText(val); }
      welt(path, val, true);
      return;
    }
    if (el.matches?.('[data-gr]')) {
      const txt = root.querySelector('[data-grtxt]');
      if (txt && work) {
        const b = el.dataset.gr === 'breite' ? Number(el.value) : work.breite, h = el.dataset.gr === 'hoehe' ? Number(el.value) : work.hoehe;
        txt.textContent = `${b} × ${h} Kästchen = ${de(b * ZELLE)} × ${de(h * ZELLE)} m (loslassen übernimmt)`;
      }
      return;
    }
    if (el.matches?.('[data-text]')) {
      const o = selObj();
      if (o?.typ !== 'geheimnis') return;
      if (ui.textBefore === null) ui.textBefore = snap();
      o.text = el.value.slice(0, LIMITS.text);
      const tl = root.querySelector('[data-tlen]');
      if (tl) tl.textContent = `${o.text.length}/${LIMITS.text}`;
      return;
    }
  };
  const onChange = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('[data-gr]') && work) {
      const n = Number(el.value);
      resize(el.dataset.gr === 'breite' ? n : work.breite, el.dataset.gr === 'hoehe' ? n : work.hoehe);
      return;
    }
    if (el.matches?.('[data-w]')) { weltFlush(); return; }
    if (el.matches?.('[data-text]')) {
      const before = ui.textBefore;
      ui.textBefore = null;
      if (before !== null && commit(before)) { flush(); refreshSel(); }
      return;
    }
    if (el.matches?.('[data-menge]')) {
      const o = selObj();
      if (o?.typ !== 'geheimnis') return;
      const n = Number(el.value);
      change((k) => { const x = objektAt(k, o.cx, o.cz); if (x?.typ === 'geheimnis') x.menge = Number.isFinite(n) ? clampN(Math.round(n), LIMITS.menge[0], LIMITS.menge[1]) : x.menge; }, true);
    }
  };

  // ------------------------------------------------------------ Tasten: nichts davon erreicht das Spiel
  const typing = (t: EventTarget | null) => !!(t as Element | null)?.matches?.('input, textarea, select, [contenteditable="true"]');
  const shortcut = (ev: KeyboardEvent) => {
    if (typing(ev.target)) return false;
    const mod = ev.ctrlKey || ev.metaKey, k = (ev.key ?? '').toLowerCase();
    if (mod && k === 'z') { ev.preventDefault?.(); step(ev.shiftKey ? 'redo' : 'undo'); return true; }
    if (mod && k === 'y') { ev.preventDefault?.(); step('redo'); return true; }
    if (ev.key === ' ' && !mod) { ev.preventDefault?.(); space = true; return true; }
    return false;
  };
  const onRootKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      if (ui.sel && !typing(ev.target)) { ev.preventDefault?.(); select(null); }
      else if (ui.confirm) { ev.preventDefault?.(); ui.confirm = false; renderTop(); }
      return; // Esc goes on to the frame (back to the area)
    }
    if (/^F\d+$/.test(ev.key ?? '')) return;
    if (!(ev.target as Element | null)?.matches?.('button')) shortcut(ev);
    else if ((ev.ctrlKey || ev.metaKey) && /^[zy]$/i.test(ev.key ?? '')) shortcut(ev);
    ev.stopPropagation();
  };
  const onWinKey = (ev: KeyboardEvent) => { if (ev.target === document.body) shortcut(ev); };
  const onWinKeyUp = (ev: KeyboardEvent) => { if (ev.key === ' ') space = false; };
  const onRootKeyUp = (ev: KeyboardEvent) => { if (ev.key === ' ') space = false; if (!/^F\d+$/.test(ev.key ?? '') && ev.key !== 'Escape') ev.stopPropagation(); };
  root.addEventListener('keydown', onRootKey as EventListener);
  root.addEventListener('keyup', onRootKeyUp as EventListener);
  window.addEventListener('keydown', onWinKey);
  window.addEventListener('keyup', onWinKeyUp);
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.classList.add('gm-beg', 'gm-kart');

  laden();
  renderAll();
  audio.play('reveal', 0.22, 1.1);
  f.later(380, () => { const card = root.querySelector('.gm-card'); if (card) fx.trace(card, '#7affd8', 0.8, 0.5, 0, 'overlay'); });
  f.later(900, () => root.querySelector('.gk2-col')?.classList.remove('first'));
  (root.querySelector('.gm-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    if (stopped) return;
    weltFlush();
    flush();
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    f.stop();
    ro?.disconnect();
    canvas.removeEventListener('pointerdown', onDown as EventListener);
    canvas.removeEventListener('pointermove', onMove as EventListener);
    canvas.removeEventListener('pointerup', onUp as EventListener);
    canvas.removeEventListener('pointercancel', onUp as EventListener);
    canvas.removeEventListener('wheel', onWheel as EventListener);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onWinKey);
    window.removeEventListener('keyup', onWinKeyUp);
    root.removeEventListener('keydown', onRootKey as EventListener);
    root.removeEventListener('keyup', onRootKeyUp as EventListener);
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    root.classList.remove('gm-beg', 'gm-kart');
  };
}

