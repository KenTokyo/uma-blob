/** The start lobby: the blob's board terminal before a run (it replaces the title picture).
 *
 * This file is the controller. The HUD opens an overlay for it (`Hud.title`), `mount` builds the screen into that overlay and hands back
 * the function that stops everything again, so nothing runs while the lobby is closed: the terminal line, the entrance sparks and the
 * plug-ins are stopped there, and the CSS loops end because the element is removed.
 *
 * The planet choice lives here: the arrows, a swipe on the planet (the plug-in asks for it with `view.go`), the dots and the arrow keys all end in
 * `choose`, which changes the name, the line, the "offen / gesperrt" pill, the lock plaque, the dots and the "Starten" button, lets the terminal
 * say a word and tells the plug-ins. A locked planet cannot be started: the button shows a padlock and answers with a hint in the terminal.
 *
 * Where others attach:
 *   - the planet stage (`.lob-stage`, `data-stage`): the 3D planet (src/ui/lobby3d.ts) is a plug-in; it puts its canvas on the stage, calls
 *     `view.hidePlaceholder()` once it draws, and learns about the arrows through `view.onPlanet`. The planets themselves are `PLANETS` in lobbydata.ts.
 *   - the tiles (`TILES` in lobbydata.ts): a tile with an action loses its "bald" sign and a tap runs the action instead of the terminal notice.
 *     Every tile has one from the start: the help opens its sheet, all the others ask `hooks.page` for their preview page
 *     (src/ui/lobbyseiten.ts, one module per page in src/ui/seiten/). The alien workshop is no player tile: it lives in the game master's area.
 *   - the game master (`hooks.gm`, src/ui/gm.ts): no button shows the way. Holding the brand for about 1.2 s (a ring fills; letting go or moving away
 *     stops it) or Ctrl/Cmd+Shift+G on a desk asks the HUD for the game master's area (the code sheet first, unless this device is unlocked). `setAction(id, open)` swaps a tile's page for another; `null` takes it away (the tile
 *     shows "bald" and the terminal says what is coming).
 *   - the player (`setProfile`, `setWallet`): name, level, unlocked blobs, points and crystals.
 * "Starten" opens the station choice. Only "Los" in the following hero choice starts the run. Auftrag 005 Schritt 2: die Karte mit den sieben
 * verbundenen Stationen steht direkt in der Planetenansicht; eine dort gewählte Station führt über „Starten“ → Heldenwahl dorthin. */
import { openStartwahl, type Startwahl } from './startwahl.ts';
import { nimmStart, setzeStart } from '../game/spielmodi.ts';
import { ersteSpielbareStation, gegnerName, onStationen, onStationenGm, planetAbgeschlossen, stationAbschliessenById, stationGlobusPos, stationKonfigById, stationOffen, stationStatus, stationenVon, type StationDef } from '../game/stationen.ts';
import { GRAD_IDS, GRAD_INFO, ZIEL_IDS, ZIEL_INFO, zusatzZielFuer, galaxieById, galaxieMaxSterne, galaxieOffen, galaxieSchwelleText, galaxieSterne, galaxienSichtbar, planetInGalaxieOffen, planetSperrText, planetSterne, planetZiele, versuchAktuell, versuchStarten, zeitlimitFuer, type PlanetGrad } from '../game/galaxien.ts';
import { npcBesuchSchluessel } from '../game/npcflow.ts';
import { mountNpcFlow, type NpcFlowHandle } from './npcdialog.ts';
import { stationKurz, stationTypFarbe, stationTypIcon, stationTypName, stationZeile } from './stationenui.ts';
import type { Audio } from '../audio/audio.ts';
import { ICON, type Portraits } from './icons.ts';
import { dnaKonto, onDna } from '../game/dna.ts';
import type { UiFx } from './uivfx/fx.ts';
import { CURRENCIES, PLANETS, START_STATE, TERMINAL, TILES, canStart, planetTitle, standStempel, stepIndex, stepsTo, tileAlone, tileSlot, unlockHint, type CurrencyId, type LobbyState, type PlanetDef, type TileDef, type TileId } from './lobbydata.ts';
import { CURRENCY_ICON, TILE_ICON, chevron, lock, speaker } from './lobbyicons.ts';
import { planetMarkup } from './lobbyplanet.ts';
import { openHeldenwahl } from './heldenwahl.ts';
import { HEROES, currentHero } from '../game/helden.ts';
import { reloadFresh } from './updates.ts';
import './lobby.css';

export interface LobbyHooks {
  /** the big button: closes the lobby and starts the run, as "Landen" always did */
  start(): void;
  /** the hidden way to the game master (holding the brand, Ctrl/Cmd+Shift+G): the code sheet or, when this device is unlocked, the area itself */
  gm(): void;
  /** the settings sheet; "Fertig" brings the player back here */
  settings(): void;
  /** the short help "So spielst du" */
  help(): void;
  /** the preview page of a tile (src/ui/lobbyseiten.ts); its "Zurück" brings the player back here */
  page(id: TileId): void;
}

export interface LobbyDeps { audio: Audio; fx: UiFx; art: Portraits; hooks: LobbyHooks }

/** what a plug-in gets each time the lobby is built */
export interface LobbyView {
  /** the planet stage: put the 3D planet in here */
  readonly stage: HTMLElement;
  /** the planet that is chosen now */
  readonly planet: PlanetDef;
  /** its place in `PLANETS` */
  readonly index: number;
  /** the stand-in planet steps aside (the 3D planet has taken over) */
  hidePlaceholder(): void;
  /** ... and comes back (the 3D planet cannot draw any more) */
  showPlaceholder(): void;
  /** another planet was chosen (arrows, swipe, dots or keys); `dir` is -1 / +1 for the way the arrow pointed, 0 for a jump */
  onPlanet(fn: (planet: PlanetDef, index: number, dir: number) => void): void;
  /** ask for the next (+1) or the previous (-1) planet, as a swipe on the planet does */
  go(dir: number): void;
  /** the terminal prints a short line */
  say(text: string): void;
  /** a station was chosen in the planet view: turn the planet by this many degrees (shortest way) */
  onTurn(fn: (degrees: number) => void): void;
  /** Gespräch 11 (Fassung 62): Breite der gewählten Station (Grad) – der Globus kippt dorthin */
  onPitch(fn: (latDegrees: number) => void): void;
  /** the lobby switched between planet overview and planet view */
  onView(fn: (planetView: boolean) => void): void;
}
/** may return a function that is called when the lobby goes away (stop drawing there) */
export type LobbyPlugin = (view: LobbyView) => void | (() => void);

interface Live { stop(): void; paint(): void; zeigePlanet(i: number): void }

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const nice = (n: number) => n.toLocaleString('de-DE');
/** up to twelve stations share one ring; more share two or three interleaved rings so no marker has to overlap another */
const ORBIT_ONE_RING_MAX = 12, ORBIT_TWO_RING_MAX = 20;
const ringTotal = (n: number) => (n <= ORBIT_ONE_RING_MAX ? 1 : n <= ORBIT_TWO_RING_MAX ? 2 : 3);
const ringOfStation = (i: number, n: number) => (ringTotal(n) === 1 ? 0 : i % ringTotal(n));
const ringCountFor = (ring: number, n: number) => {
  const k = ringTotal(n);
  return ring >= k ? 0 : Math.floor((n - 1 - ring) / k) + 1;
};
const ringLocal = (i: number, n: number) => Math.floor(i / ringTotal(n));
/** the second and third ring sit half a step between the outer markers */
const ringAngle = (ring: number, local: number, count: number) => (ring === 0 ? 0 : 180 / Math.max(1, count)) + local * 360 / Math.max(1, count);
const nearestTurn = (current: number, target: number) => target + Math.round((current - target) / 360) * 360;
const orbitTargetAngle = (defs: StationDef[], sel: StationDef | undefined): number => {
  if (!defs.length) return 0;
  const at = sel ? defs.find((d) => d.id === sel.id) ?? sel : defs[0];
  return -stationGlobusPos(at, defs.length).lon;
};
const ART_NAME: Record<string, string> = { sterne: 'Sterne', glut: 'Glutkern', zeit: 'Zeitperle' };
const subOf = (t: TileDef, s: Readonly<LobbyState>) => (typeof t.sub === 'function' ? t.sub(s) : t.sub);
const planetGehoertZuId = (id: string): string => galaxienSichtbar().find((g) => g.planeten.includes(id))?.id ?? '';

/** "Stand 13.12. 16:40": when this build was made (vite writes the time in, vite.config.ts); the tools in Node have none */
const STAMP = standStempel(typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : undefined);
/** how long the brand has to be held for the game master */
export const GM_HOLD_MS = 1200;
/** the ring that fills round the brand while it is held (a capsule drawn with one stroke; CSS lets its dash run out in GM_HOLD_MS) */
const HOLD_RING = '<svg class="lob-hold" viewBox="0 0 230 64" preserveAspectRatio="none" aria-hidden="true"><rect x="3" y="3" width="224" height="58" rx="29" pathLength="100"/></svg>';

/** what the sound button gives back when it switches the sound on again: the music setting from before */
let musicBefore = false;

export class Lobby {
  private state: LobbyState = { ...START_STATE };
  private actions = new Map<TileId, () => void>();
  private plugs = new Set<LobbyPlugin>();
  private at = 0;
  private live: Live | null = null;
  private d: LobbyDeps;
  /** Auftrag 005: gewählte Station je Planet (Nummer, nicht Index; Kennung bleibt stabil) */
  private stationPlanet: string | null = null;
  private stationId: string | null = null;
  private stationNr = 1;
  private vorauswahl: string | null = null;
  private manualStation = false;
  private stationBlocked: number | null = null;
  /** Auftrag 007: zweite Stufe (Planet geöffnet) und der Drehwinkel des Stationenrings */
  private planetView = false;
  private orbitTurn = 0;
  private orbitPlanet: string | null = null;
  /** Overnight 01: Universum/Galaxie-Übersicht (Overlay über der bisherigen Planetenübersicht) und gewählter Schwierigkeitsgrad */
  private gx: { ebene: 'universum' | 'galaxie'; galaxie: string } | null = null;
  private grad: PlanetGrad = 'leicht';

  constructor(d: LobbyDeps) {
    this.d = d;
    // the real sheet, then a preview page for every other tile
    this.actions.set('hilfe', () => d.hooks.help());
    for (const t of TILES) if (!this.actions.has(t.id)) this.actions.set(t.id, () => d.hooks.page(t.id));
  }

  get isOpen() { return !!this.live; }
  /** what the lobby knows about the player now (the preview pages read the name and the wallet from it) */
  get player(): Readonly<LobbyState> { return this.state; }
  /** the planet that is chosen now */
  get planet() { return PLANETS[this.at]; }

  /** „Weiter“ im Ergebnis wählt beim nächsten Aufbau einmalig die Folgestation aus. */
  stationVorauswaehlen(id: string) { this.vorauswahl = id; }

  zeigePlanet(id: string) {
    const i = PLANETS.findIndex((p) => p.id === id);
    if (i < 0 || i === this.at) return;
    if (this.live) this.live.zeigePlanet(i);
    else this.at = i;
  }

  setProfile(p: Partial<Pick<LobbyState, 'name' | 'level' | 'blobs'>>) { Object.assign(this.state, p); this.live?.paint(); }
  setWallet(w: Partial<Record<CurrencyId, number>>) { Object.assign(this.state, w); this.live?.paint(); }
  /** gives a tile its page; `null` takes it away again (the tile shows "bald" once more) */
  setAction(id: TileId, action: (() => void) | null) {
    if (action) this.actions.set(id, action); else this.actions.delete(id);
    this.live?.paint();
  }
  /** a plug-in runs each time the lobby is built; the returned function undoes it again. */
  plug(fn: LobbyPlugin) { this.plugs.add(fn); return () => { this.plugs.delete(fn); }; }

  /** Konfiguration der Station (GM-Name/Typ, sonst Werk) – für Karte und Status */
  private stationCfg(_planet: string, def: StationDef) {
    return stationKonfigById(def.id) ?? def.werk;
  }
  /** Auswahl für einen Planeten vorbereiten: stabile Stations-ID bevorzugen, sonst erste spielbare Station */
  private ensureStation(reset: boolean) {
    const pl = this.planet, defs = stationenVon(pl.id);
    this.stationPlanet = pl.id;
    const ziel = this.vorauswahl && defs.find((d) => d.id === this.vorauswahl);
    this.vorauswahl = null;
    if (ziel && pl.open && stationOffen(pl.id, ziel.nr)) {
      this.planetView = true;
      this.gx = null;
      this.stationId = ziel.id;
      this.stationNr = ziel.nr;
      this.manualStation = true;
      this.stationBlocked = null;
      return;
    }
    if (!defs.length) { this.stationId = null; this.stationNr = 1; this.stationBlocked = null; return; }
    const cur = this.stationId ? defs.find((d) => d.id === this.stationId) : null;
    if (!reset && cur && stationOffen(pl.id, cur.nr)) {
      this.stationNr = cur.nr;
      return;
    }
    this.stationNr = ersteSpielbareStation(pl.id);
    this.stationId = defs.find((d) => d.nr === this.stationNr)?.id ?? defs[0].id;
    this.manualStation = false;
    this.stationBlocked = null;
  }
  /** welche Station gerade gewählt ist (stabile Kennung vor Nummer, sonst die erste) */
  private selectedStation(pl: PlanetDef): StationDef | undefined {
    const defs = stationenVon(pl.id);
    return (this.stationId ? defs.find((d) => d.id === this.stationId) : undefined) ?? defs.find((d) => d.nr === this.stationNr) ?? defs[0];
  }
  /** zuletzt gespielter Planet (Abkürzung zum Farmen) – nur eine kleine lokale Erinnerung, kein Spielstand */
  private zuletztGespielt(): string | null {
    try { const v = globalThis.localStorage?.getItem('ab.zuletztgespielt.v1') ?? null; return v && PLANETS.some((p) => p.id === v) ? v : null; } catch { return null; }
  }
  private merkeZuletzt(id: string) { try { globalThis.localStorage?.setItem('ab.zuletztgespielt.v1', id); } catch { /* egal */ } }

  /** Overnight 01: Universum (drei Galaxien mit lokal verdienten Sternen und konkreter Sperrbedingung) und Galaxie (fünf Planeten) */
  private gxHtml(): string {
    if (!this.gx || this.planetView) return '';
    if (this.gx.ebene === 'universum') {
      const karten = galaxienSichtbar().map((g) => {
        const sterne = galaxieSterne(g.id), max = galaxieMaxSterne(g.id);
        const offen = galaxieOffen(g.id);
        const bed = galaxieSchwelleText(g.id);
        const beitrag = g.beitragende.map((id) => galaxieById(id)?.name ?? id).join(' + ');
        return `<button type="button" class="lob-gx-card${offen ? ' offen' : ' zu'}" data-lob="gx-galaxie" data-v="${esc(g.id)}" data-offen="${offen}" style="--a:${g.farben.staub};--b:${g.farben.riss};--c:${g.farben.bogen};--bg:${g.farben.hintergrund}" aria-label="${esc(g.name)}: ${sterne} von ${max} Sternen, ${offen ? 'offen' : esc(bed)}">
          <span class="lob-gx-art" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="lob-gx-nr">${g.nummer}</span>
          <strong class="lob-gx-name">${esc(g.name)}</strong>
          <span class="lob-gx-stars">${esc(g.name)} <b>${sterne}/${max}</b></span>
          <small class="lob-gx-thema">${esc(g.thema)}</small>
          <span class="lob-gx-state">${offen ? 'Offen' : `🔒 ${esc(bed)}`}</span>
          ${!offen && beitrag ? `<small class="lob-gx-from">zählt: ${esc(beitrag)}</small>` : ''}
        </button>`;
      }).join('');
      const last = this.zuletztGespielt(); const lastPl = last ? PLANETS.find((p) => p.id === last) : null;
      return `<section class="lob-gx lob-gx-universum" data-gx="universum" aria-label="Universum">
        <header class="lob-gx-head"><div><h2>Universum</h2><small>Wähle eine Galaxie – Sterne öffnen die nächste.</small></div><button type="button" class="lob-gx-x" data-lob="gx-close" aria-label="Universum schließen">×</button></header>
        <div class="lob-gx-cards">${karten}</div>
        ${lastPl ? `<button type="button" class="lob-gx-last" data-lob="gx-last" data-id="${esc(lastPl.id)}">Zuletzt gespielt: <b>${esc(lastPl.name)}</b></button>` : ''}
      </section>`;
    }
    const g = galaxieById(this.gx.galaxie);
    if (!g) { this.gx = null; return ''; }
    const sterne = galaxieSterne(g.id), max = galaxieMaxSterne(g.id);
    const planeten = g.planeten.map((pid) => {
      const def = PLANETS.find((p) => p.id === pid); if (!def) return '';
      const offen = planetInGalaxieOffen(pid); const st = planetSterne(pid);
      const bed = planetSperrText(pid);
      const done = planetAbgeschlossen(pid);
      return `<button type="button" class="lob-gx-planet${offen ? ' offen' : ' zu'}${done ? ' fertig' : ''}" data-lob="gx-planet" data-v="${esc(pid)}" data-offen="${offen}" style="--p-glow:${def.look.glow};--p-mid:${def.look.mid};--p-dark:${def.look.dark}" aria-label="${esc(def.name)}: ${st} von 9 Sternen, ${offen ? (done ? 'abgeschlossen' : 'offen') : esc(bed)}">
        <span class="lob-gx-ball" aria-hidden="true"></span>
        <strong>${esc(def.name)}</strong>
        <span class="lob-gx-pstars">${'★'.repeat(Math.min(9, st))}${'☆'.repeat(Math.max(0, 9 - st))}</span>
        <small>${st}/9 Sterne · ${offen ? (done ? 'abgeschlossen' : 'offen') : esc(bed || 'gesperrt')}</small>
      </button>`;
    }).join('');
    const ms = g.meilensteine.map((m) => `<span class="lob-gx-ms${sterne >= m.schwelle ? ' on' : ''}" title="${esc(m.belohnung)}">${m.schwelle} · ${esc(m.belohnung)}</span>`).join('');
    return `<section class="lob-gx lob-gx-galaxy" data-gx="galaxie" data-galaxie="${esc(g.id)}" style="--a:${g.farben.staub};--b:${g.farben.riss};--c:${g.farben.bogen};--bg:${g.farben.hintergrund}" aria-label="Galaxie ${esc(g.name)}">
      <header class="lob-gx-head">
        <button type="button" class="lob-gx-back" data-lob="gx-back" aria-label="Zurück zum Universum">‹ Universum</button>
        <div><h2>${esc(g.name)} <small>${sterne}/${max} Sterne</small></h2><small>${esc(g.thema)} · ${esc(galaxieSchwelleText(g.id))}</small></div>
        <button type="button" class="lob-gx-x" data-lob="gx-close" aria-label="Übersicht schließen">×</button>
      </header>
      <div class="lob-gx-planets">${planeten || '<p class="lob-gx-empty">Keine Planeten in dieser Galaxie.</p>'}</div>
      <div class="lob-gx-milestones">${ms}</div>
    </section>`;
  }

  /** Overnight 01: Grad-Wahl und die drei Ziele des gewählten Grades, sichtbar vor dem Start */
  private gradHtml(pl: PlanetDef): string {
    if (!pl.open && !galaxieOffen(planetGehoertZuId(pl.id))) return '';
    const g = GRAD_INFO[this.grad], limit = zeitlimitFuer(pl.id);
    const ziele = planetZiele(pl.id, this.grad);
    const zusatz = zusatzZielFuer(pl.id);
    const zielTxt = (id: 'sieg' | 'zeit' | 'zusatz') => id === 'zeit' ? `In ${limit} s Kampfzeit` : id === 'zusatz' ? zusatz.text + (zusatz.ersatz ? ` (${zusatz.ersatz})` : '') : ZIEL_INFO.sieg.text;
    const aktuell = versuchAktuell(pl.id, this.grad);
    const sterne = planetSterne(pl.id);
    return `<div class="lob-gradbar" data-gradbar data-grad="${this.grad}">
      <div class="lob-gradbtns" role="group" aria-label="Schwierigkeitsgrad">${GRAD_IDS.map((id) => `<button type="button" class="lob-gradbtn${id === this.grad ? ' sel' : ''}" data-lob="grad" data-v="${id}" aria-pressed="${id === this.grad}" style="--gc:${GRAD_INFO[id].farbe}">${esc(GRAD_INFO[id].name)}</button>`).join('')}</div>
      <div class="lob-goals" aria-label="Ziele ${esc(g.name)}">
        ${ZIEL_IDS.map((id) => `<span class="lob-goal${ziele[id] ? ' done' : ''}" data-goal="${id}">${ziele[id] ? '✓' : '○'} ${esc(zielTxt(id))}</span>`).join('')}
        <small class="lob-gradnote">${esc(g.text)} ${aktuell?.laeuft ? '· Versuch läuft' : ''} · ${sterne}/9 Sterne auf ${esc(pl.name)}</small>
      </div>
      <button type="button" class="lob-attempt" data-lob="attempt" data-tone="#ffd35a" title="Vollständiger Planetenversuch ab Station 1">Planetenversuch starten · ${esc(g.name)}</button>
    </div>`;
  }

  /** die Planetenansicht der zweiten Stufe: Planet im Zentrum, Stationen als räumlich getrennte Punkte auf dem Ring */
  private orbitHtml(pl: PlanetDef): string {
    const defs = stationenVon(pl.id);
    if (!defs.length) return '';
    const n = defs.length;
    const sel = this.selectedStation(pl);
    const rings = Array.from({ length: ringTotal(n) }, (_, i) => i);
    const ringHtml = rings.map((ring) => {
      const count = ringCountFor(ring, n);
      let local = 0;
      const buttons = defs.map((def, i) => {
        if (ringOfStation(i, n) !== ring) return '';
        const li = local++;
        const pos = stationGlobusPos(def, n);
        const cfg = this.stationCfg(pl.id, def), zustand = stationStatus(pl.id, def.nr), on = def.id === sel?.id;
        const line = stationZeile(def.nr, n, cfg.name, zustand, cfg.typ), tone = stationTypFarbe(cfg.typ);
        const zeichen = zustand === 'gesperrt' ? lock()
          : zustand === 'abgeschlossen' ? '<i class="lob-st-check" aria-hidden="true">✓</i>' : '<i class="lob-st-dot" aria-hidden="true"></i>';
        return `<button type="button" class="lob-station${on ? ' sel' : ''}" data-lob="station" data-nr="${def.nr}" data-id="${esc(def.id)}" data-zustand="${zustand}" data-typ="${cfg.typ}" data-tone="${tone}" data-i="${i}" data-lat="${pos.lat}" data-lon="${pos.lon}" style="--c:${tone};--a:${pos.lon}deg;--lat:${pos.lat}deg" aria-pressed="${on}" aria-disabled="${!pl.open || zustand === 'gesperrt'}" aria-label="${esc(line)}" title="${esc(line)}">`
          + `<span class="lob-st-nr">${def.nr}</span><span class="lob-st-ico" aria-hidden="true">${stationTypIcon(cfg.typ)}</span><small class="lob-st-state" aria-hidden="true">${zeichen}</small><span class="lob-st-name">${esc(cfg.name)}</span></button>`;
      }).join('');
      return `<div class="lob-orbit-ring" data-ring="${ring}" data-count="${count}">${buttons}</div>`;
    }).join('');
    return `<div class="lob-orbit" data-orbit data-count="${n}" data-rings="${rings.length}" data-dense="${n >= 10 && n <= ORBIT_ONE_RING_MAX ? 1 : 0}">${ringHtml}</div>`;
  }
  /** die Stationskarte der zweiten Stufe: klarer Rückweg und Statuszeile „Station x/n · Name · Zustand · Typ“ */
  private stationRouteHtml(pl: PlanetDef): string {
    const defs = stationenVon(pl.id), n = defs.length;
    if (!n) return `<section class="lob-route" data-route data-open="${pl.open}" data-count="0" aria-label="Stationskarte ${esc(planetTitle(pl))}"><div class="lob-route-head"><button type="button" class="lob-back" data-lob="back" data-tone="#b8fff0" aria-label="Zurück zur Planetenübersicht"><span aria-hidden="true">‹</span> Zurück</button><span class="lob-route-lab">Stationen <small>0</small></span><span class="lob-route-status" data-station-status role="status">Keine Stationen</span></div></section>`;
    const cur = this.selectedStation(pl) ?? defs[0];
    this.stationId = cur.id; this.stationNr = cur.nr;
    const cfg = this.stationCfg(pl.id, cur);
    const status = stationZeile(cur.nr, n, cfg.name, stationStatus(pl.id, cur.nr), cfg.typ);
    const gegner = cfg.typ === 'npc' ? 'NPC-Begegnung · kein Kampf'
      : cfg.gegner.slice(0, 5).map((g) => `${gegnerName(g.typ)} L${g.level}`).join(' · ') + (cfg.gegner.length > 5 ? ' …' : '');
    const beute = cfg.typ === 'npc' ? 'Dialog · Begegnung'
      : cfg.artefakte.map((a) => `${ART_NAME[a] ?? a}${cfg.drop[a] < 100 ? ` ${Math.round(cfg.drop[a])}%` : ''}`).join(' · ') + ` · ${cfg.mutationen.length} Mutationen`;
    const info = `<div class="lob-st-info" data-station-info><span><small>Gegner</small>${esc(gegner)}</span><span><small>Beute</small>${esc(beute)}</span></div>`;
    return `<section class="lob-route" data-route data-open="${pl.open}" data-count="${n}" aria-label="Stationskarte ${esc(planetTitle(pl))}">
      <div class="lob-route-head">
        <button type="button" class="lob-back" data-lob="back" data-tone="#b8fff0" aria-label="Zurück zur Planetenübersicht"><span aria-hidden="true">‹</span> Zurück</button>
        <span class="lob-route-lab">Stationen <small>${n}</small></span>
        <button type="button" class="lob-st-arrow" data-lob="st-prev" data-tone="#b8fff0" aria-label="Vorige Station" title="Vorige Station"><span aria-hidden="true">‹</span></button>
        <button type="button" class="lob-st-arrow" data-lob="st-next" data-tone="#b8fff0" aria-label="Nächste Station" title="Nächste Station"><span aria-hidden="true">›</span></button>
        ${pl.open ? `<button type="button" class="lob-expedition" data-lob="expedition" data-tone="#7affd8" title="Expedition ab Station 1">${n === 1 ? 'Expedition' : `Alle ${n} am Stück`}</button>` : ''}
        <span class="lob-route-status" data-station-status role="status">${esc(status)}</span>
      </div>
      ${info}
      ${this.gradHtml(pl)}
    </section>`;
  }
  private startButtonHtml(pl: PlanetDef): string {
    const ok = canStart(pl);
    return `<button class="lob-go${ok ? '' : ' locked'}" type="button" data-go data-tone="#ff7ab0" aria-disabled="${!ok}"><span class="lob-go-face"><span class="lob-go-skin" aria-hidden="true"><i></i></span><span class="lob-go-text"><span class="lob-go-ico" data-goico>${ok ? ICON.play() : lock()}</span>Starten</span></span></button>`;
  }
  /** den Ring vor dem Aufbau auf die gewählte Station ausrichten */
  private prepareOrbit() {
    if (!this.planetView) return;
    const pl = this.planet, defs = stationenVon(pl.id);
    if (!defs.length) return;
    if (this.orbitPlanet !== pl.id) { this.orbitTurn = 0; this.orbitPlanet = pl.id; }
    const sel = this.selectedStation(pl);
    this.orbitTurn = nearestTurn(this.orbitTurn, orbitTargetAngle(defs, sel));
  }

  private html(on: boolean) {
    const s = this.state, pl = this.planet, art = this.d.art, n = TILES.length;
    const detail = this.planetView;
    const heroId = currentHero(), hero = HEROES[heroId], heroPic = art.heroes?.[heroId] ?? art.hero;
    const tiles = TILES.map((t, i) => {
      const slot = tileSlot(i, n);
      return `<button class="lob-tile${tileAlone(i, n) ? ' lob-alone' : ''}${this.actions.has(t.id) ? '' : ' soon'}" type="button" data-tile="${t.id}" data-tone="${t.colour}" style="--c:${t.colour};--i:${i};--col:${slot.col};--row:${slot.row}">`
        + `<span class="lob-ico">${TILE_ICON[t.id](art)}</span><span class="lob-txt"><b>${t.name}</b><small>${esc(subOf(t, s))}</small></span><em class="lob-soon">bald</em></button>`;
    }).join('');
    const wallet = CURRENCIES.map((c) => `<button class="lob-cur glass" type="button" data-cur="${c.id}" data-tone="${c.colour}" style="--c:${c.colour}" aria-label="${c.name}: ${nice(s[c.id])}">`
      + `<span class="lob-cico">${CURRENCY_ICON[c.id]()}</span><span class="lob-num"><b data-n>${nice(s[c.id])}</b><small>${c.name}</small></span></button>`).join('')
      // Gespräch 11 (Fassung 66): die aktuelle DNA steht neben den Kristallen; sie kommt aus dem DNA-Konto (src/game/dna.ts), nicht aus dem Lobby-Stand
      + (() => { const d = dnaKonto(); return `<button class="lob-cur glass" type="button" data-dna data-tone="#7ee9ff" style="--c:#7ee9ff" aria-label="DNA: ${nice(d)}">`
        + `<span class="lob-cico">${ICON.dna()}</span><span class="lob-num"><b data-n>${nice(d)}</b><small>DNA</small></span></button>`; })();
    // the dots under the planet: one per planet, the chosen one lies long and glows; a locked planet's dot is dimmer
    const dots = PLANETS.map((p, i) => `<button class="lob-dot${i === this.at ? ' on' : ''}${p.open ? '' : ' shut'}" type="button" data-lob="goto" data-i="${i}" data-tone="${p.look.glow}" style="--c:${p.look.glow}" aria-label="${esc(planetTitle(p))}${p.open ? '' : ' (gesperrt)'}"${i === this.at ? ' aria-current="true"' : ''}><i></i></button>`).join('');
    const done = pl.open && planetAbgeschlossen(pl.id);
    const statusLabel = !pl.open ? 'gesperrt' : done ? 'abgeschlossen' : 'offen';
    const viewAttrs = detail
      ? ' data-view="planet" class="lob-stage orbit"'
      : ` data-view="planets" class="lob-stage" data-lob="planet" tabindex="0" aria-label="${esc(pl.name)} öffnen"`;
    const viewName = detail ? planetTitle(pl) : pl.name;
    const detailHtml = detail ? this.stationRouteHtml(pl) : '';
    const orbitHtml = detail ? this.orbitHtml(pl) : '';
    const startHtml = detail && stationenVon(pl.id).length ? this.startButtonHtml(pl) : '';
    const ringCount = detail ? ringTotal(stationenVon(pl.id).length) : 1;
    return `<div class="lob-bg" aria-hidden="true"></div>
      <div class="lob-body" role="main" aria-label="Start-Lobby">
        <header class="lob-head">
          <div class="lob-profile glass"><span class="lob-avatar" data-hero-pic style="--h:${hero.look.skin};--hd:${hero.look.deep};--hh:${hero.look.heart}"><img src="${heroPic}" alt=""></span><span class="lob-who"><b data-name>${esc(s.name)}</b><span class="lob-meta"><em data-level>Stufe ${s.level}</em><em class="lob-picked" data-picked title="Gewählter Blob: ${esc(hero.name)}"><i></i>${esc(hero.name)}</em></span></span></div>
          <div class="lob-wallet" role="group" aria-label="Währungen">${wallet}</div>
          <div class="lob-brand" data-gm-hold aria-hidden="true">UMA <b>Blob</b>${HOLD_RING}</div>
          <div class="lob-tools">
            <button class="lob-universe" type="button" data-lob="universe" data-tone="#b46cff" aria-label="Universum öffnen">Universum</button>
            <button class="lob-orb${on ? '' : ' off'}" type="button" data-lob="sound" data-tone="#ffd9ee" aria-pressed="${on}" aria-label="${on ? 'Ton ausschalten' : 'Ton einschalten'}">${speaker(on)}</button>
            <button class="lob-orb" type="button" data-lob="settings" data-tone="#ffd9ee" aria-label="Einstellungen">${ICON.gear()}</button>
          </div>
        </header>
        <div class="lob-main" style="--rows:${tileSlot(0, n).rows}">
          <div class="lob-center">
            <section class="lob-screen" data-view="${detail ? 'planet' : 'planets'}" aria-label="${detail ? 'Stationen wählen' : 'Planeten wählen'}">
              <div class="lob-console">
                <span class="lob-leds" aria-hidden="true"><i></i><i></i><i></i></span>
                <p class="lob-type"><span class="lob-sr" role="status" data-said></span><span aria-hidden="true"><b>&gt;</b> <span data-type></span><i class="lob-caret"></i></span></p>
              </div>
              <div${viewAttrs} data-stage data-planet="${pl.id}" data-open="${pl.open}" data-rings="${ringCount}" style="--p-glow:${pl.look.glow};--orbit-turn:${this.orbitTurn}deg">
                <button class="lob-arrow" type="button" data-lob="prev" data-tone="#b8fff0" aria-label="Voriger Planet"${detail ? ' hidden' : ''}>${chevron('left')}</button>
                ${planetMarkup(pl)}
                <button class="lob-arrow" type="button" data-lob="next" data-tone="#b8fff0" aria-label="Nächster Planet"${detail ? ' hidden' : ''}>${chevron('right')}</button>
                <i class="lob-corner tl"></i><i class="lob-corner tr"></i><i class="lob-corner bl"></i><i class="lob-corner br"></i>
                <div class="lob-lock${pl.open ? '' : ' on'}" data-lock><span class="lob-lock-ico">${lock()}</span><span class="lob-lock-txt" data-lockhint>${esc(unlockHint(pl))}</span></div>
                <div class="lob-dots" role="group" aria-label="Planeten"${detail ? ' hidden' : ''}>${dots}</div>
                <div class="lob-orbit-slot" data-orbit-slot>${orbitHtml}</div>
              </div>
              <div class="lob-gx-slot" data-gx-slot>${this.gxHtml()}</div>
              <div class="lob-name"${detail ? '' : ' data-lob="planet"'}><b data-pname>${esc(viewName)}</b><p><span class="lob-open${pl.open ? '' : ' shut'}${done ? ' done' : ''}"><i></i>${statusLabel}</span><small data-psub>${pl.sub}</small></p></div>
              <div class="lob-route-slot" data-route-slot>${detailHtml}</div>
            </section>
            <div class="lob-action-slot" data-action-slot>${startHtml}</div>
          </div>
          ${tiles}
        </div>
        <footer class="lob-foot"><span class="lob-mark" data-gm-hold aria-hidden="true">UMA <b>Blob</b>${HOLD_RING}</span><small class="lob-stamp" data-stamp>${esc(STAMP)}</small>
          <button class="lob-reload glass" type="button" data-lob="reload">Neu laden</button></footer>
      </div>`;
  }

  /** Builds the lobby into `root` (the overlay the HUD opened). `quick`: the player comes back from a sheet, so the build-up is short and the terminal does not type.
   * Returns the function that stops everything the lobby started. */
  mount(root: HTMLElement, quick = false): () => void {
    this.live?.stop();
    const d = this.d, { audio, fx } = d;
    const fine = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
    const soundOn = () => audio.sfxOn || audio.musicOn;
    root.dataset.leave = '620';
    root.classList.toggle('quick', quick);
    this.ensureStation(!quick);
    this.prepareOrbit();
    root.innerHTML = this.html(soundOn());
    root.dataset.view = this.planetView ? 'planet' : 'planets';
    const one = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
    const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
    const stage = one('[data-stage]');
    const refreshGx = () => {
      const slot = root.querySelector<HTMLElement>('[data-gx-slot]');
      if (slot) slot.innerHTML = this.gxHtml();
      root.classList.toggle('gx-open', !!this.gx);
    };
    refreshGx();

    const timers = new Set<number>();
    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    };

    // ---- the terminal line: types, then waits; a notice goes back to the quiet line after a while
    const typed = one('[data-type]'), said = one('[data-said]'), line = one('.lob-type');
    let typing = 0, revert = 0, follow = 0;
    const idle = () => TERMINAL.idle(this.planet);
    const say = (text: string, o: { instant?: boolean; back?: number; tone?: string } = {}) => {
      window.clearInterval(typing);
      window.clearTimeout(revert);
      window.clearTimeout(follow);
      said.textContent = text;
      if (o.tone) line.style.setProperty('--tone', o.tone); else line.style.removeProperty('--tone');
      line.classList.remove('flash');
      if (!o.instant) { void line.offsetWidth; line.classList.add('flash'); }
      if (o.instant) typed.textContent = text;
      else {
        let k = 0;
        typed.textContent = '';
        typing = window.setInterval(() => {
          typed.textContent = text.slice(0, ++k);
          if (k >= text.length) { window.clearInterval(typing); typing = 0; }
        }, 24);
      }
      if (o.back) revert = window.setTimeout(() => say(idle()), o.back);
    };
    if (quick) say(idle(), { instant: true });
    else { say(TERMINAL.greeting); follow = window.setTimeout(() => say(idle()), 2200); }

    // ---- sound button
    const paintSound = () => {
      const b = one('[data-lob="sound"]'), on = soundOn();
      b.innerHTML = speaker(on);
      b.classList.toggle('off', !on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Ton ausschalten' : 'Ton einschalten');
    };
    const toggleSound = () => {
      if (soundOn()) { musicBefore = audio.musicOn; audio.setSfx(false); audio.setMusic(false); }
      else { audio.setSfx(true); audio.setMusic(musicBefore); audio.play('xp', 0.8); }
      paintSound();
    };

    // ---- zweite Stufe (Auftrag 007): Planet im Zentrum, Stationen als räumlich getrennte Punkte auf dem Ring
    const turnFns: ((degrees: number) => void)[] = [];
    const pitchFns: ((latDegrees: number) => void)[] = [];
    const viewFns: ((planetView: boolean) => void)[] = [];
    const paintNameStatus = () => {
      const pl = this.planet, done = pl.open && planetAbgeschlossen(pl.id);
      one('[data-pname]').textContent = this.planetView ? planetTitle(pl) : pl.name;
      one('[data-psub]').textContent = pl.sub;
      const open = one('.lob-open');
      open.classList.toggle('shut', !pl.open);
      open.classList.toggle('done', done);
      open.lastChild!.textContent = !pl.open ? 'gesperrt' : done ? 'abgeschlossen' : 'offen';
    };
    const setViewChrome = (on: boolean) => {
      const pl = this.planet;
      root.dataset.view = on ? 'planet' : 'planets';
      const screenEl = one('.lob-screen');
      screenEl.dataset.view = on ? 'planet' : 'planets';
      stage.dataset.view = on ? 'planet' : 'planets';
      stage.classList.toggle('orbit', on);
      stage.dataset.rings = on ? String(ringTotal(stationenVon(pl.id).length)) : '1';
      stage.style.setProperty('--orbit-turn', `${this.orbitTurn}deg`);
      const nameEl = one('.lob-name');
      if (on) {
        stage.removeAttribute('data-lob'); stage.removeAttribute('tabindex'); stage.removeAttribute('aria-label');
        nameEl.removeAttribute('data-lob');
        for (const el of all('.lob-arrow')) el.setAttribute('hidden', '');
        one('.lob-dots').setAttribute('hidden', '');
      } else {
        stage.setAttribute('data-lob', 'planet'); stage.setAttribute('tabindex', '0'); stage.setAttribute('aria-label', `${pl.name} öffnen`);
        nameEl.setAttribute('data-lob', 'planet');
        for (const el of all('.lob-arrow')) el.removeAttribute('hidden');
        one('.lob-dots').removeAttribute('hidden');
      }
      for (const fn of viewFns) fn(on);
    };
    const applyOrbit = (defs: StationDef[], sel: StationDef | undefined, animate: boolean) => {
      if (!defs.length) return;
      const target = orbitTargetAngle(defs, sel);
      const next = nearestTurn(this.orbitTurn, target), delta = next - this.orbitTurn;
      this.orbitTurn = next; this.orbitPlanet = this.planet.id;
      stage.style.setProperty('--orbit-turn', `${next}deg`);
      const lat = sel ? stationGlobusPos(sel, defs.length).lat : 0;
      if (animate && Math.abs(delta) > 0.01) for (const fn of turnFns) fn(delta);
      for (const fn of pitchFns) fn(lat);
    };
    // Stationskarte (Auftrag 005, seit 007 über dem Planeten): Auswahl, Statuszeile, Pfeiltasten und Sprung zu gesperrten Stationen
    const refreshRoute = (animateOrbit = false) => {
      if (!this.planetView) return;
      const pl = this.planet, defs = stationenVon(pl.id), slot = root.querySelector<HTMLElement>('[data-route-slot]'), orbitSlot = root.querySelector<HTMLElement>('[data-orbit-slot]');
      if (!defs.length) {
        this.stationId = null; this.stationNr = 1; this.stationPlanet = pl.id; this.stationBlocked = null;
        if (slot) slot.innerHTML = this.stationRouteHtml(pl);
        if (orbitSlot) orbitSlot.innerHTML = '';
        const action = root.querySelector<HTMLElement>('[data-action-slot]');
        if (action) action.innerHTML = '';
        paintStation(); paintNameStatus(); return;
      }
      const cur = this.stationId ? defs.find((d) => d.id === this.stationId) : null;
      if (this.stationPlanet !== pl.id) {
        this.stationPlanet = pl.id; this.stationNr = ersteSpielbareStation(pl.id);
        this.stationId = defs.find((d) => d.nr === this.stationNr)?.id ?? defs[0].id; this.manualStation = false; this.stationBlocked = null;
      } else if (cur && stationOffen(pl.id, cur.nr)) {
        this.stationNr = cur.nr;
      } else if (this.manualStation || !cur) {
        this.stationNr = ersteSpielbareStation(pl.id);
        this.stationId = defs.find((d) => d.nr === this.stationNr)?.id ?? defs[0].id;
        this.manualStation = false; this.stationBlocked = null;
      }
      const sel = this.selectedStation(pl) ?? defs[0];
      this.stationId = sel.id; this.stationNr = sel.nr;
      stage.dataset.rings = String(ringTotal(defs.length));
      applyOrbit(defs, sel, animateOrbit);
      if (slot) slot.innerHTML = this.stationRouteHtml(pl);
      if (orbitSlot) orbitSlot.innerHTML = this.orbitHtml(pl);
      paintStation();
      paintNameStatus();
    };
    const paintStation = () => {
      const pl = this.planet, defs = stationenVon(pl.id), stEl = root.querySelector<HTMLElement>('[data-station-status]');
      if (!defs.length || !stEl) return;
      const def = (this.stationId ? defs.find((d) => d.id === this.stationId) : undefined) ?? defs.find((d) => d.nr === this.stationNr) ?? defs[0];
      this.stationId = def.id; this.stationNr = def.nr;
      const cfg = this.stationCfg(pl.id, def);
      stEl.textContent = stationZeile(def.nr, defs.length, cfg.name, stationStatus(pl.id, def.nr), cfg.typ);
      for (const b of all('[data-lob="station"]')) {
        const id = b.dataset.id ?? '', on = id === this.stationId, d = defs.find((x) => x.id === id);
        b.classList.toggle('sel', on);
        b.setAttribute('aria-pressed', String(on));
        if (d) b.setAttribute('aria-disabled', String(!pl.open || stationStatus(pl.id, d.nr) === 'gesperrt'));
      }
    };
    const stationPick = (nr: number, el: HTMLElement | null, focus = false, byId?: string) => {
      if (!this.planetView) return;
      const pl = this.planet, defs = stationenVon(pl.id);
      const def = (byId ? defs.find((d) => d.id === byId) : undefined) ?? defs.find((d) => d.nr === nr);
      if (!def) return;
      const nrNow = def.nr;
      const cfg = this.stationCfg(pl.id, def), zustand = stationStatus(pl.id, nrNow);
      const line = stationZeile(nrNow, defs.length, cfg.name, zustand, cfg.typ);
      if (!pl.open) {
        this.stationBlocked = nrNow;
        audio.play('crack', 0.5, 0.62);
        say(TERMINAL.blocked(pl), { back: 4600, tone: '#ffb4c8' });
        return;
      }
      if (zustand === 'gesperrt') {
        this.stationBlocked = nrNow;
        audio.play('crack', 0.5, 0.62);
        if (el) {
          const [x, y] = centre(el);
          fx.burst(x, y, '#ff7a9a', 10, 220);
          el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
        }
        const idx = defs.findIndex((d) => d.id === def.id), prev = idx > 0 ? defs[idx - 1] : undefined;
        const voraussetzung = prev ? `Station ${prev.nr}/${defs.length}` : 'die vorherige Station';
        say(`${line} – schließe zuerst ${voraussetzung} ab.`, { back: 4600, tone: '#ffb4c8' });
        return;
      }
      this.stationPlanet = pl.id; this.stationId = def.id; this.stationNr = nrNow; this.manualStation = true; this.stationBlocked = null;
      applyOrbit(defs, def, true);
      paintStation();
      audio.play('reveal', 0.32, 1.0);
      say(`${line} · gewählt`, { back: 3600 });
      if (focus) root.querySelector<HTMLElement>(`[data-lob="station"][data-id="${def.id}"]`)?.focus?.({ preventScroll: true });
    };
    const stationStep = (dir: number, edge?: 'home' | 'end') => {
      if (!this.planetView) return false;
      const pl = this.planet;
      const open = stationenVon(pl.id).filter((d) => pl.open && stationOffen(pl.id, d.nr));
      if (!open.length) return false;
      const idx = Math.max(0, open.findIndex((d) => d.id === this.stationId));
      const next = edge === 'home' ? open[0] : edge === 'end' ? open[open.length - 1] : open[(idx + dir + open.length) % open.length];
      stationPick(next.nr, root.querySelector<HTMLElement>(`[data-lob="station"][data-id="${next.id}"]`), true, next.id);
      return true;
    };
    const enterPlanet = (el?: HTMLElement | null) => {
      if (this.planetView) return;
      const pl = this.planet;
      if (!pl.open) {
        audio.play('crack', 0.5, 0.62);
        const planetEl = root.querySelector<HTMLElement>('.lob-planet');
        if (planetEl) { planetEl.classList.remove('bump'); void planetEl.offsetWidth; planetEl.classList.add('bump'); }
        const [x, y] = centre(el ?? stage);
        fx.burst(x, y, '#ff7a9a', 12, 230);
        say(TERMINAL.arrive(pl), { back: 4600, tone: '#ffb4c8' });
        return;
      }
      this.planetView = true;
      refreshGx();
      this.merkeZuletzt(pl.id);
      if (this.orbitPlanet !== pl.id) { this.orbitTurn = 0; this.orbitPlanet = pl.id; }
      const defs = stationenVon(pl.id), sel = this.selectedStation(pl);
      if (defs.length && sel) {
        this.orbitTurn = nearestTurn(this.orbitTurn, orbitTargetAngle(defs, sel));
        this.orbitPlanet = pl.id;
      }
      setViewChrome(true);
      for (const fn of pitchFns) fn(defs.length && sel ? stationGlobusPos(sel, defs.length).lat : 0);
      one('[data-orbit-slot]').innerHTML = this.orbitHtml(pl);
      one('[data-route-slot]').innerHTML = this.stationRouteHtml(pl);
      one('[data-action-slot]').innerHTML = defs.length ? this.startButtonHtml(pl) : '';
      paintStation();
      paintNameStatus();
      const box = one('.lob-name');
      box.style.setProperty('--dir', '1'); box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap');
      audio.play('reveal', 0.35, 1.05);
      const go = root.querySelector<HTMLElement>('[data-go]');
      if (go) fx.halo(go, '#ff7ab0', 0.5, 'lobby-go', 0.12);
      say(`${pl.name}: Station wählen und starten.`, { back: 3600 });
    };
    const leavePlanet = () => {
      if (!this.planetView) return;
      this.planetView = false;
      refreshGx();
      fx.forget?.('lobby-go');
      one('[data-orbit-slot]').innerHTML = '';
      one('[data-route-slot]').innerHTML = '';
      one('[data-action-slot]').innerHTML = '';
      setViewChrome(false);
      paintNameStatus();
      const box = one('.lob-name');
      box.style.setProperty('--dir', '-1'); box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap');
      audio.play('tap', 0.8);
      say(this.gx ? 'Zurück zur Galaxie.' : 'Zurück zur Planetenübersicht.', { back: 2600 });
      try { stage.focus?.({ preventScroll: true }); } catch { /* Stand-in ohne Fokus */ }
    };

    // ---- planet choice (Übersicht): arrows, swipe, dots and keys all end in `choose`
    const listeners: ((p: PlanetDef, i: number, dir: number) => void)[] = [];
    const paintPlanet = (dir: number) => {
      const pl = this.planet;
      one('.lob-planet').outerHTML = planetMarkup(pl);
      stage.dataset.planet = pl.id;
      stage.dataset.open = String(pl.open);
      stage.style.setProperty('--p-glow', pl.look.glow);
      // the name and the line slide in from the side the planet comes from
      const box = one('.lob-name');
      box.style.setProperty('--dir', String(dir || 1));
      box.classList.remove('swap');
      void box.offsetWidth;
      box.classList.add('swap');
      paintNameStatus();
      // the plaque on the stage and the dots follow
      const plaque = one('[data-lock]');
      plaque.classList.toggle('on', !pl.open);
      plaque.classList.remove('pop');
      void plaque.offsetWidth;
      if (!pl.open) plaque.classList.add('pop');
      one('[data-lockhint]').textContent = unlockHint(pl);
      all('.lob-dot').forEach((d, i) => {
        d.classList.toggle('on', i === this.at);
        if (i === this.at) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
      });
    };
    const choose = (i: number, dir: number) => {
      if (this.planetView || i === this.at) return;
      this.at = i;
      const nextPl = this.planet, nextDefs = stationenVon(nextPl.id);
      this.stationPlanet = nextPl.id;
      this.stationNr = nextDefs.length ? ersteSpielbareStation(nextPl.id) : 1;
      this.stationId = nextDefs.find((d) => d.nr === this.stationNr)?.id ?? null;
      this.manualStation = false;
      this.stationBlocked = null;
      this.orbitPlanet = null; this.orbitTurn = 0;
      paintPlanet(dir);
      const pl = this.planet;
      // an open planet gets a bright chime (a little higher with each), a locked one a low, muted tick
      if (pl.open) audio.play('reveal', 0.3, 0.95 + 0.06 * i); else audio.play('tap', 0.35, 0.62);
      say(TERMINAL.arrive(pl), { back: 3800, tone: pl.open ? undefined : '#ffb4c8' });
      for (const fn of listeners) fn(pl, i, dir);
    };
    const turn = (dir: number) => {
      if (this.planetView) return;
      const n = PLANETS.length;
      if (n < 2) {
        const p = one('.lob-planet');
        p.style.setProperty('--dir', String(dir));
        p.classList.remove('bump');
        void p.offsetWidth;
        p.classList.add('bump');
        say(TERMINAL.onlyOne, { back: 3800 });
        return;
      }
      choose(stepIndex(this.at, dir, n), dir);
    };
    /** "Starten" on a locked planet: a dull knock, a few red sparks, a shake and the reason in the terminal */
    const blocked = (el: HTMLElement, x: number, y: number) => {
      audio.play('crack', 0.5, 0.62);
      fx.burst(x, y, '#ff7a9a', 14, 260);
      fx.flash(x, y, 70, 40, '#ff7a9a', 0.7, 0.4);
      say(TERMINAL.blocked(this.planet), { back: 4600, tone: '#ffb4c8' });
      el.classList.remove('nope');
      void el.offsetWidth;
      el.classList.add('nope');
    };

    // ---- tiles: with a page they open it, without one the terminal says what is coming
    const tile = (id: TileId, el: HTMLElement) => {
      const act = this.actions.get(id);
      if (act) { act(); return; }
      const def = TILES.find((t) => t.id === id)!;
      say(TERMINAL.soon(def), { back: 4600, tone: def.colour });
      el.classList.remove('nope');
      void el.offsetWidth;
      el.classList.add('nope');
    };

    // Both sheets handle their own keys while open.
    let wahl: Startwahl | null = null;
    let npcFlow: NpcFlowHandle | null = null;

    // the first touch has to unlock the sound (the browser asks for it)
    const wake = () => { const c = audio.context; if (!c || c.state === 'suspended') audio.unlock(); };

    /** reine NPC-Station: kein Kampf, Dialog (oder direkt „Weiter“) öffnet sich beim Betreten, Schließen führt zur Karte zurück.
     * Beim Schließen wird die Station – wie ein Kampfsieg – als geschafft gebucht (Wiederholung ändert nichts). */
    const openNpcStation = (def: StationDef) => {
      const pl = this.planet, defs = stationenVon(pl.id), cfg = this.stationCfg(pl.id, def);
      audio.play('reveal', 0.4, 1.05);
      npcFlow = mountNpcFlow(root, {
        audio, planet: pl.id, stationId: def.id, zeitpunkt: 'station',
        stationName: cfg.name, planetName: planetTitle(pl), stationNr: def.nr, stationAnzahl: defs.length,
        seed: 0, visitKey: npcBesuchSchluessel('lobby', def.id, 'station'), sim: null,
        onClose: () => {
          npcFlow = null;
          stationAbschliessenById(def.id);
          refreshRoute();
          audio.play('reveal', 0.32, 1.0);
          const cfg2 = this.stationCfg(pl.id, def);
          say(`${stationZeile(def.nr, defs.length, cfg2.name, stationStatus(pl.id, def.nr), cfg2.typ)} – zurück zur Karte.`, { back: 4200 });
        },
      });
    };

    const onClick = (ev: Event) => {
      if (npcFlow) return;
      const t = (ev.target as Element).closest<HTMLElement>('[data-go], [data-tile], [data-lob], [data-cur], [data-dna]');
      if (!t || !root.contains(t) || wahl) return;
      if (t.dataset.lob === 'reload') { reloadFresh(t as HTMLButtonElement); return; }
      wake();
      if (t.dataset.lob === 'universe') {
        this.gx = { ebene: 'universum', galaxie: 'genesis' };
        refreshGx(); audio.play('reveal', 0.35, 1.0);
        say('Universum geöffnet: drei Galaxien warten auf deine Sterne.', { back: 3600 });
        return;
      }
      if (t.dataset.lob === 'gx-close') {
        this.gx = null; refreshGx(); audio.play('tap', 0.7, 0.95); return;
      }
      if (t.dataset.lob === 'gx-back') {
        if (this.gx?.ebene === 'galaxie') { this.gx = { ebene: 'universum', galaxie: this.gx.galaxie }; refreshGx(); audio.play('tap', 0.7, 0.95); }
        else { this.gx = null; refreshGx(); }
        return;
      }
      if (t.dataset.lob === 'gx-galaxie') {
        const gid = t.dataset.v ?? '', g = galaxieById(gid);
        if (!g || !g.aktiv) return;
        if (!galaxieOffen(gid)) {
          audio.play('crack', 0.5, 0.62);
          say(`${g.name} ist noch gesperrt: ${galaxieSchwelleText(gid)}.`, { back: 4600, tone: '#ffb4c8' });
          t.classList.remove('nope'); void t.offsetWidth; t.classList.add('nope');
          return;
        }
        this.gx = { ebene: 'galaxie', galaxie: gid };
        refreshGx(); audio.play('reveal', 0.35, 1.05);
        say(`${g.name}: ${galaxieSterne(gid)}/${galaxieMaxSterne(gid)} Sterne · Planet wählen.`, { back: 3800 });
        return;
      }
      if (t.dataset.lob === 'gx-planet') {
        const pid = t.dataset.v ?? '', def = PLANETS.find((p) => p.id === pid), idx = PLANETS.findIndex((p) => p.id === pid);
        if (!def || idx < 0) return;
        if (!planetInGalaxieOffen(pid)) {
          audio.play('crack', 0.5, 0.62);
          say(`${def.name} ist noch gesperrt: ${planetSperrText(pid) || 'Schließe den vorigen Planeten ab'}.`, { back: 4600, tone: '#ffb4c8' });
          t.classList.remove('nope'); void t.offsetWidth; t.classList.add('nope');
          return;
        }
        // Galaxie-Regel kann eine Welt öffnen, die die alte globale Reihenfolge noch nicht kannte: für diese Sitzung freigeben
        if (!def.open) def.open = true;
        this.merkeZuletzt(pid);
        this.gx = { ebene: 'galaxie', galaxie: planetGehoertZuId(pid) || this.gx?.galaxie || 'genesis' };
        if (idx !== this.at) choose(idx, Math.sign(stepsTo(this.at, idx)));
        enterPlanet(root.querySelector<HTMLElement>('[data-go]'));
        return;
      }
      if (t.dataset.lob === 'gx-last') {
        const pid = t.dataset.id ?? '', def = PLANETS.find((p) => p.id === pid), idx = PLANETS.findIndex((p) => p.id === pid);
        if (!def || idx < 0) return;
        if (!planetInGalaxieOffen(pid)) {
          audio.play('crack', 0.5, 0.62);
          say(`${def.name} ist gesperrt: ${planetSperrText(pid) || 'Schließe den vorigen Planeten ab'}.`, { back: 4200, tone: '#ffb4c8' });
          return;
        }
        if (!def.open) def.open = true;
        this.gx = { ebene: 'galaxie', galaxie: planetGehoertZuId(pid) || this.gx?.galaxie || 'genesis' };
        if (idx !== this.at) choose(idx, Math.sign(stepsTo(this.at, idx)));
        enterPlanet(root.querySelector<HTMLElement>('[data-go]'));
        return;
      }
      if (t.dataset.lob === 'grad') {
        const gr = t.dataset.v;
        if (gr === 'leicht' || gr === 'mittel' || gr === 'schwer') {
          this.grad = gr; audio.play('tap', 0.6, gr === 'schwer' ? 1.15 : gr === 'mittel' ? 1.05 : 0.95);
          const slot = root.querySelector<HTMLElement>('[data-route-slot]');
          if (slot && this.planetView) slot.innerHTML = this.stationRouteHtml(this.planet);
          say(`${GRAD_INFO[gr].name}: ${zusatzZielFuer(this.planet.id).text} · Zeitlimit ${zeitlimitFuer(this.planet.id)} s Kampfzeit.`, { back: 3800 });
        }
        return;
      }
      if (t.dataset.lob === 'attempt') {
        if (!this.planetView) return;
        const pl = this.planet;
        if (!pl.open) { blocked(t, centre(t)[0], centre(t)[1]); return; }
        setzeStart({ modus: 'expedition', planet: pl.id, station: 1, grad: this.grad });
        const v = versuchAktuell(pl.id, this.grad);
        if (!v?.laeuft) versuchStarten(pl.id, this.grad);
        this.merkeZuletzt(pl.id);
        audio.play('tap', 0.8);
        showHeroes(t);
        return;
      }
      if (t.dataset.lob === 'planet') { if (!this.planetView) enterPlanet(t); return; }
      if (t.dataset.lob === 'back') { leavePlanet(); return; }
      if (t.dataset.lob === 'st-prev' || t.dataset.lob === 'st-next') {
        audio.play('tap', 0.7, 0.95);
        stationStep(t.dataset.lob === 'st-prev' ? -1 : 1);
        return;
      }
      const [x, y] = centre(t);
      if (t.hasAttribute('data-go')) {
        if (!this.planetView) return;
        if (!canStart(this.planet)) { blocked(t, x, y); return; }
        audio.play('tap', 0.8);
        fx.flash(x, y, 46, 40, '#ff7ab0', 0.7, 0.4);
        const defs = stationenVon(this.planet.id);
        if (this.stationBlocked !== null && !this.manualStation) {
          const def = defs.find((d) => d.nr === this.stationBlocked);
          if (def) {
            const cfg = this.stationCfg(this.planet.id, def);
            const prev = defs[def.nr - 2];
            say(`${stationZeile(def.nr, defs.length, cfg.name, stationStatus(this.planet.id, def.nr), cfg.typ)} – schließe zuerst ${prev ? `Station ${prev.nr}/${defs.length}` : 'die vorherige Station'} ab.`, { back: 4600, tone: '#ffb4c8' });
            audio.play('crack', 0.5, 0.62);
            t.classList.remove('nope'); void t.offsetWidth; t.classList.add('nope');
            return;
          }
        }
        const gewaehlt = (this.stationId ? defs.find((d) => d.id === this.stationId) : undefined) ?? defs.find((d) => d.nr === this.stationNr);
        if (defs.length && gewaehlt && stationOffen(this.planet.id, gewaehlt.nr) && this.stationCfg(this.planet.id, gewaehlt).typ === 'npc') {
          openNpcStation(gewaehlt);
          return;
        }
        if (defs.length && this.manualStation && gewaehlt && stationOffen(this.planet.id, gewaehlt.nr)) {
          setzeStart({ modus: 'einzelmission', planet: this.planet.id, station: gewaehlt.nr });
          showHeroes(t);
          return;
        }
        wahl = openStartwahl(root, {
          planet: this.planet, audio, from: t,
          closed: () => { wahl = null; },
          weiter: () => showHeroes(t),
        });
        return;
      }
      const tone = t.dataset.tone ?? '#ffd9ee';
      audio.play('tap', 0.8);
      fx.flash(x, y, 46, 40, tone, 0.7, 0.4);
      fx.burst(x, y, tone, 12, 240);
      if (t.dataset.lob === 'expedition') {
        if (!this.planetView || !canStart(this.planet) || !stationenVon(this.planet.id).length) return;
        setzeStart({ modus: 'expedition', planet: this.planet.id, station: 1 });
        showHeroes(t);
        return;
      }
      if (t.dataset.lob === 'station') { stationPick(Number(t.dataset.nr), t, false, t.dataset.id); return; }
      const id = t.dataset.tile as TileId | undefined;
      if (id) { tile(id, t); return; }
      if (t.hasAttribute('data-dna')) { say(TERMINAL.dna, { back: 4200, tone: '#7ee9ff' }); return; }
      const cur = CURRENCIES.find((c) => c.id === t.dataset.cur);
      if (cur) { say(TERMINAL.currency(cur), { back: 4200, tone: cur.colour }); return; }
      switch (t.dataset.lob) {
        case 'prev': turn(-1); break;
        case 'next': turn(1); break;
        case 'goto': { const i = Number(t.dataset.i); if (Number.isInteger(i) && i >= 0 && i < PLANETS.length) choose(i, Math.sign(stepsTo(this.at, i))); break; }
        case 'sound': toggleSound(); break;
        case 'settings': d.hooks.settings(); break;
      }
    };

    const showHeroes = (from: HTMLElement) => {
      const helden = openHeldenwahl(root, {
        audio, fx, from,
        go: (gx, gy) => {
          wahl = null;
          fx.forget('overlay');
          fx.burst(gx, gy, '#ffd27a', 70, 600);
          fx.flash(gx, gy, 220, 90, '#ff8ac0', 1.2, 0.7);
          d.hooks.start();
        },
        closed: () => { nimmStart(); wahl = null; },
      });
      wahl = { stop: () => { helden.stop(); nimmStart(); } };
    };
    root.addEventListener('click', onClick);

    // hover: a light tick and a soft glow, for a mouse only (a finger has no hover)
    let hovered: Element | null = null;
    const hoverable = '.lob-tile, .lob-orb, .lob-arrow, .lob-go, .lob-cur, .lob-station, .lob-back, .lob-expedition';
    const onOver = (ev: Event) => {
      if (!fine || (ev as PointerEvent).pointerType !== 'mouse') return;
      const t = (ev.target as Element).closest<HTMLElement>(hoverable);
      if (!t || t === hovered) return;
      hovered = t;
      audio.play('tap', 0.16, 1.7);
      const [x, y] = centre(t);
      fx.flash(x, y, t.offsetWidth * 0.55, t.offsetHeight * 0.55, t.dataset.tone ?? '#ffd9ee', 0.3, 0.45, 'overlay');
    };
    const onOut = (ev: Event) => {
      const t = (ev.target as Element).closest<HTMLElement>(hoverable);
      if (t && t === hovered && !t.contains((ev as PointerEvent).relatedTarget as Node | null)) hovered = null;
    };
    root.addEventListener('pointerover', onOver);
    root.addEventListener('pointerout', onOut);
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as Node;
      if (wahl || npcFlow || (t !== document.body && !root.contains(t))) return;
      // the game master's keys on a desk (never while a field of somebody else, the chat, has the focus: that is caught above)
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.key === 'g' || ev.key === 'G')) { ev.preventDefault?.(); if (!ev.repeat) d.hooks.gm(); return; }
      const active = typeof document !== 'undefined' ? document.activeElement as { closest?: (sel: string) => Element | null } | null : null;
      const targetEl = t as unknown as { closest?: (sel: string) => Element | null };
      const fromBody = t === document.body;
      if (!this.planetView) {
        // Planetenübersicht: Pfeiltasten wechseln den Planeten, Enter öffnet den gewählten Planeten (oder zeigt den Sperr-Hinweis)
        if (ev.key === 'ArrowLeft') { ev.preventDefault?.(); turn(-1); return; }
        if (ev.key === 'ArrowRight') { ev.preventDefault?.(); turn(1); return; }
        const onPlanet = targetEl?.closest?.('[data-lob="planet"]') ?? active?.closest?.('[data-lob="planet"]') ?? null;
        if (ev.key === 'Enter' && (fromBody || onPlanet)) {
          const onButton = targetEl?.closest?.('button');
          if (!onButton) { ev.preventDefault?.(); enterPlanet(onPlanet as HTMLElement | null); return; }
        }
        return;
      }
      // Planetenansicht: Esc führt zurück, Pfeiltasten/Home/End wechseln die Station, Enter am Körper startet
      if (ev.key === 'Escape') { ev.preventDefault?.(); leavePlanet(); return; }
      const hasRoute = stationenVon(this.planet.id).length > 0;
      if (hasRoute && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
        ev.preventDefault?.();
        stationStep(ev.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (hasRoute && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
        ev.preventDefault?.();
        stationStep(ev.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (hasRoute && (ev.key === 'Home' || ev.key === 'End')) {
        ev.preventDefault?.();
        stationStep(0, ev.key === 'Home' ? 'home' : 'end');
        return;
      }
      if (ev.key === 'Enter' && fromBody) { ev.preventDefault?.(); root.querySelector<HTMLElement>('[data-go]')?.click(); }
    };
    window.addEventListener('keydown', onKey);

    // ---- the build-up: a ring of light round the screen, a flare where the planet comes up, a few sparks on the tiles
    if (!quick) {
      later(780, () => {
        fx.trace(one('.lob-screen'), '#7affd8', 0.8, 0.5, 0, 'overlay');
        // the middle of the stage (the stand-in planet may be hidden by now, and the 3D one is a canvas)
        const [x, y] = centre(stage);
        fx.flare(x, y - stage.clientHeight * 0.05, 150, '#b8fff0', 0.7, 'overlay');
      });
      all('.lob-tile').forEach((el, i) => later(560 + i * 55, () => {
        const [x, y] = centre(el);
        fx.burst(x, y, el.dataset.tone ?? '#ffffff', 7, 200, 'overlay');
      }));
    }
    // the big button breathes a light (only in the planet view; it stands until the lobby closes)
    const initialGo = root.querySelector<HTMLElement>('[data-go]');
    if (initialGo) fx.halo(initialGo, '#ff7ab0', 0.5, 'lobby-go', quick ? 0.2 : 0.9);

    // ---- the hidden way to the game master: hold the brand (a ring fills); letting go, moving away or another finger stops it
    let holdTimer = 0, holdEl: HTMLElement | null = null, holdX = 0, holdY = 0;
    const holdStop = () => {
      window.clearTimeout(holdTimer);
      holdTimer = 0;
      holdEl?.classList.remove('holding');
      holdEl = null;
    };
    const onHoldDown = (ev: Event) => {
      const p = ev as PointerEvent;
      const el = (ev.target as Element).closest<HTMLElement>('[data-gm-hold]');
      if (!el || !root.contains(el) || (typeof p.button === 'number' && p.button > 0)) { holdStop(); return; }
      holdStop();
      holdEl = el; holdX = p.clientX ?? 0; holdY = p.clientY ?? 0;
      el.classList.add('holding');
      holdTimer = window.setTimeout(() => {
        const at = holdEl;
        holdStop();
        if (!at) return;
        wake();
        audio.play('reveal', 0.5, 0.8);
        const [x, y] = centre(at);
        fx.flash(x, y, 140, 60, '#7affd8', 0.8, 0.5);
        fx.burst(x, y, '#7affd8', 16, 260);
        d.hooks.gm();
      }, GM_HOLD_MS);
    };
    const onHoldMove = (ev: Event) => {
      if (!holdEl) return;
      const p = ev as PointerEvent;
      if (Math.hypot((p.clientX ?? holdX) - holdX, (p.clientY ?? holdY) - holdY) > 14) holdStop();
    };
    const onHoldEnd = () => { if (holdEl) holdStop(); };
    const onHoldOut = (ev: Event) => {
      if (!holdEl) return;
      const to = (ev as PointerEvent).relatedTarget as Node | null;
      if ((ev.target as Element).closest('[data-gm-hold]') === holdEl && !holdEl.contains(to)) holdStop();
    };
    // a long touch would open the phone's menu or pick the text: not on the brand
    const onMenu = (ev: Event) => { if ((ev.target as Element).closest?.('[data-gm-hold]')) ev.preventDefault(); };
    const HOLD_EVENTS: [string, (ev: Event) => void][] = [['pointerdown', onHoldDown], ['pointermove', onHoldMove], ['pointerup', onHoldEnd], ['pointercancel', onHoldEnd], ['pointerout', onHoldOut], ['contextmenu', onMenu]];
    for (const [type, fn] of HOLD_EVENTS) root.addEventListener(type, fn);

    // ---- plug-ins (the 3D planet)
    const current = () => this.planet;
    const atNow = () => this.at;
    const view: LobbyView = {
      stage,
      get planet() { return current(); },
      get index() { return atNow(); },
      hidePlaceholder: () => stage.classList.add('taken'),
      showPlaceholder: () => stage.classList.remove('taken'),
      onPlanet: (fn) => { listeners.push(fn); },
      onTurn: (fn) => { turnFns.push(fn); },
      onPitch: (fn) => { pitchFns.push(fn); },
      onView: (fn) => { viewFns.push(fn); },
      go: (dir) => turn(dir),
      say: (text) => say(text, { back: 3600 }),
    };
    const gone: (() => void)[] = [];
    // a plug-in that fails (the 3D planet in a browser that cannot) never takes the lobby with it: the CSS planet stays
    for (const p of this.plugs) {
      try { const g = p(view); if (typeof g === 'function') gone.push(g); }
      catch (e) { console.warn('lobby: a plug-in failed, the CSS planet stays', e); stage.classList.remove('taken'); }
    }

    // ---- when the player, the wallet or a tile's page changes while the lobby stands
    const paint = () => {
      const s = this.state;
      one('[data-name]').textContent = s.name;
      one('[data-level]').textContent = `Stufe ${s.level}`;
      for (const c of CURRENCIES) {
        const b = one(`[data-cur="${c.id}"]`);
        b.querySelector('[data-n]')!.textContent = nice(s[c.id]);
        b.setAttribute('aria-label', `${c.name}: ${nice(s[c.id])}`);
      }
      const dnaEl = one('[data-dna]');
      if (dnaEl) {
        const d = dnaKonto();
        dnaEl.querySelector('[data-n]')!.textContent = nice(d);
        dnaEl.setAttribute('aria-label', `DNA: ${nice(d)}`);
      }
      for (const el of all('[data-tile]')) {
        const t = TILES.find((v) => v.id === el.dataset.tile)!;
        el.classList.toggle('soon', !this.actions.has(t.id));
        el.querySelector('small')!.textContent = subOf(t, s);
      }
    };

    const stopStationProg = onStationen(() => { if (!wahl) { if (this.planetView) refreshRoute(); else paintNameStatus(); } });
    const stopStationGm = onStationenGm(() => { if (!wahl) { if (this.planetView) refreshRoute(); else paintNameStatus(); } });
    // die DNA kann sich auch ändern, während die Lobby offen ist (z. B. nach einer Belohnung) – der Chip folgt dem Konto
    const stopDna = onDna(paint);

    const live: Live = {
      paint,
      zeigePlanet: (i) => {
        const detail = this.planetView;
        if (detail) leavePlanet();
        choose(i, Math.sign(stepsTo(this.at, i)));
        if (detail && this.planet.open) enterPlanet();
      },
      stop: () => {
        window.clearInterval(typing);
        window.clearTimeout(revert);
        window.clearTimeout(follow);
        window.removeEventListener('keydown', onKey);
        wahl?.stop();
        wahl = null;
        npcFlow?.stop();
        npcFlow = null;
        root.removeEventListener('click', onClick);
        root.removeEventListener('pointerover', onOver);
        root.removeEventListener('pointerout', onOut);
        holdStop();
        for (const [type, fn] of HOLD_EVENTS) root.removeEventListener(type, fn);
        stopStationProg(); stopStationGm(); stopDna();
        fx.forget?.('lobby-go');
        for (const id of timers) window.clearTimeout(id);
        timers.clear();
        for (const g of gone) { try { g(); } catch (e) { console.warn('lobby: a plug-in did not stop cleanly', e); } }
        if (this.live === live) this.live = null;
      },
    };
    this.live = live;
    return live.stop;
  }
}
