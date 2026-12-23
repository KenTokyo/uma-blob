/** What the start lobby shows, as plain data (no screen needed, so tools/lobby-check.mts can test it):
 * the tiles, the planets, the two currencies and the lines of the terminal.
 *   - the planets (`PLANETS`) carry two looks: `look` for the CSS stand-in that shows when WebGL is missing, and `world` for the real
 *     3D planet (src/gfx/planets.ts draws it, src/ui/lobby3d.ts puts it on the stage through `Lobby.plug`),
 *   - every tile has its page (`READY_TILES`): the help opens its sheet, the other eight a preview page (src/ui/lobbyseiten.ts);
 *     `Lobby.setAction` can swap a page or take it away (then the tile shows the "bald" sign again and the terminal reads out `soon`). */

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
  { id: 'uma', name: 'UMA-Dex', sub: 'Getroffene Aliens', colour: '#52f0c8', soon: 'alle getroffenen Aliens, Fundorte, Mutationen.' },
  { id: 'freunde', name: 'Freunde', sub: 'Wer spielt mit?', colour: '#7aa8ff', soon: 'deine Freunde und was sie spielen.' },
  { id: 'rangliste', name: 'Rangliste', sub: 'Wer ist vorn?', colour: '#ff9a4a', soon: 'die besten Läufe im Vergleich.' },
  { id: 'erfolge', name: 'Erfolge', sub: 'Abzeichen sammeln', colour: '#ffd84a', soon: 'Erfolge, die du freischalten kannst.' },
  { id: 'talente', name: 'Talentbaum', sub: 'Stärker werden', colour: '#9aff6a', soon: 'dein Blob wird dauerhaft stärker.' },
  { id: 'punkteshop', name: 'Punkte-Shop', sub: 'Dauerhafte Werte', colour: '#b890ff', soon: 'Punkte gegen dauerhafte Werte tauschen.' },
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
  { id: 'punkte', name: 'Punkte', colour: '#ffd35a', hint: 'gibst du später im Punkte-Shop aus.' },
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

export const PLANETS: readonly PlanetDef[] = [
  {
    id: 'moosmond', nr: 1, name: 'Moosmond', sub: 'Leuchtteich und Riesenraupe', open: true,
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
    id: 'zuckerfrost', nr: 2, name: 'Zuckerfrost', sub: 'Gefrorene Seen und Nordlicht', open: false,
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
    id: 'glutklumpen', nr: 3, name: 'Glutklumpen', sub: 'Lavaströme und Aschewolken', open: false,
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
    id: 'kristallgarten', nr: 4, name: 'Kristallgarten', sub: 'Leuchtende Splitter und Echos', open: false,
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
    id: 'sturmriese', nr: 5, name: 'Sturmriese', sub: 'Wirbelstürme und Ringe', open: false,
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
export const canStart = (p: PlanetDef) => p.open;
/** the planet a locked one waits for: the one before it has to be finished first */
export const waitsFor = (p: PlanetDef) => Math.max(1, p.nr - 1);
/** what a locked planet asks for, as the plaque on the stage says it */
export const unlockHint = (p: PlanetDef) => (p.open ? '' : `Schließe Planet ${waitsFor(p)} ab`);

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
} as const;
