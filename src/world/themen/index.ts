/** Planeten-Themen (Gespräch 11): every planet paints its own world – ground, things, water, lights – on the SAME level.
 *
 * The level (src/game/layout.ts: field, lanes, obstacles, places, seeds, a map's cells) never depends on the theme; a theme only decides how it
 * looks. `World.setPlanet(id)` (src/world/world.ts, called by game.ts on every run) picks `themaFuer(id)` and rebuilds when it changed.
 * A planet whose entry below is `null` plays in Moosmond's look.
 *
 * ================================================================ HOW TO BUILD A NEW THEME (one file, nothing else)
 * 1. Your file is already there and already registered: `zuckerfrost.ts`, `glutklumpen.ts`, `kristallgarten.ts`, `sturmriese.ts` (Leitbild
 *    docs/entwuerfe/planet-<n>-<id>.jpg; the overall look of figures and world: docs/entwuerfe/gesamtlook-figuren.jpg) each export a
 *    constant (`ZUCKERFROST` …) that is `null` today. Replace the `null` with your `Thema` – that is all; do not touch this file, world.ts,
 *    ground.ts, props.ts or another theme (other builders work in them at the same time). Copy `moosmond.ts` as the pattern.
 * 2. `boden.malen` – GLSL that defines
 *      `void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h)`
 *    It paints the ground ONCE into a texture: `w` = world x/z in metres, `warp` a soft −0.5…0.5 offset, `big` / `mid` slow / medium noise
 *    (0–1), `grit` fine noise; write the colour into `col` (0–1 linear, no light yet) and the relief into `h` (0.5 = flat, ±0.2 bumps; it
 *    only bends the light, the walkable height stays). At hand: `hash21`, `hash22`, `vnoise`, `fbm` (src/gfx/shared.ts NOISE_GLSL) and
 *    `vec3 cells(vec2 p)` (Voronoi: distance to the point, distance to the border, the cell's number 0–1). Name your own helpers with a
 *    prefix of your theme (`zf_…`), so two themes never clash in a check.
 * 3. `boden.leben` (optional) – GLSL that defines
 *      `vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild)`
 *    run every frame on the lit colour `c`: glints, a slow shimmer, glowing veins (uTime, uLight at hand; `s` = shadow 0–1, `wild` = 1 on your
 *    own ground, 0 on a map's sand / rock / ice / moor / lava / water cells). Keep it cheap (phones!): no loops, at most a few noise calls.
 * 3b. `boden.lichtflecken` (optional) – soft sunflecks through leaves drifting over the ground (shared code in ground.ts, one cheap block):
 *    `{ farbe, staerke, groesse, tempo, wind }` – colour of the light, strength (0.3–0.6 is soft), fleck size in metres, drift (m/s ÷ size),
 *    how much the leaves stir. Leave it out on a planet without trees above (glow, ice, storm …).
 * 4. `boden.karte` (optional) – GLSL that replaces the look of a map's ground kinds (copy `KARTE_GLSL` from src/world/ground.ts and recolour).
 * 5. `boden.farben` – the colours the shared parts use: `himmel` / `erde` / `sonne` light the ground (from above, from below, the sun – times 0.8),
 *    `schatten` = how much each channel loses in shade, `nass` darkens the wet shore, `algen` the line on the shore, `bett` shallow / deep bed of
 *    the pond and a map's water, `krater` / `kraterStaub` the meteor craters, `nacht` = what the ground beyond the field's edge is multiplied by,
 *    `grund` = the plain colour when there is no graphics (Node).
 * 6. `wasser` – the look of the pond and a map's water (src/world/water.ts `WasserLook`).
 * 7. `gegenstaende()` – builds everything that stands on the level, with the kit `streuen()` of src/world/props.ts:
 *      const s = streuen();
 *      SPORE_PLANTS / STALKS / BOULDERS / DEKO (src/game/layout.ts) → your big plant, your small plant, your rock, your bush / flower – at
 *        exactly those places (walkers go round them there: keep big things about as wide as the obstacle `r` of layout.ts);
 *      s.scatter(n, pad, (x, z) => …) for small things, s.frame((x, z, near, pick) => …) for the ring beyond the edge (low when `near`),
 *      s.giants(…) for five big ones outside, s.pondRing(…) for the shore;
 *      model with src/gfx/builder.ts into `s.into(x, z)` (one draw call per 14 m chunk, vertex colours, gloss, glow, sway – `sway` makes it
 *        wave in the wind), push lights into `s.glows`;
 *      return s.done([...extra meshes]) – extra meshes with their own materials (flowing water, glass, glowing motes) go in that list; the
 *        world frees all of it on the next build. Shared helpers for such materials: src/world/themen/stoffe.ts.
 *    Same numbers every time: use only `s.r` / `s.between` or `rng(seed)` (src/core/math.ts), never Math.random.
 * 8. Check: `pnpm typecheck`, `node tools/welt-check.mts` (builds every theme on the factory level, a small and a big map; puts every shader
 *    through glslangValidator), a picture: `node tools/vorschau-welt.mts <planet>` → docs/ansehen/welt-<planet>.png.
 * Budget per theme on the factory level (Moosmond, Gespräch 11): about 45 draw calls and 850 000 triangles for ground, things, lights, pond.
 * ================================================================ */
import type { Gegenstaende } from '../props.ts';
import type { WasserLook } from '../water.ts';
import { MOOSMOND } from './moosmond.ts';
import { ZUCKERFROST } from './zuckerfrost.ts';
import { GLUTKLUMPEN } from './glutklumpen.ts';
import { KRISTALLGARTEN } from './kristallgarten.ts';
import { STURMRIESE } from './sturmriese.ts';

/** the colours the shared ground parts use (see 5. above); hex */
export interface BodenFarben {
  grund: string;
  himmel: string; erde: string; sonne: string;
  /** how much red / green / blue the ground loses in shade (0–1 each, as a hex colour: #334d1f ≈ 0.2, 0.3, 0.12) */
  schatten: string;
  nass: string;
  algen: [string, string];
  /** shallow, deep */
  bett: [string, string];
  krater: string; kraterStaub: string;
  nacht: string;
}

export interface ThemaBoden {
  /** GLSL: `void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h)` */
  malen: string;
  /** GLSL: `vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild)` */
  leben?: string;
  /** sunflecks through leaves (see 3b.) */
  lichtflecken?: { farbe: string; staerke: number; groesse?: number; tempo?: number; wind?: number };
  /** GLSL: `void kartenBoden(vec2 w, vec2 warp, float big, float mid, float grit, vec4 ma, vec4 mb, vec4 rb, inout vec3 col, inout float h)` */
  karte?: string;
  farben: BodenFarben;
}

export interface Thema {
  /** the planet's id (src/game/planetprofile.ts) */
  id: string;
  name: string;
  boden: ThemaBoden;
  wasser: WasserLook;
  /** everything that stands on the live level (see 7. above) */
  gegenstaende(): Gegenstaende;
}

/** planet id → its theme; `null` = not built yet (Moosmond's look). ONE LINE PER PLANET – a theme's own file sets its constant. */
export const THEMEN: Readonly<Record<string, Thema | null>> = {
  moosmond: MOOSMOND,
  zuckerfrost: ZUCKERFROST,
  glutklumpen: GLUTKLUMPEN,
  kristallgarten: KRISTALLGARTEN,
  sturmriese: STURMRIESE,
};

// Vorläufige Leihgaben, bis die neuen Planeten eigene Themen bekommen.
const PROVISORISCH: Readonly<Record<string, Thema>> = {
  ewigschein: KRISTALLGARTEN,
  eisvii: ZUCKERFROST,
  quasarnarbe: GLUTKLUMPEN,
  pulsartakt: KRISTALLGARTEN,
  eisenregen: GLUTKLUMPEN,
  glaswind: STURMRIESE,
  methanmond: MOOSMOND,
  diamantschauer: KRISTALLGARTEN,
  eisfontaenen: ZUCKERFROST,
  sturmzonen: STURMRIESE,
};

export function themaFuer(planet: string | null | undefined): Thema {
  if (!planet) return MOOSMOND;
  if (Object.hasOwn(THEMEN, planet) && THEMEN[planet]) return THEMEN[planet];
  return Object.hasOwn(PROVISORISCH, planet) ? PROVISORISCH[planet] : MOOSMOND;
}

/** every theme that is built (each one once) */
export const alleThemen = (): Thema[] => [...new Set([MOOSMOND, ...Object.values(THEMEN).filter((t): t is Thema => !!t)])];
