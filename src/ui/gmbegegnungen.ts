/** The game master's page "Begegnungen" (Gespräch 1, step 3): stages, guardians, the random encounters and their mutations, edited on the phone.
 *
 * The way in: lobby → hold the brand → code → game master's area → tile "Begegnungen" (`Hud.gmEncounters`). "Zurück", Esc and a tap beside the
 * page go back to the area (`fromLobby = 'gm'`, like the workshop). Players never see it.
 *
 * Two tabs and a store part below:
 *  1. "Stufen" (map Moosmond): per stage its name, order (up/down), remove (at least one stays); its groups (species pictures + level; add/remove
 *     a species, level 1–3, place); its guardians as cards (name, line, species, level, a change per slot, variant where the species has them,
 *     factors for life / blow / size / experience, place); "Danach eine Zufalls-Begegnung" and which encounters may come (none ticked = all on).
 *     A place is set on a small map of the level seen from above (SVG: edge, pond, meteors, caterpillar, plants, rocks, landing; the points of
 *     the stage in colour): a tap sets it, `sanitize` pushes it onto free ground (`freeSpot`) and the page says so.
 *  2. "Begegnungen" (the pool): per encounter on/off, name, line, weight 0–100 with its chance in the pool, enemies (species, count, level), the
 *     allowed mutations by slot (name + effect from `MODS`), mutations per enemy 0–3, an optional leader (a guardian card without place);
 *     new / duplicate / delete (asks in the page first).
 *  3. Store: "Werkseinstellung" / "geändert", back to the factory (asks first), export / import as text (import: only JSON with maps or
 *     encounters is taken, always through `sanitize`; anything else changes nothing and says so).
 *
 * Safe by construction: every change is made on a copy of the current set and saved with `saveEncounters` (= `sanitize`), so what is stored is
 * always a valid set; the page then shows the cleaned state, and when cleaning changed something (a place moved, a name tidied) a short note
 * says what. A change that would leave the map without any enemy is refused (sanitize would otherwise bring back the factory stages).
 * Steppers instead of small number fields (press and hold repeats), big tap areas, cards that open and close. Look: src/ui/gmbegegnungen.css
 * on top of gm.css (glass, terminal line). Checked by tools/gm-begegnungen-check.mts. */
import type { Audio } from '../audio/audio.ts';
import type { UiFx } from './uivfx/fx.ts';
import type { Portraits } from './icons.ts';
import { ICON } from './icons.ts';
import { chevron } from './lobbyicons.ts';
import { TAU } from '../core/math.ts';
import { BASE_SPECIES, type Species } from '../game/data.ts';
import { MODS, MODS_BY_SLOT, SLOT_IDS, SLOT_NAMES, VARIANTS, hasVariants, modDef, type ModId, type SlotId, type VariantId } from '../game/aliens.ts';
import { BOULDERS, CATERPILLAR, HALF_X, HALF_Z, LANDING, METEORS, OBSTACLES, POND, SPORE_PLANTS, STALKS, pondRadius } from '../game/layout.ts';
import {
  DEFAULT_MAP, EDGE, LANDING_GAP, LIMITS, SPECIES_LIST, blankEncounter, blankGuardian, blankStage, currentSet, exportEncounters, freshId,
  importEncounters, isFactorySet, isFree, mapOf, onEncounters, resetEncounters, sameSet, saveEncounters, stageSize,
  type EncounterDef, type EncounterSet, type GroupDef, type GuardianDef, type LeaderDef, type Lvl, type StageDef,
} from '../game/encounters.ts';
import { centre, consoleLine, frame, nope, type GmDeps } from './gm.ts';
import './gmbegegnungen.css';

export interface GmBegDeps extends GmDeps {
  /** the species pictures (the HUD's portraits); without them a coloured dot stands in */
  art?: Pick<Portraits, 'species'>;
}

type Tab = 'stufen' | 'pool';
type Tone = '' | 'good' | 'bad' | 'warn';
/** the tab of the last visit (kept while the page is open in this tab of the browser) */
let lastTab: Tab = 'stufen';

const PINK = '#ff9ac0';
const MINT = '#7affd8';
const W = HALF_X * 2, H = HALF_Z * 2;
const VARIANT_OPTS: (VariantId | null)[] = [null, 'hypnose', 'blutung', 'elite'];
const FACTORS = [
  { f: 'hpMul', label: 'Leben', step: 0.1 },
  { f: 'dmgMul', label: 'Schaden', step: 0.1 },
  { f: 'sizeMul', label: 'Größe', step: 0.05 },
  { f: 'xpMul', label: 'Erfahrung', step: 0.25 },
] as const;
type MulField = (typeof FACTORS)[number]['f'];
type StepField = MulField | 'weight' | 'perEnemy' | 'n';

// ---------------------------------------------------------------- small helpers
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const round2 = (n: number) => Math.round(n * 100) / 100;
const clampN = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const spName = (sp: Species) => BASE_SPECIES[sp].name;
const spColour = (sp: Species) => BASE_SPECIES[sp].colour;
const variantName = (v: VariantId | null) => VARIANTS[v ?? 'standard'].name;

// ---------------------------------------------------------------- finding things in a set (ids hold only a–z, 0–9, _ and -, so ':' separates)
const theMap = (set: EncounterSet) => mapOf(set, DEFAULT_MAP);
const stageById = (set: EncounterSet, sid: string): StageDef | undefined => theMap(set).stages.find((s) => s.id === sid);
const encById = (set: EncounterSet, id: string): EncounterDef | undefined => set.encounters.find((e) => e.id === id);
function groupAt(set: EncounterSet, t: string): GroupDef | undefined {
  const [, sid, gi] = t.split(':');
  return stageById(set, sid)?.groups[Number(gi)];
}
function guardianById(set: EncounterSet, id: string): { stage: StageDef; g: GuardianDef } | null {
  for (const stage of theMap(set).stages) { const g = stage.guardians.find((x) => x.id === id); if (g) return { stage, g }; }
  return null;
}
/** a guardian (`g:<id>`) or an encounter's leader (`l:<encounter id>`) */
function leaderAt(set: EncounterSet, t: string): LeaderDef | null {
  const [k, id] = t.split(':');
  if (k === 'g') return guardianById(set, id)?.g ?? null;
  if (k === 'l') return encById(set, id)?.guardian ?? null;
  return null;
}
function enemyAt(set: EncounterSet, t: string) {
  const [, id, i] = t.split(':');
  return encById(set, id)?.enemies[Number(i)];
}
/** every guardian / leader id in the set (they share one id space) */
const leaderIds = (set: EncounterSet): string[] => [
  ...Object.values(set.maps).flatMap((m) => m.stages.flatMap((s) => s.guardians.map((g) => g.id))),
  ...set.encounters.flatMap((e) => (e.guardian ? [e.guardian.id] : [])),
];
/** the changes in slot order with `id` in `slot` (or that slot emptied) */
function withSlot(mods: readonly ModId[], slot: SlotId, id: ModId | null): ModId[] {
  const by = new Map<SlotId, ModId>();
  for (const m of mods) { const d = modDef(m); if (d) by.set(d.slot, d.id); }
  if (id) by.set(slot, id); else by.delete(slot);
  return SLOT_IDS.map((s) => by.get(s)).filter((m): m is ModId => !!m);
}
const modIn = (mods: readonly ModId[], slot: SlotId) => mods.map(modDef).find((m) => m?.slot === slot);
/** what can be drawn: on, with a weight and enemies, and (with a pool) in it */
const drawable = (set: EncounterSet, pool: readonly string[] = []) => {
  const p = pool.length ? new Set(pool) : null;
  return set.encounters.filter((e) => e.on && e.weight > 0 && e.enemies.length > 0 && (!p || p.has(e.id)));
};
function chanceText(set: EncounterSet, e: EncounterDef, pool: readonly string[] = []): string {
  const list = drawable(set, pool);
  if (!list.includes(e)) return '0 %';
  const sum = list.reduce((n, x) => n + x.weight, 0);
  const pct = (e.weight / sum) * 100;
  return pct > 0 && pct < 1 ? '< 1 %' : `${Math.round(pct)} %`;
}
/** a free place for something new in a stage: walkable and not on top of what stands there already */
function newSpot(stage: StageDef | undefined): { x: number; z: number } {
  const taken = stage ? [...stage.groups, ...stage.guardians] : [];
  const tries: [number, number][] = [[0, -6], [6, -4], [-6, -4], [8, -12], [-8, -13], [6, 10], [-6, 11], [0, -16], [11, 4], [-11, 7], [12, -16], [-12, -3]];
  for (const [x, z] of tries) if (isFree(x, z, 1) && taken.every((p) => Math.hypot(p.x - x, p.z - z) > 3)) return { x, z };
  return { x: 0, z: -6 };
}

// ---------------------------------------------------------------- the map seen from above (world x → right, world z → down: the far side is up, as in the game)
const star = (x: number, z: number, r: number) => {
  const p: string[] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; p.push(`${round2(x + Math.cos(a) * q)},${round2(z + Math.sin(a) * q)}`); }
  return p.join(' ');
};
const METEOR_COLOUR: Record<string, string> = { sterne: '#ffe27a', glut: '#ff7a2a', zeit: '#8fd8ff' };
let terrainCache = '';
function terrain(): string {
  if (terrainCache) return terrainCache;
  const pond = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * TAU, r = pondRadius(a); return `${round2(POND.x + Math.cos(a) * r)},${round2(POND.z + Math.sin(a) * r)}`; }).join(' ');
  const plants = new Set(SPORE_PLANTS.map((p) => `${p.x},${p.z}`));
  // the caterpillar: the four tall obstacles that are no spore plant (layout.ts builds them round CATERPILLAR)
  const cat = OBSTACLES.filter((o) => !o.low && !plants.has(`${o.x},${o.z}`));
  const c = (cls: string, x: number, z: number, r: number, extra = '') => `<circle class="${cls}" cx="${x}" cy="${z}" r="${round2(r)}"${extra}/>`;
  terrainCache = `<rect class="gb-m-ground" x="${-HALF_X}" y="${-HALF_Z}" width="${W}" height="${H}" rx="1.6"/>`
    + `<rect class="gb-m-edge" x="${-(HALF_X - EDGE)}" y="${-(HALF_Z - EDGE)}" width="${W - 2 * EDGE}" height="${H - 2 * EDGE}" rx="0.8"/>`
    + `<polygon class="gb-m-pond" points="${pond}"/>`
    + STALKS.map(([x, z, s]) => c('gb-m-stalk', x, z, Math.max(0.3, s * 0.22))).join('')
    + BOULDERS.map(([x, z, s]) => c('gb-m-rock', x, z, s * 0.85)).join('')
    + SPORE_PLANTS.map((p) => c('gb-m-plant', p.x, p.z, p.r)).join('')
    + cat.map((o) => c('gb-m-cat', o.x, o.z, o.r)).join('')
    + METEORS.map((m) => c('gb-m-met', m.x, m.z, 0.85, ` style="fill:${METEOR_COLOUR[m.artefact] ?? '#ffe27a'}"`)).join('')
    + c('gb-m-land', LANDING.x, LANDING.z, LANDING_GAP) + c('gb-m-blob', LANDING.x, LANDING.z, 0.8)
    + `<text class="gb-m-label" x="${POND.x}" y="${POND.z + 0.5}">Teich</text>`
    + `<text class="gb-m-label" x="${CATERPILLAR.x + 1}" y="${CATERPILLAR.z + 3.2}">Raupe</text>`
    + `<text class="gb-m-label" x="${LANDING.x}" y="${LANDING.z + LANDING_GAP + 1.5}">Landung</text>`;
  return terrainCache;
}
/** the map of a stage with its points; `live`: a tap sets the place of `active` (a group `gr:…` or a guardian `g:…`) */
function mapSvg(stage: StageDef, active: string | null, live: boolean): string {
  const pts = [
    ...stage.groups.map((g, gi) => {
      const key = `gr:${stage.id}:${gi}`, on = key === active;
      return `<g class="gb-pt${on ? ' on' : ''}" style="--c:${spColour(g.list[0])}">${on ? `<circle class="gb-pt-pulse" cx="${g.x}" cy="${g.z}" r="1.9"/>` : ''}<circle class="gb-pt-area" cx="${g.x}" cy="${g.z}" r="1.25"/><circle class="gb-pt-dot" cx="${g.x}" cy="${g.z}" r="0.8"/><text class="gb-pt-num" x="${g.x}" y="${round2(g.z + 0.42)}">${gi + 1}</text></g>`;
    }),
    ...stage.guardians.map((g) => {
      const on = `g:${g.id}` === active;
      return `<g class="gb-pt gb-pt-guard${on ? ' on' : ''}" style="--c:${spColour(g.sp)}">${on ? `<circle class="gb-pt-pulse" cx="${g.x}" cy="${g.z}" r="1.9"/>` : ''}<circle class="gb-pt-ring" cx="${g.x}" cy="${g.z}" r="1.2"/><polygon class="gb-pt-star" points="${star(g.x, g.z, 0.95)}"/></g>`;
    }),
  ].join('');
  const attrs = live && active
    ? `data-map data-t="${esc(active)}" role="img" aria-label="Karte der Stufe ${esc(stage.name)} von oben: antippen setzt den Ort"`
    : `role="img" aria-label="Karte der Stufe ${esc(stage.name)} von oben"`;
  return `<svg class="gb-map${live ? ' live' : ''}" viewBox="${-HALF_X} ${-HALF_Z} ${W} ${H}" preserveAspectRatio="xMidYMid meet" ${attrs}>${terrain()}${pts}</svg>`;
}
/** where a tap on the map lands in the level (the picture keeps its proportions: `meet`) */
function mapPoint(svg: Element, cx: number, cy: number): { x: number; z: number } | null {
  const r = svg.getBoundingClientRect();
  if (!(r.width > 0) || !(r.height > 0)) return null;
  const s = Math.min(r.width / W, r.height / H);
  const ox = r.left + (r.width - W * s) / 2, oy = r.top + (r.height - H * s) / 2;
  const x = -HALF_X + (cx - ox) / s, z = -HALF_Z + (cy - oy) / s;
  return Number.isFinite(x) && Number.isFinite(z) ? { x: round2(x), z: round2(z) } : null;
}

// ---------------------------------------------------------------- the page
/** Builds the page into `root` (the overlay the HUD opened) and returns the function that stops everything it started. */
export function mountGmBegegnungen(root: HTMLElement, d: GmBegDeps): () => void {
  const { audio, fx } = d;
  const ui = {
    tab: lastTab,
    /** open cards: `s:<stage>`, `gr:<stage>:<i>`, `g:<guardian>`, `e:<encounter>`, `l:<encounter>`, `m:<encounter>` */
    open: new Set<string>(),
    /** one open chooser: `sp:<target>` (species), `ga:<group>` (add a species), `slot:<target>:<slot>` */
    pick: null as string | null,
    /** a question waiting for its answer: `reset`, `del-enc:<id>`, `del-stage:<id>` */
    confirm: null as string | null,
    /** the text of the export / import field */
    io: '',
  };
  const first = theMap(currentSet()).stages[0];
  if (first) ui.open.add(`s:${first.id}`);

  // ------------------------------------------------------------ markup
  const pic = (sp: Species, cls = 'gb-face') => {
    const url = d.art?.species?.[sp];
    return url ? `<img class="${cls}" src="${esc(url)}" alt="" style="--c:${spColour(sp)}">` : `<i class="${cls} gb-nopic" style="--c:${spColour(sp)}" aria-hidden="true"></i>`;
  };
  const chev = `<span class="gb-chev" aria-hidden="true">${chevron('right')}</span>`;
  const seg = (t: string, now: number, label: string) => `<div class="gb-seg" role="group" aria-label="${label}">${[1, 2, 3].map((v) => `<button type="button" class="gb-opt${v === now ? ' sel' : ''}" data-act="lvl" data-t="${esc(t)}" data-v="${v}" aria-pressed="${v === now}">${v}</button>`).join('')}</div>`;
  const stepper = (field: StepField, t: string, value: string, label: string, atMin: boolean, atMax: boolean) =>
    `<div class="gb-step" role="group" aria-label="${label}"><button type="button" class="gb-pm" data-step="${field}" data-t="${esc(t)}" data-d="-1" aria-label="${label} weniger"${atMin ? ' disabled' : ''}>−</button><output class="gb-val">${value}</output><button type="button" class="gb-pm" data-step="${field}" data-t="${esc(t)}" data-d="1" aria-label="${label} mehr"${atMax ? ' disabled' : ''}>+</button></div>`;
  const sw = (on: boolean, act: string, t: string, label: string, sub = '') =>
    `<button type="button" class="gb-switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-act="${act}" data-t="${esc(t)}"><i aria-hidden="true"></i><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  const textField = (t: string, f: 'name' | 'text', value: string, label: string, max: number, ph = '') =>
    `<label class="gb-field"><span>${label}</span><input class="gb-input" type="text" maxlength="${max}" autocomplete="off" spellcheck="false" data-text="${f}" data-t="${esc(t)}" value="${esc(value)}" placeholder="${esc(ph)}"></label>`;
  const speciesPicker = (act: string, t: string, now: Species | null, label: string) =>
    `<div class="gb-species" role="group" aria-label="${label}">${SPECIES_LIST.map((sp) => `<button type="button" class="gb-sp${sp === now ? ' sel' : ''}" data-act="${act}" data-t="${esc(t)}" data-v="${sp}" aria-pressed="${sp === now}" style="--c:${spColour(sp)}">${pic(sp)}<span>${spName(sp)}</span></button>`).join('')}</div>`;
  const ask = (key: string, question: string, yes: string) => ui.confirm === key
    ? `<div class="gb-ask" role="alertdialog" aria-label="${esc(question)}"><p>${question}</p><div class="gb-row"><button type="button" class="gb-btn gb-danger" data-act="yes" data-v="${esc(key)}">${yes}</button><button type="button" class="gb-btn" data-act="no">Nein, behalten</button></div></div>` : '';
  const dots = (mods: readonly ModId[]) => `<span class="gb-dots" aria-hidden="true">${SLOT_IDS.map((s) => { const m = modIn(mods, s); return `<i class="gb-dot${m ? ' on' : ''}" style="--m:${m?.colour ?? '#fff'}"></i>`; }).join('')}</span>`;

  /** the six slots of a guardian or leader; the open one shows its choices */
  const slotsHtml = (t: string, l: LeaderDef) => {
    const open = SLOT_IDS.find((s) => ui.pick === `slot:${t}:${s}`);
    const cells = SLOT_IDS.map((s) => {
      const m = modIn(l.mods, s), key = `slot:${t}:${s}`;
      return `<button type="button" class="gb-slot${m ? ' on' : ''}${open === s ? ' open' : ''}" style="--m:${m?.colour ?? '#ffffff'}" data-act="pick" data-key="${esc(key)}" aria-expanded="${open === s}"><small>${SLOT_NAMES[s]}</small><b>${m ? m.name : 'leer'}</b></button>`;
    }).join('');
    const list = open ? `<div class="gb-mods" role="group" aria-label="${SLOT_NAMES[open]}: Mutation wählen">
      <button type="button" class="gb-mod${modIn(l.mods, open) ? '' : ' sel'}" data-act="slot" data-t="${esc(t)}" data-slot="${open}" data-v="" aria-pressed="${!modIn(l.mods, open)}"><i class="gb-swatch" aria-hidden="true"></i><span><b>Leer</b><small>Hier trägt er, was seine Art ab Werk hat.</small></span></button>
      ${MODS_BY_SLOT[open].map((m) => { const on = modIn(l.mods, open)?.id === m.id; return `<button type="button" class="gb-mod${on ? ' sel' : ''}" style="--m:${m.colour}" data-act="slot" data-t="${esc(t)}" data-slot="${open}" data-v="${m.id}" aria-pressed="${on}"><i class="gb-swatch" aria-hidden="true"></i><span><b>${m.name}</b><small>${m.text}</small></span></button>`; }).join('')}
    </div>` : '';
    return `<div class="gb-slots">${cells}</div>${list}`;
  };

  /** a guardian (with its place on the map) or a leader (without) */
  const leaderHtml = (t: string, l: LeaderDef, stage: StageDef | null) => {
    const open = ui.open.has(t);
    const head = `<button type="button" class="gb-ihead" data-act="toggle" data-key="${esc(t)}" aria-expanded="${open}">${pic(l.sp)}<span class="gb-htxt"><b data-label="${esc(t)}">${esc(l.name)}</b><small>${spName(l.sp)} · Level ${l.level}${l.variant ? ` · ${variantName(l.variant)}` : ''}</small>${dots(l.mods)}</span>${chev}</button>`;
    if (!open) return `<div class="gb-item gb-guard" style="--c:${spColour(l.sp)}">${head}</div>`;
    const g = stage ? (l as GuardianDef) : null;
    const variants = hasVariants(l.sp) ? `<h5>Variante</h5><div class="gb-variants" role="group" aria-label="Variante">${VARIANT_OPTS.map((v) => {
      const k = v ?? 'standard', on = l.variant === v;
      return `<button type="button" class="gb-var${on ? ' sel' : ''}" style="--a:${VARIANTS[k].colour};--b:${VARIANTS[k].colour2}" data-act="variant" data-t="${esc(t)}" data-v="${v ?? ''}" aria-pressed="${on}"><i class="gb-swatch" aria-hidden="true"></i><b>${VARIANTS[k].name}</b></button>`;
    }).join('')}</div>` : '';
    const factors = FACTORS.map(({ f, label }) => `<div class="gb-num"><span>${label}</span>${stepper(f, t, `×${de(l[f])}`, label, l[f] <= LIMITS.mul[0], l[f] >= LIMITS.mul[1])}</div>`).join('');
    const place = g && stage ? `<div class="gb-place"><h5>Ort</h5>${mapSvg(stage, t, true)}${nudges(t)}<p class="gb-hint">Tippe auf die Karte: dort wartet ${esc(l.name)} in jedem Lauf. Steht der Ort nicht frei, rückt er auf den nächsten freien Boden.</p></div>` : '';
    const remove = stage ? `<button type="button" class="gb-btn gb-danger gb-wide" data-act="del-guard" data-t="${esc(t)}">Wächter entfernen</button>` : '';
    return `<div class="gb-item gb-guard open" style="--c:${spColour(l.sp)}">${head}<div class="gb-in${place ? ' gb-split' : ''}">
      <div class="gb-fields">
        ${textField(t, 'name', l.name, 'Name', LIMITS.name)}
        ${textField(t, 'text', l.text, 'Spruch (Banner beim Treffen)', LIMITS.text, 'leer = kein Spruch')}
        <h5>Art</h5>${speciesPicker('sp', t, l.sp, 'Art')}
        <div class="gb-num"><span>Level</span>${seg(t, l.level, 'Level')}</div>
        <h5>Mutationen je Platz</h5><p class="gb-hint">Eine je Platz; sie ersetzen, was die Art dort ab Werk trägt.</p>${slotsHtml(t, l)}
        ${variants}
        <h5>Faktoren</h5><div class="gb-factors">${factors}</div>
      </div>
      ${place}
      ${remove}
    </div></div>`;
  };
  const nudges = (t: string) => `<div class="gb-nudge" role="group" aria-label="Ort fein verschieben">${([['◀', -0.5, 0, 'nach links'], ['▲', 0, -0.5, 'nach oben'], ['▼', 0, 0.5, 'nach unten'], ['▶', 0.5, 0, 'nach rechts']] as const)
    .map(([s, dx, dz, a]) => `<button type="button" class="gb-pm" data-act="nudge" data-t="${esc(t)}" data-dx="${dx}" data-dz="${dz}" aria-label="Ort ${a}">${s}</button>`).join('')}</div>`;

  const groupHtml = (stage: StageDef, g: GroupDef, gi: number) => {
    const t = `gr:${stage.id}:${gi}`, open = ui.open.has(t);
    const head = `<button type="button" class="gb-ihead" data-act="toggle" data-key="${esc(t)}" aria-expanded="${open}"><span class="gb-faces">${g.list.slice(0, 4).map((sp) => pic(sp)).join('')}${g.list.length > 4 ? `<i class="gb-more">+${g.list.length - 4}</i>` : ''}</span><span class="gb-htxt"><b>Gruppe ${gi + 1}</b><small>${g.list.map(spName).join(', ')}</small></span><span class="gb-lv">L${g.level}</span>${chev}</button>`;
    if (!open) return `<div class="gb-item gb-group">${head}</div>`;
    const adding = ui.pick === `ga:${t}`;
    return `<div class="gb-item gb-group open">${head}<div class="gb-in gb-split">
      <div class="gb-fields">
        <h5>Arten <small>${g.list.length} / ${LIMITS.groupSize}</small></h5>
        <div class="gb-chips">${g.list.map((sp, j) => `<span class="gb-chip" style="--c:${spColour(sp)}">${pic(sp)}<b>${spName(sp)}</b><button type="button" class="gb-x" data-act="grp-del-sp" data-t="${esc(t)}" data-i="${j}" aria-label="${spName(sp)} entfernen"${g.list.length <= 1 ? ' disabled' : ''}>×</button></span>`).join('')}</div>
        ${g.list.length < LIMITS.groupSize ? `<button type="button" class="gb-btn gb-add${adding ? ' sel' : ''}" data-act="pick" data-key="ga:${esc(t)}" aria-expanded="${adding}">+ Art hinzufügen</button>` : ''}
        ${adding ? speciesPicker('grp-add-sp', t, null, 'Art hinzufügen') : ''}
        <div class="gb-num"><span>Level der Gruppe</span>${seg(t, g.level, 'Level der Gruppe')}</div>
      </div>
      <div class="gb-place"><h5>Ort</h5>${mapSvg(stage, t, true)}${nudges(t)}<p class="gb-hint">Tippe auf die Karte: die Gruppe steht im Kreis um diesen Punkt.</p></div>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="del-group" data-t="${esc(t)}">Gruppe entfernen</button>
    </div></div>`;
  };

  const stageHtml = (set: EncounterSet, stage: StageDef, si: number, count: number) => {
    const key = `s:${stage.id}`, open = ui.open.has(key), t = `st:${stage.id}`;
    const n = stageSize(stage);
    const sub = n ? `${pl(stage.groups.length, 'Gruppe', 'Gruppen')} · ${pl(stage.guardians.length, 'Wächter', 'Wächter')} · ${pl(n, 'Gegner', 'Gegner')}` : 'leer – wird übersprungen';
    const head = `<button type="button" class="gb-head" data-act="toggle" data-key="${esc(key)}" aria-expanded="${open}"><span class="gb-badge">${si + 1}</span><span class="gb-htxt"><b data-label="${esc(t)}">${esc(stage.name)}</b><small>${sub}${stage.after.on ? ' · danach Begegnung' : ''}</small></span>${chev}</button>`;
    if (!open) return `<article class="gb-card gb-stage">${head}</article>`;
    const pool = new Set(stage.after.pool);
    const chooser = stage.after.on ? `<div class="gb-pool">
        <p class="gb-hint">Aus welchen Begegnungen gezogen wird. <b>Keins angehakt = alle aktiven.</b> Daneben die Chance nach dieser Stufe.</p>
        ${set.encounters.map((e) => { const on = pool.has(e.id); return `<button type="button" class="gb-check${on ? ' sel' : ''}${e.on ? '' : ' off'}" data-act="pool" data-t="${esc(t)}" data-v="${esc(e.id)}" aria-pressed="${on}"><i class="gb-box" aria-hidden="true"></i><span><b>${esc(e.name)}</b><small>${e.on ? `Gewicht ${de(e.weight)}` : 'ausgeschaltet'}</small></span><em>${chanceText(set, e, stage.after.pool)}</em></button>`; }).join('')}
        ${drawable(set, stage.after.pool).length ? '' : '<p class="gb-warn">Aus dieser Auswahl kann gerade nichts kommen (aus, Gewicht 0 oder ohne Gegner) – nach der Stufe geht es dann direkt weiter.</p>'}
      </div>` : '';
    return `<article class="gb-card gb-stage open">${head}<div class="gb-in">
      ${textField(t, 'name', stage.name, 'Name der Stufe', LIMITS.name)}
      <div class="gb-row gb-tools-row">
        <button type="button" class="gb-btn" data-act="stage-up" data-t="${esc(t)}"${si === 0 ? ' disabled' : ''} aria-label="Stufe nach vorn">▲ Früher</button>
        <button type="button" class="gb-btn" data-act="stage-down" data-t="${esc(t)}"${si === count - 1 ? ' disabled' : ''} aria-label="Stufe nach hinten">▼ Später</button>
        <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="del-stage:${esc(stage.id)}"${count <= 1 ? ' disabled' : ''}>Entfernen</button>
      </div>
      ${ask(`del-stage:${stage.id}`, `Stufe „${esc(stage.name)}“ mit allen Gruppen und Wächtern entfernen?`, 'Ja, entfernen')}
      <div class="gb-overview">${mapSvg(stage, null, false)}<p class="gb-legend"><i class="gb-lg-grp"></i>Gruppe <i class="gb-lg-guard"></i>Wächter <i class="gb-lg-land"></i>Landeplatz</p></div>
      <div class="gb-cols">
        <section class="gb-sec"><h4>Gruppen</h4>
          ${stage.groups.map((g, gi) => groupHtml(stage, g, gi)).join('') || '<p class="gb-hint">Keine Gruppe.</p>'}
          ${stage.groups.length < LIMITS.groups ? `<button type="button" class="gb-btn gb-add gb-wide" data-act="add-group" data-t="${esc(t)}">+ Gruppe hinzufügen</button>` : ''}
        </section>
        <section class="gb-sec"><h4>Wächter</h4>
          ${stage.guardians.map((g) => leaderHtml(`g:${g.id}`, g, stage)).join('') || '<p class="gb-hint">Kein Wächter.</p>'}
          ${stage.guardians.length < LIMITS.guardians ? `<button type="button" class="gb-btn gb-add gb-wide" data-act="add-guard" data-t="${esc(t)}">+ Wächter hinzufügen</button>` : ''}
        </section>
      </div>
      <section class="gb-sec"><h4>Danach</h4>
        ${sw(stage.after.on, 'after-on', t, 'Danach eine Zufalls-Begegnung', si === count - 1 ? 'Nach der letzten Stufe: vor dem Schwarm' : 'Erst wenn sie besiegt ist, beginnt die nächste Stufe')}
        ${chooser}
      </section>
    </div></article>`;
  };

  const stagesHtml = (set: EncounterSet) => {
    const m = theMap(set);
    return `<p class="gb-lead">Karte <b>${esc(m.name)}</b> (Gebiet 1). Stufe 1 steht beim Start da; ist eine Stufe besiegt, brechen die Gegner der nächsten an ihren Orten aus dem Boden. Wächter warten in jedem Lauf am selben Ort.</p>
      ${m.stages.map((s, i) => stageHtml(set, s, i, m.stages.length)).join('')}
      ${m.stages.length < LIMITS.stages ? '<button type="button" class="gb-btn gb-add gb-wide gb-big" data-act="add-stage">+ Stufe hinzufügen</button>' : ''}
      <p class="gb-hint gb-fin">Nach der letzten Stufe: der Schwarm (${pl(m.finale.swarm.length, 'Gegner', 'Gegner')}, Level ${m.finale.level}), dann der Sieg.</p>`;
  };

  const encounterHtml = (set: EncounterSet, e: EncounterDef) => {
    const key = `e:${e.id}`, open = ui.open.has(key), n = e.enemies.reduce((k, x) => k + x.n, 0) + (e.guardian ? 1 : 0);
    const head = `<div class="gb-headrow"><button type="button" class="gb-head" data-act="toggle" data-key="${esc(key)}" aria-expanded="${open}"><span class="gb-htxt"><b data-label="${esc(key)}">${esc(e.name)}</b><small>${e.on ? `Chance ${chanceText(set, e)}` : 'aus'} · ${pl(n, 'Gegner', 'Gegner')} · ${e.perEnemy} ${e.perEnemy === 1 ? 'Mutation' : 'Mutationen'} je Gegner</small></span>${chev}</button>${sw(e.on, 'enc-on', key, e.on ? 'an' : 'aus')}</div>`;
    if (!open) return `<article class="gb-card gb-enc${e.on ? '' : ' off'}">${head}</article>`;
    const muts = new Set(e.mutations), mk = `m:${e.id}`, mOpen = ui.open.has(mk);
    const slotsUsed = new Set(e.mutations.map((id) => modDef(id)!.slot)).size;
    const enemies = e.enemies.map((x, i) => {
      const t = `en:${e.id}:${i}`, picking = ui.pick === `sp:${t}`;
      return `<div class="gb-enemy" style="--c:${spColour(x.sp)}">
        <div class="gb-row"><button type="button" class="gb-spbtn${picking ? ' sel' : ''}" data-act="pick" data-key="sp:${esc(t)}" aria-expanded="${picking}">${pic(x.sp)}<b>${spName(x.sp)}</b><span class="gb-chev" aria-hidden="true">${chevron('right')}</span></button><button type="button" class="gb-x" data-act="del-enemy" data-t="${esc(t)}" aria-label="${spName(x.sp)} entfernen"${e.enemies.length <= 1 ? ' disabled' : ''}>×</button></div>
        ${picking ? speciesPicker('sp', t, x.sp, 'Art') : ''}
        <div class="gb-row"><div class="gb-num"><span>Anzahl</span>${stepper('n', t, String(x.n), 'Anzahl', x.n <= LIMITS.n[0], x.n >= LIMITS.n[1])}</div><div class="gb-num"><span>Level</span>${seg(t, x.level, 'Level')}</div></div>
      </div>`;
    }).join('');
    const mutList = mOpen ? SLOT_IDS.map((s) => `<fieldset class="gb-mgroup"><legend>${SLOT_NAMES[s]}</legend>${MODS_BY_SLOT[s].map((m) => { const on = muts.has(m.id); return `<button type="button" class="gb-check gb-mcheck${on ? ' sel' : ''}" style="--m:${m.colour}" data-act="mut" data-t="${esc(key)}" data-v="${m.id}" aria-pressed="${on}"><i class="gb-box" aria-hidden="true"></i><span><b>${m.name}</b><small>${m.text}</small></span></button>`; }).join('')}</fieldset>`).join('') : '';
    const chosen = e.mutations.length ? `<span class="gb-tags">${e.mutations.map((id) => { const m = modDef(id)!; return `<i class="gb-tag" style="--m:${m.colour}">${m.name}</i>`; }).join('')}</span>` : '<span class="gb-hint">keine – die Gegner kommen ohne Mutation</span>';
    const leader = e.guardian;
    return `<article class="gb-card gb-enc open${e.on ? '' : ' off'}">${head}<div class="gb-in">
      ${textField(key, 'name', e.name, 'Name (Banner)', LIMITS.name)}
      ${textField(key, 'text', e.text, 'Kurzer Text', LIMITS.text, 'leer = kein Text')}
      <div class="gb-num gb-weight"><span>Gewicht <small>0 = nie</small></span>${stepper('weight', key, de(e.weight), 'Gewicht', e.weight <= LIMITS.weight[0], e.weight >= LIMITS.weight[1])}<em class="gb-chance">${e.on ? `Chance ${chanceText(set, e)}` : 'aus: nie'}</em></div>
      <section class="gb-sec"><h4>Gegner <small>${e.enemies.length} / ${LIMITS.encounterEnemies}</small></h4>${enemies}
        ${e.enemies.length < LIMITS.encounterEnemies ? `<button type="button" class="gb-btn gb-add gb-wide" data-act="add-enemy" data-t="${esc(key)}">+ Gegner hinzufügen</button>` : ''}</section>
      <section class="gb-sec"><h4>Mutationen</h4>
        <div class="gb-num"><span>Pro Gegner <small>zufällig aus der Liste, höchstens eine je Platz</small></span>${stepper('perEnemy', key, String(e.perEnemy), 'Mutationen pro Gegner', e.perEnemy <= LIMITS.perEnemy[0], e.perEnemy >= LIMITS.perEnemy[1])}</div>
        ${e.perEnemy > slotsUsed ? `<p class="gb-warn">Die Liste deckt ${pl(slotsUsed, 'Platz', 'Plätze')} ab – jeder Gegner bekommt höchstens ${slotsUsed}.</p>` : ''}
        <button type="button" class="gb-head gb-sub" data-act="toggle" data-key="${esc(mk)}" aria-expanded="${mOpen}"><span class="gb-htxt"><b>Erlaubte Mutationen <small>${e.mutations.length} gewählt</small></b>${mOpen ? '' : chosen}</span>${chev}</button>
        ${mutList}
      </section>
      <section class="gb-sec"><h4>Anführer</h4>
        ${sw(!!leader, 'leader', key, 'Mit Anführer', 'Ein benannter Einzelner, kommt als Letzter')}
        ${leader ? leaderHtml(`l:${e.id}`, leader, null) : ''}
      </section>
      <div class="gb-row gb-tools-row">
        <button type="button" class="gb-btn" data-act="dup-enc" data-t="${esc(key)}"${set.encounters.length >= LIMITS.encounters ? ' disabled' : ''}>Duplizieren</button>
        <button type="button" class="gb-btn gb-danger" data-act="ask" data-v="del-enc:${esc(e.id)}">Löschen</button>
      </div>
      ${ask(`del-enc:${e.id}`, `Begegnung „${esc(e.name)}“ löschen?`, 'Ja, löschen')}
    </div></article>`;
  };

  const poolHtml = (set: EncounterSet) => {
    const live = drawable(set);
    return `<p class="gb-lead">Der Pool: nach einer Stufe mit „Danach eine Zufalls-Begegnung“ wird nach Gewicht eine gezogen. Jeder ihrer Gegner bekommt eigene zufällige Mutationen aus ihrer Liste. ${live.length ? `Gerade ${pl(live.length, 'aktive', 'aktive')}.` : '<b>Gerade kann keine kommen.</b>'}</p>
      <div class="gb-grid">${set.encounters.map((e) => encounterHtml(set, e)).join('') || '<p class="gb-hint">Noch keine Begegnung.</p>'}</div>
      ${set.encounters.length < LIMITS.encounters ? '<button type="button" class="gb-btn gb-add gb-wide gb-big" data-act="add-enc">+ Neue Begegnung</button>' : ''}`;
  };

  const toolsHtml = () => {
    const fac = isFactorySet();
    return `<h3>Speichern und teilen</h3>
      <p class="gb-state${fac ? '' : ' changed'}" data-state><i aria-hidden="true"></i>${fac ? 'Werkseinstellung' : 'Geändert – gilt ab dem nächsten Lauf'}</p>
      <p class="gb-hint">Jede Änderung ist sofort gespeichert (nur in diesem Browser) und wird beim Speichern geprüft: Unbekanntes fällt weg, Zahlen bleiben in ihren Grenzen, Orte rücken auf freien Boden.</p>
      <button type="button" class="gb-btn gb-danger gb-wide" data-act="ask" data-v="reset"${fac ? ' disabled' : ''}>Zurücksetzen auf Werk</button>
      ${ask('reset', 'Alle Stufen, Wächter und Begegnungen auf die Werkseinstellung zurücksetzen?', 'Ja, zurücksetzen')}
      <h4>Als Text</h4>
      <div class="gb-row"><button type="button" class="gb-btn" data-act="export">Text zeigen</button><button type="button" class="gb-btn" data-act="copy">Kopieren</button><button type="button" class="gb-btn" data-act="import">Text übernehmen</button></div>
      <textarea class="gb-io" data-io rows="6" spellcheck="false" autocomplete="off" aria-label="Begegnungen als Text" placeholder="Hier erscheint der Text – oder füge einen ein und tippe „Text übernehmen“.">${esc(ui.io)}</textarea>`;
  };

  const back = (cls: string) => `<button class="${cls}" type="button" data-back aria-label="Zurück zum Game Master"><span class="gm-back-ico">${chevron('left')}</span><span class="gm-back-txt">Zurück zum Game Master</span><kbd class="gm-key" aria-hidden="true">Esc</kbd></button>`;
  root.innerHTML = `<div class="gm-bg" aria-hidden="true"></div>
    <div class="gm-body gb-body" data-body role="main" aria-labelledby="gb-title">
      <div class="gm-top">${back('gm-back')}</div>
      <div class="gm-col gb-col first">
        <section class="gm-card">
          ${consoleLine('Game Master · Begegnungen')}
          <header class="gm-head">
            <span class="gm-symbol" aria-hidden="true">${ICON.target()}</span>
            <div class="gm-title"><h1 id="gb-title">Begegnungen</h1><p>Stufen, Wächter, Zufalls-Begegnungen und Mutationen für Moosmond. Neue Läufe spielen mit diesem Stand.</p></div>
          </header>
        </section>
        <div class="gb-tabs" role="tablist" aria-label="Bereich">
          <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="stufen">Stufen und Wächter</button>
          <button type="button" class="gb-tab" role="tab" data-act="tab" data-v="pool">Begegnungen</button>
        </div>
        <div class="gb-pane" role="tabpanel" data-pane></div>
        <section class="gb-card gb-store" data-tools aria-label="Speichern und teilen"></section>
        ${back('gm-down')}
      </div>
    </div>
    <p class="gb-toast" role="status" aria-live="polite" data-toast></p>`;
  const f = frame(root, d);
  const body = root.querySelector<HTMLElement>('.gm-body')!;
  const pane = root.querySelector<HTMLElement>('[data-pane]')!;
  const tools = root.querySelector<HTMLElement>('[data-tools]')!;
  const toast = root.querySelector<HTMLElement>('[data-toast]')!;
  let stopped = false, own = false, toastN = 0;

  /** what has focus, as a selector for its twin after a new render (keyboard users keep their place) */
  const focusKey = (el: Element | null): string | null => {
    if (!el || !root.contains(el)) return null;
    const keys = ['data-act', 'data-step', 'data-t', 'data-v', 'data-key', 'data-d', 'data-slot', 'data-i', 'data-dx', 'data-dz', 'data-io', 'data-text'];
    const parts = keys.filter((k) => el.hasAttribute(k)).map((k) => `[${k}="${(el.getAttribute(k) ?? '').replace(/"/g, '')}"]`);
    return parts.length ? parts.join('') : null;
  };
  const render = () => {
    if (stopped) return;
    const set = currentSet();
    const top = body.scrollTop;
    const fk = focusKey(document.activeElement);
    pane.innerHTML = ui.tab === 'stufen' ? stagesHtml(set) : poolHtml(set);
    tools.innerHTML = toolsHtml();
    for (const b of root.querySelectorAll<HTMLElement>('.gb-tab')) { const on = b.dataset.v === ui.tab; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
    body.scrollTop = top;
    if (fk) root.querySelector<HTMLElement>(fk)?.focus?.({ preventScroll: true });
  };
  const say = (text: string, tone: Tone = '') => {
    toast.textContent = text;
    toast.dataset.tone = tone;
    toast.classList.add('show');
    const n = ++toastN;
    f.later(tone === 'bad' || tone === 'warn' ? 4200 : 2600, () => { if (n === toastN) toast.classList.remove('show'); });
  };
  const refuse = (text: string, el?: Element | null) => { say(text, 'bad'); audio.play('crack', 0.45, 0.62); if (el) nope(el); };

  // ------------------------------------------------------------ changing the set: always a copy, always through sanitize
  /** typed text that is not saved yet (it is saved on `change`, or together with the next change, or when the page closes) */
  const pending = new Map<string, { t: string; f: 'name' | 'text'; v: string }>();
  const applyText = (set: EncounterSet, t: string, field: 'name' | 'text', v: string) => {
    const [k, id] = t.split(':');
    if (k === 'st') { const s = stageById(set, id); if (s && field === 'name') s.name = v; return; }
    if (k === 'e') { const e = encById(set, id); if (e) e[field] = v; return; }
    const l = leaderAt(set, t);
    if (l) l[field] = v;
  };
  /** what cleaning changed, in words (a place pushed onto free ground first) */
  const whatChanged = (draft: EncounterSet, clean: EncounterSet): string => {
    const dm = theMap(draft), cm = theMap(clean);
    for (const s of dm.stages) {
      const cs = cm.stages.find((x) => x.id === s.id);
      if (!cs) continue;
      for (const g of s.guardians) { const c = cs.guardians.find((x) => x.id === g.id); if (c && (c.x !== g.x || c.z !== g.z)) return `Der Ort von „${c.name}“ war nicht frei – auf den nächsten freien Boden gerückt.`; }
      for (let i = 0; i < s.groups.length; i++) { const c = cs.groups[i]; if (c && (c.x !== s.groups[i].x || c.z !== s.groups[i].z)) return `Der Ort von Gruppe ${i + 1} war nicht frei – auf den nächsten freien Boden gerückt.`; }
    }
    return 'Bereinigt: unerlaubte Zeichen, Grenzen oder doppelte Namen wurden angepasst.';
  };
  /** change a copy of the current set in `fn` (a returned text refuses the change and is said), save it through sanitize, show the result */
  const commit = (fn: (draft: EncounterSet) => string | void, opts: { render?: boolean; el?: Element | null } = {}): boolean => {
    if (stopped) return false;
    const draft = copy(currentSet());
    for (const p of pending.values()) applyText(draft, p.t, p.f, p.v);
    pending.clear();
    let no: string | void;
    try { no = fn(draft); } catch { no = 'Das ging nicht – nichts geändert.'; }
    if (no) { refuse(no, opts.el); if (opts.render !== false) render(); return false; }
    if (!theMap(draft).stages.some((s) => stageSize(s) > 0)) { refuse('Mindestens ein Gegner muss auf der Karte bleiben.', opts.el); render(); return false; }
    own = true;
    const clean = saveEncounters(draft);
    own = false;
    if (!sameSet(draft, clean)) say(whatChanged(draft, clean), 'warn');
    if (opts.render !== false) render();
    return true;
  };
  /** a text field was left (or Enter): save it, then show the cleaned text without building the page again (the next field keeps its tap) */
  const saveText = (input: HTMLInputElement) => {
    const t = input.dataset.t!, field = input.dataset.text as 'name' | 'text';
    pending.delete(`${t}|${field}`);
    const v = input.value;
    if (field === 'name' && !v.trim()) {
      refuse('Ein Name braucht mindestens ein Zeichen.', input);
      input.value = nameOf(currentSet(), t);
      return;
    }
    commit((dr) => { applyText(dr, t, field, v); }, { render: false });
    const set = currentSet();
    const now = field === 'name' ? nameOf(set, t) : textOf(set, t);
    if (input.value !== now) input.value = now;
    if (field === 'name') for (const lab of root.querySelectorAll<HTMLElement>('[data-label]')) if (lab.dataset.label === t) lab.textContent = now;
    syncState();
  };
  const nameOf = (set: EncounterSet, t: string): string => {
    const [k, id] = t.split(':');
    if (k === 'st') return stageById(set, id)?.name ?? '';
    if (k === 'e') return encById(set, id)?.name ?? '';
    return leaderAt(set, t)?.name ?? '';
  };
  const textOf = (set: EncounterSet, t: string): string => {
    const [k, id] = t.split(':');
    if (k === 'e') return encById(set, id)?.text ?? '';
    return leaderAt(set, t)?.text ?? '';
  };
  const syncState = () => {
    const st = tools.querySelector<HTMLElement>('[data-state]');
    if (!st) return;
    const fac = isFactorySet();
    st.classList.toggle('changed', !fac);
    st.innerHTML = `<i aria-hidden="true"></i>${fac ? 'Werkseinstellung' : 'Geändert – gilt ab dem nächsten Lauf'}`;
    tools.querySelector<HTMLButtonElement>('[data-v="reset"]')?.toggleAttribute('disabled', fac);
  };

  // ------------------------------------------------------------ the steppers (press and hold repeats)
  const stepValue = (set: EncounterSet, field: StepField, t: string): number | null => {
    if (field === 'weight' || field === 'perEnemy') { const e = encById(set, t.slice(2)); return e ? e[field] : null; }
    if (field === 'n') return enemyAt(set, t)?.n ?? null;
    const l = leaderAt(set, t);
    return l ? l[field] : null;
  };
  /** one step; false when nothing moved (at a limit, or the thing is gone). `draw`: build the page again (a held button keeps its element instead) */
  const step = (field: StepField, t: string, dir: number, draw = true): boolean => {
    const cur = stepValue(currentSet(), field, t);
    if (cur === null) return false;
    let next: number;
    if (field === 'weight') next = clampN(Math.round((cur + dir * 5) / 5) * 5, LIMITS.weight[0], LIMITS.weight[1]);
    else if (field === 'perEnemy') next = clampN(cur + dir, LIMITS.perEnemy[0], LIMITS.perEnemy[1]);
    else if (field === 'n') next = clampN(cur + dir, LIMITS.n[0], LIMITS.n[1]);
    else { const s = FACTORS.find((x) => x.f === field)!.step; next = clampN(round2(Math.round((cur + dir * s) / s) * s), LIMITS.mul[0], LIMITS.mul[1]); }
    if (next === cur) return false;
    return commit((dr) => {
      if (field === 'weight' || field === 'perEnemy') { const e = encById(dr, t.slice(2)); if (e) e[field] = next; return; }
      if (field === 'n') { const x = enemyAt(dr, t); if (x) x.n = next; return; }
      const l = leaderAt(dr, t);
      if (l) l[field] = next;
    }, { render: draw });
  };
  /** while a stepper is held only its number changes (the button under the finger stays the same element, so its release arrives);
   * the whole page follows when it is let go */
  const lo = (field: StepField) => (field === 'weight' ? LIMITS.weight[0] : field === 'perEnemy' ? LIMITS.perEnemy[0] : field === 'n' ? LIMITS.n[0] : LIMITS.mul[0]);
  const hi = (field: StepField) => (field === 'weight' ? LIMITS.weight[1] : field === 'perEnemy' ? LIMITS.perEnemy[1] : field === 'n' ? LIMITS.n[1] : LIMITS.mul[1]);
  const patchStepper = (box: Element | null, field: StepField, t: string) => {
    const v = stepValue(currentSet(), field, t);
    if (!box || v === null) return;
    const out = box.querySelector('.gb-val');
    if (out) out.textContent = field === 'weight' ? de(v) : field === 'perEnemy' || field === 'n' ? String(v) : `×${de(v)}`;
    const [minus, plus] = box.querySelectorAll<HTMLButtonElement>('.gb-pm');
    if (minus) minus.disabled = v <= lo(field);
    if (plus) plus.disabled = v >= hi(field);
  };
  let holdN = 0, dirty = false, stopRepeat: (() => void) | null = null;
  const holdEnd = () => {
    holdN++;
    stopRepeat?.(); stopRepeat = null;
    if (dirty) { dirty = false; render(); }
  };
  const onDown = (ev: Event) => {
    const b = (ev.target as Element).closest?.<HTMLButtonElement>('[data-step]');
    if (!b || b.disabled || stopped) return;
    holdEnd();
    const field = b.dataset.step as StepField, t = b.dataset.t!, dir = Number(b.dataset.d), box = b.closest('.gb-step');
    const once = () => { if (!step(field, t, dir, false)) return false; dirty = true; patchStepper(box, field, t); return true; };
    audio.play('tap', 0.55, dir > 0 ? 1.15 : 0.95);
    if (!once()) return;
    const mine = holdN;
    f.later(420, () => {
      if (mine !== holdN || stopped) return;
      stopRepeat = f.every(90, () => { if (!once()) { stopRepeat?.(); stopRepeat = null; } });
    });
  };

  // ------------------------------------------------------------ taps
  const toggleOpen = (key: string) => { if (ui.open.has(key)) ui.open.delete(key); else ui.open.add(key); };
  const flashAt = (el: Element, colour = PINK) => { const [x, y] = centre(el); fx.burst(x, y, colour, 16, 260); };
  const onClick = (ev: Event) => {
    const t0 = ev.target as Element;
    if (f.besideClick(t0)) return;
    const backBtn = t0.closest?.('[data-back]');
    if (backBtn) { f.leave(backBtn); return; }
    if (f.leaving || stopped) return;
    // the map: a tap sets the place (a click from the keyboard has no place: it is ignored)
    const map = t0.closest?.<SVGElement>('[data-map]');
    if (map) {
      const me = ev as MouseEvent;
      if (!me.detail) return;
      const at = mapPoint(map, me.clientX, me.clientY);
      if (!at) return;
      const t = map.dataset.t!;
      audio.play('pick', 0.6, 1.1);
      commit((dr) => setPlace(dr, t, at.x, at.z));
      return;
    }
    // a stepper: handled on pointerdown (so it can repeat); a click without a pointer (keyboard) steps once
    const st = t0.closest?.<HTMLButtonElement>('[data-step]');
    if (st) { if (!(ev as MouseEvent).detail && !st.disabled) step(st.dataset.step as StepField, st.dataset.t!, Number(st.dataset.d)); return; }
    const b = t0.closest?.<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    act(b);
  };
  const setPlace = (dr: EncounterSet, t: string, x: number, z: number) => {
    if (t.startsWith('g:')) { const g = guardianById(dr, t.slice(2))?.g; if (g) { g.x = x; g.z = z; } return; }
    const g = groupAt(dr, t);
    if (g) { g.x = x; g.z = z; }
  };
  const placeOf = (set: EncounterSet, t: string) => (t.startsWith('g:') ? guardianById(set, t.slice(2))?.g : groupAt(set, t));

  const act = (b: HTMLElement) => {
    const a = b.dataset.act!, t = b.dataset.t ?? '', v = b.dataset.v ?? '';
    const [, id] = t.split(':');
    switch (a) {
      case 'tab':
        if (ui.tab === v) return;
        audio.play('tap', 0.7, 1.05);
        ui.tab = lastTab = v === 'pool' ? 'pool' : 'stufen';
        ui.pick = ui.confirm = null;
        render();
        body.scrollTop = 0;
        return;
      case 'toggle':
        audio.play('tap', 0.6, ui.open.has(b.dataset.key!) ? 0.9 : 1.1);
        toggleOpen(b.dataset.key!);
        ui.pick = null;
        render();
        return;
      case 'pick':
        audio.play('tap', 0.6, 1.1);
        ui.pick = ui.pick === b.dataset.key ? null : b.dataset.key!;
        render();
        return;
      case 'ask':
        audio.play('tap', 0.7, 0.9);
        ui.confirm = ui.confirm === v ? null : v;
        render();
        return;
      case 'no':
        audio.play('tap', 0.6, 0.9);
        ui.confirm = null;
        render();
        return;
      case 'yes': return answer(v, b);
      case 'export':
        audio.play('tap', 0.7);
        ui.io = exportEncounters();
        render();
        say('Der Text steht im Feld – kopieren und aufheben oder weitergeben.', 'good');
        return;
      case 'copy': {
        audio.play('tap', 0.7);
        ui.io = exportEncounters();
        render();
        const clip = (globalThis.navigator as Navigator | undefined)?.clipboard;
        if (!clip?.writeText) { say('Kopieren geht hier nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); return; }
        clip.writeText(ui.io).then(() => { if (!stopped) say('Kopiert.', 'good'); }, () => { if (!stopped) say('Kopieren ging nicht – markiere den Text im Feld und kopiere ihn.', 'warn'); });
        return;
      }
      case 'import': return doImport(b);
    }
    // ---- changes of the set
    const set = currentSet();
    switch (a) {
      // stages
      case 'add-stage': {
        audio.play('reveal', 0.4, 1.2); flashAt(b, MINT);
        const m = theMap(set), sid = freshId(m.stages.map((s) => s.id), `stufe-${m.stages.length + 1}`);
        if (commit((dr) => { const s = blankStage(theMap(dr).stages.length + 1); s.id = sid; theMap(dr).stages.push(s); })) { ui.open.add(`s:${sid}`); render(); }
        return;
      }
      case 'stage-up': case 'stage-down':
        audio.play('tap', 0.7, a === 'stage-up' ? 1.15 : 0.95);
        commit((dr) => {
          const list = theMap(dr).stages, i = list.findIndex((s) => s.id === id), j = i + (a === 'stage-up' ? -1 : 1);
          if (i < 0 || j < 0 || j >= list.length) return 'Weiter geht es nicht.';
          [list[i], list[j]] = [list[j], list[i]];
        });
        return;
      case 'after-on':
        audio.play('tap', 0.7, 1.1);
        commit((dr) => { const s = stageById(dr, id); if (s) s.after.on = !s.after.on; });
        return;
      case 'pool':
        audio.play('pick', 0.5, 1.1);
        commit((dr) => { const s = stageById(dr, id); if (!s) return; s.after.pool = s.after.pool.includes(v) ? s.after.pool.filter((x) => x !== v) : [...s.after.pool, v]; });
        return;
      // groups
      case 'add-group': {
        audio.play('reveal', 0.4, 1.2); flashAt(b, MINT);
        const stage = stageById(set, id), gi = stage?.groups.length ?? 0, at = newSpot(stage), si = theMap(set).stages.indexOf(stage!);
        if (commit((dr) => { const s = stageById(dr, id); if (s) s.groups.push({ x: at.x, z: at.z, list: ['zwick'], level: clampN(si + 1, 1, 3) as Lvl }); })) { ui.open.add(`gr:${id}:${gi}`); render(); }
        return;
      }
      case 'del-group': {
        audio.play('tap', 0.8, 0.8);
        const [, sid, gi] = t.split(':');
        if (commit((dr) => { const s = stageById(dr, sid); if (s) s.groups.splice(Number(gi), 1); }, { el: b })) {
          for (const k of [...ui.open]) if (k.startsWith(`gr:${sid}:`)) ui.open.delete(k);
          render();
        }
        return;
      }
      case 'grp-add-sp':
        audio.play('pick', 0.6, 1.1);
        commit((dr) => { const g = groupAt(dr, t); if (!g) return; if (g.list.length >= LIMITS.groupSize) return `Höchstens ${LIMITS.groupSize} in einer Gruppe.`; g.list.push(v as Species); });
        return;
      case 'grp-del-sp':
        audio.play('tap', 0.7, 0.85);
        commit((dr) => { const g = groupAt(dr, t); if (!g) return; if (g.list.length <= 1) return 'Eine Gruppe braucht mindestens eine Art – entferne sonst die ganze Gruppe.'; g.list.splice(Number(b.dataset.i), 1); }, { el: b });
        return;
      case 'lvl':
        audio.play('tap', 0.6, 0.9 + Number(v) * 0.1);
        commit((dr) => {
          const lv = clampN(Number(v), 1, 3) as Lvl;
          if (t.startsWith('gr:')) { const g = groupAt(dr, t); if (g) g.level = lv; return; }
          if (t.startsWith('en:')) { const x = enemyAt(dr, t); if (x) x.level = lv; return; }
          const l = leaderAt(dr, t); if (l) l.level = lv;
        });
        return;
      case 'nudge': {
        audio.play('tap', 0.5, 1.2);
        const p = placeOf(set, t);
        if (!p) return;
        const x = round2(p.x + Number(b.dataset.dx)), z = round2(p.z + Number(b.dataset.dz));
        commit((dr) => setPlace(dr, t, x, z));
        return;
      }
      // guardians and leaders
      case 'add-guard': {
        audio.play('reveal', 0.4, 1.2); flashAt(b, MINT);
        const stage = stageById(set, id), at = newSpot(stage), gid = freshId(leaderIds(set), 'waechter');
        if (commit((dr) => { const s = stageById(dr, id); if (!s) return; const g = blankGuardian('zwick', at.x, at.z); g.id = gid; s.guardians.push(g); })) { ui.open.add(`g:${gid}`); render(); }
        return;
      }
      case 'del-guard':
        audio.play('tap', 0.8, 0.8);
        if (commit((dr) => { const hit = guardianById(dr, id); if (hit) hit.stage.guardians = hit.stage.guardians.filter((g) => g !== hit.g); }, { el: b })) { ui.open.delete(t); render(); }
        return;
      case 'sp':
        audio.play('pick', 0.6, 1.05);
        if (t.startsWith('en:')) { ui.pick = null; commit((dr) => { const x = enemyAt(dr, t); if (x) x.sp = v as Species; }); return; }
        commit((dr) => { const l = leaderAt(dr, t); if (!l) return; l.sp = v as Species; if (!hasVariants(l.sp)) l.variant = null; });
        return;
      case 'slot':
        audio.play(v ? 'pick' : 'tap', 0.6, 1.05);
        ui.pick = null;
        commit((dr) => { const l = leaderAt(dr, t); if (l) l.mods = withSlot(l.mods, b.dataset.slot as SlotId, (v || null) as ModId | null); });
        return;
      case 'variant':
        audio.play(v ? 'pick' : 'tap', 0.6, 1.05);
        commit((dr) => { const l = leaderAt(dr, t); if (l && hasVariants(l.sp)) l.variant = (v || null) as VariantId | null; });
        return;
      // encounters
      case 'enc-on':
        audio.play('tap', 0.7, 1.1);
        commit((dr) => { const e = encById(dr, id); if (e) e.on = !e.on; });
        return;
      case 'add-enc': {
        audio.play('reveal', 0.4, 1.2); flashAt(b, MINT);
        const eid = freshId(set.encounters.map((e) => e.id), 'begegnung');
        if (commit((dr) => { if (dr.encounters.length >= LIMITS.encounters) return `Höchstens ${LIMITS.encounters} Begegnungen.`; const e = blankEncounter(); e.id = eid; dr.encounters.push(e); })) { ui.open.add(`e:${eid}`); render(); }
        return;
      }
      case 'dup-enc': {
        audio.play('reveal', 0.4, 1.3); flashAt(b, MINT);
        const src = encById(set, id);
        if (!src) return;
        const eid = freshId(set.encounters.map((e) => e.id), src.id), lid = src.guardian ? freshId(leaderIds(set), src.guardian.id) : '';
        const name = `${src.name} (Kopie)`.slice(0, LIMITS.name).trim();
        if (commit((dr) => {
          if (dr.encounters.length >= LIMITS.encounters) return `Höchstens ${LIMITS.encounters} Begegnungen.`;
          const i = dr.encounters.findIndex((e) => e.id === id), e = copy(dr.encounters[i]);
          e.id = eid; e.name = name;
          if (e.guardian) e.guardian.id = lid;
          dr.encounters.splice(i + 1, 0, e);
        })) { ui.open.add(`e:${eid}`); render(); say(`„${name}“ angelegt.`, 'good'); }
        return;
      }
      case 'add-enemy':
        audio.play('reveal', 0.35, 1.3);
        commit((dr) => { const e = encById(dr, id); if (!e) return; if (e.enemies.length >= LIMITS.encounterEnemies) return `Höchstens ${LIMITS.encounterEnemies} Einträge.`; e.enemies.push({ sp: 'zwick', n: 2, level: 2 }); });
        return;
      case 'del-enemy': {
        audio.play('tap', 0.7, 0.85);
        const [, eid, i] = t.split(':');
        ui.pick = null;
        commit((dr) => { const e = encById(dr, eid); if (!e) return; if (e.enemies.length <= 1) return 'Eine Begegnung braucht mindestens einen Gegner.'; e.enemies.splice(Number(i), 1); }, { el: b });
        return;
      }
      case 'mut':
        audio.play('pick', 0.5, 1.1);
        commit((dr) => { const e = encById(dr, id); if (!e) return; const has = new Set(e.mutations); if (has.has(v as ModId)) has.delete(v as ModId); else has.add(v as ModId); e.mutations = MODS.filter((m) => has.has(m.id)).map((m) => m.id); });
        return;
      case 'leader': {
        audio.play('tap', 0.7, 1.1);
        const e = encById(set, id);
        const lid = freshId(leaderIds(set), 'anfuehrer');
        if (commit((dr) => {
          const x = encById(dr, id); if (!x) return;
          if (x.guardian) { x.guardian = null; return; }
          const { x: _x, z: _z, ...l } = blankGuardian(x.enemies[0]?.sp ?? 'zwick');
          x.guardian = { ...l, id: lid, name: 'Anführer' };
        }) && e && !e.guardian) { ui.open.add(`l:${id}`); render(); }
        return;
      }
    }
  };

  /** a question answered with yes */
  const answer = (key: string, b: Element) => {
    ui.confirm = null;
    if (key === 'reset') {
      audio.play('reveal', 0.5, 0.9);
      const [x, y] = centre(b); fx.flash(x, y, 120, 50, MINT, 0.8, 0.5);
      pending.clear();
      own = true; resetEncounters(); own = false;
      say('Zurück auf der Werkseinstellung.', 'good');
      render();
      return;
    }
    const [what, id] = key.split(':');
    audio.play('tap', 0.8, 0.75);
    if (what === 'del-enc') {
      if (commit((dr) => {
        dr.encounters = dr.encounters.filter((e) => e.id !== id);
        for (const m of Object.values(dr.maps)) for (const s of m.stages) s.after.pool = s.after.pool.filter((p) => p !== id);
      })) { ui.open.delete(`e:${id}`); say('Begegnung gelöscht.', 'good'); render(); }
      return;
    }
    if (what === 'del-stage') {
      commit((dr) => {
        const m = theMap(dr);
        if (m.stages.length <= 1) return 'Eine Stufe bleibt immer.';
        m.stages = m.stages.filter((s) => s.id !== id);
      }, { el: b });
    }
  };

  const doImport = (b: Element) => {
    const area = tools.querySelector<HTMLTextAreaElement>('[data-io]');
    // ui.io follows the field on every input (typing and pasting)
    const text = ui.io.trim();
    if (!text) { refuse('Erst einen Text ins Feld einfügen.', area ?? b); return; }
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { refuse('Das ist kein gültiger Begegnungs-Text – nichts geändert.', area ?? b); return; }
    if (!isObj(parsed) || (!isObj(parsed.maps) && !Array.isArray(parsed.encounters))) { refuse('Darin stehen keine Stufen und keine Begegnungen – nichts geändert.', area ?? b); return; }
    pending.clear();
    own = true;
    const clean = importEncounters(text);
    own = false;
    audio.play('reveal', 0.5, 1.1);
    ui.io = exportEncounters();
    say(sameSet(parsed, clean) ? 'Übernommen.' : 'Übernommen und bereinigt: Unbekanntes fiel weg, Zahlen und Orte wurden angepasst.', sameSet(parsed, clean) ? 'good' : 'warn');
    render();
  };

  // ------------------------------------------------------------ typing
  const onInput = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('[data-io]')) { ui.io = el.value; return; }
    if (el.matches?.('input[data-text]')) pending.set(`${el.dataset.t}|${el.dataset.text}`, { t: el.dataset.t!, f: el.dataset.text as 'name' | 'text', v: el.value });
  };
  const onChange = (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches?.('input[data-text]')) saveText(el);
  };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, el = k.target as HTMLElement;
    if (k.key === 'Enter' && el.matches?.('input[data-text]')) { k.preventDefault(); el.blur?.(); return; }
    // Esc first closes an open chooser or question; only then the page
    if (k.key === 'Escape' && (ui.pick || ui.confirm)) { k.preventDefault(); ui.pick = ui.confirm = null; render(); }
  };
  // another part of the game changed the set (nothing does today but this page; an import in another tab does not reach here): show it
  const stopListen = onEncounters(() => { if (!own && !stopped) render(); });

  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onDown);
  // a held stepper ends wherever the finger or the mouse is let go (also outside the page, or when the window loses focus)
  const ENDS = ['pointerup', 'pointercancel'] as const;
  for (const ty of ENDS) window.addEventListener(ty, holdEnd, true);
  window.addEventListener('blur', holdEnd);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKey);

  render();
  audio.play('reveal', 0.22, 1.1);
  f.later(380, () => {
    const card = root.querySelector('.gm-card'), sym = root.querySelector('.gm-head .gm-symbol');
    if (card) fx.trace(card, PINK, 0.8, 0.5, 0, 'overlay');
    if (sym) { const [x, y] = centre(sym); fx.flare(x, y, 120, PINK, 0.6, 'overlay'); }
  });
  // the first build-up pops in; later renders stand still
  f.later(1200, () => root.querySelector('.gb-col')?.classList.remove('first'));
  (root.querySelector('.gm-back') as HTMLElement | null)?.focus?.({ preventScroll: true });

  return () => {
    if (stopped) return;
    // typed text that was not left yet is kept
    if (pending.size) commit(() => {}, { render: false });
    dirty = false;
    holdEnd();
    stopped = true;
    f.stop();
    stopListen();
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerdown', onDown);
    for (const ty of ENDS) window.removeEventListener(ty, holdEnd, true);
    window.removeEventListener('blur', holdEnd);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    root.removeEventListener('keydown', onKey);
  };
}
