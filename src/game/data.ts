/** Species, mutations, artefacts and numbers as data. */
export type Species = 'zwick' | 'falter' | 'panzer' | 'spucker' | 'heiler' | 'nippel';
export type PartId = 'tackle' | 'schere' | 'fluegel' | 'panzer' | 'sporen' | 'fuehler';
export type PerkId = 'leben' | 'kraft' | 'krit' | 'tempo';
export type Source = PartId | 'sterne' | 'glut';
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
}

/** the factory values; never changed. `SPECIES` below starts as a copy and is the live table the game reads. */
export const BASE_SPECIES: Readonly<Record<Species, Readonly<SpeciesDef>>> = {
  zwick: { name: 'Zwickkäfer', hp: 30, dmg: 5, speed: 2.1, r: 0.55, xp: 10, cd: 1.5, range: 0.45, gives: 'schere', colour: '#c8902c' },
  falter: { name: 'Falterkäfer', hp: 22, dmg: 4, speed: 3.0, r: 0.5, xp: 10, cd: 1.7, range: 0.55, gives: 'fluegel', colour: '#ff6fc4', flies: true },
  panzer: { name: 'Panzerkäfer', hp: 68, dmg: 8, speed: 1.25, r: 0.78, xp: 16, cd: 2.2, range: 0.4, gives: 'panzer', colour: '#4fd6b0' },
  spucker: { name: 'Spuckkäfer', hp: 24, dmg: 5, speed: 1.7, r: 0.52, xp: 12, cd: 2.4, range: 5.2, gives: 'sporen', colour: '#b6e83c', ranged: true },
  heiler: { name: 'Heilmade', hp: 30, dmg: 2, speed: 1.6, r: 0.5, xp: 13, cd: 3.0, range: 4.6, gives: 'fuehler', colour: '#6fe6ff', healer: true, ranged: true },
  // Lowkey's own creature (docs/aufgaben/kreaturen/nippelzwicker.jpg): slow on its tiny feet, long arms, sees far, hypnotic stare.
  // Its traits are its factory slots (head, body, hand, feet, special; back stays free): the workshop can take them off or swap them.
  nippel: {
    name: 'Nippelzwicker', hp: 32, dmg: 5, speed: 1.55, r: 0.6, xp: 15, cd: 2.2, range: 1.5, gives: 'schere', colour: '#e0573a',
    mods: ['hypnoaugen', 'nippelbauch', 'zwickhand', 'minifuesse', 'hypnoblick'],
  },
};

/** Live table: sim.ts reads it when it spawns an enemy. src/game/aliens.ts (the workshop) mixes saved overrides in here;
 * without it (e.g. tools/sim-check.mts) it simply equals BASE_SPECIES. */
export const SPECIES = Object.fromEntries(Object.entries(BASE_SPECIES).map(([k, v]) => [k, { ...v }])) as Record<Species, SpeciesDef>;

export interface PartDef {
  name: string; cd: number; range: number; power: number; colour: string; from?: Species;
  intro: string; up: [string, string];
}

export const PARTS: Record<PartId, PartDef> = {
  tackle: { name: 'Tackle', cd: 1.35, range: 1.15, power: 1.6, colour: '#ff9a62', intro: 'Wirft den ganzen Körper nach vorn.', up: ['+45 % Wucht, größerer Rückstoß', '+45 % Wucht, Aufprallwelle'] },
  schere: { name: 'Schere', cd: 0.95, range: 0.95, power: 1.25, colour: '#ffb21e', from: 'zwick', intro: 'Zwei Scheren schnappen zu. +10 % Krit.', up: ['+45 % Schaden, größere Scheren', '+45 % Schaden, Doppelschnitt'] },
  fluegel: { name: 'Flügel', cd: 3.1, range: 5.4, power: 2.1, colour: '#ff62c0', from: 'falter', intro: 'Du schwebst und stürzt durch Gegner. +20 % Tempo.', up: ['+45 % Sturzschaden', '+45 % Schaden, zweiter Sturz'] },
  panzer: { name: 'Panzer', cd: 3.8, range: 1.9, power: 1.7, colour: '#38d6b4', from: 'panzer', intro: '+4 Verteidigung, Beben um dich herum.', up: ['+45 % Beben, größerer Ring', '+45 % Beben, Stachelschlag'] },
  sporen: { name: 'Sporendrüse', cd: 1.55, range: 6.4, power: 1.15, colour: '#b8f03a', from: 'spucker', intro: 'Spuckt glühende Sporen aus der Ferne.', up: ['+45 % Schaden, Sporen platzen', '+45 % Schaden, teilt sich in drei'] },
  fuehler: { name: 'Leuchtfühler', cd: 2.6, range: 4.8, power: 0.95, colour: '#52e5ff', from: 'heiler', intro: 'Blitz springt über 3 Gegner und heilt dich.', up: ['+45 % Blitz, 4 Sprünge', '+45 % Blitz, 6 Sprünge'] },
};

export const PERKS: Record<PerkId, { name: string; text: string; colour: string }> = {
  leben: { name: 'Dicke Haut', text: '+35 Leben, sofort geheilt', colour: '#46e07a' },
  kraft: { name: 'Urkraft', text: '+2 Schaden für alle Teile', colour: '#ffb02e' },
  krit: { name: 'Scharfe Sinne', text: '+10 % Krit. Chance', colour: '#ff5f8f' },
  tempo: { name: 'Zuckmuskel', text: '+15 % Angriffstempo', colour: '#7aa8ff' },
};

export const ARTEFACTS = {
  sterne: { name: 'Sternenkranz', text: 'Drei Splitter kreisen und schneiden.', colour: '#ffe27a' },
  glut: { name: 'Glutkern', text: 'Besiegte Gegner explodieren.', colour: '#ff7a2a' },
  zeit: { name: 'Zeitperle', text: 'Alles lädt 25 % schneller.', colour: '#8fd8ff' },
} as const;
export type ArtefactId = keyof typeof ARTEFACTS;

export const COMMANDS: Record<Command, string> = {
  nah: 'Nächster Gegner',
  fern: 'Fernkämpfer zuerst',
  heiler: 'Heiler zuerst',
  schwach: 'Wenigste Rest-LP',
};

export const SOURCE_NAMES: Record<Source, string> = {
  tackle: 'Tackle', schere: 'Schere', fluegel: 'Flügel', panzer: 'Panzer', sporen: 'Sporen', fuehler: 'Fühler', sterne: 'Sterne', glut: 'Glut',
};

/** XP needed from each level to the next */
export const XP_STEPS = [18, 40, 62, 82, 100, 130, 160];

export const HEAL_CD = 15;
export const SPLIT_CD = 26;
export const SPLIT_TIME = 12;

/** the level's enemies: groups with a centre; species in order */
export const GROUPS: { x: number; z: number; list: Species[] }[] = [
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
];
export const SWARM: Species[] = ['zwick', 'falter', 'zwick', 'spucker', 'panzer', 'falter', 'heiler', 'zwick'];
export const SWARM_AT = 7;
