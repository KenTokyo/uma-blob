import { gameStore } from 'spiel-kit/storage.ts';
/** The floating interface. Gespräch 10, Schritt 4 (phone first): bars on top (level, life with shield, mana, XP; planet, stage, progress,
 * time, DNA, enemies left), the hero's values and mutations at the left, the thumb's buttons in one row at the bottom in the middle (target
 * choice, healing, special with mana fill and cooldown, splitting – Gespräch 5) and the tempo slider with the pause button beside it (0,5×–2×, in the GM test run up to 5×) in the bottom right
 * corner. The middle stays free for the fight. */
import { Floaters, Herald, type Box } from './overworld.ts';
import { clamp } from '../core/math.ts';
import { ARTEFACTS, COMMANDS, ELEMENTS, HERO_SOURCE_NAMES, MUTATION_SLOT_NAMES, PARTS, PERKS, PERK_ELEMENT, SOURCE_NAMES, SPECIES, type ArtefactId, type Command, type ElementDef, type PartId, type Source, type Species } from '../game/data.ts';
import { ANGRIFF_ART, herkunftName } from '../game/monsterMutations.ts';
import { gradFuer } from '../game/augment.ts';
import type { Offer, Sim } from '../game/sim.ts';
import { planetAbgeschlossen, planetenAktiv, planetName as stationPlanetName, stationenPlanetOffen, stationenVon, stationOffenById } from '../game/stationen.ts';
import { stufeText } from '../game/stufen.ts';
import { setzeStart } from '../game/spielmodi.ts';
import { geheimnisZeile } from '../game/geheimnis.ts';
import type { Audio } from '../audio/audio.ts';
import { ICON, svg, type Portraits } from './icons.ts';
import { ATTR_UP, attrPlus, HEROES, PART_HERO, WERTE_ZEITLUPE, type AttrId, type HeroId, type SpecialKind } from '../game/helden.ts';
import { wahlKopf, zufallsChancen } from '../game/ablauf.ts';
import { berichtBinden, berichtHtml, sternzieleHtml } from './runverstehen.ts';
import { openHeldenwahl } from './heldenwahl.ts';
import './ablauf.css';
import { FARBEN, FARBE_IDS, GEBIET_FARBE, VARIANTS, VARIANT_IDS, farbeChoiceOf, farbeFor, gebietNow, hasFarben, hasVariants, setFarbe, setVariant, variantOf, type FarbeChoice, type VariantChoice } from '../game/aliens.ts';
import { BEHAVIOURS, BEHAVIOUR_HINTS, BEHAVIOUR_NAMES, FIELDS, MODS_BY_SLOT, factorySlot, SLOT_IDS, SLOT_NAMES, SPECIES_IDS, anyChanged, baseBehaviour, baseFlag, baseValue, behaviourOf, flagOf, isBehaviourChanged, isChanged, isFlagChanged, modDef, onAliens, patchOf, resetAlien, resetAll, setBehaviour, setField, setFlag, setSlot, slotOf, valueOf, type Behaviour, type FieldId, type SlotId } from '../game/aliens.ts';
import { UiFx } from './uivfx/fx.ts';
import { auswahl, auswahlSteuerung, regler, reglerSteuerung, type ReglerWert } from './gmregler.ts';
import { Lobby } from './lobby.ts';
import { isSeite, mountSeite } from './lobbyseiten.ts';
import { ARCHIV_KACHEL, archivPunkt, mountArchiv } from './archiv.ts';
import { EVO_KACHEL, evoPunkt, mountEvolution } from './evolution.ts';
import { PLANETS, standStempel, type TileId } from './lobbydata.ts';
import { CURRENCIES } from './lobbydata.ts';
import { CURRENCY_ICON } from './lobbyicons.ts';
/** Gespräch 7: the crystals' light blue (as in the lobby's wallet) for the run's loot in the end picture */
const CRYSTAL_COLOUR = CURRENCIES.find((c) => c.id === 'kristalle')?.colour ?? '#6ee3ff';
import { gmLogout, gmUnlocked, mountGmArea, mountGmCode } from './gm.ts';
import { mountGmFortschritt } from './gmfortschritt.ts';
import { mountGmTestkampf } from './gmtestkampf.ts';
import { mountGmPois } from './gmpois.ts';
import { mountGmBegegnungen } from './gmbegegnungen.ts';
import { mountGmKampf } from './gmkampf.ts';
import { mountGmCharakter } from './gmcharakter.ts';
import { mountGmPlaneten } from './gmplaneten.ts';
import { mountGmArtefakte } from './gmartefakte.ts';
import { mountGmProfile } from './gmprofile.ts';
import { mountGmFreischalt } from './gmfreischalt.ts';
import { mountGmStationen } from './gmstationen.ts';
import { mountGmErfahrung } from './gmerfahrung.ts';
import { mountGmGalaxien } from './gmgalaxien.ts';
import { mountGmNpc } from './gmnpc.ts';
import { werkSets, werkSetsHtml } from './werksets.ts';
import { bindeLobby } from '../game/freischalt.ts';
import { dnaImLauf, type DnaAbrechnung } from '../game/dna.ts';
import { laufJetzt, angriffeJetzt } from '../game/charakter.ts';
import { mountInventar } from './inventar.ts';
import { mountNpcFlow, type NpcFlowDeps, type NpcFlowHandle } from './npcdialog.ts';
import { erfolgeNaechste } from '../game/erfolge.ts';
import { erfolgePunkt } from './seiten/erfolge.ts';
import { abrechnungHtml } from './dnaabrechnung.ts';
import { ZIEL_INFO, fortschrittsRechner } from '../game/galaxien.ts';

export interface Handlers {
  start(): void; heal(): void; split(): void; command(c: Command): void; pause(on: boolean): void;
  speed(v: number): void; restart(): void; quality(auto: boolean): void;
  /** Gespräch 11: läuft gerade ein Game-Master-Testlauf? Dann darf der Tempo-Regler bis 5× statt bis 2× */
  gmMode?: () => boolean;
  /** back to the start lobby after a run */
  lobby(planet?: string): void;
  /** Gespräch 10: the hero's special by button (sim.useSpecial); false = it did not go (the HUD says why) */
  special(): boolean;
  /** Gespräch 10, Runde 2: the values at the left opened (true) / shut (false) – the game slows the fight meanwhile (WERTE_ZEITLUPE) */
  zeitlupe?(on: boolean): void;
  /** Runde 4: war das Spiel schon vor dem Öffnen eines Blatts pausiert? Dann bleibt es nach dem Schließen pausiert (z. B. GM-Pause) */
  paused?(): boolean;
}

// ---------------------------------------------------------------- Gespräch 10, Schritt 4: the fight's buttons
/** the special's sign on its button: Body Slam (a heavy drop with a shock line), Organic Barrage (three shots), Cellular Fortress (shield) */
const SPECIAL_SIGN: Record<SpecialKind, () => string> = {
  slam: () => svg('#ffc89a', '#f0457a', '<path d="M24 4c8 0 13 6 13 13s-6 12-13 12-13-5-13-12S16 4 24 4Z"/><path d="M4 40h40M9 34l-4-4M39 34l4-4M24 33v11" fill="none" stroke="#fff3c8" stroke-width="4"/>', '<circle cx="19" cy="15" r="2.4" fill="#2a0c38"/><circle cx="28" cy="15" r="2.4" fill="#2a0c38"/>'),
  barrage: () => svg('#bafcff', '#2ac8e8', '<circle cx="34" cy="12" r="7"/><circle cx="24" cy="26" r="6"/><circle cx="12" cy="38" r="5"/><path d="M40 6l5-3M30 20l4-3M19 32l4-3" fill="none" stroke="#fff" stroke-width="3"/>'),
  fortress: () => ICON.shield(),
};
/** the five ways to pick a target (the four commands of the sim, the tapped enemy as fifth) – short for the button, long in the list */
type Ziel = Command | 'fokus';
const ZIEL_KURZ: Record<Ziel, string> = { nah: 'Nächster', schwach: 'Wenig HP', fern: 'Fernkampf', heiler: 'Heiler', fokus: 'Fokus' };
const ZIEL_LANG: Record<Ziel, string> = { ...COMMANDS, schwach: 'Wenigste HP zuerst', fokus: 'Angetipptes Ziel' };
const ZIEL_IDS: Ziel[] = ['nah', 'schwach', 'fern', 'heiler', 'fokus'];
/** the hero's values at the left: label, full name, how it reads from the sim */
const ATTR: { k: string; label: string; name: string; icon: () => string }[] = [
  { k: 'str', label: 'STR', name: 'Stärke', icon: ICON.kraft },
  { k: 'int', label: 'INT', name: 'Intelligenz', icon: ICON.helix },
  { k: 'agi', label: 'AGI', name: 'Beweglichkeit', icon: ICON.haste },
  { k: 'krit', label: 'Krit', name: 'Krit-Chance', icon: ICON.crit },
  { k: 'atk', label: 'Angriff', name: 'Angriffe pro Sekunde', icon: ICON.sword },
  { k: 'lauf', label: 'Lauf', name: 'Lauftempo (m/s)', icon: ICON.boot },
  { k: 'vert', label: 'Schutz', name: 'Verteidigung und weniger Schaden', icon: ICON.shield },
];

const el = <T extends HTMLElement = HTMLElement>(html: string): T => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstChild as T;
};
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const centre = (e: Element): [number, number] => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const endwert = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const nice = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
/** Gespräch 5 (Lowkey): the tempo slider in the bottom right corner – normally 0,5× to 2× in steps of 0,25 (detents at 1× and 2×);
 * Gespräch 11: in the game master's test run (`gmMode`) up to 5× (marks at 1×–5×). Next to it on the right sits the pause button.
 * The value lives in `input[data-r="speed"]` (the GM bars and „Beenden“ set it there, as before); T switches 1× ↔ 2×. */
export const TEMPO = { min: 0.5, max: 2, gmMax: 5, schritt: 0.25, rasten: [1, 2], gmRasten: [1, 2, 3, 4, 5] } as const;
/** „1,5×“, „0,75×“ (German comma) */
export const tempoText = (v: number) => `${v.toLocaleString('de-DE', { maximumFractionDigits: 2 })}×`;
/** where a value stands on the slider (0 = left / bottom, 1 = right / top) */
export const tempoAnteil = (v: number, max: number = TEMPO.max) => clamp((v - TEMPO.min) / (max - TEMPO.min));
/** Gespräch 10, Runde 2: how slow the open values make the fight („½×“) */
const zeitlupeText = () => (WERTE_ZEITLUPE === 0.5 ? '½×' : WERTE_ZEITLUPE === 0.25 ? '¼×' : `${WERTE_ZEITLUPE.toLocaleString('de-DE', { maximumFractionDigits: 2 })}×`);

/** one little sign per place (head round, body oval, hand diamond, back shield, feet triangle, special star): in the colour of the change, or a dashed outline when empty */
const SHAPES: Record<SlotId, string> = {
  kopf: '<circle cx="12" cy="12" r="8"/>',
  koerper: '<ellipse cx="12" cy="12" rx="9.5" ry="7"/>',
  hand: '<path d="M12 3l9 9-9 9-9-9Z"/>',
  ruecken: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z"/>',
  fuesse: '<path d="M12 4l9 16H3Z"/>',
  spezial: '<path d="M12 2.5l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17.3 5.9 20.9l1.5-6.8L2.2 9.5l6.9-.7Z"/>',
};
/** the small signs on the variant buttons (step 3): spiral, drop, crown, the mix */
const VARIANT_SIGN: Record<VariantChoice, string> = {
  standard: '',
  hypnose: '<path d="M12 12m-1.6 0a1.6 1.6 0 1 1 3.2 0a3.4 3.4 0 1 1-6.8 0a5.2 5.2 0 1 1 10.4 0" fill="none" stroke="#fff6c0" stroke-width="2" stroke-linecap="round"/>',
  blutung: '<path d="M12 4c3 4.2 5 6.9 5 9.4a5 5 0 0 1-10 0C7 10.9 9 8.2 12 4z" fill="#ffe0e4" stroke="#5a0010" stroke-width="1.4"/>',
  elite: '<path d="M5 16l-1-8 4.5 3.5L12 5l3.5 6.5L20 8l-1 8z" fill="#fff6b0" stroke="#6a4000" stroke-width="1.4" stroke-linejoin="round"/><circle cx="4" cy="7.5" r="1.4" fill="#fff6b0"/><circle cx="12" cy="4.5" r="1.4" fill="#fff6b0"/><circle cx="20" cy="7.5" r="1.4" fill="#fff6b0"/>',
  gemischt: '<rect x="5" y="5" width="14" height="14" rx="3.5" fill="#fff4f8" stroke="#3a0c30" stroke-width="1.4"/><circle cx="9" cy="9" r="1.5" fill="#3a0c30"/><circle cx="15" cy="15" r="1.5" fill="#3a0c30"/><circle cx="12" cy="12" r="1.5" fill="#3a0c30"/>',
};
const signSvg = (v: VariantChoice) => (VARIANT_SIGN[v] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${VARIANT_SIGN[v]}</svg>` : '');
function naechsterPlanet(sim: Sim) {
  const id = sim.station?.planet ?? sim.startWahl?.planet ?? sim.planet.id;
  const expedition = !sim.station && sim.startWahl?.modus === 'expedition'
    && sim.stufe === sim.stufen.gesamt && planetAbgeschlossen(id);
  if (!sim.station?.boss && !sim.stationErgebnis?.planetNeu && !expedition) return;

  const aktiv = planetenAktiv();
  const i = aktiv.indexOf(id);
  const ziel = i >= 0 ? aktiv[i + 1] : sim.stationErgebnis?.naechsterPlanet;
  if (ziel && stationenPlanetOffen(ziel) && PLANETS.some((p) => p.id === ziel && p.open)) return ziel;
}

// Auch bei einem wiederholten Sieg zählt die direkte Nachfolgerin in der aktiven Reihenfolge.
function naechsteStation(sim: Sim) {
  const st = sim.station;
  if (!st || st.boss || !PLANETS.some((p) => p.id === st.planet && p.open)) return;
  const stationen = stationenVon(st.planet);
  const i = stationen.findIndex((s) => s.id === st.id);
  const ziel = i >= 0 ? stationen[i + 1] : undefined;
  if (ziel && stationOffenById(ziel.id)) return ziel;
}

const planetName = (id: string) => PLANETS.find((p) => p.id === id)?.name ?? id;

/** the workshop's sliders (Gespräch 1): a unit where the number has one; the ways of fighting with a colour each in their list */
const WERK_EINHEIT: Partial<Record<FieldId, string>> = { range: 'm', cd: 's', xp: 'EP' };
const BEHAVIOUR_FARBE: Record<Behaviour, string> = { nah: '#ff8a5a', fern: '#46e0ff', heiler: '#6affa0' };
/** "Nach Gebiet": a map pin */
const PIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 1 6 6c0 4.5-6 11-6 11S6 13.5 6 9a6 6 0 0 1 6-6z" fill="#fff4f8" stroke="#3a0c30" stroke-width="1.4"/><circle cx="12" cy="9" r="2.2" fill="#3a0c30"/></svg>';

const shape = (slot: SlotId, colour: string | null) => colour
  ? `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${colour}" stroke="#2a0c38" stroke-width="1.8" stroke-linejoin="round">${SHAPES[slot]}</svg>`
  : `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="rgba(255,236,248,0.42)" stroke-width="1.6" stroke-dasharray="2.6 2.6" stroke-linejoin="round">${SHAPES[slot]}</svg>`;

// ---------------------------------------------------------------- the level-up cards (pure: tools/levelup-karten-check.mts reads them without a HUD)
/** the four value lines of every level-up card, always these, always in this order */
export const CARD_ROWS = [['dmg', 'Schaden'], ['tempo', 'Tempo'], ['reach', 'Reichweite'], ['krit', 'Krit']] as const;
/** `same`: not changed by the choice (dimmed); `up`: was › now (green); `neu`: a new part's own value (green, no "was"); `none`: the part has none ("—") */
export interface CardRow { id: typeof CARD_ROWS[number][0]; label: string; now: string; was?: string; state: 'same' | 'up' | 'neu' | 'none' }
export interface CardChip { text: string; up?: boolean }
export interface LevelCard {
  colour: string; rank: string; tier: number; name: string; text: string; art: string;
  element: ElementDef; rows: CardRow[]; chips: CardChip[];
  /** Auftrag 004: the place of a mutation (Kopf, Körper, Hand, Rücken, Füße, Spezial; 'Primärangriff' for the Tackle) */
  slot?: string;
  /** a part without damage: what it does instead */
  ability?: string;
  /** Auftrag 004: a named combo in everyday words (shown on the card) */
  synergie?: string;
  /** a value perk: which part the four lines are worked out for */
  ref?: string;
  /** Phase 3, a value level-up (kind 'attr'): the gain (“+10 %”), the value before and after */
  attr?: { id: AttrId; plus: string; was: string; jetzt: string };
  /** Runde 5: Grad der Augmentierung einer Mutationskarte (nicht Tackle) – Farbe, Name, Index */
  grade?: { id: string; name: string; farbe: string; index: number };
  /** Auftrag 009/010: Herkunfts-Monster, kurze Kernzeile und Angriffsart */
  origin?: string; short?: string; angriff?: string;
}
const NB = ' ';
const pct = (k: number) => `${Math.round(k * 100)}${NB}%`;
/** attacks per second, from the part's own wait and the blob's tempo (sim.cooldownOf) */
const perSec = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/s`;
const metres = (n: number) => `${n.toLocaleString('de-DE', { maximumFractionDigits: 2 })}${NB}m`;

/** reads the sim as if the choice had been taken and puts everything back right after (the level-up waits, nothing runs meanwhile) */
const peek = <T>(sim: Sim, change: () => void, read: () => T): T => {
  const parts = [...sim.parts], perks = { ...sim.perks }, boni = { ...sim.boni };
  try { change(); return read(); } finally {
    sim.parts.clear();
    for (const [p, lv] of parts) sim.parts.set(p, lv);
    Object.assign(sim.perks, perks);
    Object.assign(sim.boni, boni);
  }
};

// ---------------------------------------------------------------- Phase 3: the value level-ups (helden.ts `ATTR_UP`)
/** the picture of a value */
export const ATTR_ICON: Record<AttrId, () => string> = { str: ICON.kraft, int: ICON.helix, hp: ICON.leben, agi: ICON.haste, mana: ICON.zeit, speed: ICON.boot, crit: ICON.krit };
/** a value as the left column shows it (life: the main blob's most; walking in m/s; crit in %) */
const attrNow = (sim: Sim, id: AttrId): string => {
  const s = sim.stats();
  switch (id) {
    case 'hp': return String(Math.round(sim.main.max));
    case 'mana': return String(Math.round(s.mana));
    case 'speed': return `${nice(Math.round(s.bew * 10) / 10)}${NB}m/s`;
    case 'crit': return pct(s.krit);
    default: return nice(Math.round(s[id] * 10) / 10);
  }
};
/** a value level-up card: the gain, the value before › after (worked out on the sim as if chosen, then put back) */
export function attrCard(id: AttrId, sim: Sim): LevelCard {
  const a = ATTR_UP[id];
  const was = attrNow(sim, id);
  const before = sim.held.values().hp;
  const jetzt = id === 'hp'
    ? String(Math.round(sim.main.max + peek(sim, () => { sim.boni.hp++; }, () => sim.held.values().hp) - before))
    : peek(sim, () => { sim.boni[id]++; }, () => attrNow(sim, id));
  const plus = attrPlus(id, NB);
  // Auftrag 003: the chance that this value comes once more as the random gift, if this card is taken (the choice counts first)
  const zufall = zufallsChancen({ ...sim.gewaehlt, [id]: sim.gewaehlt[id] + 1 })[id];
  return {
    colour: a.colour, rank: 'Wert', tier: 0, name: a.name, text: a.text, short: a.text, art: ATTR_ICON[id](), element: { ...PERK_ELEMENT, name: a.kurz },
    rows: [], chips: [{ text: `Zufall ${pct(zufall)}` }], attr: { id, plus, was, jetzt },
  };
}
/** what one part does with the sim as it stands: null where the part has nothing (no damage / no wait / no reach) */
const partValues = (sim: Sim, p: PartId) => {
  const d = PARTS[p], s = sim.stats(), lv = Math.max(1, sim.lvl(p)), cd = sim.cooldownOf(p);
  // Runde 3: 'tackle' is the hero's primary (Tackle / Bio Shot / Heavy Tackle) – its own damage (power × STR/AGI, + perLevel a step) and reach
  const P = sim.hero.primary, hero = p === 'tackle';
  const hit = hero ? P.power * s[P.scale] * (1 + PART_HERO.perLevel * (lv - 1)) : s.schaden * d.power * (1 + 0.45 * (lv - 1));
  return {
    dmg: d.power > 0 ? String(Math.round(hit)) : null,
    tempo: d.cd > 0 && Number.isFinite(cd) && cd > 0 ? perSec(1 / cd) : null,
    reach: hero ? metres(P.range) : d.range > 0 ? metres(d.range) : null,
    krit: pct(s.krit),
    vert: nice(Math.round(s.vert * 10) / 10),
    bew: nice(Math.round(s.bew * 10) / 10),
    /** damage per second: which part is the strongest */
    dps: d.power > 0 && cd > 0 ? hit / cd : 0,
  };
};
type Vals = ReturnType<typeof partValues>;
/** before and after side by side; `fresh`: a part the blob does not have yet (its own values are new, not changed) */
const rowsOf = (before: Vals | null, after: Vals): CardRow[] => CARD_ROWS.map(([id, label]) => {
  const now = after[id], was = before?.[id] ?? null;
  if (now === null) return { id, label, now: '—', state: 'none' };
  if (!before && id !== 'krit') return { id, label, now, state: 'neu' };
  if (was !== null && was !== now) return { id, label, now, was, state: 'up' };
  return { id, label, now, state: 'same' };
});
/** the side values the four lines do not show, when the choice moves them */
const sideChips = (before: Vals, after: Vals): CardChip[] => [
  ...(before.vert !== after.vert ? [{ text: `Verteidigung ${before.vert} › ${after.vert}`, up: true }] : []),
  ...(before.bew !== after.bew ? [{ text: `Laufen ${before.bew} › ${after.bew}`, up: true }] : []),
];

/** what a level-up choice changes, in numbers. A value perk (kind 'wert') works on all parts alike: its four lines show the blob's strongest
 * part (most damage per second; Tackle when there is no other), which is the attack that the change is felt in most. */
export function levelCard(o: Offer, sim: Sim, partArt: (p: PartId) => string): LevelCard {
  if (o.kind === 'attr') return attrCard(o.attr, sim);
  if (o.kind === 'wert') {
    const p = PERKS[o.perk];
    const owned = [...sim.parts.keys()];
    const ref = owned.reduce<PartId>((best, q) => (partValues(sim, q).dps > partValues(sim, best).dps ? q : best), owned.includes('tackle') ? 'tackle' : owned[0] ?? 'tackle');
    const before = partValues(sim, ref);
    const after = peek(sim, () => { sim.perks[o.perk]++; }, () => partValues(sim, ref));
    const chips = o.perk === 'leben' ? [{ text: `Leben ${sim.main.max} › ${sim.main.max + 35}`, up: true }] : [];
    return {
      colour: p.colour, rank: 'Verstärkung', tier: 0, name: p.name, text: p.text, short: p.text, art: ICON[o.perk](), element: PERK_ELEMENT,
      rows: rowsOf(before, after), chips: [...chips, ...sideChips(before, after)], ref: ref === 'tackle' ? sim.hero.primary.name : PARTS[ref].name,
    };
  }
  const d = PARTS[o.part];
  const art = `<img src="${partArt(o.part)}" alt="">`;
  const lv = o.kind === 'neu' ? 1 : o.to;
  const had = sim.has(o.part);
  const before = had ? partValues(sim, o.part) : null;
  // the blob's side values (defence, walking) before, for a part it does not have yet too
  const side = partValues(sim, 'tackle');
  const after = peek(sim, () => { sim.parts.set(o.part, lv); }, () => ({ v: partValues(sim, o.part), side: partValues(sim, 'tackle') }));
  const rows = rowsOf(o.kind === 'neu' ? null : before, after.v);
  // a new part: the crit line still compares with the blob before (the Schere brings +10 % for all, Stirnauge raises crit)
  if (o.kind === 'neu') { const k = rows[3]; if (side.krit !== after.v.krit) Object.assign(k, { was: side.krit, state: 'up' }); }
  // Auftrag 004: passive / utility parts name their changing number (Stufe 2/3 shows old › new); active parts keep the chips
  const wert = d.wert ? d.wert(lv) : null;
  const wertChip: CardChip[] = wert ? [o.kind === 'neu' || lv <= 1 ? { text: wert } : { text: `${d.wert!(lv - 1)} › ${wert}`, up: true }] : [];
  const chips = [...sideChips(side, after.side), ...wertChip, ...(d.extras ?? []).map((text) => ({ text }))];
  const ability = d.power > 0 ? undefined : d.ability ?? d.intro;
  const slot = d.slot ? MUTATION_SLOT_NAMES[d.slot] : 'Primärangriff';
  const g = o.part === 'tackle' ? null : gradFuer(o.part, lv);
  const grade = g ? { id: g.id, name: g.name, farbe: g.farbe, index: g.index } : undefined;
  const extra = { origin: herkunftName(o.part), short: d.wert ? d.wert(1) : (d.extras?.[0] ?? (ANGRIFF_ART[o.part]?.kurz ?? 'Nutzen')), angriff: (ANGRIFF_ART[o.part]?.kurz ?? 'Nutzen') };
  if (o.kind === 'neu') return { colour: d.colour, rank: 'Neues Körperteil', tier: 2, name: d.name, text: d.intro, art, element: ELEMENTS[d.element], rows, chips, slot, ability, synergie: d.synergie, grade, ...extra };
  // Runde 3: the primary attack goes by the hero's name (Bio Shot, Heavy Tackle …)
  const name = o.part === 'tackle' ? sim.hero.primary.name : d.name;
  return { colour: d.colour, rank: `Stufe ${o.to}`, tier: o.to === 3 ? 2 : 1, name, text: d.up[o.to - 2] ?? d.intro, art, element: ELEMENTS[d.element], rows, chips, slot, ability, synergie: d.synergie, grade, ...extra, short: d.wert ? d.wert(o.to) : extra.short };
}

/** one card as a button: rank and element on top, picture, name, one line of what it does, the four value lines, the chips */
export function levelCardHtml(c: LevelCard, i: number, kind: Offer['kind']): string {
  const e = c.element;
  const rows = c.rows.map((r) => `<span class="val ${r.state}" data-v="${r.id}"><span class="k">${r.label}</span><span class="n">${r.state === 'up' ? `<s>${r.was}</s><i>›</i><u>${r.now}</u>` : r.state === 'neu' ? `<u>${r.now}</u>` : r.now}</span></span>`).join('');
  const chips = c.chips.map((ch) => `<span class="xtra${ch.up ? ' up' : ''}">${ch.text}</span>`).join('');
  return `<button class="pick t${c.tier}" style="--c:${c.colour};--e:${e.colour};--i:${i}${c.grade ? `;--g:${c.grade.farbe}` : ''}" data-i="${i}" data-kind="${kind}">
        <span class="rays"></span><span class="shine"></span>
        <span class="head"><span class="rank">${c.rank}${c.grade ? ` <em class="grad" title="Grad der Augmentierung: ${c.grade.name}"><i></i>${c.grade.name}</em>` : ''}</span>${c.slot ? `<span class="slot">${c.slot}</span>` : ''}<span class="elem"><svg viewBox="0 0 24 24" aria-hidden="true" fill="${e.colour}" stroke="${e.colour}">${e.sign}</svg>${e.name}</span></span>
        <span class="art">${c.art}</span>
        <b>${c.name}</b>${c.attr ? `<span class="plus">${c.attr.plus}</span>` : ''}
        ${c.origin ? `<span class="von">von ${c.origin}</span>` : ''}${c.angriff ? `<span class="art-badge">${c.angriff}</span>` : ''}${c.short ? `<span class="what">${c.short}</span>` : ''}
        ${c.attr ? `<span class="vals"><span class="val up" data-v="${c.attr.id}"><span class="k">${ATTR_UP[c.attr.id].kurz}</span><span class="n"><s>${c.attr.was}</s><i>›</i><u>${c.attr.jetzt}</u></span></span></span>` : ''}
        ${c.attr ? '' : `<span class="vals">${rows}</span>`}
        ${c.ref ? `<span class="ref">gerechnet für ${c.ref}</span>` : ''}
        ${chips ? `<span class="xtras">${chips}</span>` : ''}
      </button>`;
}

interface Label { root: HTMLElement; fill: HTMLElement; ghost: HTMLElement; badge: HTMLElement; k: number; level: number; /** a guardian's name over the bar (made when first needed) */ who?: HTMLElement; name?: string }

/** Gespräch 10, Schritt 4: the HUD's frame (pure: tools/kampf-hud-check.mts draws it without a browser) */
export function hudHtml(art: Portraits): string {
  return `<div id="hud" class="away">
      <div class="labels"></div>
      <button class="char-knopf" type="button" data-a="inventar" data-r="portrait" aria-label="Charakterinventar öffnen" title="Charakter (C)">
        <img data-r="portraitImg" alt="" draggable="false"><b class="ck-lvl" data-r="portraitLvl">1</b>
      </button>
      <header class="top">
        <div class="top-main" style="--i:0">
          <button class="orb" data-a="settings" aria-label="Einstellungen">${ICON.gear()}</button>
          <span class="bn-platz" aria-hidden="true"></span>
          <div class="lvl" data-r="lvlBox" role="img" aria-label="Level 1"><small>Lv</small><b data-r="lvl">1</b></div>
          <div class="meters">
            <div class="bar hp" data-r="hpBar"><s data-r="hpGhost"></s><i data-r="hpFill"></i><u class="schild" data-r="shield"></u><span>${ICON.heart()}<em data-r="hpText"></em></span></div>
            <div class="bar mana" data-r="manaBar"><i data-r="manaFill"></i><span><em data-r="manaText"></em></span></div>
            <div class="bar xp" data-r="xpBar"><i data-r="xpFill"></i><span data-r="xpText"></span></div>
          </div>
        </div>
        <div class="ort" style="--i:1">
          <div class="ort-mitte">
            <div class="chip glass time" data-r="time" aria-label="Zeit">00:00</div>
            <div class="chip glass" data-r="dnaChip" aria-label="DNA">${ICON.dna()}<b data-r="dna">0</b></div>
            <div class="chip glass" data-r="crystalChip" aria-label="Kristalle">${CURRENCY_ICON.kristalle()}<b data-r="crystals">0</b></div>
          </div>
          <div class="ort-rechts">
            <div class="area-pill glass"><span class="planet">${ICON.planet()}</span><div class="area-main"><b class="area-name" data-r="areaName" aria-label="Moosmond – Station 1/7"><small data-r="areaPlanet">Moosmond</small><i class="trenner" aria-hidden="true">–</i><span data-r="areaStufe">Station 1/7</span></b><div class="track" data-r="areaTrack" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-r="areaFill"></i></div></div></div>
            <div class="chip glass left" data-r="left" aria-label="Noch 0 Gegner">Noch 0</div>
          </div>
        </div>
      </header>
      <aside class="werte glass zu" data-r="werte" id="hud-werte" style="--i:2">
        <button class="werte-kopf" data-a="werte" data-r="werteKopf" aria-label="Werte zuklappen"><b data-r="heroName">UMA</b></button>
        <span class="zl-chip" data-r="zeitlupe" aria-hidden="true">${ICON.zeit()}Zeitlupe ${zeitlupeText()}</span>
        <button class="werte-pfeil" data-a="werte" data-r="wertePfeil" aria-controls="hud-werte" aria-expanded="false" aria-label="Werte zeigen (Zeitlupe)" title="Werte (W) – offen läuft der Kampf langsamer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <dl class="attr">${ATTR.map((a) => `<div data-k="${a.k}" title="${a.name}">${a.icon()}<dt>${a.label}</dt><dd data-r="a-${a.k}"></dd></div>`).join('')}</dl>
        <button class="muts" data-a="build" data-r="build" aria-label="Mutationen ansehen"></button>
      </aside>
      <aside class="damage glass" data-r="damage" style="--i:4"><h4>Schaden</h4><div data-r="rows"></div></aside>
      <div class="knoepfe mit-hilfe" style="--i:3">
        <div class="ziel-liste glass" data-r="zielListe" role="menu" aria-label="Wen zuerst?" hidden>
          <h4>Wen zuerst?</h4>
          ${ZIEL_IDS.map((z) => `<button class="ziel-wahl" role="menuitemradio" aria-checked="false" data-ziel="${z}">${zielIcon(z, art)}<span><b>${ZIEL_KURZ[z]}</b><small>${z === 'fokus' ? 'Gegner antippen' : ZIEL_LANG[z]}</small></span></button>`).join('')}
        </div>
        <button class="rund ziel" data-a="ziel" data-r="ziel" aria-haspopup="menu" aria-expanded="false" title="Zielwahl"><span class="face" data-r="zielFace">${zielIcon('nah', art)}</span><em data-r="zielName">Nächster</em></button>
        <button class="act split" data-a="split" data-r="split"><span class="ring"></span><span class="face">${ICON.split()}</span><em>Teilung</em><u data-r="splitT"></u></button>
        <button class="spezial" data-a="spezial" data-r="spezial" title="Spezialfähigkeit (Leertaste)">
          <span class="sp-tank"><i data-r="spFill"></i></span><span class="sp-ring"></span>
          <span class="sp-face" data-r="spFace"></span><u data-r="spCd"></u>
          <b class="sp-cost" data-r="spCost">0</b><em data-r="spName">Spezial</em>
        </button>
        <button class="act heal" data-a="heal" data-r="heal"><span class="ring"></span><span class="face">${ICON.heal()}</span><em>Heilung</em><u data-r="healT"></u></button>
      </div>
      <div class="tempo-dock" style="--i:3">
        <div class="tempo-regler glass" data-r="tempoRegler" style="--f:${tempoAnteil(1)}" title="Spieltempo ${tempoText(TEMPO.min)} bis ${tempoText(TEMPO.max)} (T: 1× ↔ 2×)">
          <span class="tr-kopf">${ICON.haste()}<output data-r="speedOut">1×</output></span>
          <span class="tr-bahn">
            ${TEMPO.gmRasten.map((v) => `<i class="tr-marke" data-v="${v}" style="--p:${tempoAnteil(v, v <= TEMPO.max ? TEMPO.max : TEMPO.gmMax)}${v > TEMPO.max ? ';display:none' : ''}"><b>${tempoText(v)}</b></i>`).join('')}
            <input class="speed-wert" type="range" min="${TEMPO.min}" max="${TEMPO.max}" step="${TEMPO.schritt}" value="1" data-r="speed" aria-label="Spieltempo" aria-valuetext="1×">
          </span>
        </div>
        <button class="rund orb pause" data-a="pause" aria-label="Pause" title="Pause (P)">${ICON.pause()}</button>
      </div>
      <div class="toasts" data-r="toasts"></div>
    </div>`;
}

/** the picture of a target choice: a boot for the nearest, a heart for little life, the spitter / healer for their kind, the cross-hair for a tap */
const zielIcon = (z: Ziel, art: Portraits) => (z === 'nah' ? ICON.boot() : z === 'schwach' ? ICON.heart() : z === 'fern' ? `<img src="${art.species.spucker}" alt="">` : z === 'heiler' ? `<img src="${art.species.heiler}" alt="">` : ICON.target());

export class Hud {
  readonly fx: UiFx;
  /** the start lobby (it replaced the title picture); step 2 and 3 attach to it */
  readonly lobby: Lobby;
  /** the HUD element (Phase 3: the tutorial hangs its bubble in here) */
  readonly root: HTMLElement;
  private refs: Record<string, HTMLElement> = {};
  private cache = new Map<HTMLElement, string>();
  private labels = new Map<number, Label>();
  private labelPool: Label[] = [];
  private nums!: Floaters;
  private herald!: Herald;
  /** where health tags stand this picture */
  private tags: Box[] = [];
  private damageRows = new Map<Source, { row: HTMLElement; num: HTMLElement; bar: HTMLElement; shown: number }>();
  private overlay: HTMLElement | null = null;
  /** stops what the open overlay started */
  private unmount: (() => void) | null = null;
  private buildKey = '';
  /** Runde 4: zuletzt gesetztes Porträt (Held + Mutationen) und ob das offene Blatt ein schon pausiertes Spiel vorfand */
  private portraitKey = '';
  private overlayPaused = false;
  private toasts: HTMLElement;
  private lastHp = 1;

  private h: Handlers;
  private art: Portraits;
  /** Phase 3: the tutorial listens to what the player does with the fight's buttons (src/ui/tutorial.ts; null = nobody) */
  tat: ((t: 'spezial' | 'ziel' | 'tempo' | 'pause') => void) | null = null;
  private audio: Audio;

  constructor(host: HTMLElement, h: Handlers, art: Portraits, audio: Audio) {
    this.h = h; this.art = art; this.audio = audio;
    this.root = el(hudHtml(art));
    host.appendChild(this.root);
    this.fx = new UiFx(host);
    this.lobby = new Lobby({
      audio, fx: this.fx, art,
      hooks: {
        // "Starten": the lobby fades out and the run starts, exactly as "Landen" did
        start: () => { this.close(false); this.h.start(); },
        gm: () => this.gm(),
        settings: () => this.settings(true),
        help: () => this.help(),
        page: (id) => this.page(id),
      },
    });
    // the game master's "Freischaltungen" (src/game/freischalt.ts): lobby level and currencies, open / locked planets
    bindeLobby(this.lobby);
    // Runde 3, Phase 3/3: die Kachel „Archiv“ öffnet das Forschungsarchiv (src/ui/archiv.ts); ein Punkt an ihr zählt die neuen Einträge
    this.lobby.setAction(ARCHIV_KACHEL, () => this.archiv());
    this.lobby.plug(archivPunkt);
    // Runde 3, Phase 2/3: die Kachel „Evolution“ (früher „Talentbaum“) öffnet das Zellnetz (src/ui/evolution.ts); ein Punkt zählt, was sich entwickeln lässt
    this.lobby.setAction(EVO_KACHEL, () => this.evolution());
    this.lobby.plug(evoPunkt);
    this.lobby.plug(erfolgePunkt);
    this.root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => { this.refs[e.dataset.r!] = e; });
    this.toasts = this.refs.toasts;
    this.herald = new Herald(this.toasts);
    onAliens(() => this.sim?.refitEnemies());
    this.nums = new Floaters(this.root.querySelector<HTMLElement>('.labels')!);
    this.wireFight();
  }

  /** the fight's buttons and keys (apart from the constructor, so tools/kampf-hud-check.mts can wire a HUD it drew itself) */
  private wireFight() {
    this.root.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (!b) return;
      const a = b.dataset.a!;
      const [x, y] = centre(b);
      // a click with the mouse leaves no focus behind (else the space bar, which is the special, would press this button once more)
      if ((ev as MouseEvent).detail) b.blur?.();
      this.fx.flash(x, y, 46, 40, '#ffd9ee', 0.7, 0.4);
      this.audio.play('tap', 0.7);
      if (a !== 'ziel') this.zielListe(false);
      if (a === 'heal') this.h.heal();
      else if (a === 'split') this.h.split();
      else if (a === 'spezial') this.spezial();
      else if (a === 'ziel') this.zielListe(this.refs.zielListe.hasAttribute('hidden'));
      else if (a === 'werte') this.werteAuf(this.refs.werte.classList.contains('zu'));
      else if (a === 'pause') this.pauseScreen();
      else if (a === 'settings') this.settings();
      else if (a === 'build') this.buildScreen();
      else if (a === 'inventar') this.inventar();
    });
    // the target list: a choice closes it (the fight goes on meanwhile, nothing pauses)
    this.refs.zielListe.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-ziel]');
      if (b) this.waehleZiel(b.dataset.ziel as Ziel, b);
    });
    // Gespräch 5/11: der große, gut greifbare Tempo-Regler im Eck (0,5×–2×, GM-Testlauf bis 5×). Der Wert steht im
    // input[data-r="speed"] (GM-Leisten und „Beenden“ setzen ihn wie bisher); Rasten klicken leise, Loslassen zählt fürs Tutorial.
    const speed = this.refs.speed as HTMLInputElement;
    let zieht = false;
    const greift = () => { zieht = true; };
    speed.addEventListener('pointerdown', greift);
    speed.addEventListener('keydown', greift);
    speed.addEventListener('input', () => {
      const war = this.tempoZuletzt, v = Number(speed.value) || 1;
      this.setSpeed(v);
      const rasten: readonly number[] = this.tempoGm ? TEMPO.gmRasten : TEMPO.rasten;
      if (zieht && v !== war && rasten.includes(v)) {
        this.audio.play('tap', 0.8, v > 1 ? 1.35 : 1.1);
        navigator.vibrate?.(8);
      }
    });
    speed.addEventListener('change', () => {
      zieht = false;
      this.audio.play('tap', 0.55, 0.9 + tempoAnteil(this.tempoWert, this.tMax) * 0.5);
      this.tat?.('tempo');
      speed.blur?.();
    });
    // Gespräch 10, Runde 2: the values at the left are shut at the start (only the little arrow shows); open = slow motion
    this.werteAuf(false);
    // a tap anywhere else (the field too) shuts the target list – and the open values
    document.addEventListener?.('pointerdown', (ev) => this.aussenTipp(ev.target as Element | null), true);
    // a desk: space = the special, T = tempo, P = pause, W = the values (only in the fight, not while typing or a sheet stands)
    window.addEventListener('keydown', (ev) => {
      if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
      // (any sheet in the game counts, also the question of „Beenden“, which is not one of the HUD's own)
      if (this.root.classList.contains('away') || this.overlay || !this.sim || [...(this.root.parentElement?.querySelectorAll('.overlay') ?? [])].some((o) => !o.classList.contains('leave'))) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? ''))) return;
      const key = ev.key;
      if (key === ' ') { ev.preventDefault(); this.spezial(); } else if (key === 't' || key === 'T') this.tempo();
      else if (key === 'p' || key === 'P') this.pauseScreen();
      else if (key === 'w' || key === 'W') this.werteAuf(this.refs.werte.classList.contains('zu'));
      else if (key === 'c' || key === 'C') this.inventar();
    });
  }

  /** a tap (pointer down) somewhere: outside the buttons it shuts the target list, outside the values it shuts them */
  private aussenTipp(t: Element | null) {
    // Das Wertefeld bestimmt die Zeitlupe. Porträt und Inventar lassen es unverändert.
    if (this.overlay?.classList.contains('inventar') || t?.closest?.('[data-a="inventar"]')) return;
    if (!this.refs.zielListe.hasAttribute('hidden') && !t?.closest?.('.knoepfe')) this.zielListe(false);
    if (!this.refs.werte.classList.contains('zu') && !t?.closest?.('.werte')) this.werteAuf(false);
  }

  /** the target list beside the button: open / shut (it shuts by itself after a while and on any other button) */
  private zielT = 0;
  private zielListe(open: boolean) {
    const l = this.refs.zielListe, b = this.refs.ziel;
    if (!l || l.hasAttribute('hidden') === !open) return;
    l.toggleAttribute('hidden', !open);
    b.setAttribute('aria-expanded', String(open));
    b.classList.toggle('offen', open);
    this.root.classList.toggle('ziel-offen', open); // (the tutorial's bubble steps aside meanwhile: the list opens upwards)
    clearTimeout(this.zielT);
    if (open) this.zielT = window.setTimeout(() => this.zielListe(false), 6000);
  }

  /** a target choice: one of the four commands (sim.setCommand – it also ends a tapped focus), or „Fokus“: that is a tap on an enemy */
  private waehleZiel(z: Ziel, b: HTMLElement) {
    const sim = this.sim;
    if (!sim) return;
    const [x, y] = centre(b);
    if (z === 'fokus') {
      this.audio.play('tap', 0.8);
      if (sim.focus) { this.h.command(sim.command); this.hint('Fokus aufgehoben', 1.6); }
      else this.hint('Tippe einen Gegner an – er wird zuerst angegriffen', 2.6);
    } else {
      this.fx.burst(x, y, '#ffcf7a', 24, 280);
      this.audio.play('tap', 0.9, 1.3);
      this.h.command(z);
      this.hint(`Ziel: <b>${ZIEL_LANG[z]}</b>`, 1.8);
    }
    this.zielListe(false);
    this.tat?.('ziel');
  }

  /** the special by button: it goes, or the HUD says why not (mana, cooling, nobody in reach) */
  private spezial() {
    const sim = this.sim, b = this.refs.spezial;
    if (!sim || sim.over || this.overlay) return;
    if (this.h.special()) {
      const [x, y] = centre(b);
      const c = sim.hero.look.skin;
      this.fx.burst(x, y, c, 36, 360);
      this.fx.flash(x, y, 90, 90, c, 1, 0.5);
      this.bump(b, 'los');
      this.tat?.('spezial');
      return;
    }
    this.bump(b, 'nope');
    const cost = sim.hero.special.mana;
    if (sim.specialCd > 0) this.hint(`${sim.hero.special.name} lädt noch ${Math.ceil(sim.specialCd)} s`, 1.4);
    else if (sim.mana < cost) this.hint(`Zu wenig Mana: ${Math.floor(sim.mana)} von ${cost}`, 1.4);
    else if (sim.pending > 0 || sim.encore) return;
    else this.hint('Kein Gegner in Reichweite', 1.4);
  }

  /** the key T: tempo 1× → 2×, anything else (2×, or a value the slider or a GM bar set) → 1×; the slider moves along */
  private tempo() {
    const v = this.tempoWert === 1 ? 2 : 1;
    this.setSpeed(v);
    this.audio.play('tap', 0.7, v > 1 ? 1.25 : 0.95);
    this.tat?.('tempo');
  }
  /** what the slider stands on now (1 while it has no value yet) */
  get tempoWert() { return Number((this.refs.speed as HTMLInputElement).value) || 1; }
  /** the tempo the slider last gave the game */
  private tempoZuletzt = 1;
  private setSpeed(v: number) {
    const s = this.refs.speed as HTMLInputElement;
    s.value = String(v);
    this.tempoZuletzt = v;
    this.h.speed(v);
    this.refs.speedOut.textContent = tempoText(v);
    this.tempoZeigen();
  }
  /** Gespräch 11: normaler Lauf bis 2×, Game-Master-Testlauf bis 5× (Marken und Bahn folgen mit) */
  private tempoGm = false;
  private get tMax() { return this.tempoGm ? TEMPO.gmMax : TEMPO.max; }
  private tempoModus(gm: boolean) {
    if (this.tempoGm === gm) return;
    this.tempoGm = gm;
    const s = this.refs.speed as HTMLInputElement, r = this.refs.tempoRegler;
    if (!s || !r) return;
    const max = gm ? TEMPO.gmMax : TEMPO.max;
    s.setAttribute('max', String(max));
    r.classList.toggle('gm', gm);
    r.title = `Spieltempo ${tempoText(TEMPO.min)} bis ${tempoText(max)} (T: 1× ↔ 2×)`;
    r.querySelectorAll<HTMLElement>('.tr-marke').forEach((m) => {
      const v = Number(m.dataset.v);
      m.style.setProperty('--p', tempoAnteil(v, max).toFixed(3));
      if (v > max) m.style.setProperty('display', 'none'); else m.style.removeProperty('display');
    });
    if (this.tempoWert > max) this.setSpeed(max);
    this.tempoZeigen();
  }
  /** the slider's look follows its value – also when a GM bar or „Beenden“ set it without an event: the fill up to the knob, the colour
   * (slower / faster than 1×), the value for screen readers */
  private tempoZeigen() {
    const r = this.refs.tempoRegler, v = this.tempoWert;
    if (!r) return;
    this.css(r, '--f', tempoAnteil(v, this.tMax).toFixed(3));
    const art = v > 1 ? 'schnell' : v < 1 ? 'langsam' : '';
    if ((r.dataset.art ?? '') !== art) {
      r.dataset.art = art;
      r.classList.toggle('schnell', art === 'schnell');
      r.classList.toggle('langsam', art === 'langsam');
    }
    const t = tempoText(v);
    if (this.refs.speed.getAttribute('aria-valuetext') !== t) this.refs.speed.setAttribute('aria-valuetext', t);
  }

  /** Gespräch 10, Runde 2: the values at the left – shut (only the little arrow at the edge) or open (name, values, mutations). Open slows the
   * fight (the game: `zeitlupe`, factor WERTE_ZEITLUPE in helden.ts); every new run, the lobby and the end shut them again. */
  private werteAuf(open: boolean) {
    const w = this.refs.werte, p = this.refs.wertePfeil;
    if (!w) return;
    const was = !w.classList.contains('zu');
    w.classList.toggle('zu', !open);
    p?.setAttribute('aria-expanded', String(open));
    p?.setAttribute('aria-label', open ? 'Werte zuklappen' : 'Werte zeigen (Zeitlupe)');
    if (was !== open) this.h.zeitlupe?.(open);
    if (!open) this.zeitlupeZeigen(false);
  }
  /** is the values' field open now (= slow motion, as long as the fight runs) */
  get werteOffen() { return !!this.refs.werte && !this.refs.werte.classList.contains('zu'); }
  /** the little „Zeitlupe“ sign: the game says each picture whether the slow motion really works now */
  zeitlupeZeigen(on: boolean) {
    if (this.root.classList.contains('zeitlupe') !== on) this.root.classList.toggle('zeitlupe', on);
  }

  show() { this.root.classList.remove('away'); }
  hide() { this.root.classList.add('away'); this.werteAuf(false); }

  /** Runde 4: das runde Porträt unten links – Bild des Helden mit seinen sichtbaren Mutationen (src/ui/icons.ts heroLook),
   * Farbe des Helden, Level-Abzeichen; neu nur, wenn sich Held, Mutationen oder Level ändern. */
  private portraitZeigen(sim: Sim) {
    const btn = this.refs.portrait, img = this.refs.portraitImg as HTMLImageElement | undefined, lvl = this.refs.portraitLvl;
    if (!btn || !img) return;
    const key = `${sim.hero.id}|${[...sim.parts].map(([p, l]) => `${p}${l}`).join(',')}`;
    if (key !== this.portraitKey) {
      this.portraitKey = key;
      const src = this.art.heroLook?.(sim.hero.id, sim.parts) ?? this.art.heroes?.[sim.hero.id] ?? this.art.hero;
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      btn.style.setProperty('--c', sim.hero.look.skin);
      btn.setAttribute('aria-label', `Charakterinventar öffnen: ${sim.hero.name}, Level ${sim.level}`);
      btn.setAttribute('title', `Charakter (C) · ${sim.hero.name}`);
    }
    if (lvl && this.text(lvl, String(sim.level))) btn.setAttribute('aria-label', `Charakterinventar öffnen: ${sim.hero.name}, Level ${sim.level}`);
  }

  private text(e: HTMLElement, v: string) {
    if (this.cache.get(e) === v) return false;
    this.cache.set(e, v);
    e.textContent = v;
    return true;
  }
  private css(e: HTMLElement, prop: string, v: string) {
    const k = e.dataset[`c${prop.length}${prop[prop.length - 1]}`];
    if (k === v) return;
    e.dataset[`c${prop.length}${prop[prop.length - 1]}`] = v;
    e.style.setProperty(prop, v);
  }

  update(sim: Sim, dt: number) {
    this.tempoModus(!!this.h.gmMode?.()); // Gespräch 11: im GM-Testlauf bis 5×, sonst bis 2×
    this.portraitZeigen(sim);
    const r = this.refs;
    const total = sim.total, left = sim.remaining;
    const done = clamp((total - left) / total);
    this.css(r.areaFill, '--k', done.toFixed(3));
    if (this.text(r.left, `Noch ${left}`)) {
      r.left.setAttribute('aria-label', left === 1 ? 'Noch 1 Gegner' : `Noch ${left} Gegner`);
      r.areaTrack.setAttribute('aria-valuenow', String(Math.round(done * 100)));
    }
    // Gespräch 11 (Fassung 59): richtiger Planetenname (z. B. „Moosmond“) und „Station 2/7“ statt „Planet 1 / Stufe 2/7“
    const pl = planetName(sim.planet?.id) || `Planet ${sim.stufen.planet}`;
    const st = `Station ${sim.station?.nr ?? sim.stufe}/${sim.stufen.gesamt}`;
    this.text(r.areaPlanet, pl);
    const hadSt = this.cache.get(r.areaStufe);
    if (this.text(r.areaStufe, st)) { r.areaName.setAttribute('aria-label', `${pl} – ${st}`); if (hadSt !== undefined) this.bump(r.areaName); }
    const dnaJetzt = dnaImLauf(sim); // Runde 3, Phase 2/3: the run's DNA so far (kills + stages done, src/game/dna.ts)
    if (this.text(r.dna, String(dnaJetzt)) && dnaJetzt) this.bump(r.dnaChip);
    const kristalleJetzt = sim.beute?.kristalle ?? 0;
    if (this.text(r.crystals, String(kristalleJetzt)) && kristalleJetzt) this.bump(r.crystalChip);
    const hp = sim.blobs.reduce((s, v) => s + (v.alive ? v.hp : 0), 0), max = sim.blobs.reduce((s, v) => s + v.max, 0);
    const k = hp / max;
    this.css(r.hpFill, '--k', k.toFixed(3));
    this.css(r.hpGhost, '--k', k.toFixed(3));
    this.text(r.hpText, `${Math.ceil(hp)} / ${max}`);
    r.hpBar.classList.toggle('low', k < 0.32);
    if (k < this.lastHp - 0.02) this.bump(r.hpBar, 'hit');
    this.lastHp = k;
    // BORK's Cellular Fortress: the shield lies over the life bar (its points as a share of the life, at most the whole bar)
    const sh = sim.shield > 0 ? clamp(sim.shield / Math.max(1, max)) : 0;
    this.css(r.shield, '--k', sh.toFixed(3));
    r.hpBar.classList.toggle('shielded', sh > 0);
    // mana (+4/s) and what the special costs: a notch on the bar
    const H = sim.hero, cost = H.special.mana, mMax = Math.max(1, sim.manaMax), mana = Math.min(sim.mana, mMax);
    this.css(r.manaFill, '--k', clamp(mana / mMax).toFixed(3));
    this.css(r.manaBar, '--cost', clamp(cost / mMax).toFixed(3));
    this.text(r.manaText, `${Math.floor(mana)} / ${Math.round(mMax)}`);
    r.manaBar.classList.toggle('genug', mana >= cost);
    this.css(r.xpFill, '--k', clamp(sim.xp / sim.xpNeed).toFixed(3));
    this.text(r.xpText, `XP ${sim.xp} / ${sim.xpNeed}`);
    if (this.text(r.lvl, String(sim.level))) { r.lvlBox.setAttribute('aria-label', `Level ${sim.level}`); if (sim.level > 1) this.bump(r.lvlBox); }

    // the hero at the left: name, values (a value that grew lights up), mutations
    if (this.text(r.heroName, H.name)) r.werte.style.setProperty('--c', H.look.skin);
    const s = sim.stats();
    const atk = angriffeJetzt(sim);
    const guard = [s.vert > 0 ? endwert.format(s.vert) : '', H.reduction > 0 ? `−${Math.round(H.reduction * 100)} %` : ''].filter(Boolean).join(' ');
    const vals: Record<string, string> = {
      str: endwert.format(s.str), int: endwert.format(s.int), agi: endwert.format(s.agi),
      krit: `${endwert.format(s.krit * 100)} %`, atk: `${endwert.format(atk)}/s`, lauf: endwert.format(laufJetzt(sim, s.bew)), vert: guard || '–',
    };
    for (const a of ATTR) {
      const e = r[`a-${a.k}`];
      const had = this.cache.get(e);
      if (this.text(e, vals[a.k]) && had !== undefined && !r.werte.classList.contains('zu')) { this.bump(e, 'up'); const [x, y] = centre(e); this.fx.burst(x, y, '#9dffb8', 8, 130); }
    }
    this.text(r.time, clock(sim.time));

    // the special: the tank fills with mana up to its cost, the ring runs down the cooldown, the seconds stand in the middle
    this.spezialZeigen(sim);
    // the target choice: what the hero goes for now (a tapped enemy first)
    const z: Ziel = sim.focus > 0 ? 'fokus' : sim.command;
    if (this.text(r.zielName, ZIEL_KURZ[z])) {
      r.zielFace.innerHTML = zielIcon(z, this.art);
      r.ziel.setAttribute('aria-label', `Zielwahl: ${ZIEL_LANG[z]}`);
      r.ziel.classList.toggle('set', z !== 'nah');
      for (const w of r.zielListe.querySelectorAll<HTMLElement>('[data-ziel]')) {
        const on = w.dataset.ziel === z;
        w.classList.toggle('on', on);
        w.setAttribute('aria-checked', String(on));
      }
    }
    // the tempo slider: fill and colour follow its value (a GM bar may have set it)
    this.tempoZeigen();

    const quick = sim.artefacts.has('zeit') ? 0.75 : 1;
    const act = (btn: HTMLElement, label: HTMLElement, cd: number, full: number, running = 0) => {
      const ready = cd <= 0 && !running;
      this.css(btn, '--cd', (running ? 1 - running : clamp(cd / full)).toFixed(3));
      this.text(label, running ? `${Math.ceil(running * ab.splitTime)}s` : cd > 0 ? String(Math.ceil(cd)) : '');
      if (ready && btn.classList.contains('cooling')) { const [x, y] = centre(btn); this.fx.burst(x, y, '#ffe6a0', 20, 230); this.fx.flash(x, y, 60, 60, '#ffd070', 0.8); }
      btn.classList.toggle('cooling', !ready);
      btn.classList.toggle('running', !!running);
    };
    // Heilung hat jeder Held (src/game/heldenkampf.ts: 50 Leben, 30 s, im Talentbaum stärker); Teilen schaltet der GM im Charaktereditor an
    const ab = sim.blob.abilities, hv = sim.held.values();
    act(r.heal, r.healT, sim.healCd, hv.healCd * quick);
    const heilText = `Heilung: +${hv.heal} Leben, ${Math.round(hv.healCd * 10) / 10} s Abklingzeit`;
    if (r.heal.title !== heilText) { r.heal.title = heilText; r.heal.setAttribute('aria-label', heilText); }
    act(r.split, r.splitT, sim.splitCd, ab.splitCd * quick, sim.splitLeft > 0 ? sim.splitLeft / ab.splitTime : 0);
    if ((r.split.style.display === 'none') === ab.split) r.split.style.display = ab.split ? '' : 'none';
    r.heal.classList.toggle('urge', k < 0.45 && sim.healCd <= 0);

    const key = [...sim.parts].join() + [...sim.artefacts].join();
    if (key !== this.buildKey) {
      this.buildKey = key;
      // the active mutations (the hero's own attack counts as one: its level shows how far it grew) and the artefacts found;
      // Runde 5: Rahmen und Titel tragen den Grad der Augmentierung (Farbe nach Grad)
      const gradOf = (p: PartId, l: number) => (p === 'tackle' ? null : gradFuer(p, l));
      r.build.innerHTML = [...sim.parts].map(([p, l], i) => {
        const g = gradOf(p, l);
        const title = `${PARTS[p].name} – Stufe ${l}${g ? ` · Grad ${g.name}` : ''}`;
        return `<span class="mut glass" style="--c:${g ? g.farbe : PARTS[p].colour};--i:${i}" title="${title}"><img src="${this.art.part[p]}" alt="${PARTS[p].name}"><b>${l}</b></span>`;
      }).join('')
        + [...sim.artefacts].map((a) => `<span class="mut glass relic" style="--c:${ARTEFACTS[a].colour}" title="${ARTEFACTS[a].name}">${ICON[a]()}</span>`).join('');
      r.build.setAttribute('aria-label', `Mutationen ansehen: ${[...sim.parts].map(([p, l]) => { const g = gradOf(p, l); return `${PARTS[p].name} ${l}${g ? ` (${g.name})` : ''}`; }).join(', ') || 'keine'}`);
    }

    // damage per body part, biggest first
    const entries = (Object.entries(sim.damage) as [Source, number][]).sort((a, c) => c[1] - a[1]);
    r.damage.classList.toggle('empty', !entries.length);
    const top = entries[0]?.[1] ?? 1;
    entries.forEach(([src, val], i) => {
      let row = this.damageRows.get(src);
      if (!row) {
        const icon = src === 'sterne' || src === 'glut' ? ICON[src]() : `<img src="${this.art.part[src]}" alt="">`;
        const colour = src === 'sterne' || src === 'glut' ? ARTEFACTS[src].colour : PARTS[src].colour;
        const e = el(`<div class="drow" style="--c:${colour}">${icon}<div><span>${SOURCE_NAMES[src]}</span><i></i></div><b>0</b></div>`);
        r.rows.appendChild(e);
        row = { row: e, num: e.querySelector('b')!, bar: e.querySelector('i')!, shown: 0 };
        this.damageRows.set(src, row);
      }
      row.shown += (val - row.shown) * Math.min(1, dt * 9);
      this.text(row.num, String(Math.round(row.shown + 0.4)));
      this.css(row.bar, '--k', (val / top).toFixed(2));
      row.row.style.order = String(i);
      row.row.style.display = i < 3 ? '' : 'none';
    });
  }

  private bump(e: HTMLElement, cls = 'bump') {
    e.classList.remove(cls);
    void e.offsetWidth;
    e.classList.add(cls);
  }

  /** the special's button: name, sign and cost of this hero's special; the tank = mana up to the cost; the ring = the cooldown; states
   * `bereit` (it goes: glows), `kalt` (cooldown), `leer` (too little mana), `aktiv` (leap, salvo or shield running). Ready again: a spark. */
  private spReady: boolean | null = null;
  private spezialZeigen(sim: Sim) {
    const r = this.refs, b = r.spezial, D = sim.hero.special;
    if (this.text(r.spName, D.name)) {
      r.spFace.innerHTML = SPECIAL_SIGN[D.kind]();
      b.style.setProperty('--c', sim.hero.look.skin);
      b.setAttribute('aria-label', `${D.name}: ${D.text} (${D.mana} Mana)`);
    }
    this.text(r.spCost, String(D.mana));
    const cd = sim.specialCd, full = Math.max(0.01, sim.specialCdMax);
    this.css(b, '--cd', clamp(cd / full).toFixed(3));
    this.css(b, '--m', clamp(sim.mana / Math.max(1, D.mana)).toFixed(3));
    this.text(r.spCd, cd > 0 ? String(Math.ceil(cd)) : '');
    const ready = sim.specialReady;
    const busy = sim.held.busy || sim.shield > 0;
    b.classList.toggle('bereit', ready);
    b.classList.toggle('kalt', cd > 0);
    b.classList.toggle('leer', sim.mana < D.mana);
    b.classList.toggle('aktiv', busy);
    if (ready && this.spReady === false) {
      const [x, y] = centre(b);
      this.fx.burst(x, y, '#9ad8ff', 22, 250);
      this.fx.flash(x, y, 70, 70, sim.hero.look.skin, 0.8);
    }
    this.spReady = ready;
  }

  // ---------------------------------------------------------------- over the world
  /** `name`: a guardian's (unique alien's) name, shown over its badge in gold-lilac; '' / missing = a plain one */
  /** `colour` (Gespräch 5): a set mutant's name tag in its set's colour */
  label(id: number, x: number, y: number, k: number, level: number, dummy: boolean, focus: boolean, name = '', colour = '') {
    let l = this.labels.get(id);
    if (!l) {
      l = this.labelPool.pop();
      if (!l) {
        const root = el('<div class="tag"><b></b><div><s></s><i></i></div></div>');
        l = { root, fill: root.querySelector('i')!, ghost: root.querySelector('s')!, badge: root.querySelector('b')!, k: -1, level: -1 };
        this.root.querySelector('.labels')!.appendChild(root);
      }
      l.k = -1; l.level = -1;
      l.root.style.display = 'flex';
      this.labels.set(id, l);
    }
    // crowded prey: a tag that would cover another moves up one step
    for (let i = 0; i < 3 && this.tags.some((t) => x - 22 < t.r && x + 22 > t.l && y - 22 < t.b && y > t.t); i++) y -= 21;
    l.root.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    if (l.k !== k) { l.k = k; l.fill.style.transform = l.ghost.style.transform = `scaleX(${k.toFixed(3)})`; }
    if (l.level !== level) { l.level = level; l.badge.textContent = dummy ? 'Echo' : `Lv ${level}`; l.root.classList.toggle('dummy', dummy); }
    l.root.classList.toggle('focus', focus);
    if ((l.name ?? '') !== name) {
      l.name = name;
      if (name && !l.who) { l.who = document.createElement('em'); l.who.className = 'who'; l.root.prepend(l.who); }
      if (l.who) { l.who.textContent = name; l.who.hidden = !name; }
      l.root.classList.toggle('unique', !!name);
    }
    if ((l.root.dataset.set ?? '') !== colour) {
      l.root.dataset.set = colour;
      l.root.classList.toggle('setmut', !!colour);
      if (colour) l.root.style.setProperty('--set', colour); else l.root.style.removeProperty('--set');
    }
    const news = this.herald.box();
    l.root.style.visibility = news && x > news.l - 22 && x < news.r + 22 && y > news.t && y < news.b + 24 ? 'hidden' : '';
    this.tags.push({ l: x - 22, t: y - 22, r: x + 22, b: y });
  }

  keepLabels(ids: Set<number>) {
    for (const [id, l] of this.labels) {
      if (ids.has(id)) continue;
      l.root.style.display = 'none';
      this.labelPool.push(l);
      this.labels.delete(id);
    }
  }

  /** a number over the field; with cls 'wort' any words in `colour` (Auftrag 003: a value level-up's gains) */
  number(x: number, y: number, z: number, text: string, cls: string, colour?: string) { this.nums.add(x, y, z, text, cls, colour); }

  /** moves the numbers round everything that already has its place */
  stepNumbers(dt: number, project: (x: number, y: number, z: number) => [number, number]) {
    const box = (e: Element): Box => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const taken: Box[] = [...this.tags];
    const message = this.herald.box();
    if (message) taken.push(message);
    for (const s of ['.encore', '.damage:not(.empty)', '.top-main', '.ort', '.werte', '.knoepfe', '.tempo-regler']) {
      const e = this.root.querySelector(s);
      if (e) taken.push(box(e));
    }
    this.nums.step(dt, project, taken);
    this.tags = [];
  }

  /** where flying sparks of XP and DNA go */
  anchor(what: 'xp' | 'dna' | 'hp') { return () => centre(this.refs[what === 'xp' ? 'xpBar' : what === 'dna' ? 'dnaChip' : 'hpBar']); }

  hint(text: string, seconds = 3.2) {
    this.herald.say({ el: el(`<div class="msg hint">${text}</div>`), seconds, rank: 1, patience: 5 });
  }

  /** Auftrag 002: "Stufe 1/7 geschafft!" – a short moment before the next section's banner (it ranks above it, so it comes first) */
  stufeGeschafft(text: string) {
    this.herald.say({ el: el(`<div class="msg hint stufe-done">${text}</div>`), seconds: 1.5, rank: 4, patience: 4 });
  }

  banner(title: string, sub: string, colour: string) {
    const b = el(`<div class="msg banner" style="--c:${colour}"><b>${title}</b><span>${sub}</span></div>`);
    this.herald.say({ el: b, seconds: 2.4, rank: 3, patience: 8, shown: () => {
      const [x, y] = centre(b.querySelector('b')!);
      this.fx.flash(x, y, 200, 46, colour, 0.9, 0.7);
      this.fx.burst(x, y, colour, 34, 420);
    } });
  }

  artefact(a: ArtefactId) {
    const d = ARTEFACTS[a];
    const t = el(`<div class="msg relic-toast glass" style="--c:${d.colour}"><div class="gem">${ICON[a]()}</div><div><small>Artefakt gefunden</small><b>${d.name}</b><span>${d.text}</span></div></div>`);
    this.herald.say({ el: t, seconds: 3, rank: 2, patience: 12, shown: () => requestAnimationFrame(() => {
      const [x, y] = centre(t.querySelector('.gem')!);
      this.fx.burst(x, y, d.colour, 44, 400);
      this.fx.flare(x, y, 120, d.colour, 0.7);
      this.fx.trace(t, d.colour, 0.6, 1.4);
    }) });
  }

  /** Gespräch 8, Schritt 3: a secret of the map is found – a toast like the artefact's: its text and what it gave (one message at a time) */
  secret(text: string, reward: string, colour: string, icon: string) {
    const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const t = el(`<div class="msg relic-toast glass secret-toast" style="--c:${colour}"><div class="gem">${icon}</div><div><small>Geheimnis gefunden</small>${reward ? `<b>${safe(reward)}</b>` : ''}${text ? `<span>${safe(text)}</span>` : ''}</div></div>`);
    this.herald.say({ el: t, seconds: 3, rank: 2.5, patience: 12, shown: () => requestAnimationFrame(() => {
      const [x, y] = centre(t.querySelector('.gem')!);
      this.fx.burst(x, y, colour, 30, 340);
      this.fx.flare(x, y, 100, colour, 0.6);
    }) });
  }

  /** a quiet stage: only the world and, if there is one, the news */
  stage(on: boolean) { this.root.classList.toggle('stage', on); }

  // ---------------------------------------------------------------- overlays
  private open(html: string, cls: string, pauses: boolean) {
    // a new sheet takes the place of the old one (and of the lobby, which does not come back then)
    this.close(false, false, true);
    const o = el(`<div class="overlay ${cls}">${html}</div>`);
    this.root.parentElement!.appendChild(o);
    this.overlay = o;
    this.overlayPaused = pauses ? (this.h.paused?.() ?? false) : false;
    if (pauses) this.h.pause(true);
    o.dataset.pauses = pauses ? '1' : '';
    return o;
  }

  /** `back`: a sheet that was opened from the lobby (data-from-lobby) brings the lobby back; `swap`: another sheet takes its place at once, so it leaves quickly */
  close(resume = true, back = true, swap = false) {
    const o = this.overlay;
    if (!o) return;
    this.overlay = null;
    this.fx.forget('overlay');
    this.unmount?.();
    this.unmount = null;
    o.classList.add('leave');
    if (swap) o.classList.add('swap');
    // the lobby leaves more slowly than a sheet (it says how long in data-leave)
    if (o.classList.contains('inventar')) o.remove();
    else setTimeout(() => o.remove(), swap ? 260 : Number(o.dataset.leave) || 260);
    if (resume && o.dataset.pauses === '1' && !this.overlayPaused) this.h.pause(false);
    if (o.dataset.pauses === '1') this.overlayPaused = false;
    // a sheet of the game master's area (the workshop) goes back there while this device is unlocked; every other one to the lobby
    if (back && o.dataset.fromLobby) {
      if (o.dataset.fromLobby === 'gm' && gmUnlocked()) this.gmArea();
      // the workshop opened from a planet's enemy list goes back to that planet
      else if (o.dataset.fromLobby === 'gm-planeten' && gmUnlocked()) this.gmPlaneten(o.dataset.planet);
      else this.title(true);
    }
  }

  get blocked() { return !!this.overlay; }

  /** The start lobby (the title picture of old): the blob's board terminal with the planet, "Starten" and the tiles (src/ui/lobby.ts).
   * `back`: the player comes back from a sheet, so the build-up is short. */
  title(back = false) {
    const o = this.open('', 'lobby', false);
    try {
      this.unmount = this.lobby.mount(o, back);
    } catch (e) {
      // whatever breaks (a picture, a plug-in, something of a browser of its own), the player is never left without a way into the game
      console.error('lobby: could not be built, a plain start stands instead', e);
      this.unmount = null;
      this.lobbyFallback(o);
    }
  }

  /** the plainest lobby: the name, "Starten" and the stamp of this build, in case the real one cannot be built */
  private lobbyFallback(o: HTMLElement) {
    o.className = 'overlay sheet lobby-fallback';
    o.removeAttribute('data-leave');
    o.innerHTML = `<div class="card glass"><h2>UMA Blob</h2><p>Die Lobby konnte nicht ganz laden. Du kannst trotzdem spielen.</p>
      <button class="big" data-x="go"><span>${ICON.play()} Starten</span></button><small>${standStempel(typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : undefined)}</small></div>`;
    o.addEventListener('click', (ev) => {
      if (!(ev.target as HTMLElement).closest('[data-x="go"]') || this.overlay !== o) return;
      this.audio.play('tap');
      this.close(false);
      this.h.start();
    });
  }

  /** The hidden way to the game master (the brand held in the lobby, Ctrl/Cmd+Shift+G): straight into the area on an unlocked device, otherwise the code sheet first. */
  gm() {
    if (gmUnlocked()) this.gmArea(); else this.gmCode();
  }

  /** the code sheet (src/ui/gm.ts): "Abbrechen", Esc and a tap beside it go back to the lobby, the right code swaps it for the area */
  private gmCode() {
    const o = this.open('', 'gm gm-code', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountGmCode(o, { audio: this.audio, fx: this.fx, back: () => this.close(), open: () => this.gmArea() });
  }

  /** The game master's area (src/ui/gm.ts): "Monster-Regler" opens the alien workshop (its "Zurück" comes back here), "Abmelden" locks this device and goes
   * to the lobby, "Zurück" to the lobby. It takes the lobby's place like a preview page (the lobby is stopped, its 3D planet parked). */
  private gmArea() {
    const o = this.open('', 'gm gm-area', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountGmArea(o, {
      audio: this.audio, fx: this.fx, art: this.art,
      back: () => this.close(),
      monster: () => this.workshop(),
      encounters: () => this.gmEncounters(),
      pois: () => this.gmPois(),
      testkampf: () => this.gmTestkampf(),
      fortschritt: () => this.gmFortschritt(),
      kampf: () => this.gmKampf(),
      character: () => this.gmCharacter(),
      planeten: () => this.gmPlaneten(),
      artefakte: () => this.gmPage('artefakte'),
      profile: () => this.gmPage('profile'),
      freischalt: () => this.gmPage('freischalt'),
      stationen: () => this.gmStationen(),
      erfahrung: () => this.gmErfahrung(),
      galaxien: () => this.gmGalaxien(),
      npcs: () => this.gmNpcs(),
      logout: () => { gmLogout(); this.close(); },
    });
  }

  /** The game master's page "Planeten" (src/ui/gmplaneten.ts), opened on `planet`'s profile when given. "Werte bearbeiten" opens the workshop on a
   * species (its "Zurück" comes back to this planet), "Testlauf starten" plays the planet now – also a locked one – with the seed typed there. */
  private gmPlaneten(planet?: string) {
    const o = this.open('', 'gm gm-beg gm-pla', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmPlaneten(o, {
      audio: this.audio, fx: this.fx, art: this.art, planet,
      back: () => this.close(),
      werte: (sp, from) => this.workshop(sp, from),
      testlauf: () => { this.close(false, false); this.h.start(); },
    });
  }

  /** Die GM-Seite „Stationen“ (Auftrag 005 Schritt 2, src/ui/gmstationen.ts): je Planet und Station Name, Typ, Gegnerarten,
   * Anzahl, Schwierigkeit und Dropchancen; Änderungen gelten ab dem nächsten Lauf, der Spielerfortschritt bleibt unberührt. */
  private gmStationen() {
    const o = this.open('', 'gm gm-beg gm-sta', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmStationen(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  /** Die GM-Seite „Erfahrung & Levelkurve“ (Gespräch 14, src/ui/gmerfahrung.ts): Kurve, Gegner-XP, Welleneditor, Übersicht. */
  private gmErfahrung() {
    const o = this.open('', 'gm gm-beg gm-erb', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmErfahrung(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  /** Die GM-Seite „Galaxien“ (Overnight 01, src/ui/gmgalaxien.ts): Galaxien, Planetensterne, Schwellen, Meilensteine und Filter. */
  private gmGalaxien() {
    const o = this.open('', 'gm gm-beg gm-gal', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmGalaxien(o, { audio: this.audio, fx: this.fx, back: () => this.close(), stationen: () => this.gmStationen() });
  }

  /** Die GM-Seite „NPCs“ (Auftrag 006 Schritt 3, src/ui/gmnpc.ts): NPC-Katalog und Begegnungs-Editor. */
  private gmNpcs() {
    const o = this.open('', 'gm gm-beg gm-npc', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmNpc(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  /** NPC-Dialog als HUD-Blatt (Auftrag 006 Schritt 3): pausiert das Spiel, blockiert Eingaben und schließt auf „Weiter“, ×, Esc
   * oder Tipp daneben. Der optionale Rückruf läuft nach dem Schließen (z. B. zurück zur Lobby bei NPC-Stationen). */
  openNpcFlow(opts: Omit<NpcFlowDeps, 'audio' | 'onClose'>, onClose?: (ergebnis: import('../game/npcflow.ts').NpcBesuchErgebnis) => void): NpcFlowHandle {
    const o = this.open('', 'npc-flow-overlay', true);
    let fertig = false;
    const handle = mountNpcFlow(o, {
      ...opts, audio: this.audio,
      onClose: (ergebnis) => {
        if (fertig) return; fertig = true;
        this.close();
        onClose?.(ergebnis);
      },
    });
    this.unmount = () => { if (!fertig) handle.stop(); };
    return handle;
  }

  /** The game master's pages "Artefakte", "Testprofile & Seed" and "Freischaltungen" (src/ui/gmartefakte.ts, gmprofile.ts, gmfreischalt.ts). Only the area
   * opens them; "Zurück", Esc and a tap beside go back there (`fromLobby = 'gm'`). */
  private gmPage(id: 'artefakte' | 'profile' | 'freischalt') {
    const o = this.open('', `gm gm-beg gm-${id}`, false);
    o.dataset.fromLobby = 'gm';
    const d = { audio: this.audio, fx: this.fx, art: this.art, back: () => this.close() };
    this.unmount = id === 'artefakte' ? mountGmArtefakte(o, d) : id === 'profile' ? mountGmProfile(o, d) : mountGmFreischalt(o, d);
  }

  private gmTestkampf() {
    const o = this.open('', 'gm gm-beg', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmTestkampf(o, { audio: this.audio, fx: this.fx, art: this.art, back: () => this.close() });
  }

  private gmFortschritt() {
    const o = this.open('', 'gm gm-beg gm-fortschritt', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmFortschritt(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  private gmPois() {
    const o = this.open('', 'gm gm-beg gm-pois', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmPois(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  /** The game master's page "Begegnungen" (src/ui/gmbegegnungen.ts): stages, guardians, the encounter pool and its mutations. Only the area opens
   * it; "Zurück", Esc and a tap beside it go back there (`fromLobby = 'gm'`, like the workshop; a device locked meanwhile goes to the lobby). */
  private gmEncounters() {
    const o = this.open('', 'gm gm-beg', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmBegegnungen(o, { audio: this.audio, fx: this.fx, art: this.art, back: () => this.close() });
  }

  /** The game master's page "Kampfanalyse" (src/ui/gmkampf.ts): the last runs measured (src/game/kampfanalyse.ts) and a quick test without a picture.
   * Only the area opens it; "Zurück", Esc and a tap beside it go back there (`fromLobby = 'gm'`). */
  private gmKampf() {
    const o = this.open('', 'gm gm-kampf', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmKampf(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  /** The game master's page "Charakter" (src/ui/gmcharakter.ts): the player's blob with a turning 3D preview. Only the area opens it; "Zurück", Esc and a
   * tap beside it go back there (`fromLobby = 'gm'`). What is changed counts from the next run. */
  private gmCharacter() {
    const o = this.open('', 'gm gm-beg gm-char', false);
    o.dataset.fromLobby = 'gm';
    this.unmount = mountGmCharakter(o, { audio: this.audio, fx: this.fx, art: this.art, back: () => this.close() });
  }

  /** "So spielst du": the short help the title used to show under its button; opened from the lobby, it returns there */
  private help() {
    const row = (colour: string, icon: string, name: string, text: string, i: number) => `<div class="entry" style="--c:${colour};--i:${i}">${icon}<div><b>${name}</b><span>${text}</span></div></div>`;
    const o = this.open(`<div class="card glass wide"><h2>So spielst du</h2><p>Dein Blob kämpft von allein. Du hilfst ihm nur:</p>
      ${row('#7affc8', ICON.heal(), 'Heilung', 'Jeder Blob heilt sich selbst: der grüne Heil-Knopf unten füllt Leben auf und lädt danach kurz.', 0)}
      ${row('#ff8ac0', SPECIAL_SIGN.slam(), 'Spezial', 'Der große Knopf unten in der Mitte: kostet Mana, danach lädt er kurz.', 0)}
      ${row('#ffc062', ICON.target(), 'Zielwahl', 'Nächster, wenig HP, Fernkämpfer oder Heiler zuerst – oder tippe einen Gegner an.', 1)}
      ${row('#9ad8ff', ICON.haste(), 'Tempo und Pause', 'Der Regler rechts unten stellt das Tempo von 0,5× bis 2× (Taste T: 1× oder 2×). Die Pause rechts daneben hält alles an.', 2)}
      ${row('#c8a8ff', ICON.zeit(), 'Werte', 'Der kleine Pfeil am linken Rand zeigt deine Werte und Mutationen – solange sie offen sind, läuft der Kampf in Zeitlupe.', 3)}
      ${row('#ffe27a', ICON.kraft(), 'Level-up', 'Du wählst einen Wert, der wächst. Nach Stufe 1 bekommst du eine Mutation, nach dem Elitegegner verbesserst du sie.', 4)}
      <button class="big" data-x><span>Alles klar</span></button></div>`, 'sheet', false);
    o.dataset.fromLobby = '1';
    o.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-x]') || ev.target === o) { this.audio.play('tap'); this.close(); } });
  }

  /** A preview page of a lobby tile (Blobs, UMA-Dex, Freunde, Rangliste, Erfolge, Talentbaum, Punkte-Shop, Skin-Shop; src/ui/lobbyseiten.ts): it takes the lobby's place
   * like the help does (the lobby is stopped, its 3D planet parked) and "Zurück" brings the lobby back in its quick build-up. */
  private page(id: TileId) {
    if (!isSeite(id)) return;
    const o = this.open('', 'seite', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountSeite(o, id, { audio: this.audio, fx: this.fx, art: this.art, state: this.lobby.player, back: () => this.close() });
  }

  /** Runde 3, Phase 3/3: das Forschungsarchiv (src/ui/archiv.ts) – nimmt den Platz der Lobby ein wie eine Vorschau-Seite, „Zurück“ bringt sie wieder */
  archiv() {
    const o = this.open('', 'seite archiv', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountArchiv(o, { audio: this.audio, fx: this.fx, art: this.art, back: () => this.close() });
  }

  /** Runde 3, Phase 2/3: die Evolution (src/ui/evolution.ts) – DNA in dauerhafte Stärke; nimmt den Platz der Lobby ein, „Zurück“ bringt sie wieder */
  evolution() {
    const o = this.open('', 'seite evolution', false);
    o.dataset.fromLobby = '1';
    this.unmount = mountEvolution(o, { audio: this.audio, fx: this.fx, back: () => this.close() });
  }

  /** Runde 4: das Charakterinventar (src/ui/inventar.ts) – pausiert das ganze Spiel (overlay mit pauses); X, Tipp daneben oder Esc
   * schließen es und stellen Pause und Tempo wie vorher wieder her. Nur im aktiven Lauf (HUD sichtbar, Spiel nicht vorbei). */
  inventar() {
    if (!this.sim || this.sim.over || this.overlay || this.root.classList.contains('away')) return;
    this.zielListe(false);
    const tempo = this.tempoWert;
    const o = this.open('', 'inventar', true);
    const stop = mountInventar(o, { sim: this.sim, art: this.art, audio: this.audio, close: () => this.close() });
    this.unmount = () => {
      stop();
      if (this.tempoWert !== tempo) this.setSpeed(tempo);
    };
  }


  private askLobby(sheet: HTMLElement) {
    const result = sheet.classList.contains('end');
    const hint = this.h.gmMode?.()
      ? 'Du verlässt den Testlauf.'
      : result ? 'Deine DNA und Kristalle sind schon gesichert.'
        : 'Der Lauf endet. Deine bisher gesammelte DNA und deine Kristalle behältst du.';
    this.askAction(sheet, 'lobby', 'Zurück in die Lobby?', hint, `${ICON.planet()} Ja, zur Lobby`, () => this.h.lobby());
  }

  /** Die Rückfrage liegt über dem Blatt. Ein Blattwechsel räumt sie über close() mit auf. */
  private askAction(sheet: HTMLElement, action: 'lobby' | 'restart', question: string, hint: string, label: string, accept: () => void) {
    if (this.overlay !== sheet || this.unmount) return;
    const ask = el(`<div class="overlay sheet bn-ask" data-${action}-ask role="dialog" aria-modal="true" aria-labelledby="${action}-question">
      <div class="card glass bn-card"><h2 id="${action}-question">${question}</h2><p>${hint}</p>
        <button type="button" class="big" data-${action}-yes><span>${label}</span></button>
        <button type="button" class="to-lobby bn-stay" data-${action}-no>Abbrechen</button>
      </div></div>`);
    const cancel = ask.querySelector<HTMLElement>(`[data-${action}-no]`)!;
    const confirm = ask.querySelector<HTMLElement>(`[data-${action}-yes]`)!;
    const dismiss = () => {
      ask.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey, true);
      ask.remove();
      sheet.inert = false;
      this.unmount = null;
      if (this.overlay === sheet) sheet.querySelector<HTMLElement>(action === 'restart' ? '[data-restart]' : '.to-lobby')?.focus();
    };
    const onClick = (ev: MouseEvent) => {
      const yes = confirm.contains(ev.target as Node);
      if (!yes && ev.target !== ask && ev.target !== cancel) return;
      this.audio.play('tap');
      if (!yes) return dismiss();
      this.close(false);
      accept();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' && ev.key !== 'Tab') return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Escape') dismiss();
      else (document.activeElement === cancel ? confirm : cancel).focus();
    };
    this.unmount = dismiss;
    sheet.inert = true;
    sheet.parentElement!.appendChild(ask);
    ask.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey, true);
    cancel.focus();
  }

  private pauseScreen() {
    const sim = this.sim!;
    this.tat?.('pause');
    // Gespräch 11 (Lowkey): was dieser Lauf schon gebracht hat und die 3 Erfolge, bei denen man gerade am nächsten dran ist
    const dna = dnaImLauf(sim), kristalle = sim.beute.kristalle;
    const naechste = erfolgeNaechste(sim, 3);
    const erfolgeHtml = naechste.length
      ? `<ul class="pause-ach">${naechste.map((e, i) => `<li style="--i:${i}">
          <div class="pa-kopf"><b>${e.name}</b><em>${e.anzeige}</em></div>
          <div class="pa-bar" role="img" aria-label="${e.anzeige}"><i style="width:${Math.round(e.anteil * 100)}%"></i></div>
          <small>${e.fehlt}</small></li>`).join('')}</ul>`
      : '<p class="pa-alle">Alle Erfolge geschafft!</p>';
    const o = this.open(`<div class="card glass pausecard"><img class="hero" src="${this.art.heroWith(sim.parts)}" alt=""><h2>Pause</h2><p>${clock(sim.time)} · Level ${sim.level} · ${sim.kills} besiegt</p>
      <div class="pause-run" aria-label="Dieser Lauf">
        <div class="pause-loot">
          <div style="--c:#7ee9ff" aria-label="DNA in diesem Lauf">${ICON.dna()}<b>${dna}</b><span>DNA</span></div>
          <div style="--c:${CRYSTAL_COLOUR}" aria-label="Kristalle in diesem Lauf">${CURRENCY_ICON.kristalle()}<b>${kristalle}</b><span>Kristalle</span></div>
        </div>
        <h4>Deine Top 3</h4>
        ${erfolgeHtml}
      </div>
      <button class="big" data-x="go"><span>${ICON.play()} Weiter</span></button><button class="soft" data-x="again">Neu beginnen</button><button class="soft" data-x="held">Held wechseln</button>
      <button class="to-lobby" data-x="lobby"><span>${ICON.planet()}</span>Zur Lobby</button></div>`, 'sheet', true);
    o.addEventListener('click', (ev) => {
      const x = (ev.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x;
      if (!x) return;
      this.audio.play('tap');
      if (x === 'go') this.close();
      else if (x === 'lobby') this.askLobby(o);
      // Phase 3: another hero, a new run („Zurück“ brings the pause back)
      else if (x === 'held') this.heldWechseln(() => this.pauseScreen());
      else { this.close(); this.h.restart(); }
    });
  }

  private settings(fromLobby = false) {
    const sw = (id: string, label: string, on: boolean) => `<label class="switch"><span>${label}</span><input type="checkbox" data-s="${id}" ${on ? 'checked' : ''}><i></i></label>`;
    const auto = gameStore.getItem('ab.auto') !== '0';
    const o = this.open(`<div class="card glass"><h2>Einstellungen</h2>
      ${sw('sfx', 'Geräusche', this.audio.sfxOn)}${sw('music', 'Musik', this.audio.musicOn)}
      <label class="slider"><span>Lautstärke</span><input type="range" min="0" max="1" step="0.05" value="${this.audio.volume}" data-s="vol"></label>
      ${sw('auto', 'Effekte an Gerät anpassen', auto)}${sw('fps', 'Bilder pro Sekunde zeigen', gameStore.getItem('ab.fps') !== '0')}
      <button class="big" data-x><span>Fertig</span></button></div>`, 'sheet', !fromLobby);
    if (fromLobby) o.dataset.fromLobby = '1';
    o.addEventListener('input', (ev) => {
      const i = ev.target as HTMLInputElement;
      const s = i.dataset.s;
      if (s === 'sfx') { this.audio.setSfx(i.checked); this.audio.play('xp'); }
      else if (s === 'music') this.audio.setMusic(i.checked);
      else if (s === 'vol') { this.audio.setVolume(Number(i.value)); this.audio.play('hit', 0.8); }
      else if (s === 'auto') { gameStore.setItem('ab.auto', i.checked ? '1' : '0'); this.h.quality(i.checked); }
      else if (s === 'fps') { gameStore.setItem('ab.fps', i.checked ? '1' : '0'); document.getElementById('fps')!.hidden = !i.checked; }
    });
    o.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-x]') || ev.target === o) { this.audio.play('tap'); this.close(); } });
  }

  private buildScreen() {
    const sim = this.sim!;
    const rows = [...sim.parts].map(([p, l], i) => {
      const g = p === 'tackle' ? null : gradFuer(p, l);
      const titel = `${PARTS[p].name} <small>Stufe ${l}${PARTS[p].slot ? ` · ${MUTATION_SLOT_NAMES[PARTS[p].slot]}` : ''}${g ? ` · Grad <em class="mut-grad" style="--g:${g.farbe}">${g.name}</em>` : ''}</small>`;
      return `<div class="entry" style="--c:${g ? g.farbe : PARTS[p].colour};--i:${i}"><img src="${this.art.part[p]}" alt=""><div><b>${titel}</b><span>${PARTS[p].intro}</span></div><em>${sim.damage[p] ?? 0}</em></div>`;
    }).join('');
    const relics = [...sim.artefacts].map((a) => `<div class="entry" style="--c:${ARTEFACTS[a].colour}">${ICON[a]()}<div><b>${ARTEFACTS[a].name}</b><span>${ARTEFACTS[a].text}</span></div></div>`).join('');
    const o = this.open(`<div class="card glass wide"><h2>Dein Blob</h2><img class="hero" src="${this.art.heroWith(sim.parts)}" alt="">${rows}${relics}<button class="big" data-x><span>Zurück</span></button></div>`, 'sheet', true);
    o.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-x]') || ev.target === o) { this.audio.play('tap'); this.close(); } });
  }

  /** The alien workshop, the game master's "Monster-Regler": an overview of every species (life, damage) and, per species, a detail view ("Genauer").
   * Only the game master's area opens it (players have no way to it, not in the lobby and not in a run); "Zurück" goes back there. Both views live in
   * the same card, so the phone keeps one scroll area and a "back to overview" button instead of a second layer. */
  private workshop(focus?: Species, fromPlanet?: string) {
    const sim = this.sim;
    let view: Species | null = null;
    const back = () => { this.audio.play('tap'); this.close(); };
    // Gespräch 1, „Regler und Auswahllisten“: every number is a slider with a field to type in (src/ui/gmregler.ts), every one-of-many choice a list
    const key = (sp: Species, f: FieldId) => `${sp}:${f}`;
    const ausKey = (k: string): [Species, FieldId] | null => {
      const [sp, f] = k.split(':');
      return SPECIES_IDS.includes(sp as Species) && f in FIELDS ? [sp as Species, f as FieldId] : null;
    };
    /** the slider of one number now: limits and step as in aliens.ts `FIELDS`, the factory value as its mark */
    const wertOf = (sp: Species, f: FieldId): ReglerWert => {
      const d = FIELDS[f];
      const n = (d.max - d.min) / d.step;
      return {
        v: valueOf(sp, f), lo: d.min, hi: d.max, s: d.step, werk: baseValue(sp, f), stellen: d.digits, einheit: WERK_EINHEIT[f],
        kurve: n > 400 ? 2 : n > 90 ? 1.5 : undefined,
        sHalten: n > 90 ? [d.step * 5, d.step * 25] : undefined,
      };
    };
    const field = (sp: Species, f: FieldId, long = false) => {
      const d = FIELDS[f];
      return `<div class="wf${long ? ' long' : ''}" data-sp="${sp}" data-f="${f}">${regler(key(sp, f), wertOf(sp, f), {
        label: d.label,
        extra: long ? `<p class="why">${d.why} <i>${nice(d.min)} – ${nice(d.max)}</i></p>` : '',
      })}</div>`;
    };
    /** the picture of a species as the workshop has it now (with its changes); the factory picture when nothing is changed */
    const look = (sp: Species) => this.art.speciesWith(sp, SPECIES[sp].mods, !!SPECIES[sp].flies, { variant: SPECIES[sp].variant, farbe: SPECIES[sp].farbe });
    const head = (sp: Species) => {
      const d = SPECIES[sp];
      return `<div class="head"><img data-pic="${sp}" src="${look(sp)}" alt=""><div><b>${d.name}</b><span>Beute: ${PARTS[d.gives].name}${sim?.has(d.gives) ? ' ✓' : ''}</span></div><button class="mini" data-reset="${sp}">Zurücksetzen</button></div>`;
    };
    const hint = '<p class="werk-hint" role="status" aria-live="polite" data-hint></p>';
    const listHtml = () => `<h2>Alien-Werkstatt</h2><p>Stelle Leben und Schaden der Gegner ein: ziehen, die Zahl antippen und eintippen oder Plus/Minus halten. Die helle Marke ist der Werkswert (Doppeltipp auf die Schiene stellt ihn wieder her). Mit „Genauer“ ändert sich noch mehr, auch die sechs Plätze für Veränderungen (die Punkte zeigen, was belegt ist). Das gilt für alle Gegner und bleibt gespeichert.</p>
      <div class="aliens">${SPECIES_IDS.map((sp, i) => `<div class="alien" style="--c:${SPECIES[sp].colour};--i:${i}" data-sp="${sp}">
        ${head(sp)}${(['hp', 'dmg'] as const).map((f) => field(sp, f)).join('')}
        <button class="more" data-more="${sp}"><span>Genauer</span><i class="dot" aria-hidden="true"></i><span class="dots" data-dots="${sp}" role="img"></span><b aria-hidden="true">›</b></button></div>`).join('')}</div>
      <button class="soft" data-all>Alle zurücksetzen</button><button class="big" data-x><span>Zurück</span></button>${hint}`;
    const detailHtml = (sp: Species) => {
      const group = (title: string, ids: FieldId[]) => `<h4>${title}</h4>${ids.map((f) => field(sp, f, true)).join('')}`;
      return `<button class="back" data-back><b aria-hidden="true">‹</b> Zurück zur Übersicht</button>
        <div class="alien one" style="--c:${SPECIES[sp].colour}" data-sp="${sp}">${head(sp)}</div>
        ${looksHtml(sp)}
        ${group('Kampfwerte', ['hp', 'dmg', 'speed', 'range', 'cd'])}
        ${group('Körper', ['r', 'xp'])}
        <h4>Verhalten</h4>
        <div class="wf long behave" data-sp="${sp}">
          <b class="wf-name">Kampfart</b>
          <div data-behave-list></div>
          <p class="why note" data-note></p>
        </div>
        <label class="switch field flag" data-sp="${sp}"><span class="lab"><b>Fliegt</b><small data-base-flag></small></span><input type="checkbox" data-flag="flies" aria-label="Fliegt"><i></i></label>
        <p class="why flag-why">Flieger schweben über niedrige Hindernisse (Büsche, Steine) und werden von ihnen nicht aufgehalten.</p>
        ${werkSetsHtml()}
        <h4>Veränderungen</h4>
        <p class="why slots-why">Je Platz eine Veränderung oder leer. Sie wirkt im Kampf, auch bei Gegnern, die schon da sind. Tippe einen Platz an und wähle aus der Liste.</p>
        <div class="slots" data-slots></div>
        <button class="soft" data-back>Zurück zur Übersicht</button>${hint}`;
    };
    /** the way of fighting: one of three, as a list with a colour and what it does (the factory one says so) */
    const behaveHtml = (sp: Species) => auswahl(`b:${sp}`, behaviourOf(sp), BEHAVIOURS.map((b) => ({
      v: b, name: BEHAVIOUR_NAMES[b], farbe: BEHAVIOUR_FARBE[b],
      text: `${b === baseBehaviour(sp) ? 'Ab Werk. ' : ''}${BEHAVIOUR_HINTS[b]}`,
    })), { label: 'Kampfart' });
    /** step 3: the variant and the colour of a species that has them (the Nippelzwicker): a list each, with its sign or colour and one line */
    const looksHtml = (sp: Species) => (hasVariants(sp) || hasFarben(sp) ? '<div class="looks" data-looks></div>' : '');
    const looksInner = (sp: Species) => {
      const variants = hasVariants(sp) ? `<h4>Variante</h4>
        <p class="why">Ein Aufschlag obendrauf: Aussehen und Wirkung. Die Plätze unten bleiben, wie sie sind, und lassen sich weiter einzeln ändern.</p>
        ${auswahl('variante', variantOf(sp), VARIANT_IDS.map((v) => ({ v, name: VARIANTS[v].name, text: VARIANTS[v].text, farbe: VARIANTS[v].colour, symbol: signSvg(v) || undefined })), { label: 'Variante' })}` : '';
      const area = GEBIET_FARBE[gebietNow()] ?? 'pilz';
      const farben = hasFarben(sp) ? `<h4>Farbe</h4>
        ${auswahl('farbe', farbeChoiceOf(sp), [
          { v: 'gebiet', name: 'Nach Gebiet', text: `Hier: ${planetName(gebietNow())} → ${FARBEN[area].name}`, farbe: FARBEN[area].dots[0], symbol: PIN_SVG },
          ...FARBE_IDS.map((f) => ({ v: f, name: FARBEN[f].name, text: FARBEN[f].sub, farbe: FARBEN[f].dots[0] })),
        ], { label: 'Farbe' })}
        <p class="why" data-farbe-note></p>` : '';
      return `${variants}${farben}`;
    };
    const o = this.open(`<div class="card glass wide werk">${listHtml()}</div>`, 'sheet werk-lage', false);
    // opened from a planet's enemy list ("Werte bearbeiten"): "Zurück" goes back to that planet (src/ui/gmplaneten.ts)
    o.dataset.fromLobby = fromPlanet ? 'gm-planeten' : 'gm';
    if (fromPlanet) o.dataset.planet = fromPlanet;
    const card = o.querySelector<HTMLElement>('.werk')!;

    /** a short line at the foot of the card (limits typed past, back to the factory value) */
    let hintT = 0;
    const say = (text: string, ton: 'warn' | 'gut') => {
      const h = o.querySelector<HTMLElement>('[data-hint]');
      if (!h) return;
      h.textContent = text;
      h.dataset.ton = ton;
      clearTimeout(hintT);
      hintT = window.setTimeout(() => { h.textContent = ''; }, 3200);
    };
    const rg = reglerSteuerung(o, {
      wert: (k) => { const x = ausKey(k); return x ? wertOf(x[0], x[1]) : null; },
      setze: (k, v) => {
        const x = ausKey(k);
        if (!x) return false;
        const vor = valueOf(x[0], x[1]);
        return setField(x[0], x[1], v) !== vor;
      },
      fertig: () => sync(),
      hinweis: (text, _el, ton) => say(text, ton),
    }, { audio: this.audio });
    const al = auswahlSteuerung(o, {
      waehle: (k, v) => {
        const sp = view;
        if (!sp) return;
        if (k.startsWith('b:')) {
          this.audio.play('tap', 0.8, 1.05);
          const before = valueOf(sp, 'range');
          const range = setBehaviour(sp, v as Behaviour);
          const n = o.querySelector<HTMLElement>('[data-note]');
          if (n) n.textContent = range !== before ? `Reichweite dazu passend auf ${range.toLocaleString('de-DE', { maximumFractionDigits: 2 })} gesetzt – du kannst sie ändern.` : '';
        } else if (k.startsWith('slot:')) {
          this.audio.play(v ? 'pick' : 'tap', 0.7, 1.05);
          setSlot(sp, k.slice(5) as SlotId, v || null);
        } else if (k === 'variante') {
          this.audio.play(v === 'standard' ? 'tap' : 'pick', 0.7, 1.05);
          setVariant(sp, v as VariantChoice);
        } else if (k === 'farbe') {
          this.audio.play(v === 'gebiet' ? 'tap' : 'pick', 0.7, 1.1);
          setFarbe(sp, v as FarbeChoice);
        }
        sync();
      },
    }, { audio: this.audio });
    // Gespräch 5: the set bar (src/ui/werksets.ts) – six places in one tap
    const ws = werkSets(o, { audio: this.audio, say, shape, changed: () => sync() });
    this.unmount = () => { clearTimeout(hintT); rg.stop(); al.stop(); ws.stop(); };

    const show = (sp: Species | null) => {
      al.zu();
      view = sp;
      card.classList.toggle('detail', !!sp);
      if (sp) card.style.setProperty('--c', SPECIES[sp].colour);
      card.innerHTML = sp ? detailHtml(sp) : listHtml();
      card.scrollTop = 0;
      sync();
    };
    /** the six places of the open species: a list each (empty or one change), with the change's sign, colour and what it does */
    const slotsHtml = (sp: Species) => SLOT_IDS.map((slot) => {
      const cur = modDef(slotOf(sp, slot)), fac = factorySlot(sp, slot);
      // a creature whose own traits sit in its slots (the Nippelzwicker): "ab Werk" marks its own, empty is then a change, too
      const own = (id: string) => (fac === id ? 'Ab Werk. ' : '');
      return `<div class="slot${cur ? ' on' : ''}" style="--m:${cur?.colour ?? '#ffffff'}" data-slot-box="${slot}">${auswahl(`slot:${slot}`, cur?.id ?? '', [
        { v: '', name: 'Leer', text: fac ? 'Nichts an diesem Platz (ab Werk trägt er hier etwas).' : 'Nichts verändert, so wie ab Werk.', symbol: shape(slot, null) },
        ...MODS_BY_SLOT[slot].map((m) => ({ v: m.id, name: m.name, text: `${own(m.id)}${m.text}`, farbe: m.colour, symbol: shape(slot, m.colour) })),
      ], { label: SLOT_NAMES[slot], cls: 'slot-al' })}</div>`;
    }).join('');
    const sync = () => {
      for (const img of o.querySelectorAll<HTMLImageElement>('img[data-pic]')) {
        const url = look(img.dataset.pic as Species);
        if (img.getAttribute('src') !== url) img.src = url;
      }
      for (const d of o.querySelectorAll<HTMLElement>('[data-dots]')) {
        const sp = d.dataset.dots as Species;
        d.innerHTML = SLOT_IDS.map((slot) => shape(slot, modDef(slotOf(sp, slot))?.colour ?? null)).join('');
        d.setAttribute('aria-label', SLOT_IDS.map((slot) => `${SLOT_NAMES[slot]}: ${modDef(slotOf(sp, slot))?.name ?? 'leer'}`).join(', '));
      }
      for (const box of o.querySelectorAll<HTMLElement>('.wf[data-f]')) {
        const sp = box.dataset.sp as Species, f = box.dataset.f as FieldId;
        box.classList.toggle('on', isChanged(sp, f));
        rg.zeige(key(sp, f));
      }
      for (const r of o.querySelectorAll<HTMLButtonElement>('[data-reset]')) r.disabled = !isChanged(r.dataset.reset as Species);
      for (const m of o.querySelectorAll<HTMLElement>('[data-more]')) {
        const sp = m.dataset.more as Species;
        m.classList.toggle('on', Object.keys(patchOf(sp)).some((k) => k !== 'hp' && k !== 'dmg'));
      }
      o.querySelector<HTMLButtonElement>('[data-all]')?.toggleAttribute('disabled', !anyChanged());
      if (!view) return;
      const sp = view;
      ws.zeige(sp);
      // the lists are drawn anew (their button shows the choice); an open one hangs on the sheet, not in here
      const slots = o.querySelector<HTMLElement>('[data-slots]');
      if (slots) slots.innerHTML = slotsHtml(sp);
      const behave = o.querySelector<HTMLElement>('.behave')!;
      behave.classList.toggle('on', isBehaviourChanged(sp));
      behave.querySelector<HTMLElement>('[data-behave-list]')!.innerHTML = behaveHtml(sp);
      const looks = o.querySelector<HTMLElement>('[data-looks]');
      if (looks) looks.innerHTML = looksInner(sp);
      // the note says when the variant keeps its own colour (the rule: aliens.ts `paintOf`)
      const vNow = variantOf(sp);
      const fnote = o.querySelector<HTMLElement>('[data-farbe-note]');
      if (fnote) {
        const name = FARBEN[farbeFor(SPECIES[sp].farbe)].name;
        fnote.textContent = vNow === 'elite' ? `Elite bleibt gold – die Farbe (${name}) gilt, sobald du eine andere Variante wählst.`
          : vNow === 'hypnose' ? `Hypnose bleibt lila – die Farbe (${name}) gilt, sobald du eine andere Variante wählst.`
            : vNow === 'gemischt' ? `Die Farbe (${name}) tragen Standard und Blutung; Elite bleibt gold, Hypnose lila.`
              : vNow === 'blutung' ? `Blutung trägt die Farbe (${name}), dazu Blut an den Zwickern.` : '';
        looks?.classList.toggle('fixed', vNow === 'elite' || vNow === 'hypnose');
      }
      const fly = o.querySelector<HTMLInputElement>('[data-flag="flies"]')!;
      fly.checked = flagOf(sp, 'flies');
      const fc = isFlagChanged(sp, 'flies');
      fly.closest('.flag')!.classList.toggle('on', fc);
      o.querySelector<HTMLElement>('[data-base-flag]')!.textContent = fc ? `Grundwert ${baseFlag(sp, 'flies') ? 'ja' : 'nein'}` : '';
    };
    sync();
    if (focus && SPECIES_IDS.includes(focus)) show(focus);

    const clearNote = () => { const n = o.querySelector('[data-note]'); if (n) n.textContent = ''; };
    o.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      // the sliders and lists answer for themselves (src/ui/gmregler.ts)
      if (t.closest('[data-rg], [data-al]')) return;
      if (ws.klick(t)) return;
      const r = t.closest<HTMLElement>('[data-reset]');
      if (r) { this.audio.play('tap'); resetAlien(r.dataset.reset as Species); clearNote(); sync(); return; }
      if (t.closest('[data-all]')) { this.audio.play('tap'); resetAll(); clearNote(); sync(); return; }
      const more = t.closest<HTMLElement>('[data-more]');
      if (more) { this.audio.play('tap', 0.8, 1.1); show(more.dataset.more as Species); return; }
      // opened on one species from a planet: its "Zurück" goes straight back to that planet (no stop at the overview)
      if (t.closest('[data-back]')) { if (fromPlanet && focus) { back(); return; } this.audio.play('tap', 0.8, 0.9); show(null); return; }
      if (t.closest('[data-x]') || t === o) back();
    });
    o.addEventListener('change', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (i.dataset.flag === 'flies' && view) { this.audio.play('tap', 0.7, i.checked ? 1.15 : 0.95); setFlag(view, 'flies', i.checked); sync(); }
    });
  }

  /** what a choice changes, in numbers (see `levelCard` above) */
  private card(o: Offer, sim: Sim) {
    return levelCard(o, sim, (p) => this.art.part[p]);
  }

  /** the treasure moment: three tall cards fall in side by side, burst open, one is taken */
  /** `kopf` (Phase 3): another heading – the mutation choice, the upgrade, a value level-up (src/game/ablauf.ts `wahlKopf`); missing = as ever */
  levelUp(offers: Offer[], level: number, sim: Sim, done: (o: Offer) => void, kopf?: { klein: string; titel: string; text: string; art?: string; neu?: () => void }) {
    const cards = offers.map((of, i) => levelCardHtml(this.card(of, sim), i, of.kind)).join('');
    const k = kopf ?? { klein: `Level ${level}`, titel: 'Level up!', text: 'Was soll dir wachsen?' };
    const cls = `levelup${kopf?.art ? ` wahl-${kopf.art}` : ''}`;
    const o = this.open(`<div class="sunburst"></div><div class="lvlhead"><small>${k.klein}</small><h1>${k.titel.split('').map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('')}</h1><p>${k.text}</p>${kopf?.neu ? '<button type="button" class="lvl-neu" data-neu-wurf>Nochmal würfeln</button>' : ''}</div><div class="picks n${offers.length}">${cards}</div>`, cls, false);
    const list = [...o.querySelectorAll<HTMLElement>('.pick')];
    this.root.classList.add('treasure');
    list.forEach((card, i) => {
      const colour = card.style.getPropertyValue('--c');
      setTimeout(() => {
        if (this.overlay !== o) return;
        this.audio.play('reveal', 0.8, 1 + i * 0.12);
        const [x, y] = centre(card);
        this.fx.flash(x, y, card.offsetWidth * 0.8, card.offsetHeight * 0.6, colour, 1.2, 0.6, 'overlay');
        this.fx.rim(card, colour, 46, 'overlay');
        this.fx.trace(card, colour, 0.55, 0.9, 0, 'overlay');
        this.fx.halo(card, colour, offers[i].kind === 'neu' ? 0.34 : 0.18, 'overlay', 0.2);
      }, 420 + i * 170);
    });
    let ready = false;
    setTimeout(() => { ready = true; }, 750);
    o.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest<HTMLElement>('[data-neu-wurf]')) {
        if (!ready || !kopf?.neu) return;
        ready = false; this.audio.play('tap', 0.8, 1.15); this.close(false); kopf.neu(); return;
      }
      const card = (ev.target as HTMLElement).closest<HTMLElement>('.pick');
      if (!card || !ready) return;
      ready = false;
      const i = Number(card.dataset.i);
      const colour = card.style.getPropertyValue('--c');
      this.audio.play('pick');
      card.classList.add('chosen');
      list.forEach((c) => c !== card && c.classList.add('gone'));
      const [x, y] = centre(card);
      this.fx.forget('overlay');
      this.fx.burst(x, y, colour, 90, 640);
      this.fx.flare(x, y, 190, colour, 0.7);
      this.fx.rim(card, '#fff1c8', 40);
      setTimeout(() => {
        const [cx, cy] = centre(card);
        this.fx.fly([cx, cy], () => [window.innerWidth / 2, window.innerHeight * 0.46], colour, 60, '', 0.65);
        this.close(false);
        this.root.classList.remove('treasure');
        done(offers[i]);
      }, 430);
    });
  }

  /** the name of what just grew, while it shows itself */
  encore(o: Offer | null) {
    this.root.classList.toggle('cinema', !!o);
    this.root.classList.remove('treasure');
    this.root.querySelector('.encore')?.remove();
    if (!o) return;
    const name = o.kind === 'wert' ? PERKS[o.perk].name : o.kind === 'attr' ? ATTR_UP[o.attr].name : PARTS[o.part].name;
    const colour = o.kind === 'wert' ? PERKS[o.perk].colour : o.kind === 'attr' ? ATTR_UP[o.attr].colour : PARTS[o.part].colour;
    const sub = o.kind === 'neu' ? 'gewachsen!' : o.kind === 'stufe' ? `Stufe ${o.to}!` : 'aktiviert!';
    const e = el(`<div class="encore" style="--c:${colour}"><b>${name}</b><span>${sub}</span></div>`);
    this.root.appendChild(e);
    requestAnimationFrame(() => {
      const [x, y] = centre(e);
      this.fx.flash(x, y, 190, 50, colour, 1, 0.8);
      this.fx.burst(x, y, colour, 30, 380);
    });
  }

  /** `dna`: the run's DNA bill (src/game/dna.ts, booked once by game.ts) – null = none (GM test run, checks): the loot shows the kills' DNA */
  results(sim: Sim, win: boolean, dna: DnaAbrechnung | null = null) {
    this.werteAuf(false); // Runde 2: the end shuts the values (no slow motion after the run)
    const entries = (Object.entries(sim.damage) as [Source, number][]).sort((a, c) => c[1] - a[1]);
    const top = entries[0]?.[1] ?? 1;
    const look = (s: Source) => s === 'sterne' || s === 'glut'
      ? { colour: ARTEFACTS[s].colour, icon: ICON[s]() }
      : { colour: PARTS[s].colour, icon: `<img src="${this.art.part[s]}" alt="">` };
    const rows = entries.map(([s, v], i) => {
      const { colour, icon } = look(s);
      return `<div class="rrow" style="--c:${colour};--i:${i};--k:${v / top}">${icon}<span>${SOURCE_NAMES[s]}</span><div><i></i></div><b data-n="${v}">0</b></div>`;
    }).join('');
    // Gespräch 7, Wunsch 2: the strongest single blow (source as in the rows, the hero's attack small beside it, a crit marked) and the run's
    // loot – everything this run gave (sim.beute), counting up like the rows; under the facts, before the rows, for a win and a defeat alike
    const th = sim.topHit, thLook = th ? look(th.source) : null;
    const topHtml = th && thLook
      ? `<div class="r-top" style="--c:${thLook.colour}"><small class="r-lbl">Stärkster Treffer</small>${thLook.icon}<span class="r-src">${SOURCE_NAMES[th.source]}${th.hero ? `<small>${HERO_SOURCE_NAMES[th.hero]}</small>` : ''}</span>${th.crit ? '<em class="r-krit">Krit!</em>' : ''}<b data-n="${th.dmg}">0</b></div>`
      : '<div class="r-top leer"><small class="r-lbl">Stärkster Treffer</small><span class="r-src">noch kein Treffer</span><b>–</b></div>';
    const loot = sim.beute;
    const lootHtml = `<h4>Beute des Laufs</h4><div class="r-beute" aria-label="Beute des Laufs">`
      + `<div style="--c:#7ee9ff" aria-label="DNA">${ICON.dna()}<b data-n="${dna ? dna.verdient : loot.dna}">0</b><span>DNA</span></div>`
      + `<div style="--c:#c98cff" aria-label="Erfahrung">${ICON.kraft()}<b data-n="${loot.xp}">0</b><span>EXP</span></div>`
      + `<div style="--c:${CRYSTAL_COLOUR}" aria-label="Kristalle">${CURRENCY_ICON.kristalle()}<b data-n="${loot.kristalle}">0</b><span>Kristalle</span></div></div>`;
    // Phase 3: the hero and the mutations it grew (with their stage) – for a win and a defeat alike
    const muts = [...sim.parts].filter(([p]) => p !== 'tackle');
    const mutHtml = muts.length
      ? muts.map(([p, l]) => {
        const g = p === 'tackle' ? null : gradFuer(p, l);
        return `<span class="r-mut" style="--c:${g ? g.farbe : PARTS[p].colour}" title="${g ? `Grad der Augmentierung: ${g.name}` : ''}"><img src="${this.art.part[p]}" alt="">${PARTS[p].name}${l > 1 ? ` <small>Stufe ${l}</small>` : ''}${g ? ` <small class="r-grad">${g.name}</small>` : ''}</span>`;
      }).join('')
      : '<span class="r-mut leer">noch keine</span>';
    const held = sim.hero;
    const titel = win ? (sim.station ? 'Station geschafft!' : sim.ablauf ? 'Geschafft!' : 'Gebiet erobert!') : 'Zerplatzt!';
    const ziel = win ? naechsterPlanet(sim) : undefined;
    const station = win && !ziel ? naechsteStation(sim) : undefined;
    const stationHinweis = (() => {
      const e = sim.stationErgebnis;
      if (!win || !sim.station || !e?.neu) return '';
      if (e.planetNeu) return 'Planet abgeschlossen';
      return e.naechsteStation ? `Station ${e.naechsteStation} freigeschaltet` : '';
    })();
    const stufeLine = sim.station
      ? `Planet ${sim.station.planetNr} · Station ${sim.station.nr}/7 · ${sim.station.name}${stationHinweis ? ` · ${stationHinweis}` : ''}`
      : `Planet ${sim.stufen.planet} · ${win ? '' : 'bis '}${stufeText(sim.stufe, sim.stufen.gesamt)}`;
    const escTxt = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
    const stern = dna?.planetenSterne;
    const sternHtml = stern ? (() => {
      const ziele = (stern.erreicht ?? []).map((z) => `${ZIEL_INFO[z as keyof typeof ZIEL_INFO]?.name ?? z} ✓`).join(' · ') || 'noch kein Ziel';
      const r = fortschrittsRechner();
      return `<div class="r-sterne" data-planetensterne><b>+${stern.neueSterne} ${stern.neueSterne === 1 ? 'Planetenstern' : 'Planetensterne'}</b><span>Erfüllte Ziele: ${escTxt(ziele)}</span><small>Nächste Galaxie: ${escTxt(r.naechsteGrenze)}</small></div>`;
    })() : '';
    const o = this.open(`<div class="sunburst"></div><div class="card glass wide result ${win ? 'win' : 'lose'}">
      <div class="r-inhalt"><h1>${titel}</h1>
      <p class="stufe-line">${stufeLine}</p>
      <img class="hero" src="${this.art.heroWith(sim.parts)}" alt="">
      <p class="r-held" style="--c:${held.look.skin}" data-held-name><b>${held.name}</b><span>${held.role}</span></p>
      <div class="facts"><div><b>${clock(sim.time)}</b><span>Zeit</span></div><div><b>${sim.kills}</b><span>Kills</span></div><div><b>${sim.level}</b><span>Level</span></div><div><b>${muts.length}</b><span>Mutationen</span></div></div>
      <div class="r-muts" data-muts aria-label="Mutationen">${mutHtml}</div>
      ${sim.secrets.length ? `<p class="secret-line" style="margin:2px 0 6px;text-align:center;font-weight:600;opacity:.9">${geheimnisZeile(sim.secrets)}${sim.secretCrystals ? ` · +${sim.secretCrystals} Kristalle` : ''}</p>` : ''}
      ${sim.messung ? berichtHtml(sim.messung.snapshot(sim), win) : ''}
      ${sternzieleHtml(sim, dna)}
      ${topHtml}${lootHtml}${sternHtml}${dna ? abrechnungHtml(dna) : ''}
      <h4>Schaden je Körperteil</h4>${rows}</div>
      <div class="r-aktionen">
      <button type="button" class="big" data-weiter ${ziel ? 'data-next-planet' : ''}><span>${ziel ? ICON.planet() : ICON.play()}<span data-ziel></span></span></button>
      <button type="button" class="soft" data-restart>${win ? 'Nochmal spielen' : 'Neuer Versuch'}</button>
      <button type="button" class="to-lobby" data-lobby><span>${ICON.planet()}</span>Zurück zur Lobby</button></div></div>`, 'sheet end', false);
    const card = o.querySelector<HTMLElement>('.card')!;
    this.root.classList.add('treasure');
    this.herald.clear();
    this.nums.clear();
    setTimeout(() => {
      this.fx.trace(card, win ? '#ffd76a' : '#ff6a8a', 1.1, 1.2, 0, 'overlay');
      const w = window.innerWidth;
      if (win) for (let i = 0; i < 6; i++) this.fx.burst(w * (0.15 + Math.random() * 0.7), window.innerHeight * (0.1 + Math.random() * 0.3), ['#ffd76a', '#ff7ac0', '#7affd0', '#8ac8ff'][i % 4], 44, 480, 'overlay', i * 0.22);
    }, 250);
    const nums = [...o.querySelectorAll<HTMLElement>('[data-n]')];
    const t0 = performance.now();
    const count = () => {
      const k = Math.min(1, (performance.now() - t0 - 500) / 900);
      for (const n of nums) n.textContent = String(Math.round(Number(n.dataset.n) * Math.max(0, k)));
      if (k < 1 && this.overlay === o) requestAnimationFrame(count);
    };
    count();
    const weiter = o.querySelector<HTMLElement>('[data-weiter]')!;
    weiter.querySelector('[data-ziel]')!.textContent = ziel ? `Weiter zu ${stationPlanetName(ziel)}`
      : station ? `Weiter zu Station ${station.nr}` : 'Weiter';
    weiter.addEventListener('click', () => {
      if (this.overlay !== o || o.inert) return;
      this.audio.play('tap');
      this.close(false);
      if (station) {
        // Das nächste Level direkt im Planeten starten – ohne Umweg über die Lobby.
        setzeStart({ modus: 'einzelmission', planet: station.planet, station: station.nr });
        this.h.start();
        return;
      }
      this.h.lobby(ziel);
    });
    berichtBinden(card);
    o.querySelector('[data-restart]')!.addEventListener('click', () => {
      this.audio.play('tap');
      this.askAction(o, 'restart', 'Nochmal spielen?', 'Dein Lauf startet von vorne.', 'Ja, nochmal spielen', () => this.h.restart());
    });
    o.querySelector('[data-lobby]')!.addEventListener('click', () => { this.audio.play('tap'); this.askLobby(o); });
  }

  /** „Held wechseln“ in der Pause: die Heldenwahl der Lobby (src/ui/heldenwahl.ts) als eigenes Blatt. „Los“ merkt
   * sich den Helden und beginnt den Lauf neu (`restart`: derselbe Planet, der neue Held); „Zurück“ bringt `back` (das Blatt davor) wieder. */
  heldWechseln(back: () => void) {
    const o = this.open('', 'held-wechsel', true);
    let weg = false;
    const wahl = openHeldenwahl(o, {
      audio: this.audio, fx: this.fx,
      go: (x, y, id) => {
        if (weg) return;
        weg = true;
        this.fx.burst(x, y, HEROES[id as HeroId].look.skin, 60, 520);
        this.close();
        this.h.restart();
      },
      closed: () => { if (weg) return; weg = true; this.close(); back(); },
    });
    this.unmount = () => wahl.stop();
  }

  private sim: Sim | null = null;
  bind(sim: Sim) {
    this.sim = sim;
    this.cache.clear();
    this.damageRows.clear();
    this.refs.rows.innerHTML = '';
    this.buildKey = '';
    this.portraitKey = '';
    this.lastHp = 1;
    this.spReady = null;
    this.zielListe(false);
    this.werteAuf(false); // Runde 2: every run starts with the values shut (no slow motion)
    this.keepLabels(new Set());
    this.encore(null);
    this.stage(false);
    this.herald.clear();
    this.nums.clear();
    this.portraitZeigen(sim);
  }

  /** effects keep running while an overlay stands */
  step(dt: number) {
    const c = this.root.classList;
    this.herald.step(dt, !!this.overlay || c.contains('treasure') || c.contains('cinema') || c.contains('away'));
    this.fx.step(dt);
  }
}
