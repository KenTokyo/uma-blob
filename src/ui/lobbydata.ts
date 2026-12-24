/** What the start lobby shows, as plain data (no screen needed, so tools/lobby-check.mts can test it):
 * the tiles, the planets, the two currencies and the lines of the terminal.
 *   - the planets (`PLANETS`) carry two looks: `look` for the CSS stand-in that shows when WebGL is missing, and `world` for the real
 *     3D planet (src/gfx/planets.ts draws it, src/ui/lobby3d.ts puts it on the stage through `Lobby.plug`),
 *   - every tile has its page (`READY_TILES`): the help opens its sheet, the other eight a preview page (src/ui/lobbyseiten.ts);
 *     `Lobby.setAction` can swap a page or take it away (then the tile shows the "bald" sign again and the terminal reads out `soon`). */

import { stationenPlanetOffen } from '../game/stationen.ts';
export type TileId = 'blobs' | 'uma' | 'freunde' | 'rangliste' | 'erfolge' | 'talente' | 'punkteshop' | 'skinshop' | 'hilfe';
export type CurrencyId = 'punkte' | 'kristalle';

/** what the lobby knows about the player; the header and the Blobs tile read it (`Lobby.setProfile`, `Lobby.setWallet`) */
export interface LobbyState { name: string; level: number; blobs: number; punkte: number; kristalle: number }
export const START_STATE: Readonly<LobbyState> = { name: 'Blob', level: 1, blobs: 1, punkte: 0, kristalle: 0 };

export interface TileDef {
  id: TileId;
  name: string;
  /** the one line under the name (kept short: the phone has room for about 18 letters) */
  sub: string | ((s: Readonly<LobbyState>) => string);
  /** frame, glow and symbol of the tile: every tile has its own */
  colour: string;
  /** what the terminal says when a tile whose page was taken away (`Lobby.setAction(id, null)`) is tapped: "<name>: kommt bald – <soon>" */
  soon?: string;
}

/** Order matters: on the phone the tiles run in pairs from the top left, on a wide screen the first half stands
 * left of the planet and the second half right of it (`tileSlot`). */
export const TILES: readonly TileDef[] = [
  { id: 'blobs', name: 'Blobs', sub: (s) => `${s.blobs} freigeschaltet`, colour: '#ff7ab0', soon: 'alle Blobs, die du freigeschaltet hast.' },
  // Runde 3, Phase 3/3: die Kachel der früheren Vorschau „UMA-Dex“ öffnet das Forschungsarchiv (src/ui/archiv.ts, über Lobby.setAction in hud.ts)
  { id: 'uma', name: 'UMA-Dex', sub: 'Forschungsbuch', colour: '#52f0c8', soon: 'dein Forschungsbuch mit Kreaturen und Mutationen.' },
  { id: 'freunde', name: 'Freunde', sub: 'Wer spielt mit?', colour: '#7aa8ff', soon: 'deine Freunde und was sie spielen.' },
  { id: 'rangliste', name: 'Rangliste', sub: 'Wer ist vorn?', colour: '#ff9a4a', soon: 'die besten Läufe im Vergleich.' },
  { id: 'erfolge', name: 'Erfolge', sub: 'Sterne verdienen', colour: '#ffd84a', soon: 'Erfolge, die du freischalten kannst.' },
  { id: 'talente', name: 'Evolution', sub: 'Dauerhaft stärker', colour: '#9aff6a', soon: 'dein Blob wird dauerhaft stärker.' },
  { id: 'punkteshop', name: 'Sternenshop', sub: 'Sterne gegen Werte', colour: '#b890ff', soon: 'Sterne gegen dauerhafte Werte tauschen.' },
  { id: 'skinshop', name: 'Skin-Shop', sub: 'Neue Looks', colour: '#ff6ad8', soon: 'neue Looks, vorerst nur zum Ansehen.' },
  // the one that works today: the short help (the alien workshop is no player tile any more: it lives in the game master's area, src/ui/gm.ts)
  { id: 'hilfe', name: 'So spielst du', sub: 'Kurz erklärt', colour: '#ffe0c8' },
];

/** the tiles that have a page when the lobby starts: all of them (a tile without one would show "bald") */
export const READY_TILES: readonly TileId[] = ['blobs', 'uma', 'freunde', 'rangliste', 'erfolge', 'talente', 'punkteshop', 'skinshop', 'hilfe'];

/** The wide layout: the first half of the tiles stands left of the planet, the rest right of it. The grid has two rows per tile (`rows`, the value of
 * `--rows`) and every tile spans two of them from `row` on: with an odd number the shorter right column moves down by one row, so it stands centred
 * beside the left one (five left, four right in between) instead of leaving a hole at the bottom. */
export function tileSlot(i: number, n: number): { col: 1 | 3; row: number; rows: number } {
  const left = Math.ceil(n / 2), rows = left * 2;
  return i < left ? { col: 1, row: i * 2 + 1, rows } : { col: 3, row: (i - left) * 2 + 1 + (n % 2), rows };
}
/** on the phone the tiles run in pairs; with an odd number the last one takes the whole row */
export const tileAlone = (i: number, n: number) => n % 2 === 1 && i === n - 1;

/** The stamp at the foot of the lobby: when this build was made ("Stand 13.12. 16:40", German time), so it is clear which version a page shows.
 * `iso` is the build time vite writes in (`__BUILD_TIME__`, vite.config.ts); without it (tools in Node) the stamp says so. */
export function standStempel(iso: string | undefined): string {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return 'Stand: Entwicklung';
  const part = (o: Intl.DateTimeFormatOptions) => t.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', ...o });
  return `Stand ${part({ day: '2-digit' })}.${part({ month: '2-digit' })}. ${part({ hour: '2-digit', minute: '2-digit', hour12: false })}`;
}

export interface CurrencyDef { id: CurrencyId; name: string; colour: string; hint: string }
export const CURRENCIES: readonly CurrencyDef[] = [
  { id: 'punkte', name: 'Sterne', colour: '#ffd35a', hint: 'verdienst du mit Erfolgen und gibst sie im Sternenshop aus.' },
  { id: 'kristalle', name: 'Kristalle', colour: '#6ee3ff', hint: 'sind für neue Looks im Skin-Shop.' },
];

/** how the CSS stand-in planet looks (it shows only when WebGL is missing or the 3D planet is not ready; the real planet is `PlanetWorld`) */
export interface PlanetLook {
  light: string; mid: string; dark: string;
  /** soft patches on the surface, craters with a rim, little bright spots */
  patch: string; crater: string; rim: string; spot: string;
  /** the light round the planet */
  glow: string;
  /** the ring (null: none) */
  ring: string | null;
  seed: number;
}

/** the five kinds of surface the planet shader knows (src/gfx/planetshaders.ts): moss with a glowing pond, ice, lava, crystal, gas giant */
export type SurfaceKind = 'moos' | 'eis' | 'lava' | 'kristall' | 'gas';
/** the little bodies that go round a planet: a rock, an ember, a crystal shard or a gas moon use the same surface shader */
export interface MoonDef {
  kind: SurfaceKind | 'fels';
  /** radius in planet radii */
  size: number;
  /** distance from the planet's middle in planet radii */
  orbit: number;
  /** radians per second */
  speed: number;
  /** where on its path it starts (radians) */
  phase: number;
  /** how far its path leans against the planet's equator (radians) */
  tilt: number;
  /** three colours: body, shade, rim (rock) – crystal and the others take the planet's own tones */
  tones: readonly [string, string, string];
}
export interface RingDef {
  /** in planet radii */
  inner: number; outer: number;
  /** inner and outer colour */
  a: string; b: string;
}

/** The real, turning planet. Angles are radians, `lon`/`lat` place a feature on the ball (lon 0 faces the player when the turn is 0). */
export interface PlanetWorld {
  kind: SurfaceKind;
  /** six colours of the surface, from deep to bright; every kind reads them in its own way (see planetshaders.ts) */
  tones: readonly [string, string, string, string, string, string];
  /** moss: the glowing pond's shallow and deep water · ice: the glow of the cracks · others: unused */
  extra: readonly [string, string];
  /** moss: the pond · gas giant: the great storm · others: none */
  spot: { lon: number; lat: number } | null;
  /** the light round the planet: colour and strength of the rim and the halo */
  air: string; airK: number;
  /** clouds drifting over the surface (null: none) */
  cloud: { color: string; cover: number; alpha: number; speed: number } | null;
  ring: RingDef | null;
  moons: readonly MoonDef[];
  /** how far the north pole leans toward the player and how far the whole planet is rolled (radians) */
  lean: number; roll: number;
  /** turning speed (radians per second) and the turn the planet starts with */
  spin: number; yaw: number;
  /** moves the pattern of the surface, so two planets never look alike */
  seed: number;
}

export interface PlanetDef {
  id: string;
  nr: number;
  name: string;
  /** under the name */
  sub: string;
  /** locked planets are shown, but cannot be started */
  open: boolean;
  look: PlanetLook;
  world: PlanetWorld;
}

/** Auftrag 005: open liest Fortschritt (Stationen) oder die ausdrückliche Freischaltung (Game Master / Test) – Planet 1 ist ab Werk offen */
const PLANET_OPEN_SET = new Map<string, boolean>();
export function setzePlanetOffenOverride(id: string, open: boolean | undefined) {
  if (open === undefined) PLANET_OPEN_SET.delete(id); else PLANET_OPEN_SET.set(id, open);
}
export const planetOpenNow = (id: string): boolean => PLANET_OPEN_SET.get(id) ?? stationenPlanetOffen(id);

export const PLANETS: readonly PlanetDef[] = [
  {
    id: 'moosmond', nr: 1, name: 'Moosmond', sub: 'Leuchtteich und Riesenraupe', get open() { return planetOpenNow('moosmond'); }, set open(v: boolean) { setzePlanetOffenOverride('moosmond', v); },
    look: { light: '#d8ff8a', mid: '#6fd04a', dark: '#1f6a52', patch: '#2a9a5a', crater: '#4a1f6e', rim: '#c89aff', spot: '#ffd35a', glow: '#8affc8', ring: '#ffd98a', seed: 11 },
    world: {
      kind: 'moos', tones: ['#1f6a52', '#2a9a5a', '#6fd04a', '#d8ff8a', '#4a1f6e', '#c89aff'], extra: ['#62f2d6', '#0a7e98'], spot: { lon: 0, lat: 0.16 },
      air: '#8affc8', airK: 0.95, cloud: { color: '#f2fff0', cover: 0.46, alpha: 0.62, speed: 0.05 },
      ring: { inner: 1.3, outer: 1.86, a: '#ffd98a', b: '#ff9a6a' },
      moons: [{ kind: 'fels', size: 0.2, orbit: 2.02, speed: 0.5, phase: 0.5, tilt: 0.42, tones: ['#ffc8e8', '#c868a8', '#fff2fb'] }],
      lean: 0.36, roll: -0.3, spin: 0.2, yaw: -0.55, seed: 11,
    },
  },
  {
    id: 'zuckerfrost', nr: 2, name: 'Zuckerfrost', sub: 'Gefrorene Seen und Nordlicht', get open() { return planetOpenNow('zuckerfrost'); }, set open(v: boolean) { setzePlanetOffenOverride('zuckerfrost', v); },
    look: { light: '#f4fcff', mid: '#8fd8f8', dark: '#2a6ec8', patch: '#b8ecff', crater: '#2a5ab0', rim: '#e0f8ff', spot: '#ffffff', glow: '#9ae8ff', ring: null, seed: 23 },
    world: {
      kind: 'eis', tones: ['#1c56b0', '#3a92dc', '#88cef2', '#eaf7ff', '#5af0b8', '#ff8ad0'], extra: ['#a8f0ff', '#ffffff'], spot: null,
      air: '#9ae8ff', airK: 0.8, cloud: { color: '#ffffff', cover: 0.34, alpha: 0.42, speed: 0.04 },
      ring: null,
      moons: [{ kind: 'fels', size: 0.22, orbit: 1.9, speed: 0.42, phase: 2.2, tilt: -0.5, tones: ['#d8f2ff', '#7ab8e8', '#ffffff'] }],
      lean: 0.3, roll: 0.26, spin: 0.17, yaw: 0.3, seed: 23,
    },
  },
  {
    id: 'glutklumpen', nr: 3, name: 'Glutklumpen', sub: 'Lavaströme und Aschewolken', get open() { return planetOpenNow('glutklumpen'); }, set open(v: boolean) { setzePlanetOffenOverride('glutklumpen', v); },
    look: { light: '#ffd27a', mid: '#ff6a2a', dark: '#4a1228', patch: '#c8321c', crater: '#2a0c1c', rim: '#ffb04a', spot: '#fff0a0', glow: '#ff7a3a', ring: null, seed: 37 },
    world: {
      kind: 'lava', tones: ['#2c1226', '#5a2a3a', '#8a4a58', '#ff4a1c', '#ff9a2a', '#fff0a0'], extra: ['#ff7a3a', '#ffffff'], spot: null,
      air: '#ff7a3a', airK: 1.1, cloud: { color: '#6a4a5e', cover: 0.5, alpha: 0.66, speed: 0.06 },
      ring: null,
      moons: [
        { kind: 'fels', size: 0.17, orbit: 1.85, speed: 0.6, phase: 1.1, tilt: 0.3, tones: ['#7a4050', '#3a1a2a', '#ff8a4a'] },
        { kind: 'fels', size: 0.1, orbit: 2.25, speed: 0.4, phase: 4.0, tilt: -0.4, tones: ['#6a3848', '#2c1226', '#ffb06a'] },
      ],
      lean: 0.32, roll: -0.18, spin: 0.15, yaw: 0.9, seed: 37,
    },
  },
  {
    id: 'kristallgarten', nr: 4, name: 'Kristallgarten', sub: 'Leuchtende Splitter und Echos', get open() { return planetOpenNow('kristallgarten'); }, set open(v: boolean) { setzePlanetOffenOverride('kristallgarten', v); },
    look: { light: '#ffd0f0', mid: '#c060e0', dark: '#3a1a7a', patch: '#4ad8f0', crater: '#2a0c48', rim: '#7affc8', spot: '#ffffff', glow: '#d89aff', ring: null, seed: 41 },
    world: {
      kind: 'kristall', tones: ['#3a1a7a', '#d04ad8', '#4ad8f0', '#7affc8', '#ffd0f0', '#2a0c48'], extra: ['#ffffff', '#ffffff'], spot: null,
      air: '#d89aff', airK: 1.0, cloud: null,
      ring: null,
      moons: [
        { kind: 'kristall', size: 0.15, orbit: 1.75, speed: 0.7, phase: 0.2, tilt: 0.5, tones: ['#4ad8f0', '#2a0c48', '#ffffff'] },
        { kind: 'kristall', size: 0.11, orbit: 2.0, speed: -0.55, phase: 2.6, tilt: -0.35, tones: ['#d04ad8', '#2a0c48', '#ffffff'] },
        { kind: 'kristall', size: 0.09, orbit: 2.2, speed: 0.45, phase: 4.6, tilt: 0.1, tones: ['#7affc8', '#2a0c48', '#ffffff'] },
      ],
      lean: 0.34, roll: 0.22, spin: 0.19, yaw: 0.2, seed: 41,
    },
  },
  {
    id: 'sturmriese', nr: 5, name: 'Sturmriese', sub: 'Wirbelstürme und Ringe', get open() { return planetOpenNow('sturmriese'); }, set open(v: boolean) { setzePlanetOffenOverride('sturmriese', v); },
    look: { light: '#fff0d8', mid: '#ff9a5a', dark: '#4a3a8a', patch: '#ff6a8a', crater: '#3aa8b8', rim: '#ffe8c8', spot: '#fff0d8', glow: '#ffb48a', ring: '#ffd8a8', seed: 53 },
    world: {
      kind: 'gas', tones: ['#4a3a8a', '#3aa8b8', '#ffe8c8', '#ff9a5a', '#ff6a8a', '#fff0d8'], extra: ['#ffffff', '#ffffff'], spot: { lon: 0.35, lat: -0.12 },
      air: '#ffb48a', airK: 0.95, cloud: null,
      ring: { inner: 1.42, outer: 2.15, a: '#ffe0b8', b: '#b88aff' },
      moons: [
        { kind: 'fels', size: 0.13, orbit: 2.45, speed: 0.38, phase: 0.9, tilt: 0.3, tones: ['#ffd8c8', '#a86a98', '#ffffff'] },
        { kind: 'fels', size: 0.09, orbit: 2.7, speed: -0.3, phase: 3.6, tilt: -0.25, tones: ['#c8f0ff', '#6a8ac8', '#ffffff'] },
      ],
      lean: 0.4, roll: -0.36, spin: 0.13, yaw: -0.2, seed: 53,
    },
  },
  {
    id: 'ewigschein', nr: 6, name: 'Ewigschein', sub: 'Ewiger Tag und ewige Nacht', get open() { return planetOpenNow('ewigschein'); }, set open(v: boolean) { setzePlanetOffenOverride('ewigschein', v); },
    look: { light: '#fff3d6', mid: '#ef9058', dark: '#1a1430', patch: '#693760', crater: '#231646', rim: '#ffa353', spot: '#ffe980', glow: '#ffb86a', ring: null, seed: 61 },
    world: {
      kind: 'eis', tones: ['#130d32', '#482259', '#ff9343', '#fff3d6', '#ff643a', '#ffda68'], extra: ['#ffb04a', '#fff6cf'], spot: null,
      air: '#ffb86a', airK: 0.88, cloud: { color: '#ffa667', cover: 0.24, alpha: 0.32, speed: 0.02 },
      ring: null,
      moons: [{ kind: 'fels', size: 0.19, orbit: 1.82, speed: 0.36, phase: 0.7, tilt: 0.28, tones: ['#b684ad', '#351949', '#ffda8c'] }],
      lean: 0.18, roll: 0.72, spin: 0.06, yaw: -0.8, seed: 61,
    },
  },
  {
    id: 'eisvii', nr: 7, name: 'Eis-VII-Mond', sub: 'Hochdruckeis unter ewiger Kruste', get open() { return planetOpenNow('eisvii'); }, set open(v: boolean) { setzePlanetOffenOverride('eisvii', v); },
    look: { light: '#edfaff', mid: '#508bff', dark: '#081d58', patch: '#2760ba', crater: '#172d78', rim: '#bedaff', spot: '#ffffff', glow: '#79aaff', ring: '#bddeff', seed: 71 },
    world: {
      kind: 'eis', tones: ['#081d58', '#163b9c', '#518bff', '#edfaff', '#757aff', '#96faff'], extra: ['#81c4ff', '#ffffff'], spot: null,
      air: '#79aaff', airK: 0.85, cloud: null,
      ring: { inner: 1.27, outer: 1.76, a: '#bddeff', b: '#517aff' },
      moons: [{ kind: 'fels', size: 0.14, orbit: 2.05, speed: -0.41, phase: 2.5, tilt: 0.24, tones: ['#9bbcff', '#364e96', '#eaf8ff'] }],
      lean: 0.48, roll: 0.34, spin: 0.15, yaw: 0.5, seed: 71,
    },
  },
  {
    id: 'quasarnarbe', nr: 8, name: 'Quasarnarbe', sub: 'Glühende Narbe im Sternenstaub', get open() { return planetOpenNow('quasarnarbe'); }, set open(v: boolean) { setzePlanetOffenOverride('quasarnarbe', v); },
    look: { light: '#ffe0fb', mid: '#c12aaa', dark: '#26094a', patch: '#762099', crater: '#180828', rim: '#ff58df', spot: '#fff2ff', glow: '#ff5ad0', ring: null, seed: 83 },
    world: {
      kind: 'lava', tones: ['#210738', '#64128a', '#af38ca', '#ff008d', '#ff63ea', '#fff2ff'], extra: ['#ff5ad0', '#fee2ff'], spot: null,
      air: '#ff5ad0', airK: 1.15, cloud: { color: '#ad48ed', cover: 0.33, alpha: 0.4, speed: -0.08 },
      ring: null,
      moons: [{ kind: 'fels', size: 0.16, orbit: 1.94, speed: 0.69, phase: 3.8, tilt: -0.38, tones: ['#da68ed', '#631080', '#ffe8ff'] }],
      lean: 0.26, roll: -0.58, spin: 0.23, yaw: 1.2, seed: 83,
    },
  },
  {
    id: 'pulsartakt', nr: 9, name: 'Pulsartakt', sub: 'Im Takt des Pulsars', get open() { return planetOpenNow('pulsartakt'); }, set open(v: boolean) { setzePlanetOffenOverride('pulsartakt', v); },
    look: { light: '#b4fcff', mid: '#1271df', dark: '#06102a', patch: '#0353cd', crater: '#0e1a6c', rim: '#18c8ff', spot: '#e0ffff', glow: '#48ceff', ring: null, seed: 97 },
    world: {
      kind: 'kristall', tones: ['#050d3d', '#1227bc', '#0054ee', '#009de8', '#2aeaff', '#020828'], extra: ['#3bceff', '#dcffff'], spot: null,
      air: '#48ceff', airK: 1.08, cloud: null,
      ring: null,
      moons: [
        { kind: 'kristall', size: 0.12, orbit: 1.72, speed: 0.8, phase: 0.3, tilt: 0.4, tones: ['#27bcff', '#0b1452', '#deffff'] },
        { kind: 'kristall', size: 0.12, orbit: 1.72, speed: 0.8, phase: 3.44, tilt: 0.4, tones: ['#27bcff', '#0b1452', '#deffff'] },
      ],
      lean: 0.25, roll: -0.42, spin: 0.32, yaw: -0.4, seed: 97,
    },
  },
  {
    id: 'eisenregen', nr: 10, name: 'Eisenregen', sub: 'Eisendampf und Metallsturm', get open() { return planetOpenNow('eisenregen'); }, set open(v: boolean) { setzePlanetOffenOverride('eisenregen', v); },
    look: { light: '#ffc085', mid: '#974633', dark: '#281a21', patch: '#68372c', crater: '#20131b', rim: '#dc7043', spot: '#ffe3b4', glow: '#d56140', ring: null, seed: 103 },
    world: {
      kind: 'lava', tones: ['#1a151c', '#59241a', '#9a6251', '#af2408', '#e15316', '#ffba67'], extra: ['#ec5f20', '#ffd1a6'], spot: null,
      air: '#d56140', airK: 0.78, cloud: { color: '#78422d', cover: 0.57, alpha: 0.72, speed: 0.12 },
      ring: null,
      moons: [{ kind: 'fels', size: 0.24, orbit: 1.87, speed: 0.44, phase: 2.7, tilt: 0.18, tones: ['#984635', '#302132', '#ff9258'] }],
      lean: 0.21, roll: 0.16, spin: 0.18, yaw: 0.65, seed: 103,
    },
  },
  {
    id: 'glaswind', nr: 11, name: 'Glaswind', sub: 'Seitenwind aus scharfen Splittern', get open() { return planetOpenNow('glaswind'); }, set open(v: boolean) { setzePlanetOffenOverride('glaswind', v); },
    look: { light: '#dbfff0', mid: '#26caa0', dark: '#063f51', patch: '#0b987e', crater: '#006462', rim: '#7affca', spot: '#eafffc', glow: '#5affd2', ring: '#afffe8', seed: 113 },
    world: {
      kind: 'gas', tones: ['#063f51', '#007c76', '#26caa0', '#80ffbf', '#16afab', '#dcfff4'], extra: ['#86ffd5', '#eafffc'], spot: { lon: -0.28, lat: 0.32 },
      air: '#5affd2', airK: 0.9, cloud: null,
      ring: { inner: 1.36, outer: 1.84, a: '#afffe8', b: '#20b9cc' },
      moons: [{ kind: 'fels', size: 0.13, orbit: 2.18, speed: -0.56, phase: 3.2, tilt: 0.26, tones: ['#68d8c2', '#147887', '#cafff3'] }],
      lean: 0.31, roll: 0.46, spin: 0.28, yaw: 0.1, seed: 113,
    },
  },
  {
    id: 'methanmond', nr: 12, name: 'Methanmond', sub: 'Methanseen und Regen aus Gas', get open() { return planetOpenNow('methanmond'); }, set open(v: boolean) { setzePlanetOffenOverride('methanmond', v); },
    look: { light: '#ffe6a8', mid: '#d78c32', dark: '#693427', patch: '#ae5816', crater: '#124654', rim: '#ffbe52', spot: '#53ccbc', glow: '#ffb542', ring: null, seed: 127 },
    world: {
      kind: 'moos', tones: ['#633026', '#b76615', '#e49e23', '#ffe79b', '#5d382c', '#ffd963'], extra: ['#4ad2bd', '#053f58'], spot: { lon: 0.18, lat: 0.2 },
      air: '#ffb542', airK: 1.12, cloud: { color: '#ffc353', cover: 0.52, alpha: 0.46, speed: 0.035 },
      ring: null,
      moons: [{ kind: 'fels', size: 0.17, orbit: 1.78, speed: 0.31, phase: 1.7, tilt: -0.22, tones: ['#d8a96a', '#734628', '#ffeda9'] }],
      lean: 0.29, roll: -0.14, spin: 0.12, yaw: -0.48, seed: 127,
    },
  },
  {
    id: 'diamantschauer', nr: 13, name: 'Diamantschauer', sub: 'Diamanten tief im Inneren', get open() { return planetOpenNow('diamantschauer'); }, set open(v: boolean) { setzePlanetOffenOverride('diamantschauer', v); },
    look: { light: '#fcfaff', mid: '#ac89ff', dark: '#321276', patch: '#7a44dc', crater: '#4c1b95', rim: '#e9dfff', spot: '#ffffff', glow: '#c8aaff', ring: null, seed: 137 },
    world: {
      kind: 'kristall', tones: ['#361079', '#7223e8', '#ac83ff', '#f8faff', '#f2eaff', '#5017b5'], extra: ['#cbbaff', '#ffffff'], spot: null,
      air: '#c8aaff', airK: 1.04, cloud: null,
      ring: null,
      moons: [
        { kind: 'kristall', size: 0.18, orbit: 1.68, speed: 0.55, phase: 2.9, tilt: 0.34, tones: ['#bf9bff', '#492087', '#ffffff'] },
        { kind: 'kristall', size: 0.1, orbit: 2.06, speed: -0.5, phase: 0.4, tilt: -0.5, tones: ['#dcd2ff', '#602ea3', '#ffffff'] },
      ],
      lean: 0.39, roll: 0.32, spin: 0.21, yaw: 0.73, seed: 137,
    },
  },
  {
    id: 'eisfontaenen', nr: 14, name: 'Eisfontänen', sub: 'Geysire aus Wasserdampf und Eis', get open() { return planetOpenNow('eisfontaenen'); }, set open(v: boolean) { setzePlanetOffenOverride('eisfontaenen', v); },
    look: { light: '#f5ffff', mid: '#72e5ee', dark: '#0a6178', patch: '#26bacb', crater: '#0e86a4', rim: '#bbffff', spot: '#ffffff', glow: '#78ffff', ring: null, seed: 149 },
    world: {
      kind: 'eis', tones: ['#006e72', '#00cabc', '#50f7e8', '#f5ffff', '#19ffc7', '#86efff'], extra: ['#6cfff4', '#f5ffff'], spot: null,
      air: '#78ffff', airK: 1.02, cloud: { color: '#c7fff7', cover: 0.39, alpha: 0.49, speed: 0.09 },
      ring: null,
      moons: [
        { kind: 'fels', size: 0.21, orbit: 1.77, speed: 0.46, phase: 0.4, tilt: 0.42, tones: ['#b4fbff', '#3289af', '#ffffff'] },
        { kind: 'fels', size: 0.1, orbit: 2.21, speed: 0.32, phase: 3.5, tilt: -0.21, tones: ['#9df5ed', '#267880', '#edffff'] },
      ],
      lean: 0.42, roll: -0.26, spin: 0.16, yaw: -0.3, seed: 149,
    },
  },
  {
    id: 'sturmzonen', nr: 15, name: 'Sturmzonen', sub: 'Wandernde Stürme über Morgen und Abend', get open() { return planetOpenNow('sturmzonen'); }, set open(v: boolean) { setzePlanetOffenOverride('sturmzonen', v); },
    look: { light: '#ffdb93', mid: '#d37640', dark: '#181443', patch: '#436bb9', crater: '#44307d', rim: '#ff9860', spot: '#ffdf98', glow: '#ff9259', ring: '#ffc278', seed: 157 },
    world: {
      kind: 'gas', tones: ['#211348', '#2124ae', '#397eff', '#d65b49', '#ffb163', '#ffdf98'], extra: ['#809fff', '#ffd38b'], spot: { lon: 0.14, lat: -0.31 },
      air: '#ff9259', airK: 1.06, cloud: null,
      ring: { inner: 1.24, outer: 2.04, a: '#ffc278', b: '#627fff' },
      moons: [{ kind: 'fels', size: 0.18, orbit: 2.36, speed: 0.35, phase: 2.3, tilt: -0.28, tones: ['#cf887b', '#483472', '#ffe1b0'] }],
      lean: 0.45, roll: -0.2, spin: 0.25, yaw: -0.23, seed: 157,
    },
  },
];

export const planetTitle = (p: PlanetDef) => `Planet ${p.nr} · ${p.name}`;

/** the planet that stands `dir` steps from `at` (the arrows run round: after the last one comes the first) */
export const stepIndex = (at: number, dir: number, n: number = PLANETS.length) => (((at + dir) % n) + n) % n;
/** the shortest way from planet `from` to planet `to` in steps (negative: backwards); the dots use it to know which way to fly */
export const stepsTo = (from: number, to: number, n: number = PLANETS.length) => {
  const d = (((to - from) % n) + n) % n;
  return d > n / 2 ? d - n : d;
};
/** "Starten" works only on an open planet */
export const canStart = (p: PlanetDef) => planetOpenNow(p.id);
/** the planet a locked one waits for: the one before it has to be finished first */
export const waitsFor = (p: PlanetDef) => Math.max(1, p.nr - 1);
/** what a locked planet asks for, as the plaque on the stage says it */
export const unlockHint = (p: PlanetDef) => (planetOpenNow(p.id) ? '' : `Schließe Planet ${waitsFor(p)} ab`);

/** the lines the terminal types */
export const TERMINAL = {
  greeting: 'Bordterminal bereit…',
  idle: (p: PlanetDef) => (p.open ? `Alle Systeme grün · ${p.name} wartet.` : `${p.name} noch gesperrt. ${unlockHint(p)}.`),
  onlyOne: 'Weitere Planeten folgen – vorerst ist nur Planet 1 offen.',
  /** a planet came up: a short word about it */
  arrive: (p: PlanetDef) => (p.open ? `Kurs gesetzt: ${planetTitle(p)}. Bereit zum Start.` : `${planetTitle(p)} ist gesperrt. ${unlockHint(p)}.`),
  /** "Starten" was pressed on a locked planet */
  blocked: (p: PlanetDef) => `Start gesperrt. ${unlockHint(p)}, dann öffnet sich ${p.name}.`,
  soon: (t: TileDef) => `${t.name}: kommt bald – ${t.soon ?? 'hier entsteht etwas Neues.'}`,
  currency: (c: CurrencyDef) => `${c.name} ${c.hint}`,
  /** ein Tipp auf den DNA-Chip in der Kopfleiste */
  dna: 'DNA bekommst du für besiegte Gegner und geschaffte Stationen – in der Evolution machst du deinen Blob damit dauerhaft stärker.',
} as const;
