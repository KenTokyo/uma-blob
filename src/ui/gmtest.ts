/** The Game Master's test bar in the middle of a run (Gespräch 6, step 1). Only on an unlocked device (`gmUnlocked()`, src/ui/gm.ts) and only while a run is
 * on (phases play / levelup / encore) a small button "GM" stands at the left edge; it opens a bar that folds away again:
 *  - Tempo: Pause, 1×, 2× (the game's own `paused` / `speed`; the HUD's slider follows; while a sheet of the game is open – the pause menu, the level-up –
 *    the bar leaves pausing to it)
 *  - UMA unverwundbar: the blob and its split ones lose no life (src/game/gmtest.ts → `sim.gm.god`); it stays on over a restart
 *  - Mutation sofort: every part of the blob with its level; a tap gives it (or one level more) through the real choice, the body follows at once
 *  - Seed: the run's seed, "Gleicher Kampf nochmal" (the same seed again, without the opening flight) and a seed to type in.
 *  - step 2 – Gegner: while the bar is open a tap on the world chooses an enemy (game.ts `enemyAt`, a mint ring under it; a tap beside one
 *    chooses nothing and does nothing else), or a tap in the list of the living ones. Its window: kind, name, level, life, blow, pace, reach, pause,
 *    way of fighting, changes – each changed live on this one enemy; the boss phase by life thirds (buttons put it there), "Leben voll", "Töten",
 *    its attack and its changes' moves on demand. "UMA greift an": each part of the blob attacks now (the chosen enemy, else the nearest).
 *  - step 4 – Boss (Steuern, above the enemies): the real boss of the planet (src/game/boss.ts) – whether it is in the run (name, phase x/y,
 *    life, seconds in the phase, the transformation), "Boss jetzt rufen" (its entrance as in the run; off once it is there), "Phase N" for
 *    each of its phases (only forward: a phase by life gets its life mark, by time / brood the life stays), its blow and each ability of the
 *    running phase on demand. Chosen in the list or by a tap, the boss's window shows the same real phases and moves (guardians keep the
 *    life thirds). The Messung gives it its own row: Grundangriff vs. Fähigkeit, per phase and per move, its brood as its helpers.
 *  - step 3 – Messung (its own tab; Tempo and unverwundbar stay above): damage and healing read live from the Sim's events (src/game/gmtest.ts
 *    `GmMeter`, fed by game.ts `gmFeed`): fight time, dealt per source with crits, taken per enemy kind / guardian with the share of plain attack,
 *    stronger attack and ability, healing, kills, the chosen enemy (its life, what it took and dealt, a verdict) and the enemies chosen before.
 *    Shown at most 4× a second (the bar's poll), only while the tab is open, by rows that are kept (no rebuild per picture).
 *    "Zurücksetzen", "Als Text kopieren" (clipboard, else the text to mark); a new run starts the counters again.
 *  - step 5 – Profile (above both tabs, folded): what is set now saved under a name (unverwundbar, Tempo, the seed or "zufällig", the parts
 *    with their levels, the Art-Änderungen, the boss to call and its start phase, the tab), the list with Laden (a profile with a seed starts
 *    the fight again with it, then parts / kinds / boss go on), Umbenennen, Überschreiben and Löschen (each asks once more), Als Text,
 *    "Beim Start" (put on at the start of every GM run), Text übernehmen (garbage changes nothing). In the enemy window "Für alle <Art>
 *    übernehmen" makes an Art-Änderung of what was changed on that one (src/game/gmtest.ts `takeForKind`; the logic of the profiles and their
 *    storage `ab.gmtest.v1`: src/game/gmtestprofile.ts).
 *  - step 6 (Gespräch 6 „Game Master hat alle Rechte“) – Lauf (Steuern, above the boss): where the run stands (Stufe x/y and what plays), one
 *    button per stage to jump to (only forward), "Abschnitt / Welle überspringen", "Level-up jetzt" (the choice comes as always), "UMA: Leben
 *    voll", "Lauf gewinnen" (asks once more; the normal end screen). Artefakte (Steuern, after the parts): one switch per artefact – given as
 *    if found (sparkle, sound, toast, its effect), taken again with a second tap – and "Alle geben"; a profile keeps them. Logic: src/game/gmtest.ts.
 * For players nothing is built: no button, nothing on the Sim. Locked again (logged out) the bar and its effect go. Keys typed in the bar never reach the game.
 * The logic lives in src/game/gmtest.ts, the look in gmtest.css (the GM room's glass and terminal). */
import './gmtest.css';
import { ARTEFACTS, PARTS, type ArtefactId, type PartId } from '../game/data.ts';
import type { Enemy, Ev, Sim } from '../game/sim.ts';
import { SOURCE_NAMES } from '../game/data.ts';
import { BEHAVIOURS, MODS_BY_SLOT, SLOT_IDS, SLOT_NAMES, modDef, type Behaviour, type ModId } from '../game/aliens.ts';
import {
  applyGmTest, blobMoves, clearGmTest, createGmTest, fillLife, foeById, foeMods, grantPart, isBoss, isGod, keepEdits, killFoe, KIND_NAMES, kindOf,
  livingFoes, MOVE_NAMES, movesOf, nudgeStat, offerFor, PART_IDS, PART_MAX, parseSeed, partLevel, phaseOf, setKind, setPhase, setStat, STAT_IDS,
  statLimits, statOf, STATS, toggleMod, triggerBlob, triggerFoe, type FoeMove, type GmTestState, type StatId,
  bossFoe, bossMoveName, bossMoves, bossPhaseBlock, bossPhaseLife, bossPhaseTo, bossRowDetail, callBoss, canCallBoss, isPlanetBoss, triggerBossMove,
  applySpeciesRules, ruleText, spName, takeForKind,
  ARTEFACT_IDS, giveAllArtefacts, hasArtefact, toggleArtefact, healNow, jumpBlock, jumpToStufe, laufBlock, laufStand, levelUpNow, skipBlock, skipSection,
  skipWhat, stufeName, winNow, type SkipResult,
  ARTEFACT_SOURCES, foeVerdict, GmMeter, HEAL_KINDS, HEAL_NAMES, HURT_KINDS, HURT_NAMES, num, SHARE_NAMES, SHARES, skillShare, type FoeLog, type Share,
} from '../game/gmtest.ts';
import { gmUnlocked } from './gm.ts';
import { BOSS_TIMES, type BossSet } from '../game/boss.ts';
import type { Species } from '../game/data.ts';
import {
  BOSS_PHASE_MAX, GmProfiles, NAME_MAX, applyProfile, bossStartPhase, captureProfile, profileText, type GmProfile,
} from '../game/gmtestprofile.ts';

/** what the bar needs of the game (src/game/game.ts `Game` has all of it; tools/gmtest-check.mts gives a stand-in) */
export interface GmTestGame {
  sim: Sim;
  readonly phase: string;
  paused: boolean;
  speed: number;
  readonly hud: { readonly blocked: boolean; close(resume?: boolean, back?: boolean): void };
  setPaused(on: boolean): void;
  restart(seed?: number): void;
  partsGrown?(colour: string): void;
  readonly audio?: { play(name: 'tap', gain?: number): void };
  /** step 2 (game.ts): the bar takes taps on the world while it is open, the enemy under a screen point, the ring under the chosen one */
  gmTap?: ((x: number, y: number) => boolean) | null;
  gmPick?: number;
  enemyAt?(x: number, y: number): number;
  /** step 3 (game.ts): the events of every step, for the counters (read only) */
  gmFeed?: ((sim: Sim, events: readonly Ev[]) => void) | null;
}

/** the phases of a run in which the bar is there */
export const GMTEST_PHASES: readonly string[] = ['play', 'levelup', 'encore'];
/** how often the bar looks at the game (ms): unlocked or not, which phase, the run's values */
export const GMTEST_POLL = 250;
/** the list of living enemies shows at most this many (the chosen one always) */
export const FOE_LIST_MAX = 24;
/** what a phase button says: a boss (guardian) has phases, a plain enemy only its life */
const PHASE_BTN: Record<1 | 2 | 3, [string, string]> = { 1: ['Phase 1', 'Leben ⅚'], 2: ['Phase 2', 'Leben ½'], 3: ['Phase 3', 'Leben < ⅓'] };
const fmt = (v: number, digits: number) => digits ? v.toFixed(digits).replace('.', ',') : String(Math.round(v));
const foeName = (e: Enemy) => e.unique?.name ?? e.def.name;
const foeKind = (e: Enemy) => e.boss ? 'Planeten-Boss' : `${e.def.name}${e.unique ? (e.unique.lead ? ' · Anführer' : ' · Wächter') : ''}${e.mini ? ' · Helfer' : ''}${e.brood ? ' · Brut des Bosses' : ''}`;
/** how a later phase of the boss begins, in words */
const triggerText = (set: BossSet, i: number) => {
  const a = set.phasen[i]?.ausloeser;
  if (!a) return '';
  return a.art === 'leben' ? `bei Leben ≤ ${fmt(a.wert, 0)} %` : a.art === 'zeit' ? `nach ${fmt(a.wert, 0)} s` : `wenn die Brut tot ist${a.wert > 0 ? ` (ab ${fmt(a.wert, 0)} s)` : ''}`;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** the buttons of the run and the artefacts (step 6) */
const LAUF_ACTS: ReadonlySet<string> = new Set(['art', 'artall', 'ljump', 'lskip', 'llevel', 'lheal', 'lwin']);
/** the buttons of the profiles section (step 5) */
const PROFILE_ACTS: ReadonlySet<string> = new Set(['pfold', 'pseed', 'pcall', 'pph', 'ptextopen', 'rmrule', 'psave', 'pimport', 'pload', 'prename', 'prenameok', 'pover', 'pdel', 'pcopy', 'pauto']);

/** the tabs of the bar: Steuern (everything of steps 1–2), Messung (step 3); Tempo and unverwundbar stand above both */
export type GmTab = 'steuern' | 'messung';
/** the damage-per-second curve: so many seconds, one small bar each */
export const SPARK_SECONDS = 30;
/** the lists of the Messung show at most so many rows each */
const MROWS_MAX = 12;

/** the Messung tab (filled by `paintMeter`): the four big numbers, the curve, then the lists */
function meterHtml(): string {
  const kpi = (k: string, label: string) => `<div class="gmt-kpi"><small>${label}</small><b data-m="${k}">0</b><span data-m="${k}rate"></span></div>`;
  return `<section class="gmt-sec gmt-meter" data-pane="messung" data-meter data-paints="0" hidden><h3>Messung</h3>
      <p class="gmt-note">Gezählt wird in Kampfzeit: Pause hält die Uhr an, 2× zählt doppelt so schnell; alle Raten je Kampfsekunde.</p>
      <div class="gmt-kpis">${kpi('time', 'Kampfzeit')}${kpi('dealt', 'Ausgeteilt')}${kpi('taken', 'Erlitten')}${kpi('heal', 'Heilung')}</div>
      <div class="gmt-spark" data-spark aria-hidden="true">${'<i></i>'.repeat(SPARK_SECONDS)}</div>
      <p class="gmt-note" data-m="spark"></p>
      <h4>Ausgeteilt je Quelle</h4>
      <div class="gmt-mrows" data-mrows="dealt"></div>
      <h4>Erlitten je Gegner</h4>
      <p class="gmt-legend" aria-hidden="true"><i class="gmt-k1"></i>${SHARE_NAMES.grund} <i class="gmt-k2"></i>${SHARE_NAMES.verstaerkt} <i class="gmt-k3"></i>${SHARE_NAMES.faehig}</p>
      <div class="gmt-mrows" data-mrows="taken"></div>
      <p class="gmt-note" data-m="kinds"></p>
      <h4>Heilung</h4>
      <div class="gmt-mrows" data-mrows="heal"></div>
      <h4>Gewählter Gegner</h4>
      <div class="gmt-mfoe" data-mfoe>
        <p class="gmt-note" data-m="foe"></p>
        <div class="gmt-mrows" data-mrows="foe"></div>
        <p class="gmt-verdict" data-m="verdict"></p>
      </div>
      <h4>Besiegt</h4>
      <p class="gmt-note" data-m="kills"></p>
      <div class="gmt-mrows" data-mrows="kills"></div>
      <div class="gmt-mrows" data-mrows="watched"></div>
      <div class="gmt-row"><button type="button" class="gmt-soft" data-gmt="mreset">Zurücksetzen</button><button type="button" class="gmt-soft" data-gmt="mcopy">Als Text kopieren</button></div>
      <textarea class="gmt-input gmt-mtext" data-mtext readonly rows="8" aria-label="Messung als Text" hidden></textarea>
      <p class="gmt-msg" data-mmsg aria-live="polite"></p></section>`;
}

/** the enemy window (filled by `paintFoe`): head, phase, values with plus/minus and a field, way of fighting, life buttons, moves, changes */
function foeHtml(): string {
  const stats = STAT_IDS.map((id) => `<div class="gmt-stat"><span class="gmt-stat-l">${esc(STATS[id].label)}</span>
      <button type="button" class="gmt-step" data-gmt="nudge" data-stat="${id}" data-dir="-1" aria-label="${esc(STATS[id].label)} weniger">−</button>
      <input class="gmt-input gmt-num" data-statin="${id}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" aria-label="${esc(STATS[id].label)}">
      <button type="button" class="gmt-step" data-gmt="nudge" data-stat="${id}" data-dir="1" aria-label="${esc(STATS[id].label)} mehr">+</button></div>`).join('');
  const kinds = BEHAVIOURS.map((b) => `<button type="button" data-gmt="kind" data-kind="${b}" aria-pressed="false">${esc(KIND_NAMES[b])}</button>`).join('');
  const phases = ([1, 2, 3] as const).map((p) => `<button type="button" data-gmt="phase" data-p="${p}" aria-pressed="false">${PHASE_BTN[p][0]}</button>`).join('');
  const mods = SLOT_IDS.map((slot) => `<div class="gmt-slot"><small>${esc(SLOT_NAMES[slot])}</small><div class="gmt-chips">${MODS_BY_SLOT[slot].map((m) =>
    `<button type="button" class="gmt-mod" data-gmt="mod" data-mod="${m.id}" aria-pressed="false" style="--c:${m.colour}">${esc(m.name)}</button>`).join('')}</div></div>`).join('');
  return `<div class="gmt-foe" data-foe hidden>
      <div class="gmt-foehead"><span class="gmt-foetitle"><b data-f="name"></b><small data-f="sub"></small></span>
        <button type="button" class="gmt-x" data-gmt="unpick" aria-label="Auswahl aufheben">×</button></div>
      <p class="gmt-phase" data-f="phase"></p>
      <div class="gmt-seg" role="group" aria-label="Phase" data-thirds>${phases}</div>
      <div class="gmt-seg gmt-bphases" role="group" aria-label="Boss-Phase" data-bphases="foe" hidden></div>
      <div class="gmt-stats">${stats}</div>
      <p class="gmt-note" data-f="mini"></p>
      <div class="gmt-seg" role="group" aria-label="Kampfart" data-kinds>${kinds}</div>
      <div class="gmt-row"><button type="button" class="gmt-soft" data-gmt="full">Leben voll</button><button type="button" class="gmt-soft gmt-danger" data-gmt="kill">Töten</button></div>
      <button type="button" class="gmt-soft" data-gmt="rule"><span data-f="rule"></span></button>
      <h4>Angriff auslösen</h4>
      <div class="gmt-moves" data-moves></div>
      <button type="button" class="gmt-soft gmt-fold" data-gmt="modsopen" aria-expanded="false"><span data-f="mods"></span></button>
      <div class="gmt-mods" data-mods hidden>${mods}</div>
    </div>`;
}

/** step 5: the profiles (folded; above both tabs, so the tab a profile keeps is the one that is open) */
function profilesHtml(): string {
  return `<section class="gmt-sec gmt-profs" data-profsec>
      <button type="button" class="gmt-soft gmt-fold" data-gmt="pfold" aria-expanded="false" aria-controls="gmt-pbody"><span data-p="fold">Profile ▾</span></button>
      <div class="gmt-pbody" id="gmt-pbody" data-pbody hidden>
        <p class="gmt-note gmt-pnote" data-p="store" hidden></p>
        <h4>Aktuellen Stand speichern</h4>
        <div class="gmt-seedrow">
          <input class="gmt-input" data-pname type="text" maxlength="${NAME_MAX}" autocomplete="off" enterkeyhint="done" aria-label="Name des Profils" placeholder="Name">
          <button type="button" class="gmt-go" data-gmt="psave">Speichern</button>
        </div>
        <div class="gmt-seg gmt-two" role="group" aria-label="Seed im Profil">
          <button type="button" data-gmt="pseed" data-v="1" aria-pressed="true">Dieser Seed</button>
          <button type="button" data-gmt="pseed" data-v="0" aria-pressed="false">Zufällig</button>
        </div>
        <button type="button" class="gmt-switch" role="switch" aria-checked="false" data-gmt="pcall"><span class="gmt-knob" aria-hidden="true"></span>
          <span class="gmt-sw-txt"><b>Boss sofort rufen</b><small>beim Laden, wenn der Planet einen hat</small></span></button>
        <div class="gmt-stat"><span class="gmt-stat-l">Boss-Startphase</span>
          <button type="button" class="gmt-step" data-gmt="pph" data-dir="-1" aria-label="Startphase früher">−</button>
          <b class="gmt-pval" data-pphase aria-live="polite">1</b>
          <button type="button" class="gmt-step" data-gmt="pph" data-dir="1" aria-label="Startphase später">+</button></div>
        <h4>Art-Änderungen</h4>
        <div class="gmt-rules" data-rules></div>
        <p class="gmt-note">Im Gegner-Fenster mit „Für alle … übernehmen“. Gilt in diesem Test für alle einfachen Gegner der Art (nicht Wächter, Helfer, Boss); die Werkstatt bleibt, wie sie ist.</p>
        <h4>Gespeichert</h4>
        <div class="gmt-plist" data-plist></div>
        <button type="button" class="gmt-soft gmt-fold" data-gmt="ptextopen" aria-expanded="false">Text übernehmen ▾</button>
        <textarea class="gmt-input gmt-mtext" data-ptext rows="6" aria-label="Profil als Text" spellcheck="false" hidden></textarea>
        <button type="button" class="gmt-soft" data-gmt="pimport" hidden>Diesen Text übernehmen</button>
        <p class="gmt-msg" data-pmsg aria-live="polite"></p>
      </div></section>`;
}

/** one saved profile: name (or the field to rename it), what it holds, its buttons (Überschreiben / Löschen ask once more) */
function profileRow(p: GmProfile, armed: string, renaming: boolean): string {
  const act = (a: string, label: string, cls = 'gmt-soft', extra = '') => `<button type="button" class="${cls}" data-gmt="${a}" data-id="${p.id}"${extra}>${label}</button>`;
  const head = renaming
    ? `<div class="gmt-seedrow"><input class="gmt-input" data-prename="${p.id}" type="text" maxlength="${NAME_MAX}" autocomplete="off" enterkeyhint="done" aria-label="Neuer Name" value="${esc(p.name)}">${act('prenameok', 'OK', 'gmt-go')}</div>`
    : `<div class="gmt-phead"><b>${esc(p.name)}</b>${p.auto ? '<span class="gmt-tag">Beim Start</span>' : ''}</div>`;
  return `<div class="gmt-prow" data-pid="${p.id}" role="group" aria-label="Profil ${esc(p.name)}">${head}
      <small class="gmt-pinfo">${esc(profileText(p))}</small>
      <div class="gmt-pacts">${act('pload', 'Laden', 'gmt-go')}${act('prename', 'Umbenennen')}${act('pover', armed === `pover:${p.id}` ? 'Wirklich überschreiben?' : 'Überschreiben', armed === `pover:${p.id}` ? 'gmt-soft gmt-danger' : 'gmt-soft')}
        ${act('pcopy', 'Als Text')}${act('pauto', 'Beim Start', 'gmt-soft', ` aria-pressed="${p.auto}"`)}${act('pdel', armed === `pdel:${p.id}` ? 'Wirklich löschen?' : 'Löschen', 'gmt-soft gmt-danger')}</div></div>`;
}

/** step 6: the run – where it stands, a jump to a later stage, skip, level-up, life, win */
function laufHtml(): string {
  return `<section class="gmt-sec" data-pane="steuern" data-laufsec><h3>Lauf</h3>
          <p class="gmt-phase" data-l="head"></p>
          <p class="gmt-note" data-l="info"></p>
          <h4>Zur Stufe springen</h4>
          <div class="gmt-seg gmt-nums" role="group" aria-label="Zur Stufe springen" data-lnums></div>
          <p class="gmt-note">Nur vorwärts. Übersprungene Gegner geben nichts; was dazwischen kommt, kommt wie im Lauf. Der Endboss wird nicht übersprungen.</p>
          <div class="gmt-row"><button type="button" class="gmt-soft" data-gmt="lskip">Abschnitt überspringen</button><button type="button" class="gmt-soft" data-gmt="llevel">Level-up jetzt</button></div>
          <div class="gmt-row"><button type="button" class="gmt-soft" data-gmt="lheal">UMA: Leben voll</button><button type="button" class="gmt-go" data-gmt="lwin">Lauf gewinnen</button></div>
          <p class="gmt-msg" data-lmsg aria-live="polite"></p></section>`;
}

/** step 6: one switch per artefact (given as if found / taken again), "Alle geben" */
function artsHtml(): string {
  const arts = ARTEFACT_IDS.map((a) => `<button type="button" class="gmt-switch gmt-art" role="switch" aria-checked="false" data-gmt="art" data-art="${a}" style="--c:${ARTEFACTS[a].colour}"><span class="gmt-knob" aria-hidden="true"></span>
            <span class="gmt-sw-txt"><b>${esc(ARTEFACTS[a].name)}</b><small>${esc(ARTEFACTS[a].text)}</small></span></button>`).join('');
  return `<section class="gmt-sec" data-pane="steuern" data-artsec><h3>Artefakte</h3>
          ${arts}
          <button type="button" class="gmt-go" data-gmt="artall">Alle geben</button>
          <p class="gmt-note">Kommt wie gefunden (Glanz, Klang, Anzeige, Wirkung); noch einmal tippen nimmt es wieder.</p>
          <p class="gmt-msg" data-amsg aria-live="polite"></p></section>`;
}

function html(): string {
  const parts = PART_IDS.map((p) => `<button type="button" class="gmt-part" data-gmt="part" data-part="${p}" style="--c:${PARTS[p].colour}">
      <b>${esc(PARTS[p].name)}</b><span class="gmt-pips" data-pips aria-hidden="true">${'<i></i>'.repeat(PART_MAX)}</span><small data-lv></small></button>`).join('');
  return `<button type="button" class="gmt-fab" data-gmt="toggle" aria-expanded="false" aria-controls="gmt-panel" aria-label="GM-Test-Leiste öffnen">GM</button>
    <section class="gmt-panel" id="gmt-panel" role="region" aria-label="GM-Test-Leiste" hidden>
      <header class="gmt-head"><span class="gmt-leds" aria-hidden="true"><i></i><i></i><i></i></span><b>GM · Test</b>
        <button type="button" class="gmt-x" data-gmt="close" aria-label="Test-Leiste schließen">×</button></header>
      <div class="gmt-body">
        <div class="gmt-seg gmt-tabs" role="tablist" aria-label="Bereich">
          <button type="button" role="tab" data-gmt="tab" data-tab="steuern" aria-selected="true">Steuern</button>
          <button type="button" role="tab" data-gmt="tab" data-tab="messung" aria-selected="false">Messung</button>
        </div>
        <section class="gmt-sec"><h3>Tempo</h3>
          <div class="gmt-seg" role="group" aria-label="Tempo">
            <button type="button" data-gmt="pause" aria-pressed="false">Pause</button>
            <button type="button" data-gmt="speed" data-v="1" aria-pressed="false">1×</button>
            <button type="button" data-gmt="speed" data-v="2" aria-pressed="false">2×</button>
          </div></section>
        <section class="gmt-sec">
          <button type="button" class="gmt-switch" role="switch" aria-checked="false" data-gmt="god"><span class="gmt-knob" aria-hidden="true"></span>
            <span class="gmt-sw-txt"><b>UMA unverwundbar</b><small>Treffer zählen weiter, Leben sinkt nicht</small></span></button></section>
        ${profilesHtml()}
        ${laufHtml()}
        <section class="gmt-sec gmt-boss" data-pane="steuern" data-bosssec><h3>Boss</h3>
          <p class="gmt-phase" data-b="head"></p>
          <i class="gmt-life gmt-bosslife" data-b="life" aria-hidden="true" hidden></i>
          <p class="gmt-note" data-b="info"></p>
          <button type="button" class="gmt-go" data-gmt="bcall">Boss jetzt rufen</button>
          <div class="gmt-seg gmt-bphases" role="group" aria-label="Boss-Phase" data-bphases="sec"></div>
          <p class="gmt-note" data-b="phnote"></p>
          <h4 data-b="movehead">Boss-Angriff auslösen</h4>
          <div class="gmt-moves" data-bmoves></div>
          <p class="gmt-msg" data-bossmsg aria-live="polite"></p></section>
        <section class="gmt-sec" data-pane="steuern"><h3>Gegner</h3>
          <p class="gmt-note" data-foehint>Tippe einen Gegner im Spiel an – oder hier in der Liste.</p>
          <div class="gmt-foelist" data-foelist role="group" aria-label="Lebende Gegner"></div>
          <p class="gmt-note" data-foemore hidden></p>
          ${foeHtml()}
          <p class="gmt-msg" data-fmsg aria-live="polite"></p></section>
        <section class="gmt-sec" data-pane="steuern"><h3>Mutation sofort</h3>
          <div class="gmt-parts">${parts}</div>
          <p class="gmt-note" data-partnote hidden>Erst nach der Level-up-Wahl.</p></section>
        ${artsHtml()}
        <section class="gmt-sec" data-pane="steuern"><h3>UMA greift an</h3>
          <div class="gmt-moves" data-blobmoves></div>
          <p class="gmt-note">Sofort, ohne Pause: auf den gewählten Gegner, sonst auf den nächsten.</p>
          <p class="gmt-msg" data-bmsg aria-live="polite"></p></section>
        <section class="gmt-sec" data-pane="steuern"><h3>Seed</h3>
          <p class="gmt-seed">Dieser Lauf: <b data-seed>–</b></p>
          <button type="button" class="gmt-go" data-gmt="again">Gleicher Kampf nochmal</button>
          <div class="gmt-seedrow">
            <input class="gmt-input" data-seedin type="text" inputmode="numeric" pattern="[0-9]*" maxlength="10" autocomplete="off" enterkeyhint="go" aria-label="Seed eintippen" placeholder="Seed">
            <button type="button" class="gmt-soft" data-gmt="seed">Mit diesem Seed starten</button>
          </div>
          <p class="gmt-msg" data-msg aria-live="polite"></p></section>
        ${meterHtml()}
      </div>
    </section>`;
}

/** Mount the bar into the game's host. Returns the way to take it down again (nothing listens or runs afterwards). */
export function mountGmTest(game: GmTestGame, host: HTMLElement, state: GmTestState = createGmTest()): () => void {
  let root: HTMLElement | null = null;
  let open = false;
  let lastSim: Sim | null = null;
  /** the chosen enemy (0 = none), the open change list, the keys of what the move lists show now (rebuilt only when they change) */
  let pick = 0;
  let modsOpen = false;
  let movesKey = '', blobKey = '';
  /** step 4: what the boss section's phase and move buttons were built for (rebuilt only when it changes) */
  const bossKeys = new Map<Element, string>();
  const rows = new Map<number, HTMLButtonElement>();
  /** step 3: the tab shown, the counters (they run while the device is unlocked, open bar or not), how often the Messung was drawn */
  let tab: GmTab = 'steuern';
  const meter = new GmMeter();
  let meterPaints = 0;
  /** step 5: the profiles (read only on an unlocked device, the first time the bar is built), the form to save, what asks once more */
  let profiles: GmProfiles | null = null;
  /** step 6: what the stage buttons were built for (rebuilt only when the plan changes) */
  let laufKey = '';
  let profOpen = false, keepSeed = true, pCall = false, pPhase = 1, armed = '', renaming = '', textOpen = false, profKey = '', rulesKey = '';
  /** the boss's start phase of a loaded profile: jumped to once the boss is in the fight (after a step, so the same seed gives the same run) */
  let pending: { sim: Sim; i: number } | null = null;
  /** the runs whose start was seen (the profile "Beim Start laden" goes on each new one once; the bar's own restarts count as seen) */
  const started = new WeakSet<Sim>();
  /** after every step (game.ts `gmFeed`): the Art-Änderungen on the newcomers, a waiting start phase, then the counters */
  const feed = (sim: Sim, events: readonly Ev[]) => {
    applySpeciesRules(sim, state.species);
    if (pending && (pending.sim !== sim || bossStartPhase(sim, pending.i))) pending = null;
    meter.feed(sim, events);
  };
  const store = () => {
    if (!profiles) {
      let ls: Storage | null = null;
      try { ls = (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { ls = null; }
      profiles = new GmProfiles(ls);
    }
    return profiles;
  };
  const mrows = new Map<string, Map<string, HTMLElement>>();
  const q =<T extends HTMLElement = HTMLElement>(sel: string) => root?.querySelector(sel) as T | null;
  const tap = () => game.audio?.play('tap', 0.7);

  const say = (text: string, tone: '' | 'good' | 'bad' = '', where: 'msg' | 'fmsg' | 'bmsg' | 'bossmsg' | 'pmsg' | 'lmsg' | 'amsg' = 'msg') => {
    const m = q(`[data-${where}]`);
    if (!m) return;
    m.textContent = text;
    if (tone) m.dataset.tone = tone; else delete m.dataset.tone;
  };

  /** the HUD's tempo slider shows what the bar set (its own input handler sets `game.speed` too) */
  const setSpeed = (v: number) => {
    game.speed = v;
    const s = host.querySelector('#hud input[data-r="speed"]') as HTMLInputElement | null;
    if (s && typeof Event === 'function') { s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }
  };

  const setOpen = (on: boolean) => {
    open = on;
    if (!root) return;
    root.classList.toggle('open', on);
    q('.gmt-panel')!.hidden = !on;
    const fab = q('.gmt-fab')!;
    fab.setAttribute('aria-expanded', String(on));
    fab.hidden = on;
    if (on) { paint(); paintMeter(); } else { say(''); say('', '', 'fmsg'); say('', '', 'bmsg'); say('', '', 'bossmsg'); say('', '', 'pmsg'); say('', '', 'lmsg'); say('', '', 'amsg'); sayM(''); armed = ''; renaming = ''; }
    mark();
  };

  const sayM = (text: string, tone: '' | 'good' | 'bad' = '') => {
    const m = q('[data-mmsg]');
    if (!m) return;
    m.textContent = text;
    if (tone) m.dataset.tone = tone; else delete m.dataset.tone;
  };

  /** the tabs: Steuern (steps 1–2) or Messung (step 3) */
  const setTab = (t: GmTab) => {
    tab = t;
    if (!root) return;
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-gmt="tab"]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
    for (const el of root.querySelectorAll<HTMLElement>('[data-pane]')) el.hidden = el.dataset.pane !== t;
    if (t === 'messung') paintMeter(); else { const ta = q('[data-mtext]'); if (ta) ta.hidden = true; }
  };

  /** one list of the Messung: a row per key, kept (only its text and bars change); rows that are gone go */
  type MRow = { key: string; label: string; value: string; detail?: string; bar: [number, number?, number?]; tone?: string };
  const paintRows = (name: string, items: MRow[]) => {
    const box = q(`[data-mrows="${name}"]`);
    if (!box) return;
    let have = mrows.get(name);
    if (!have) { have = new Map(); mrows.set(name, have); }
    const shown = items.slice(0, MROWS_MAX), keep = new Set(shown.map((r) => r.key));
    for (const [k, el] of have) if (!keep.has(k)) { el.remove(); have.delete(k); }
    shown.forEach((r, i) => {
      let el = have.get(r.key);
      if (!el) {
        el = document.createElement('div') as HTMLElement;
        el.className = 'gmt-mrow';
        el.innerHTML = '<span class="gmt-ml"></span><b class="gmt-mv"></b><i class="gmt-mbar" aria-hidden="true"><i></i><i></i><i></i></i><small class="gmt-md"></small>';
        have.set(r.key, el);
      }
      if (box.children[i] !== el) box.insertBefore(el, box.children[i] ?? null);
      const set = (sel: string, v: string) => { const n = el.querySelector(sel)!; if (n.textContent !== v) n.textContent = v; };
      set('.gmt-ml', r.label); set('.gmt-mv', r.value); set('.gmt-md', r.detail ?? '');
      (el.querySelector('.gmt-md') as HTMLElement).hidden = !r.detail;
      const [a, b = 0, c = 0] = r.bar;
      el.style.setProperty('--a', clamp01(a).toFixed(3)); el.style.setProperty('--b', clamp01(b).toFixed(3)); el.style.setProperty('--c', clamp01(c).toFixed(3));
      if (r.tone) el.dataset.tone = r.tone; else delete el.dataset.tone;
    });
  };
  const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round(a / b * 100)} %` : '–');
  const textM = (k: string, v: string) => { const el = q(`[data-m="${k}"]`); if (el && el.textContent !== v) el.textContent = v; };
  /** three bars of shares (Grundangriff, verstärkt, Fähigkeit) as parts of `of` */
  const shareBar = (s: Record<Share, number>, of: number): [number, number, number] => of > 0 ? [s.grund / of, s.verstaerkt / of, s.faehig / of] : [0, 0, 0];

  /** the Messung shows what the counters say now: only while it is open, at most at the bar's poll (4× a second) or after a button */
  const paintMeter = () => {
    if (!root || !open || root.hidden || tab !== 'messung') return;
    const sec = q('[data-meter]');
    if (!sec) return;
    const sim = game.sim;
    if (meter.sim !== sim) meter.reset(sim);
    const m = meter, t = m.time;
    sec.dataset.paints = String(++meterPaints);
    textM('time', `${num(t, 1)} s`); textM('timerate', game.paused ? 'angehalten' : game.speed !== 1 ? `Tempo ${num(game.speed)}×` : '');
    textM('dealt', num(m.dealtSum)); textM('dealtrate', `${num(m.rate(m.dealtSum), 1)}/s`);
    textM('taken', num(m.takenSum)); textM('takenrate', m.blocked ? `${num(m.blocked)} abgewehrt` : `${num(m.rate(m.takenSum), 1)}/s`);
    textM('heal', num(m.healSum)); textM('healrate', `${num(m.rate(m.healSum), 1)}/s`);
    // the curve: the last seconds, each bar a second's damage against the biggest one shown
    const now = Math.floor(t), from = Math.max(0, now - SPARK_SECONDS + 1), vals: number[] = [];
    for (let i = from; i < from + SPARK_SECONDS; i++) vals.push(i <= now ? m.buckets[i] ?? 0 : 0);
    const top = Math.max(1, ...vals);
    q('[data-spark]')!.querySelectorAll<HTMLElement>('i').forEach((bar, i) => {
      const v = (vals[i] / top).toFixed(3);
      if (bar.style.getPropertyValue?.('--k') !== v) bar.style.setProperty('--k', v);
    });
    textM('spark', `Schaden je Sekunde, letzte ${SPARK_SECONDS} s · Spitze ${num(top === 1 && !vals.some((v) => v) ? 0 : top)} · jetzt ${num(m.dpsNow(), 1)}/s · Überschuss ${num(Math.max(0, m.dealtSum - m.effSum))}`);
    // dealt per source (the parts, the artefacts), crits
    const dealt = m.dealtRows(), topD = Math.max(1, ...dealt.map(([, r]) => r.sum));
    paintRows('dealt', dealt.length ? dealt.map(([s, r]) => ({
      key: s, label: `${SOURCE_NAMES[s]}${ARTEFACT_SOURCES.includes(s) ? ' · Artefakt' : ''}`, value: num(r.sum),
      detail: `${pct(r.sum, m.dealtSum)} · ${r.n} Treffer · ${num(m.rate(r.sum), 1)}/s · Krit ${pct(r.critSum, r.sum)}`,
      bar: [(r.sum - r.critSum) / topD, r.critSum / topD],
    })) : [{ key: '-', label: 'Noch kein Treffer', value: '', bar: [0] }]);
    // taken per enemy kind / guardian, with the shares
    const taken = m.takenRows(), topT = Math.max(1, ...taken.map((r) => r.sum));
    paintRows('taken', taken.length ? taken.map((r) => {
      const rest = r.sum - SHARES.reduce((n, s) => n + r.share[s], 0);
      const bar = shareBar(r.share, topT);
      if (rest > 0) bar[0] += rest / topT;
      const more = r.planetBoss ? bossRowDetail(r) : '';
      return { key: r.key, label: r.boss ? `★ ${r.name}` : r.name, value: num(r.sum), tone: r.boss ? 'boss' : undefined,
        detail: `${rest >= r.sum ? `${r.n}× · ${pct(r.sum, m.takenSum)}` : `${r.n}× · ${SHARES.map((s) => `${SHARE_NAMES[s]} ${pct(r.share[s], r.sum)}`).join(' · ')}`}${more ? ` · ${more}` : ''}`, bar };
    }) : [{ key: '-', label: 'Noch nichts erlitten', value: '', bar: [0] }]);
    const kinds = HURT_KINDS.filter((k) => m.takenKinds[k]).map((k) => `${HURT_NAMES[k]} ${num(m.takenKinds[k]!)}`);
    textM('kinds', kinds.length ? `Wege: ${kinds.join(' · ')}${m.blocked ? ` · abgewehrt (unverwundbar) ${num(m.blocked)}` : ''}` : '');
    // healing (what has no event is read from the life and says so)
    const heals = [...HEAL_KINDS.map((k) => [k, HEAL_NAMES[k], m.heal[k]] as const), ['mend', 'Gegner-Heiler (an Gegnern)', m.mendSum] as const];
    const topH = Math.max(1, ...heals.map(([, , v]) => v));
    paintRows('heal', heals.map(([k, label, v]) => ({ key: k, label, value: num(v), bar: [v / topH], tone: k === 'mend' ? 'foe' : undefined,
      detail: v > 0 ? `${num(m.rate(v), 1)}/s` : undefined })));
    paintChosen();
    // kills, the chosen ones' life and death
    textM('kills', `${m.kills} besiegt${m.helpers ? ` (+${m.helpers} Helfer)` : ''}${m.bossKills ? ' · Boss besiegt' : ''}${m.broodKills ? ` · ${m.broodKills} Brut` : ''}`);
    const kills = m.killRows(), topK = Math.max(1, ...kills.map((k) => k.n));
    paintRows('kills', kills.map((k) => ({ key: k.sp, label: k.name, value: String(k.n), bar: [k.n / topK],
      detail: `Ø lebte ${num(k.life, 1)} s · Ø ${num(k.fight, 1)} s vom ersten Treffer bis zum Tod` })));
    const watched = [...m.watched].reverse().map((id) => m.foe(id)).filter((f): f is FoeLog => !!f);
    paintRows('watched', watched.map((f) => {
      const { life, fight } = m.lifeOf(f);
      return { key: String(f.id), label: `Gewählt: ${f.name}`, value: f.died !== null ? `${num(fight ?? life, 1)} s` : 'lebt', tone: f.died !== null ? 'dead' : undefined,
        detail: f.died !== null ? `lebte ${num(life, 1)} s · ${fight !== null ? `${num(fight, 1)} s vom ersten Treffer bis zum Tod` : 'ohne Treffer von UMA'} · bekam ${num(f.taken)} · teilte ${num(f.dealt)} aus`
          : `lebt seit ${num(life, 1)} s · bekam ${num(f.taken)} · teilte ${num(f.dealt)} aus`,
        bar: [f.dealt + f.taken > 0 ? f.taken / (f.dealt + f.taken) : 0] };
    }));
  };

  /** the chosen enemy in the Messung: its life, what it took and dealt, plain attack against its changes, and the verdict */
  const paintChosen = () => {
    const sim = game.sim, e = pick ? foeById(sim, pick) : null;
    const f = e ? meter.foe(e.id) : null;
    if (!e || !f) {
      textM('foe', 'Tippe einen Gegner im Spiel an (oder wähle ihn unter „Steuern“).');
      paintRows('foe', []); textM('verdict', '');
      return;
    }
    const { life, fight } = meter.lifeOf(f);
    textM('foe', `${e.unique ? `${foeName(e)} · ` : ''}${foeKind(e)} · Level ${e.level}`);
    const uses = Object.entries(f.uses).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}×`).join(' · ');
    const sk = skillShare(f), kinds = HURT_KINDS.filter((k) => f.kinds[k]).map((k) => `${HURT_NAMES[k]} ${num(f.kinds[k]!)}`).join(' · ');
    const lifeK = e.max > 0 ? e.hp / e.max : 0;
    paintRows('foe', [
      { key: 'life', label: 'Lebt seit', value: `${num(life, 1)} s`, detail: `Leben ${Math.ceil(e.hp)}/${e.max}${fight !== null ? ` · ${num(fight, 1)} s im Kampf mit UMA` : ' · noch nicht getroffen'}`, bar: [lifeK] },
      { key: 'took', label: 'Bekam', value: num(f.taken), detail: `${f.hits} Treffer · ${pct(f.taken, e.max)} seines Lebens${f.crits ? ` · ${f.crits} Krits` : ''}${f.mended || f.glow ? ` · geheilt ${num(f.mended + f.glow)}${f.glow ? ` (Leuchtkörper ${num(f.glow)}, aus LP-Verlauf)` : ''}` : ''}`, bar: [e.max > 0 ? f.taken / Math.max(e.max, f.taken) : 0] },
      { key: 'dealt', label: 'Teilte aus', value: num(f.dealt), detail: f.dealt > 0 ? `${SHARES.map((s) => `${SHARE_NAMES[s]} ${pct(f.share[s], f.dealt)}`).join(' · ')}${kinds ? ` · ${kinds}` : ''}` : 'noch nichts an UMA', bar: shareBar(f.share, Math.max(1, f.dealt)) },
      { key: 'uses', label: 'Fähigkeiten', value: String(Object.values(f.uses).reduce((n, v) => n + v, 0)), detail: uses || 'keine genutzt', bar: [sk], tone: 'skill' },
      ...(f.mendedOthers ? [{ key: 'mend', label: 'Heilte andere', value: num(f.mendedOthers), bar: [1] as [number] }] : []),
    ]);
    textM('verdict', foeVerdict(f));
  };

  /** "Als Text kopieren": the clipboard if the browser lets it, else the text in a field, marked, to copy by hand */
  const copyText = () => {
    const text = meter.summary();
    const ta = q<HTMLTextAreaElement>('[data-mtext]');
    const show = () => {
      if (!ta) return;
      ta.value = text; ta.hidden = false;
      try { ta.focus?.(); ta.select?.(); } catch { /* nothing to mark */ }
      sayM('Kopieren ging nicht – der Text steht unten markiert', 'bad');
    };
    const clip = (globalThis as { navigator?: { clipboard?: { writeText?(t: string): Promise<void> } } }).navigator?.clipboard;
    if (!clip?.writeText) { show(); return; }
    clip.writeText(text).then(() => { if (ta) ta.hidden = true; sayM('Als Text kopiert', 'good'); }, show);
  };

  /** the ring in the world shows the chosen enemy while the bar is open */
  const mark = () => { game.gmPick = root && open && !root.hidden ? pick : 0; };

  const choose = (id: number, how: string) => {
    if (id !== pick) { pick = id; modsOpen = false; movesKey = ''; say('', '', 'fmsg'); }
    const e = foeById(game.sim, id);
    if (e) { say(`${foeName(e)} gewählt${how}`, 'good', 'fmsg'); meter.watch(id); }
    mark();
    paint();
    paintMeter();
    const w = q('[data-foe]') as (HTMLElement & { scrollIntoView?: (o: object) => void }) | null;
    w?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };

  /** a tap on the world while the bar is open (game.ts `tap`): an enemy there is chosen; beside one nothing is chosen and nothing else happens */
  const tapWorld = (x: number, y: number): boolean => {
    if (!root || !open || root.hidden || !gmUnlocked() || !GMTEST_PHASES.includes(game.phase)) return false;
    const id = game.enemyAt?.(x, y) ?? 0;
    if (id && foeById(game.sim, id)) { tap(); choose(id, ' (angetippt)'); }
    return true;
  };

  /** the list of living enemies: one button per enemy, kept (a tap in progress is never thrown away), only text and order follow */
  const paintList = (sim: Sim) => {
    const list = q('[data-foelist]')!;
    const all = livingFoes(sim);
    const shown = all.slice(0, FOE_LIST_MAX);
    const chosen = pick ? all.find((e) => e.id === pick) : undefined;
    if (chosen && !shown.includes(chosen)) shown.push(chosen);
    const keep = new Set(shown.map((e) => e.id));
    for (const [id, b] of rows) if (!keep.has(id)) { b.remove(); rows.delete(id); }
    shown.forEach((e, i) => {
      let b = rows.get(e.id);
      if (!b) {
        b = document.createElement('button') as HTMLButtonElement;
        b.type = 'button'; b.className = 'gmt-foerow'; b.dataset.gmt = 'pick'; b.dataset.id = String(e.id);
        b.innerHTML = '<b></b><small></small><i class="gmt-life" aria-hidden="true"></i>';
        rows.set(e.id, b);
      }
      if (list.children[i] !== b) list.insertBefore(b, list.children[i] ?? null);
      const name = `${e.unique ? '★ ' : ''}${foeName(e)}`, sub = `Lv ${e.level} · ${Math.ceil(e.hp)}/${e.max}`;
      const nb = b.querySelector('b')!, sb = b.querySelector('small')!;
      if (nb.textContent !== name) nb.textContent = name;
      if (sb.textContent !== sub) sb.textContent = sub;
      b.style.setProperty('--k', String(Math.max(0, Math.min(1, e.hp / e.max))));
      b.setAttribute('aria-pressed', String(e.id === pick));
      b.setAttribute('aria-label', `${name}, ${e.def.name}, ${sub}`);
    });
    const more = q('[data-foemore]')!, rest = all.length - shown.length;
    more.hidden = rest <= 0;
    if (rest > 0) more.textContent = `… und ${rest} weitere (im Spiel antippen)`;
    q('[data-foehint]')!.textContent = all.length ? 'Tippe einen Gegner im Spiel an – oder hier in der Liste.' : 'Gerade lebt kein Gegner.';
  };

  /** the chosen enemy's window shows what is true now (a field the GM is typing in is left alone) */
  const paintFoe = (sim: Sim) => {
    const box = q('[data-foe]')!;
    const e = pick ? foeById(sim, pick) : null;
    box.hidden = !e;
    if (!e) return;
    const fight = game.phase === 'play';
    const text = (k: string, v: string) => { const el = box.querySelector(`[data-f="${k}"]`)!; if (el.textContent !== v) el.textContent = v; };
    text('name', foeName(e));
    text('sub', `${foeKind(e)} · Level ${e.level}${e.variant ? ` · ${e.variant}` : ''}`);
    const ph = phaseOf(e), pct = Math.round(e.hp / e.max * 100), boss = isBoss(e), real = isPlanetBoss(e);
    const B = real ? sim.boss : null;
    text('phase', B ? `Planeten-Boss · Phase ${B.phase + 1} von ${B.of}${sim.bossSet?.phasen[B.phase] ? ` „${sim.bossSet.phasen[B.phase].name}“` : ''} · Leben ${pct} %${B.wandel > 0 ? ' · Verwandlung' : ''}${B.shield > 0 ? ' · Schild' : ''}`
      : boss ? `Boss · Phase ${ph} von 3 · Leben ${pct} %${e.rage ? ' · Wut' : ''}` : `Leben ${pct} % (Drittel ${ph})${e.rage ? ' · Wut' : ''}`);
    // the planet's boss: its real phases and moves (step 4); its own brain has no way of fighting and no changes to switch
    (box.querySelector('[data-thirds]') as HTMLElement).hidden = real;
    (box.querySelector('[data-kinds]') as HTMLElement).hidden = real;
    (box.querySelector('[data-gmt="modsopen"]') as HTMLElement).hidden = real;
    const fb = box.querySelector('[data-bphases="foe"]') as HTMLElement;
    fb.hidden = !real;
    if (real) paintBossPhases(sim, fb);
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="phase"]')) {
      const p = Number(b.dataset.p) as 1 | 2 | 3, t = PHASE_BTN[p][boss ? 0 : 1];
      if (b.textContent !== t) b.textContent = t;
      b.setAttribute('aria-pressed', String(ph === p));
    }
    const active = document.activeElement;
    for (const id of STAT_IDS) {
      const v = statOf(e, id), [lo, hi] = statLimits(e, id), f = STATS[id].digits;
      const input = box.querySelector<HTMLInputElement>(`[data-statin="${id}"]`)!;
      const shown = fmt(v, f);
      if (input !== active && input.value !== shown) input.value = shown;
      for (const b of box.querySelectorAll<HTMLButtonElement>(`[data-gmt="nudge"][data-stat="${id}"]`)) b.disabled = Number(b.dataset.dir) < 0 ? v <= lo : v >= hi;
    }
    text('mini', e.def.healer ? 'Heiler: schießt und heilt Verbündete in der Nähe.' : e.def.flies ? 'Fliegt.' : '');
    (box.querySelector('[data-f="mini"]') as HTMLElement).hidden = !e.def.healer && !e.def.flies;
    const kind = kindOf(e);
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="kind"]')) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    (box.querySelector('[data-gmt="kill"]') as HTMLButtonElement).disabled = !fight;
    (box.querySelector('[data-gmt="full"]') as HTMLButtonElement).disabled = e.hp >= e.max;
    // step 5: what was changed on this one, for its whole kind (not the planet's boss, not its brood)
    const rb = box.querySelector('[data-gmt="rule"]') as HTMLButtonElement;
    rb.hidden = real || !!e.brood;
    text('rule', `Für alle ${spName(e.sp)} übernehmen`);
    // the moves: rebuilt only when the list changes (a change on or off); the planet's boss: its blow and its phase's abilities
    const mv = box.querySelector('[data-moves]')!;
    if (real) { movesKey = ''; paintBossMoves(sim, mv as HTMLElement); }
    const moves = real ? [] : movesOf(e), key = `${e.id}:${moves.join(',')}`;
    if (!real && key !== movesKey) {
      movesKey = key; bossKeys.delete(mv);
      mv.innerHTML = moves.map((m) => `<button type="button" class="gmt-move${m === 'angriff' ? ' gmt-main' : ''}" data-gmt="move" data-move="${m}">${esc(MOVE_NAMES[m])}</button>`).join('');
    }
    for (const b of mv.querySelectorAll<HTMLButtonElement>('[data-gmt="move"]')) b.disabled = !fight;
    if (real) { modsOpen = false; (box.querySelector('[data-mods]') as HTMLElement).hidden = true; return; }
    const mods = foeMods(e);
    text('mods', `Mutationen (${mods.length}) ${modsOpen ? '▴' : '▾'}`);
    box.querySelector('[data-gmt="modsopen"]')!.setAttribute('aria-expanded', String(modsOpen));
    (box.querySelector('[data-mods]') as HTMLElement).hidden = !modsOpen;
    if (modsOpen) for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="mod"]')) b.setAttribute('aria-pressed', String(mods.includes(b.dataset.mod as ModId)));
  };

  /** step 4: the phase buttons of the real boss (the boss section and its window): one per phase, the running one lit, only later ones go */
  const paintBossPhases = (sim: Sim, box: HTMLElement) => {
    const B = sim.boss, of = B && sim.bossSet ? B.of : 0;
    const key = String(of);
    if (bossKeys.get(box) !== key) {
      bossKeys.set(box, key);
      box.style.setProperty('--n', String(Math.max(1, of)));
      box.innerHTML = Array.from({ length: of }, (_, i) => `<button type="button" data-gmt="bphase" data-i="${i}" aria-pressed="false">Phase ${i + 1}</button>`).join('');
    }
    const fight = game.phase === 'play';
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="bphase"]')) {
      const i = Number(b.dataset.i), why = bossPhaseBlock(sim, i);
      b.setAttribute('aria-pressed', String(!!B && B.state === 'kampf' && B.phase === i));
      b.disabled = !fight || why !== null;
      const set = sim.bossSet, label = `Phase ${i + 1}${set?.phasen[i] ? ` „${set.phasen[i].name}“` : ''}${i > 0 && set ? `, beginnt ${triggerText(set, i)}` : ''}${why ? ` – ${why}` : ''}`;
      if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    }
  };
  /** step 4: the boss's blow and each ability of its running phase (rebuilt when the phase changes) */
  const paintBossMoves = (sim: Sim, box: HTMLElement) => {
    const list = bossMoves(sim), key = list.map((m) => `${m.j}:${m.kind}`).join(',');
    if (bossKeys.get(box) !== key) {
      bossKeys.set(box, key);
      box.innerHTML = list.map((m) => `<button type="button" class="gmt-move${m.grund ? ' gmt-main' : ''}" data-gmt="bmove" data-j="${m.j}" data-kind="${m.kind}">${esc(m.name)}</button>`).join('');
    }
    const B = sim.boss, can = game.phase === 'play' && !sim.over && !sim.encore && !!bossFoe(sim) && !!B && B.wandel <= 0;
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="bmove"]')) b.disabled = !can;
  };
  /** step 4: the boss section – is it in the run, where does it stand, what can be done */
  const paintBoss = (sim: Sim) => {
    const sec = q('[data-bosssec]');
    if (!sec) return;
    const B = sim.boss, S = sim.bossSet, e = bossFoe(sim);
    const text = (k: string, v: string) => { const el = sec.querySelector(`[data-b="${k}"]`)!; if (el.textContent !== v) el.textContent = v; };
    let head = '', info = '';
    if (!B || !S) { head = 'Kein Boss auf diesem Planeten'; info = 'Im Bosseditor des GM-Bereichs ist er hier aus.'; }
    else if (B.state === 'warten') { head = `${B.name} wartet`; info = `Kommt nach der letzten Schwarm-Welle · ${B.of} Phasen · Stärke ${num(B.strength, 2)}×`; }
    else if (B.state === 'auftritt') { head = `${B.name} tritt auf`; info = `bricht in ${num(Math.max(0, B.t), 1)} s hervor`; }
    else if (B.state === 'kampf' && e) {
      head = `${B.name} · Phase ${B.phase + 1}/${B.of}${S.phasen[B.phase] ? ` „${S.phasen[B.phase].name}“` : ''}`;
      info = `Leben ${Math.ceil(e.hp)}/${e.max} (${Math.round(e.hp / e.max * 100)} %) · ${num(B.phaseT, 1)} s in der Phase${B.wandel > 0 ? ` · Verwandlung läuft (${num(B.wandel, 1)} s)` : ''}${B.shield > 0 ? ' · Schild' : ''}`;
    } else { head = `${B.name} ist besiegt`; info = ''; }
    text('head', head); text('info', info);
    const life = sec.querySelector('[data-b="life"]') as HTMLElement;
    life.hidden = !e;
    if (e) life.style.setProperty('--k', String(Math.max(0, Math.min(1, e.hp / e.max))));
    const call = sec.querySelector('[data-gmt="bcall"]') as HTMLButtonElement;
    call.disabled = game.phase !== 'play' || !canCallBoss(sim);
    call.hidden = !B || !S;
    const phases = sec.querySelector('[data-bphases="sec"]') as HTMLElement;
    phases.hidden = !B || !S;
    paintBossPhases(sim, phases);
    const later = S && B ? Array.from({ length: B.of - 1 }, (_, k) => `${k + 2} ${triggerText(S, k + 1)}`).join(' · ') : '';
    text('phnote', later ? `Phase ${later}. Nur vorwärts. Kommt die Phase über Leben, setzt der Knopf das Leben auf ihre Marke; über Zeit oder Brut bleibt es.` : '');
    (sec.querySelector('[data-b="phnote"]') as HTMLElement).hidden = !later;
    const moves = sec.querySelector('[data-bmoves]') as HTMLElement;
    paintBossMoves(sim, moves);
    (sec.querySelector('[data-b="movehead"]') as HTMLElement).hidden = !e;
    moves.hidden = !e;
  };

  /** "UMA greift an": one button per part the blob has */
  const paintBlob = (sim: Sim) => {
    const box = q('[data-blobmoves]')!;
    const parts = blobMoves(sim), key = parts.join(',');
    if (key !== blobKey) {
      blobKey = key;
      box.innerHTML = parts.map((p) => `<button type="button" class="gmt-move" data-gmt="blob" data-part="${p}" style="--c:${PARTS[p].colour}">Angriff: ${esc(PARTS[p].name)}</button>`).join('');
    }
    const can = game.phase === 'play' && !sim.over && !sim.encore && sim.enemies.some((e) => e.alive && !e.dummy);
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="blob"]')) b.disabled = !can;
  };

  /** a value typed into the enemy window */
  const typedStat = (input: HTMLInputElement) => {
    const e = foeById(game.sim, pick), id = input.dataset.statin as StatId;
    if (!e || !id) return;
    const v = Number(input.value.trim().replace(',', '.'));
    if (input.value.trim() === '' || !Number.isFinite(v)) { say(`${STATS[id].label}: bitte eine Zahl`, 'bad', 'fmsg'); input.value = fmt(statOf(e, id), STATS[id].digits); return; }
    const got = setStat(game.sim, e, id, v);
    input.value = fmt(got, STATS[id].digits);
    say(`${STATS[id].label} ${fmt(got, STATS[id].digits)}${got !== v ? ' (Grenze)' : ''}`, got !== v ? '' : 'good', 'fmsg');
  };

  /** the bar shows what is true now */
  const paint = () => {
    if (!root || !open) return;
    const sim = game.sim, blocked = game.hud.blocked;
    const paused = game.paused;
    const p = q('[data-gmt="pause"]')!;
    p.setAttribute('aria-pressed', String(paused && !blocked));
    (p as HTMLButtonElement).disabled = blocked;
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-gmt="speed"]')) b.setAttribute('aria-pressed', String(!paused && game.speed === Number(b.dataset.v)));
    q('[data-gmt="god"]')!.setAttribute('aria-checked', String(isGod(sim)));
    const choosing = game.phase === 'levelup';
    q('[data-partnote]')!.hidden = !choosing;
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-gmt="part"]')) {
      const id = b.dataset.part as PartId, lv = partLevel(sim, id), next = offerFor(sim, id);
      b.disabled = choosing || !next;
      b.dataset.lv = String(lv);
      b.querySelectorAll('.gmt-pips i').forEach((pip, i) => pip.classList.toggle('on', i < lv));
      const t = b.querySelector('[data-lv]')!;
      const txt = lv >= PART_MAX ? `Stufe ${lv} · voll` : lv ? `Stufe ${lv} → ${lv + 1}` : 'neu';
      if (t.textContent !== txt) t.textContent = txt;
      b.setAttribute('aria-label', `${PARTS[id].name}: ${txt}`);
    }
    const s = q('[data-seed]')!, seed = String(sim.seed);
    if (s.textContent !== seed) s.textContent = seed;
    paintBoss(sim);
    paintList(sim);
    paintFoe(sim);
    paintBlob(sim);
    paintLauf(sim);
    paintArts(sim);
    paintProfiles();
  };

  // ---------------------------------------------------------------- step 6: Lauf and Artefakte
  /** the run: where it stands, the stage buttons (rebuilt only when the plan changes), what goes now */
  const paintLauf = (sim: Sim) => {
    const sec = q('[data-laufsec]');
    if (!sec) return;
    const st = laufStand(sim), name = stufeName(sim, st.nr);
    const text = (k: string, v: string) => { const el = sec.querySelector(`[data-l="${k}"]`)!; if (el.textContent !== v) el.textContent = v; };
    text('head', `Stufe ${st.nr}/${st.gesamt}${name ? ` „${name}“` : ''}`);
    text('info', st.text);
    const box = sec.querySelector('[data-lnums]') as HTMLElement;
    const key = sim.stufen.abschnitte.map((a) => `${a.nr}:${a.name}`).join('|');
    if (laufKey !== key) {
      laufKey = key;
      box.innerHTML = Array.from({ length: st.gesamt }, (_, i) => `<button type="button" data-gmt="ljump" data-n="${i + 1}" aria-pressed="false">${i + 1}</button>`).join('');
    }
    const play = game.phase === 'play';
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-gmt="ljump"]')) {
      const n = Number(b.dataset.n), why = jumpBlock(sim, n);
      b.setAttribute('aria-pressed', String(n === st.nr));
      b.disabled = !play || why !== null;
      const label = `Stufe ${n}${stufeName(sim, n) ? ` „${stufeName(sim, n)}“` : ''}${why ? ` – ${why}` : ''}`;
      if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    }
    const skip = sec.querySelector('[data-gmt="lskip"]') as HTMLButtonElement;
    const sl = skipWhat(sim) === 'welle' ? 'Welle überspringen' : 'Abschnitt überspringen';
    if (skip.textContent !== sl) skip.textContent = sl;
    skip.disabled = !play || skipBlock(sim) !== null;
    (sec.querySelector('[data-gmt="llevel"]') as HTMLButtonElement).disabled = !play || laufBlock(sim) !== null;
    (sec.querySelector('[data-gmt="lheal"]') as HTMLButtonElement).disabled = !!sim.over;
    const win = sec.querySelector('[data-gmt="lwin"]') as HTMLButtonElement;
    const wl = armed === 'lwin' ? 'Wirklich gewinnen?' : 'Lauf gewinnen';
    if (win.textContent !== wl) win.textContent = wl;
    win.disabled = !play || laufBlock(sim) !== null;
  };
  /** the artefacts: each switch on while the run has it */
  const paintArts = (sim: Sim) => {
    const sec = q('[data-artsec]');
    if (!sec) return;
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-gmt="art"]')) {
      const on = hasArtefact(sim, b.dataset.art as ArtefactId);
      b.setAttribute('aria-checked', String(on));
      b.disabled = !!sim.over && !on;
    }
    (sec.querySelector('[data-gmt="artall"]') as HTMLButtonElement).disabled = !!sim.over || ARTEFACT_IDS.every((a) => hasArtefact(sim, a));
  };
  /** what a skip brought, in words */
  const skipText = (sim: Sim, r: SkipResult) => {
    const st = laufStand(sim), name = stufeName(sim, st.nr), at = `Stufe ${st.nr}/${st.gesamt}${name ? ` „${name}“` : ''}`;
    switch (r) {
      case 'stufe': return `Weiter: ${at}`;
      case 'begegnung': return `Weiter: ${at} – Begegnung „${sim.encounter?.name ?? ''}“`;
      case 'schwarm': return `Weiter: ${at} – der Schlussschwarm bricht hervor`;
      case 'welle': return `Nächste Welle · ${st.text}`;
      case 'wahl': return 'Die Wahl der Stufe kommt';
      case 'boss': return `${sim.boss?.name ?? 'Der Endboss'} tritt auf (${at})`;
      case 'ende': return sim.over === 'win' ? 'Gewonnen – der Sieg-Bildschirm kommt' : 'Alles weg – der Sieg kommt mit dem nächsten Schritt';
      case 'spaeter': return 'Kommt, sobald der Lauf weitergeht (Tutorial oder angehalten)';
    }
  };
  /** the buttons of the run and the artefacts (the answer stands under their section) */
  const laufAction = (a: string, b: HTMLButtonElement) => {
    const sim = game.sim, later = game.paused ? ' (wenn das Spiel weiterläuft)' : '';
    if (a === 'art' || a === 'artall') {
      if (a === 'artall') {
        const got = giveAllArtefacts(sim);
        say(got.length ? `Gegeben: ${got.map((x) => ARTEFACTS[x].name).join(', ')}` : 'Alle Artefakte sind schon da', got.length ? 'good' : '', 'amsg');
        return;
      }
      const id = b.dataset.art as ArtefactId;
      if (!ARTEFACT_IDS.includes(id)) return;
      const had = hasArtefact(sim, id), on = toggleArtefact(sim, id), name = ARTEFACTS[id].name;
      say(on && !had ? `${name} gegeben` : !on && had ? `${name} genommen` : `${name}: geht gerade nicht`, on && !had ? 'good' : !on && had ? '' : 'bad', 'amsg');
      return;
    }
    if (a === 'lheal') {
      const n = healNow(sim);
      say(n === null ? 'Geht gerade nicht' : `UMA: Leben voll${n > 0 ? ` (+${n})` : ''}`, n === null ? 'bad' : 'good', 'lmsg');
      return;
    }
    if (game.phase !== 'play') return;
    if (a === 'ljump') {
      const n = Number(b.dataset.n), why = jumpBlock(sim, n);
      const r = why ? null : jumpToStufe(sim, n);
      const name = r !== null ? stufeName(sim, r) : '';
      say(r === null ? `Stufe ${n}: ${why ?? 'geht gerade nicht'}` : r < n ? `Stufe ${n} kommt, sobald der Lauf weitergeht` : `Stufe ${r}/${sim.stufen.gesamt}${name ? ` „${name}“` : ''}${r > n ? ' (ein Abschnitt fiel unterwegs aus)' : ''}${later}`,
        r === null ? 'bad' : 'good', 'lmsg');
    } else if (a === 'lskip') {
      const why = skipBlock(sim), r = why ? null : skipSection(sim);
      say(r === null ? `Überspringen: ${why ?? 'geht gerade nicht'}` : `${skipText(sim, r)}${later}`, r === null ? 'bad' : 'good', 'lmsg');
    } else if (a === 'llevel') {
      const ok = levelUpNow(sim);
      say(ok ? `Level ${sim.level} – die Wahl erscheint${later}` : laufBlock(sim) ?? 'Das höchste Level ist erreicht', ok ? 'good' : 'bad', 'lmsg');
    } else if (a === 'lwin') {
      if (armed !== 'lwin') { armed = 'lwin'; say('Lauf gewinnen? Noch einmal tippen.', '', 'lmsg'); return; }
      armed = '';
      const ok = winNow(sim);
      say(ok ? `Gewonnen – der Sieg-Bildschirm kommt${later}` : laufBlock(sim) ?? 'Geht gerade nicht', ok ? 'good' : 'bad', 'lmsg');
    }
  };

  // ---------------------------------------------------------------- step 5: Profile
  /** the profiles section shows what is true now; the list and the rules are rebuilt only when they change (a field being typed in stays) */
  const paintProfiles = () => {
    const sec = q('[data-profsec]');
    if (!sec) return;
    const P = profOpen ? store() : profiles;
    const fold = sec.querySelector('[data-gmt="pfold"]')!;
    fold.setAttribute('aria-expanded', String(profOpen));
    const ft = `Profile${P ? ` (${P.profiles.length})` : ''}${P?.auto ? ` · Beim Start: ${P.auto.name}` : ''} ${profOpen ? '▴' : '▾'}`;
    const fs = sec.querySelector('[data-p="fold"]')!;
    if (fs.textContent !== ft) fs.textContent = ft;
    (sec.querySelector('[data-pbody]') as HTMLElement).hidden = !profOpen;
    if (!profOpen || !P) return;
    const note = sec.querySelector('[data-p="store"]') as HTMLElement;
    note.hidden = !P.note;
    if (note.textContent !== P.note) note.textContent = P.note;
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-gmt="pseed"]')) {
      b.setAttribute('aria-pressed', String((b.dataset.v === '1') === keepSeed));
      if (b.dataset.v === '1') { const t = `Dieser Seed (${game.sim.seed})`; if (b.textContent !== t) b.textContent = t; }
    }
    sec.querySelector('[data-gmt="pcall"]')!.setAttribute('aria-checked', String(pCall));
    const pv = sec.querySelector('[data-pphase]')!;
    if (pv.textContent !== String(pPhase)) pv.textContent = String(pPhase);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-gmt="pph"]')) b.disabled = Number(b.dataset.dir) < 0 ? pPhase <= 1 : pPhase >= BOSS_PHASE_MAX;
    (sec.querySelector('[data-gmt="psave"]') as HTMLButtonElement).disabled = P.full;
    // the Art-Änderungen of this test
    const rules = state.species ?? {}, sps = (Object.keys(rules) as Species[]).filter((sp) => rules[sp]);
    const rk = JSON.stringify(rules);
    if (rk !== rulesKey) {
      rulesKey = rk;
      sec.querySelector('[data-rules]')!.innerHTML = sps.length
        ? sps.map((sp) => `<div class="gmt-rule"><span><b>${esc(spName(sp))}</b><small>${esc(ruleText(rules[sp]!))}</small></span><button type="button" class="gmt-soft" data-gmt="rmrule" data-sp="${sp}" aria-label="Art-Änderung ${esc(spName(sp))} entfernen">Entfernen</button></div>`).join('')
        : '<p class="gmt-note">Keine – Gegner kommen mit ihren Werten.</p>';
    }
    // the saved ones
    const pk = JSON.stringify([P.profiles, armed, renaming]);
    if (pk !== profKey) {
      profKey = pk;
      const list = sec.querySelector('[data-plist]')!;
      list.innerHTML = P.profiles.length ? P.profiles.map((p) => profileRow(p, armed, p.id === renaming)).join('') : '<p class="gmt-note">Noch kein Profil gespeichert.</p>';
      if (renaming) { const f = list.querySelector<HTMLInputElement>(`[data-prename="${renaming}"]`); try { f?.focus?.(); f?.select?.(); } catch { /* nothing to mark */ } }
    }
    const busy = game.hud.blocked;
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-gmt="pload"]')) b.disabled = busy;
    (sec.querySelector('[data-gmt="ptextopen"]') as HTMLElement).setAttribute('aria-expanded', String(textOpen));
    (sec.querySelector('[data-ptext]') as HTMLElement).hidden = !textOpen;
    (sec.querySelector('[data-gmt="pimport"]') as HTMLElement).hidden = !textOpen;
  };

  /** Laden: a seed starts the fight again with it (as "Gleicher Kampf nochmal"), then unverwundbar, the parts, the Art-Änderungen, the boss
   * (src/game/gmtestprofile.ts `applyProfile`), the start phase once the boss fights, Tempo and the tab */
  const loadProfile = (p: GmProfile, auto: boolean) => {
    if (p.seed !== null) restartWith(p.seed);
    const sim = game.sim;
    started.add(sim);
    const a = applyProfile(sim, state, p);
    for (const id of a.grown) game.partsGrown?.(PARTS[id].colour);
    pending = a.phase !== null ? { sim, i: a.phase } : null;
    if (pending && bossStartPhase(sim, pending.i)) pending = null;
    if (p.tempo === 'pause') { if (!game.hud.blocked && !game.paused) game.setPaused(true); }
    else { setSpeed(p.tempo); if (game.paused && !game.hud.blocked) game.setPaused(false); }
    setTab(p.tab);
    const bits = [p.seed !== null ? `Seed ${p.seed}, neu gestartet` : 'dieser Lauf', a.grown.length ? `${a.grown.map((id) => PARTS[id].name).join(', ')} gewachsen` : '',
      Object.keys(state.species ?? {}).length ? `Arten: ${Object.keys(state.species ?? {}).map((sp) => spName(sp as Species)).join(', ')}` : '',
      a.arts.length ? `${a.arts.map((x) => ARTEFACTS[x].name).join(', ')} gegeben` : '',
      a.called ? 'Boss gerufen' : '', a.phase !== null ? `Boss-Phase ${a.phase + 1}, sobald er kämpft` : ''].filter(Boolean);
    say(`„${p.name}“ ${auto ? 'beim Start ' : ''}geladen · ${bits.join(' · ')}`, 'good', 'pmsg');
    if (auto) say(`Profil „${p.name}“ beim Start geladen`, 'good');
  };

  /** "Als Text": the clipboard if the browser lets it, else the text in the field, marked */
  const copyProfile = (id: string) => {
    const text = store().exportText(id);
    if (!text) return;
    const ta = q<HTMLTextAreaElement>('[data-ptext]');
    const show = (why: string) => {
      textOpen = true;
      if (ta) { ta.value = text; ta.hidden = false; try { ta.focus?.(); ta.select?.(); } catch { /* nothing to mark */ } }
      say(why, why.startsWith('Kopieren') ? 'bad' : 'good', 'pmsg');
      paintProfiles();
    };
    const clip = (globalThis as { navigator?: { clipboard?: { writeText?(t: string): Promise<void> } } }).navigator?.clipboard;
    if (!clip?.writeText) { show('Kopieren ging nicht – der Text steht unten markiert'); return; }
    clip.writeText(text).then(() => { if (ta) ta.value = text; say('Profil als Text kopiert', 'good', 'pmsg'); }, () => show('Kopieren ging nicht – der Text steht unten markiert'));
  };

  /** the profile buttons (the answer stands under the section) */
  const profileAction = (a: string, b: HTMLButtonElement) => {
    const P = store(), id = b.dataset.id ?? '', p = id ? P.byId(id) : null;
    const was = armed;
    armed = '';
    if (a === 'pfold') { profOpen = !profOpen; renaming = ''; return; }
    if (a === 'pseed') { keepSeed = b.dataset.v === '1'; return; }
    if (a === 'pcall') { pCall = !pCall; return; }
    if (a === 'pph') { pPhase = Math.max(1, Math.min(BOSS_PHASE_MAX, pPhase + (Number(b.dataset.dir) < 0 ? -1 : 1))); return; }
    if (a === 'ptextopen') { textOpen = !textOpen; return; }
    if (a === 'rmrule') {
      const sp = b.dataset.sp as Species;
      if (state.species?.[sp]) { delete state.species[sp]; say(`${spName(sp)}: Art-Änderung entfernt (neue kommen wieder mit ihren Werten)`, '', 'pmsg'); }
      return;
    }
    if (a === 'psave') {
      const input = q<HTMLInputElement>('[data-pname]');
      const np = P.add(captureProfile(input?.value ?? '', current()));
      if (!np) { say('Schon 30 Profile – erst eins löschen', 'bad', 'pmsg'); return; }
      if (input) { input.value = ''; input.blur?.(); }
      say(`„${np.name}“ gespeichert${P.memory ? ' (nur in diesem Tab)' : ''}`, 'good', 'pmsg');
      return;
    }
    if (a === 'pimport') {
      const ta = q<HTMLTextAreaElement>('[data-ptext]');
      const r = P.importText(ta?.value ?? '');
      if (r.error) { say(r.error, 'bad', 'pmsg'); return; }
      if (ta) ta.value = '';
      textOpen = false;
      say(`Übernommen: ${r.added.map((x) => `„${x.name}“`).join(', ')}${r.skipped ? ` (${r.skipped} passten nicht mehr)` : ''}`, 'good', 'pmsg');
      return;
    }
    if (!p) return;
    if (a === 'pload') loadProfile(p, false);
    else if (a === 'prename') renaming = renaming === id ? '' : id;
    else if (a === 'prenameok') commitRename(id);
    else if (a === 'pover') {
      if (was !== `pover:${id}`) { armed = `pover:${id}`; say(`„${p.name}“ überschreiben? Noch einmal tippen.`, '', 'pmsg'); return; }
      P.overwrite(id, captureProfile(p.name, current()));
      say(`„${p.name}“ überschrieben`, 'good', 'pmsg');
    } else if (a === 'pdel') {
      if (was !== `pdel:${id}`) { armed = `pdel:${id}`; say(`„${p.name}“ löschen? Noch einmal tippen.`, 'bad', 'pmsg'); return; }
      P.remove(id);
      if (renaming === id) renaming = '';
      say(`„${p.name}“ gelöscht`, '', 'pmsg');
    } else if (a === 'pcopy') copyProfile(id);
    else if (a === 'pauto') {
      const on = P.setAuto(id);
      say(on ? `„${on.name}“ wird beim Start jedes GM-Laufs geladen` : 'Kein Profil mehr beim Start', on ? 'good' : '', 'pmsg');
    }
  };
  const commitRename = (id: string) => {
    const f = q<HTMLInputElement>(`[data-prename="${id}"]`), P = store();
    const r = P.rename(id, f?.value ?? '');
    if (!r) { say('Name: bitte nicht leer', 'bad', 'pmsg'); return; }
    renaming = '';
    say(`Umbenannt in „${r.name}“`, 'good', 'pmsg');
  };
  /** what a new profile takes: the run, the state, the bar's tempo and tab, the form (seed, boss) */
  const current = () => ({ sim: game.sim, state, paused: game.paused && !game.hud.blocked, speed: game.speed, tab, keepSeed, boss: { call: pCall, phase: pPhase } });

  /** start the run again with this seed (no opening flight); unverwundbar stays */
  const restartWith = (seed: number) => {
    if (game.hud.blocked) game.hud.close(false, false);
    if (game.paused) game.setPaused(false);
    game.restart(seed);
    lastSim = game.sim;
    started.add(game.sim);
    pending = null;
    applyGmTest(game.sim, state, true);
    applySpeciesRules(game.sim, state.species);
    say(`Neu gestartet mit Seed ${seed}`, 'good');
    paint();
  };

  const onClick = (ev: Event) => {
    const b = (ev.target as HTMLElement).closest('[data-gmt]') as HTMLButtonElement | null;
    if (!b || !root?.contains(b) || b.disabled || !gmUnlocked()) return;
    const a = b.dataset.gmt;
    tap();
    if (a === 'toggle') setOpen(true);
    else if (a === 'close') setOpen(false);
    else if (a === 'tab') setTab(b.dataset.tab === 'messung' ? 'messung' : 'steuern');
    else if (a === 'mreset') { meter.reset(game.sim); const ta = q('[data-mtext]'); if (ta) ta.hidden = true; sayM('Zähler auf 0', 'good'); paintMeter(); }
    else if (a === 'mcopy') copyText();
    else if (a === 'pause') { if (!game.hud.blocked && !game.paused) game.setPaused(true); }
    else if (a === 'speed') {
      setSpeed(Number(b.dataset.v));
      // a pause of the bar ends; the pause menu or another sheet keeps its own
      if (game.paused && !game.hud.blocked) game.setPaused(false);
    } else if (a === 'god') {
      state.god = !state.god;
      applyGmTest(game.sim, state, true);
      say(state.god ? 'UMA ist unverwundbar' : 'UMA nimmt wieder Schaden', state.god ? 'good' : '');
    } else if (a === 'part') {
      if (game.phase === 'levelup') return;
      const id = b.dataset.part as PartId;
      const o = grantPart(game.sim, id);
      if (o) {
        game.partsGrown?.(PARTS[id].colour);
        say(o.kind === 'neu' ? `${PARTS[id].name} gewachsen` : `${PARTS[id].name} Stufe ${o.kind === 'stufe' ? o.to : ''}`, 'good');
      }
    } else if (a === 'again') restartWith(game.sim.seed);
    else if (a === 'seed') startTyped();
    else if (a === 'pick') choose(Number(b.dataset.id), '');
    else if (a === 'blob') {
      const part = b.dataset.part as PartId, t = triggerBlob(game.sim, part, pick);
      say(t ? `${PARTS[part].name} auf ${foeName(t)}` : `${PARTS[part].name}: gerade kein Ziel`, t ? 'good' : 'bad', 'bmsg');
    } else if (a === 'bcall' || a === 'bphase' || a === 'bmove') bossAction(a, b);
    else if (a && LAUF_ACTS.has(a)) laufAction(a, b);
    else if (a && PROFILE_ACTS.has(a)) profileAction(a, b);
    else foeAction(a, b);
    // a question ("Wirklich löschen?") ends with any other tap
    if (!a || (!PROFILE_ACTS.has(a) && !(a === 'lwin' && armed === 'lwin'))) armed = '';
    paint();
  };

  /** step 4: the boss's buttons (in its section and in its window; the answer stands where the button was) */
  const bossAction = (a: string, b: HTMLButtonElement) => {
    const sim = game.sim, B = sim.boss, where = b.closest('[data-foe]') ? 'fmsg' : 'bossmsg';
    if (game.phase !== 'play' || !B) return;
    if (a === 'bcall') {
      const ok = callBoss(sim);
      say(ok ? `${B.name} kommt – Auftritt ${num(BOSS_TIMES.AUFTRITT, 1)} s` : 'Der Boss ist schon da', ok ? 'good' : 'bad', where);
    } else if (a === 'bphase') {
      const i = Number(b.dataset.i), e = bossFoe(sim), why = bossPhaseBlock(sim, i);
      const byLife = !!e && !!sim.bossSet && bossPhaseLife(sim.bossSet, e, i) !== null;
      const hp = why ? null : bossPhaseTo(sim, i);
      say(hp !== null ? `${B.name}: Phase ${i + 1}${sim.bossSet?.phasen[i] ? ` „${sim.bossSet.phasen[i].name}“` : ''} · ${byLife ? `Leben ${hp}` : 'Leben unverändert'}${game.paused ? ' (wenn das Spiel weiterläuft)' : ''}`
        : `Phase ${i + 1}: ${why ?? 'geht gerade nicht'}`, hp !== null ? 'good' : 'bad', where);
    } else {
      const k = triggerBossMove(sim, Number(b.dataset.j));
      say(k ? `${B.name}: ${bossMoveName(k)}${game.paused ? ' (wenn das Spiel weiterläuft)' : ''}` : 'Geht gerade nicht (Verwandlung, oder er ist nicht da)', k ? 'good' : 'bad', where);
    }
  };

  /** the buttons of the enemy window (always on the chosen one; gone = nothing happens) */
  const foeAction = (a: string | undefined, b: HTMLButtonElement) => {
    const sim = game.sim, e = foeById(sim, pick);
    if (a === 'unpick') { pick = 0; mark(); say('Auswahl aufgehoben', '', 'fmsg'); return; }
    if (!e) return;
    const name = foeName(e);
    if (a === 'nudge') {
      const id = b.dataset.stat as StatId;
      const v = nudgeStat(sim, e, id, Number(b.dataset.dir) < 0 ? -1 : 1);
      say(`${STATS[id].label} ${fmt(v, STATS[id].digits)}`, 'good', 'fmsg');
    } else if (a === 'phase') {
      const p = Number(b.dataset.p) as 1 | 2 | 3;
      setPhase(e, p);
      say(isBoss(e) ? `${name}: Phase ${p}` : `${name}: ${PHASE_BTN[p][1]}`, 'good', 'fmsg');
    } else if (a === 'kind') {
      setKind(sim, e, b.dataset.kind as Behaviour);
      say(`${name}: ${KIND_NAMES[b.dataset.kind as Behaviour]}`, 'good', 'fmsg');
    } else if (a === 'full') { fillLife(e); say(`${name}: Leben voll`, 'good', 'fmsg'); }
    else if (a === 'kill') {
      if (game.phase !== 'play') return;
      killFoe(sim, e);
      say(`${name} besiegt`, 'good', 'fmsg');
    } else if (a === 'move') {
      if (game.phase !== 'play') return;
      const m = b.dataset.move as FoeMove, what = triggerFoe(sim, e, m);
      say(what ? `${name} ${what}${game.paused ? ' (wenn das Spiel weiterläuft)' : ''}` : `${MOVE_NAMES[m]}: geht gerade nicht`, what ? 'good' : 'bad', 'fmsg');
    } else if (a === 'rule') {
      const r = takeForKind(sim, state, e);
      say(r ? `Für alle ${spName(e.sp)}: ${ruleText(r)}` : `An ${name} ist noch nichts geändert`, r ? 'good' : 'bad', 'fmsg');
    } else if (a === 'modsopen') modsOpen = !modsOpen;
    else if (a === 'mod') {
      const id = b.dataset.mod as ModId, on = toggleMod(sim, e, id);
      say(`${modDef(id)?.name ?? id} ${on ? 'an' : 'aus'}`, on ? 'good' : '', 'fmsg');
    }
  };

  const startTyped = () => {
    const input = q<HTMLInputElement>('[data-seedin]');
    const seed = parseSeed(input?.value ?? '');
    if (seed === null) { say('Seed: nur Ziffern, 1 bis 4294967295', 'bad'); return; }
    input?.blur();
    restartWith(seed);
  };

  /** keys typed in the bar stay in the bar (F-keys like the chat's F2 and the full screen's F4 still go through) */
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent;
    if (/^F\d{1,2}$/.test(k.key)) return;
    ev.stopPropagation();
    if (ev.type !== 'keydown') return;
    const t = k.target as HTMLElement | null;
    if (k.key === 'Enter' && t?.matches('[data-seedin]')) { ev.preventDefault(); startTyped(); paint(); }
    else if (k.key === 'Enter' && t?.matches('[data-statin]')) { ev.preventDefault(); typedStat(t as HTMLInputElement); (t as HTMLInputElement).blur(); paint(); }
    else if (k.key === 'Enter' && t?.matches('[data-pname]')) { ev.preventDefault(); profileAction('psave', t as HTMLButtonElement); paint(); }
    else if (k.key === 'Enter' && t?.matches('[data-prename]')) { ev.preventDefault(); commitRename((t as HTMLElement).dataset.prename ?? ''); paint(); }
    else if (k.key === 'Escape' && t?.matches('[data-prename]')) { renaming = ''; paint(); }
    else if (k.key === 'Escape') { if (t?.matches('[data-seedin], [data-statin], [data-pname], [data-ptext]')) t.blur(); else setOpen(false); }
  };
  /** a value field left after typing */
  const onChange = (ev: Event) => {
    const t = ev.target as HTMLElement | null;
    if (!t?.matches('[data-statin]') || !gmUnlocked()) return;
    typedStat(t as HTMLInputElement);
    paint();
  };

  const build = () => {
    const el = document.createElement('div');
    el.className = 'gmt';
    el.innerHTML = html();
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    for (const t of ['keydown', 'keyup', 'keypress']) el.addEventListener(t, onKey);
    host.appendChild(el);
    root = el;
    game.gmTap = tapWorld;
    // the counters read every step from now on (a new start: they begin at 0)
    meter.reset(game.sim);
    game.gmFeed = feed;
    setOpen(false);
    setTab(tab);
  };
  const drop = () => {
    if (!root) return;
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
    for (const t of ['keydown', 'keyup', 'keypress']) root.removeEventListener(t, onKey);
    root.remove();
    root = null;
    open = false;
    rows.clear(); movesKey = ''; blobKey = ''; laufKey = ''; bossKeys.clear(); profKey = ''; rulesKey = ''; armed = ''; renaming = ''; pending = null;
    if (game.gmTap === tapWorld) game.gmTap = null;
    if (game.gmFeed === feed) game.gmFeed = null;
    mrows.clear();
    meter.reset(null);
    game.gmPick = 0;
  };

  /** the bar looks at the game: unlocked, the phase, a new run (a restart of the HUD, the lobby) – the state goes on every new Sim */
  const poll = () => {
    const unlocked = gmUnlocked();
    if (!unlocked) {
      // a player's device (or logged out meanwhile): nothing of the bar stays, not even on the run
      if (lastSim) clearGmTest(lastSim);
      clearGmTest(game.sim);
      lastSim = null;
      drop();
      return;
    }
    // a new run: its enemies are others (ids start again), nothing stays chosen
    if (game.sim !== lastSim) { lastSim = game.sim; say(''); say('', '', 'bossmsg'); say('', '', 'lmsg'); say('', '', 'amsg'); pick = 0; if (meter.sim !== game.sim) meter.reset(game.sim); }
    applyGmTest(game.sim, state, true);
    keepEdits(game.sim);
    applySpeciesRules(game.sim, state.species);
    if (pending && (pending.sim !== game.sim || bossStartPhase(game.sim, pending.i))) pending = null;
    // the chosen one died (or the show took the field): the ring goes, the window says so
    if (pick && !foeById(game.sim, pick)) { pick = 0; if (root && open) say('Der gewählte Gegner ist fort', '', 'fmsg'); }
    const run = GMTEST_PHASES.includes(game.phase);
    // outside a run the bar is away; during the landing after a restart it keeps its state (open stays open), the end and the lobby fold it
    if (!run) { if (root) { if (open && game.phase !== 'intro') setOpen(false); root.hidden = true; } mark(); return; }
    if (!root) build();
    root!.hidden = false;
    // step 5: a new run (not one the bar started): the profile "Beim Start laden" goes on it, once
    if (!started.has(game.sim)) {
      started.add(game.sim);
      const auto = store().auto;
      if (auto) loadProfile(auto, true);
    }
    mark();
    paint();
    paintMeter();
  };

  const timer = window.setInterval(poll, GMTEST_POLL);
  poll();
  return () => {
    window.clearInterval(timer);
    drop();
  };
}
