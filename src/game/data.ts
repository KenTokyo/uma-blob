/** Species, mutations, artefacts and numbers as data. */
import { weit } from './layout.ts';
import { NEUE_ARTEFAKTE, NEUE_ARTEN, NEUE_MUTATIONEN_LISTE, type ErwArt, type ErwPassiv } from './erweiterungDaten.ts';
import { OVERNIGHT_SET_PARTS } from './overnightInhalte.ts';

export type BasisSpecies = 'zwick' | 'falter' | 'panzer' | 'spucker' | 'heiler' | 'nippel' | 'schimmerfalter' | 'schimmerlaeufer' | 'schimmerkriecher';
/** Gespräch 2: die 70 neuen UMA-Arten der zehn neuen Planeten (5 normal, 1 Elite, 1 Boss je Planet; src/game/erweiterungDaten.ts) */
export type ErweiterungSpecies = keyof typeof NEUE_ARTEN;
export type Species = BasisSpecies | ErweiterungSpecies;
export type PartId =
  | 'tackle' | 'schere' | 'fluegel' | 'panzer' | 'sporen' | 'fuehler'
  // Auftrag 004: more mutations so every slot has several ways (see MUTATION_SLOTS and PARTS[..].slot)
  | 'stirnauge' | 'dornenpanzer' | 'spiegelhaut' | 'rammfaust' | 'stachelruecken' | 'klettfuesse' | 'sprungfuesse' | 'platzkapsel' | 'schimmerfluegel' | 'schimmerbeine' | 'schimmerfuehler'
  /** Gespräch 2: 50 neue Mutationen der zehn neuen Planeten (src/game/erweiterungDaten.ts) */
  | ErweiterungMutationId
  /** Overnight 01 (Teil 03): die 30 Set-Mutationen der 15 Planeten */
  | OvernightSetPartId;
export type OvernightSetPartId = (typeof OVERNIGHT_SET_PARTS)[number]['id'];
export type ErweiterungMutationId = (typeof NEUE_MUTATIONEN_LISTE)[number]['id'];
/** the six places of a player mutation (same names as the alien workshop's slots, src/game/aliens.ts `SLOT_IDS`); `tackle` is outside */
export const MUTATION_SLOTS = ['kopf', 'koerper', 'hand', 'ruecken', 'fuesse', 'spezial'] as const;
export type MutationSlot = (typeof MUTATION_SLOTS)[number];
export const MUTATION_SLOT_NAMES: Record<MutationSlot, string> = { kopf: 'Kopf', koerper: 'Körper', hand: 'Hand', ruecken: 'Rücken', fuesse: 'Füße', spezial: 'Spezial' };
export type PerkId = 'leben' | 'kraft' | 'krit' | 'tempo';
export type Source = PartId | 'sterne' | 'glut';
/** Gespräch 10: the hero's own hits (PIP's Bio Shot, UMA's Body Slam, PIP's Organic Barrage). In the damage table (`Sim.damage`, HUD, GM
 * analysis) they count as 'tackle' – the hero's attack; `Sim.heroDamage` and the `hero` field of the 'hit' event keep them apart */
export type HeroSource = 'bioshot' | 'slam' | 'barrage';
export type HitSource = Source | HeroSource;
export const HERO_SOURCE_NAMES: Record<HeroSource, string> = { bioshot: 'Bio Shot', slam: 'Body Slam', barrage: 'Organic Barrage' };
export const isHeroSource = (s: HitSource): s is HeroSource => s === 'bioshot' || s === 'slam' || s === 'barrage';
/** the column of the damage table a hit counts in */
export const tableSource = (s: HitSource): Source => (isHeroSource(s) ? 'tackle' : s);
export type Command = 'nah' | 'fern' | 'heiler' | 'schwach';

export interface SpeciesDef {
  name: string; hp: number; dmg: number; speed: number; r: number; xp: number; cd: number; range: number;
  gives: PartId; colour: string; ranged?: boolean; healer?: boolean; flies?: boolean;
  /** ids of the workshop changes in the six slots (src/game/aliens.ts, `MODS`). In the factory table only a creature whose own traits
   * are workshop changes has them (the Nippelzwicker: its factory slots); the live table holds what counts now (factory slots + saved changes). */
  mods?: readonly string[];
  /** the workshop's variant choice ('hypnose' | 'blutung' | 'elite' | 'gemischt'; missing = standard) and colour choice ('pilz' … ; missing =
   * by area) – only in the live table, only for species that have them (src/game/aliens.ts, `VARIANT_SPECIES` / `FARBE_SPECIES`) */
  variant?: string;
  farbe?: string;
  /** Gespräch 2: welche Grundform das Modell baut (fehlt = die Art selbst); die neuen Arten leihen sich Körper, Farbe kommt über `tint` */
  rig?: BasisSpecies;
  /** Farbfaktor auf das Modell (1,1,1 = wie gemalt) für die neuen Arten */
  tint?: readonly [number, number, number];
}

const RIG_FARBE: Record<string, string> = { zwick: '#c8902c', falter: '#ff6fc4', panzer: '#4fd6b0', spucker: '#b6e83c', heiler: '#6fe6ff' };
const hexRgb = (h: string): [number, number, number] => { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
/** the factory values; never changed. `SPECIES` below starts as a copy and is the live table the game reads. */
export const BASE_SPECIES: Readonly<Record<Species, Readonly<SpeciesDef>>> = {
  zwick: { name: 'Kebo', hp: 30, dmg: 5, speed: 2.1, r: 0.55, xp: 10, cd: 1.5, range: 0.45, gives: 'schere', colour: '#c8902c' },
  falter: { name: 'Fwuop', hp: 22, dmg: 4, speed: 3.0, r: 0.5, xp: 10, cd: 1.7, range: 0.55, gives: 'fluegel', colour: '#ff6fc4', flies: true },
  panzer: { name: 'Peckmo', hp: 68, dmg: 8, speed: 1.25, r: 0.78, xp: 16, cd: 2.2, range: 0.4, gives: 'panzer', colour: '#4fd6b0' },
  spucker: { name: 'Trisdy', hp: 24, dmg: 5, speed: 1.7, r: 0.52, xp: 12, cd: 2.4, range: 5.2, gives: 'sporen', colour: '#b6e83c', ranged: true },
  heiler: { name: 'Gweep', hp: 30, dmg: 2, speed: 1.6, r: 0.5, xp: 13, cd: 3.0, range: 4.6, gives: 'fuehler', colour: '#6fe6ff', healer: true, ranged: true },
  // Lowkey's own creature (docs/aufgaben/kreaturen/nippelzwicker.jpg): slow on its tiny feet, long arms, sees far, hypnotic stare.
  // Its traits are its factory slots (head, body, hand, feet, special; back stays free): the workshop can take them off or swap them.
  nippel: {
    name: 'Gribber', hp: 32, dmg: 5, speed: 1.55, r: 0.6, xp: 15, cd: 2.2, range: 1.5, gives: 'schere', colour: '#e0573a',
    mods: ['hypnoaugen', 'nippelbauch', 'zwickhand', 'minifuesse', 'hypnoblick'],
  },
  schimmerfalter: { name: 'Schimmerfalter', hp: 26, dmg: 4, speed: 2.8, r: 0.5, xp: 12, cd: 1.7, range: 0.55, gives: 'schimmerfluegel', colour: '#ffb4f0', flies: true },
  schimmerlaeufer: { name: 'Schimmerläufer', hp: 34, dmg: 5, speed: 2.4, r: 0.56, xp: 13, cd: 1.5, range: 0.5, gives: 'schimmerbeine', colour: '#9fffe0' },
  schimmerkriecher: { name: 'Schimmerkriecher', hp: 28, dmg: 5, speed: 1.8, r: 0.54, xp: 13, cd: 2.1, range: 4.8, gives: 'schimmerfuehler', colour: '#d8ff8a', ranged: true },
  // Gespräch 2: die 70 neuen UMA-Arten (Grundform + Farbfaktor, damit sie sich sichtbar von den alten Arten unterscheiden)
  ...Object.fromEntries(Object.entries(NEUE_ARTEN).map(([id, a]) => {
    const target = hexRgb(a.colour), src = hexRgb(RIG_FARBE[a.rig]);
    const tint = [0, 1, 2].map((i) => Math.min(2.2, Math.max(0.45, target[i] / Math.max(0.08, src[i])))) as [number, number, number];
    const def: SpeciesDef = { name: a.name, hp: a.hp, dmg: a.dmg, speed: a.speed, r: a.r, xp: a.xp, cd: a.cd, range: a.range,
      gives: a.gives as PartId, colour: a.colour, rig: a.rig, tint, ...(a.ranged ? { ranged: true } : {}), ...(a.healer ? { healer: true } : {}),
      ...(a.flies ? { flies: true } : {}), ...(a.mods.length ? { mods: a.mods } : {}) };
    return [id, def];
  })) as Record<ErweiterungSpecies, SpeciesDef>,
};

/** Live table: sim.ts reads it when it spawns an enemy. src/game/aliens.ts (the workshop) mixes saved overrides in here;
 * without it (e.g. tools/sim-check.mts) it simply equals BASE_SPECIES. */
export const SPECIES = Object.fromEntries(Object.entries(BASE_SPECIES).map(([k, v]) => [k, { ...v }])) as Record<Species, SpeciesDef>;

/** the element of a body part: for now only shown (the level-up cards), no effect in the fight. `sign`: a small drawing on a 24×24 box. */
export type ElementId = 'wucht' | 'stahl' | 'wind' | 'stein' | 'gift' | 'blitz' | 'licht' | 'dornen' | 'spiegel';
export interface ElementDef { name: string; colour: string; sign: string }
export const ELEMENTS: Record<ElementId, ElementDef> = {
  wucht: { name: 'Wucht', colour: '#ff8a4c', sign: '<circle cx="12" cy="12" r="5.5"/><path d="M2.5 12h3.5M18 12h3.5M12 2.5V6M12 18v3.5" fill="none" stroke-width="2.6" stroke-linecap="round"/>' },
  stahl: { name: 'Stahl', colour: '#c9d6e8', sign: '<path d="M12 2.5l6 9.5-6 9.5-6-9.5Z"/>' },
  wind: { name: 'Wind', colour: '#9ff0ff', sign: '<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3" fill="none" stroke-width="2.6" stroke-linecap="round"/>' },
  stein: { name: 'Stein', colour: '#c4a57e', sign: '<path d="M4 17l3-9 6-4 7 6-2 8-8 2Z"/>' },
  gift: { name: 'Gift', colour: '#a6f040', sign: '<path d="M12 3c3.2 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.8-6.5 6-11Z"/>' },
  blitz: { name: 'Blitz', colour: '#ffe45a', sign: '<path d="M14 2L5 13.5h6L9.5 22 19 10h-6Z"/>' },
  licht: { name: 'Licht', colour: '#ffec8a', sign: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v3.5M12 18v3.5M2.5 12H6M18 12h3.5M5.2 5.2l2.5 2.5M16.3 16.3l2.5 2.5M18.8 5.2l-2.5 2.5M7.7 16.3l-2.5 2.5" fill="none" stroke-width="2.3" stroke-linecap="round"/>' },
  dornen: { name: 'Dornen', colour: '#ff7a9c', sign: '<path d="M12 2.5l3 6.5 6.5 3-6.5 3-3 6.5-3-6.5L2.5 12 9 9Z"/>' },
  spiegel: { name: 'Spiegel', colour: '#b8ecff', sign: '<path d="M12 2.5l7.5 4.5v10L12 21.5 4.5 17V7Z"/><path d="M8 10.5l4-2.5" fill="none" stroke="#ffffff" stroke-width="2"/>' },
};
/** what the value perks (Verstärkungen) show in place of an element */
export const PERK_ELEMENT: ElementDef = { name: 'Grundwert', colour: '#e8d8ff', sign: '<circle cx="12" cy="12" r="7.5" fill="none" stroke-width="2.6"/><circle cx="12" cy="12" r="3"/>' };

export interface PartDef {
  /** `power`: the share of the blob's damage per blow; 0 = a part without damage that only has its `ability` (the level-up card then shows
   * "—" for damage and the ability line; sim.ts still works: strikeDamage gives at least 1) */
  name: string; /** the place it sits in (missing only for `tackle`, the hero's primary attack outside the slots) */ slot?: MutationSlot;
  cd: number; range: number; power: number; colour: string; from?: Species;
  intro: string; up: [string, string];
  element: ElementId;
  /** further values as chips on the level-up card: what the four value lines (damage, tempo, reach, crit) do not show */
  extras?: string[];
  /** what a part without damage (`power: 0`) does instead: "Fähigkeit: …" on the card */
  ability?: string;
  /** Auftrag 004: the changing number of a passive / utility part per level (1–3) as a chip: what Stufe 2/3 really brings */
  wert?: (lv: number) => string;
  /** Auftrag 004: a named combo with another part, in everyday words, shown on the card (and in the archive) */
  synergie?: string;
  /** Gespräch 2: die neuen Mutationen leihen sich das Verhalten einer Grundmutation (`art`) oder sind passiv (`passiv`) */
  art?: ErwArt;
  passiv?: ErwPassiv;
  synergieMit?: PartId;
  synergieBonus?: number;
}

/** Auftrag 004: the numbers behind the new mutations (single source: sim.ts, heldenkampf.ts and the card's `wert` read them).
 * Array index = level − 1 (levels 1 … 3). Dornenpanzer: fixed damage per received attack to everyone within `radius` m, no crit, no STR.
 * Spiegelhaut: share of the received ranged damage thrown back at the living shooter. Flügel: speed bonus and share of direct attacks dodged. */
const MW = {
  fluegel: { tempo: [0.2, 0.3, 0.4], ausweichen: [0, 0.12, 0.22] },
  stirnauge: { krit: [0.2, 0.3, 0.4], kritMul: [2.3, 2.5, 2.7] },
  dornenpanzer: { schaden: [8, 13, 20], radius: 3 },
  spiegelhaut: { anteil: [0.2, 0.35, 0.5] },
  klettfuesse: { langsam: [0.35, 0.45, 0.55], dauer: [3, 3.5, 4], schutz: [0.12, 0.18, 0.25] },
  sprungfuesse: { fluegelBonus: 0.25 },
  rammfaust: { radius: [1.2, 1.5, 1.8], anteil: 0.6, knock: [7, 8, 9] },
  stachelruecken: { anzahl: [3, 4, 5], tempo: 12 },
  platzkapsel: { radius: [1.7, 2, 2.3], knock: [5, 6, 7] },
  schimmerfluegel: { tempo: [0.2, 0.25, 0.3] },
  schimmerbeine: { schaden: [2, 3, 4], radius: 1.6 },
  schimmerfuehler: { bonus: [0.2, 0.3, 0.4] },
} as const;
export { MW as MUTATION_WERTE };
const lvI = (lv: number) => Math.min(2, Math.max(0, Math.round(lv) - 1));
const pcW = (k: number) => `${Math.round(k * 100)} %`;
const decW = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });

const PARTS_BASIS: Record<string, PartDef> = {
  tackle: { name: 'Tackle', cd: 1.35, range: 1.15, power: 1.6, colour: '#ff9a62', element: 'wucht', extras: ['Rückstoß'], intro: 'Wirft den ganzen Körper nach vorn.', up: ['+45 % Wucht, größerer Rückstoß', '+45 % Wucht, Aufprallwelle'] },
  schere: { name: 'Schere', slot: 'hand', cd: 0.95, range: 0.95, power: 1.25, colour: '#ffb21e', from: 'zwick', element: 'stahl', extras: ['+10 % Krit für alle Teile'], intro: 'Zwei Scheren schnappen zu. +10 % Krit.', up: ['+45 % Schaden, größere Scheren', '+45 % Schaden, Doppelschnitt'],
    synergie: 'Mit Stirnauge (Kopf): Schnitte treffen fast doppelt so oft kritisch.' },
  fluegel: { name: 'Flügel', slot: 'ruecken', cd: 0, range: 0, power: 0, colour: '#ff62c0', from: 'falter', element: 'wind', extras: ['schwebt'],
    intro: 'Du schwebst über Hindernisse und Wasser. +20 % Tempo.', up: ['+30 % Tempo, weicht 12 % der Angriffe aus', '+40 % Tempo, weicht 22 % der Angriffe aus'],
    ability: 'Du schwebst über Hindernisse und Wasser.', wert: (lv) => { const i = lvI(lv); return `+${pcW(MW.fluegel.tempo[i])} Tempo${i ? `, ${pcW(MW.fluegel.ausweichen[i])} Ausweichen` : ''}`; },
    synergie: 'Mit Sprungfüßen (Füße): Sprünge treffen 25 % härter.' },
  panzer: { name: 'Panzer', slot: 'koerper', cd: 3.8, range: 1.9, power: 1.7, colour: '#38d6b4', from: 'panzer', element: 'stein', extras: ['Beben rundum'], intro: '+4 Verteidigung, Beben um dich herum.', up: ['+45 % Beben, größerer Ring', '+45 % Beben, Stachelschlag'],
    synergie: 'Mit Spiegelhaut (Rücken): zähe Haut und Schüsse prallen zurück.' },
  sporen: { name: 'Sporendrüse', slot: 'spezial', cd: 1.55, range: 6.4, power: 1.15, colour: '#b8f03a', from: 'spucker', element: 'gift', extras: ['Fernschuss'], intro: 'Spuckt glühende Sporen aus der Ferne.', up: ['+45 % Schaden, Sporen platzen', '+45 % Schaden, teilt sich in drei'] },
  fuehler: { name: 'Leuchtfühler', slot: 'kopf', cd: 2.6, range: 4.8, power: 0.95, colour: '#52e5ff', from: 'heiler', element: 'blitz', extras: ['springt 3 / 4 / 6×', 'heilt 1,5 % je Treffer'], intro: 'Blitz springt über 3 Gegner und heilt dich.', up: ['+45 % Blitz, 4 Sprünge', '+45 % Blitz, 6 Sprünge'] },
  // ---- Auftrag 004: one alternative (or two) per slot, own element, own ability, own numbers on levels 2 and 3
  stirnauge: { name: 'Stirnauge', slot: 'kopf', cd: 0, range: 0, power: 0, colour: '#f2dc62', from: 'heiler', element: 'licht',
    intro: 'Ein drittes Auge zielt auf Schwachstellen: +20 % Krit, Krit macht ×2,3 Schaden.', up: ['+30 % Krit, Krit macht ×2,5 Schaden', '+40 % Krit, Krit macht ×2,7 Schaden'],
    ability: 'Zielt auf Schwachstellen: mehr Krit-Chance und stärkere Krit-Treffer.', wert: (lv) => { const i = lvI(lv); return `+${pcW(MW.stirnauge.krit[i])} Krit · ×${decW(MW.stirnauge.kritMul[i])}`; },
    synergie: 'Mit Schere (Hand): mehr Krit-Chance für alle Schnitte und stärkere Krit-Treffer.' },
  dornenpanzer: { name: 'Dornenpanzer', slot: 'koerper', cd: 0, range: 0, power: 0, colour: '#e04878', from: 'panzer', element: 'dornen',
    intro: 'Jeder Angriff auf dich verletzt alle Gegner im Umkreis von 3 m: 8 fester Schaden, egal wie stark du bist.', up: ['13 fester Schaden im Umkreis von 3 m, unabhängig von Stärke und Krit', '20 fester Schaden im Umkreis von 3 m, unabhängig von Stärke und Krit'],
    ability: 'Stachelhaut: Nach jedem erlittenen Angriff nehmen alle Gegner im Umkreis von 3 m festen Schaden (kein Krit).', wert: (lv) => { const i = lvI(lv); return `${MW.dornenpanzer.schaden[i]} Schaden · ${MW.dornenpanzer.radius} m`; },
    synergie: 'Mit Spiegelhaut (Rücken): Rückschlag-Build – Dornen treffen rundum, die Haut wirft Schüsse zurück.' },
  spiegelhaut: { name: 'Spiegelhaut', slot: 'ruecken', cd: 0, range: 0, power: 0, colour: '#a8dcff', from: 'panzer', element: 'spiegel',
    intro: 'Spiegelnde Haut: Wirft 20 % des erlittenen Fernkampfschadens auf den Schützen zurück.', up: ['Wirft 35 % des erlittenen Fernkampfschadens auf den Schützen zurück', 'Wirft 50 % des erlittenen Fernkampfschadens auf den Schützen zurück'],
    ability: 'Reflektiert einen Teil des Fernkampfschadens auf den lebenden Schützen – nicht bei Nahkampf, Gift, Fläche oder Boden.', wert: (lv) => `${pcW(MW.spiegelhaut.anteil[lvI(lv)])} zurück`,
    synergie: 'Mit Dornenpanzer (Körper): Rückschlag-Build – Schüsse prallen zurück, Dornen treffen alle in der Nähe.' },
  rammfaust: { name: 'Rammfaust', slot: 'hand', cd: 1.5, range: 1.5, power: 1.7, colour: '#ff7a3c', from: 'zwick', element: 'wucht', extras: ['trifft rund ums Ziel', 'Rückstoß'],
    intro: 'Schwere Faust: trifft das Ziel und alle Gegner rund um es, mit kräftigem Rückstoß.', up: ['+45 % Schaden, größerer Ring', '+45 % Schaden, stärkerer Rückstoß'] },
  stachelruecken: { name: 'Stachelrücken', slot: 'ruecken', cd: 2.5, range: 6.6, power: 0.8, colour: '#c07aff', from: 'spucker', element: 'dornen', extras: ['3 / 4 / 5 Stacheln', 'mehrere Ziele'],
    intro: 'Verschießt Stacheln auf Gegner in der Nähe – auf mehrere Ziele verteilt.', up: ['+45 % Schaden, 4 Stacheln', '+45 % Schaden, 5 Stacheln'] },
  klettfuesse: { name: 'Klettfüße', slot: 'fuesse', cd: 0, range: 0, power: 0, colour: '#7de06a', from: 'spucker', element: 'gift',
    intro: 'Klebrige Sohlen: Nahkampftreffer machen dir 12 % weniger Schaden; wer dich so trifft, klebt 3 s und ist 35 % langsamer.', up: ['Nahkampftreffer machen 18 % weniger Schaden, kleben 3,5 s und sind 45 % langsamer', 'Nahkampftreffer machen 25 % weniger Schaden, kleben 4 s und sind 55 % langsamer'],
    ability: 'Macht Angreifer im Nahkampf klebrig und langsam und mildert ihre Nahkampftreffer.', wert: (lv) => { const i = lvI(lv); return `${pcW(MW.klettfuesse.schutz[i])} Schutz · ${pcW(MW.klettfuesse.langsam[i])} langsamer`; },
    synergie: 'Mit Dornenpanzer (Körper): Nahangreifer kleben fest und kassieren bei jedem Treffer Dornenschaden.' },
  sprungfuesse: { name: 'Sprungfüße', slot: 'fuesse', cd: 2.4, range: 5, power: 2, colour: '#ffc23a', from: 'nippel', element: 'wucht', extras: ['springt durch Gegner', 'Rückstoß'],
    intro: 'Springt im Bogen durch Gegner und landet mit Wucht. Mit Flügeln 25 % härter.', up: ['+45 % Schaden, härterer Aufprall', '+45 % Schaden, zweiter Sprung'],
    synergie: 'Mit Flügeln (Rücken): Sprünge treffen 25 % härter.' },
  platzkapsel: { name: 'Platzkapsel', slot: 'spezial', cd: 2.2, range: 6, power: 1.35, colour: '#ff5a4a', from: 'spucker', element: 'wucht', extras: ['trifft im Umkreis', 'Rückstoß'],
    intro: 'Wirft eine Kapsel aufs Ziel: Beim Aufprall fliegt die ganze Gruppe im Umkreis mit.', up: ['+45 % Schaden, größerer Knall', '+45 % Schaden, stärkerer Rückstoß'] },
  schimmerfluegel: { name: 'Schimmerflügel', slot: 'ruecken', cd: 0, range: 0, power: 0, colour: '#ff9ce8', from: 'schimmerfalter', element: 'wind',
    intro: 'Schillernde Flügel: Du schwebst und bist 20 % schneller.', up: ['Schillernde Flügel: 25 % schneller und du schwebst', 'Schillernde Flügel: 30 % schneller und du schwebst'],
    ability: 'Du schwebst über Hindernisse und Wasser und bist +20 % schnell.', wert: (lv) => `+${pcW(MW.schimmerfluegel.tempo[lvI(lv)])} Tempo · schwebt` },
  schimmerbeine: { name: 'Schimmerbeine', slot: 'fuesse', cd: 0, range: 0, power: 0, colour: '#7dffe0', from: 'schimmerlaeufer', element: 'gift',
    intro: 'Schimmernde Beine: Beim Laufen bleibt eine Giftspur zurück, die Gegner in der Nähe schädigt.', up: ['Giftspur: 3 Schaden · Radius 1,6 m', 'Giftspur: 4 Schaden · Radius 1,6 m'],
    ability: 'Hinterlässt beim Laufen eine Giftspur, die Gegner in der Nähe schädigt.', wert: (lv) => `${MW.schimmerbeine.schaden[lvI(lv)]} Giftspur · ${MW.schimmerbeine.radius} m` },
  schimmerfuehler: { name: 'Schimmerfühler', slot: 'kopf', cd: 0, range: 0, power: 0, colour: '#d8ff6a', from: 'schimmerkriecher', element: 'gift',
    intro: 'Schimmernde Fühler: Gift macht mehr Schaden, je weniger Leben das Ziel hat.', up: ['+30 % Giftschaden bei wenig Ziel-Leben', '+40 % Giftschaden bei wenig Ziel-Leben'],
    ability: 'Gift macht mehr Schaden, je weniger Leben das Ziel hat.', wert: (lv) => `+${pcW(MW.schimmerfuehler.bonus[lvI(lv)])} Giftschaden` },
};

export const PARTS = PARTS_BASIS as Record<PartId, PartDef>;
// Gespräch 2: die 50 neuen Mutationen (jede neue Art gibt eine) – Verhalten geliehen oder passiv, `from` = die Art, die sie gibt
const _neueTeile = Object.fromEntries(NEUE_MUTATIONEN_LISTE.map((p) => {
  const from = (Object.keys(NEUE_ARTEN) as ErweiterungSpecies[]).find((sp) => NEUE_ARTEN[sp].gives === p.id && !sp.endsWith('e') && !sp.endsWith('b'));
  const def: PartDef = { name: p.name, slot: p.slot, cd: p.cd, range: p.range, power: p.power, colour: p.colour, element: p.element as ElementId,
    intro: p.intro, up: p.up, ...(p.ability ? { ability: p.ability } : {}), wert: p.wert, art: p.art, ...(p.passiv ? { passiv: p.passiv } : {}),
    ...(p.synergieMit ? { synergieMit: p.synergieMit as PartId, synergieBonus: p.synergieBonus ?? 0.25, synergie: p.synergieText ?? '' } : {}),
    ...(from ? { from } : {}) };
  return [p.id, def];
})) as Record<ErweiterungMutationId, PartDef>;
Object.assign(PARTS, _neueTeile);
// Overnight 01 (Teil 03): die 30 Set-Mutationen als echte Teile – gleiche Technik (geliehenes Verhalten oder passive Werte)
const _overnightTeile = Object.fromEntries(OVERNIGHT_SET_PARTS.map((p) => {
  const def: PartDef = { name: p.name, slot: p.slot, cd: p.cd, range: p.range, power: p.power, colour: p.colour, element: p.element as ElementId,
    intro: p.intro, up: p.up, ...(p.ability ? { ability: p.ability } : {}), wert: p.wert, art: p.art, ...(p.passiv ? { passiv: p.passiv } : {}),
    ...(p.synergieMit ? { synergieMit: p.synergieMit as PartId, synergieBonus: p.synergieBonus ?? 0.25, synergie: p.synergieText ?? '' } : {}) };
  return [p.id, def];
})) as Record<OvernightSetPartId, PartDef>;
Object.assign(PARTS, _overnightTeile);

export const PERKS: Record<PerkId, { name: string; text: string; colour: string }> = {
  leben: { name: 'Dicke Haut', text: '+35 Leben, sofort geheilt', colour: '#46e07a' },
  kraft: { name: 'Urkraft', text: '+2 Stärke und Beweglichkeit', colour: '#ffb02e' },
  krit: { name: 'Scharfe Sinne', text: '+10 % Krit. Chance', colour: '#ff5f8f' },
  tempo: { name: 'Zuckmuskel', text: '+15 % Angriffstempo', colour: '#7aa8ff' },
};

export interface ArtefactDef { name: string; text: string; colour: string }
const _artBasis: Record<string, ArtefactDef> = {
  sterne: { name: 'Sternenkranz', text: 'Drei Splitter kreisen und schneiden.', colour: '#ffe27a' },
  glut: { name: 'Glutkern', text: 'Besiegte Gegner explodieren.', colour: '#ff7a2a' },
  zeit: { name: 'Zeitperle', text: 'Alles l\u00e4dt 25 % schneller.', colour: '#8fd8ff' },
};
export type ArtefactId = 'sterne' | 'glut' | 'zeit' | keyof typeof NEUE_ARTEFAKTE;
/** Gespräch 2: die 20 neuen Artefakte (2 je neuem Planeten) stehen mit in der Tabelle */
export const ARTEFACTS: Readonly<Record<ArtefactId, ArtefactDef>> = {
  ..._artBasis,
  ...Object.fromEntries(Object.entries(NEUE_ARTEFAKTE).map(([id, a]) => [id, { name: a.name, text: a.text, colour: a.colour }])),
} as Record<ArtefactId, ArtefactDef>;

export const COMMANDS: Record<Command, string> = {
  nah: 'Nächster Gegner',
  fern: 'Fernkämpfer zuerst',
  heiler: 'Heiler zuerst',
  schwach: 'Wenigste Rest-LP',
};
/** Gespräch 10: die fünfte Priorität – ein angetippter Gegner (`Sim.setFocus`) geht jedem Befehl vor, bis er besiegt ist oder ein Befehl kommt */
export const FOCUS_TEXT = 'Angetipptes Ziel';

const SOURCE_NAMES_BASIS: Record<string, string> = {
  tackle: 'Tackle', schere: 'Schere', fluegel: 'Flügel', panzer: 'Panzer', sporen: 'Sporen', fuehler: 'Fühler', sterne: 'Sterne', glut: 'Glut',
  stirnauge: 'Stirnauge', dornenpanzer: 'Dornenpanzer', spiegelhaut: 'Spiegelhaut', rammfaust: 'Rammfaust', stachelruecken: 'Stachelrücken',
  klettfuesse: 'Klettfüße', sprungfuesse: 'Sprungfüße', platzkapsel: 'Platzkapsel',
  schimmerfluegel: 'Schimmerflügel', schimmerbeine: 'Schimmerbeine', schimmerfuehler: 'Schimmerfühler',
};
for (const id of Object.keys(PARTS)) if (!SOURCE_NAMES_BASIS[id]) SOURCE_NAMES_BASIS[id] = PARTS[id as PartId].name;
export const SOURCE_NAMES: Record<Source, string> = SOURCE_NAMES_BASIS as Record<Source, string>;

/** Erfahrungskurve (Gespräch 14): Basis, lineare und quadratische Steigerung; der Game-Master kann sie ändern
 * (`src/game/erfahrung.ts`, gespeichert unter `ab.erfahrung.v1`). Die Werte hier sind der Werksstand und die Vorgabe für Prüfungen. */
export const XP_BASIS = { basis: 80, linear: 30, quadratisch: 5 } as const;
export const MAX_LEVEL = 30;
/** XP, die man von Level 1 auf das nächste braucht (Index 0 = Level 1 → 2); Werksstand der dynamischen Kurve */
export const XP_STEPS = Array.from({ length: MAX_LEVEL }, (_, i) => XP_BASIS.basis + XP_BASIS.linear * i + XP_BASIS.quadratisch * i * i);

export const HEAL_CD = 30;
export const HEAL_AMOUNT = 50;
export const SPLIT_CD = 26;
export const SPLIT_TIME = 12;

/** the level's enemies: groups with a centre; species in order. Gespräch 7: the centres move out with the 30 % wider field (layout.ts `WEITE`) */
export const GROUPS: { x: number; z: number; list: Species[] }[] = ([
  { x: 0.6, z: -0.6, list: ['zwick', 'falter'] },
  { x: -3.6, z: 7.6, list: ['zwick'] },
  { x: 3.4, z: -3.4, list: ['spucker', 'zwick'] },
  // the Nippelzwicker: never in the first groups (the blob first meets the beetles), and only where its far sight does not pull a strong
  // group into the start (landing at 0 / 4.5; Hypnoaugen see 8.5)
  { x: -9.6, z: 3.6, list: ['falter', 'nippel'] },
  { x: -1.2, z: -10.6, list: ['panzer', 'heiler', 'zwick'] },
  { x: 9.8, z: 8.8, list: ['spucker', 'nippel', 'falter'] },
  { x: -9.8, z: -9.2, list: ['falter', 'heiler', 'nippel'] },
  { x: 2.2, z: 15.4, list: ['zwick', 'panzer', 'spucker'] },
] as { x: number; z: number; list: Species[] }[]).map((g) => ({ ...g, x: weit(g.x), z: weit(g.z) }));
export const SWARM: Species[] = ['zwick', 'falter', 'zwick', 'spucker', 'panzer', 'falter', 'heiler', 'zwick'];
export const SWARM_AT = 7;
