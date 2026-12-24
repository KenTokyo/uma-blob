/** Gespräch 8, Schritt 2: a map of the editor (src/game/karte.ts) becomes the level that plays (src/game/layout.ts). Pure data – no DOM, no three.
 *
 * - `layoutAus(karte)` → the `LayoutData` of that map (cell centres in world units, sizes, the shore cells of the water as obstacles).
 * - `spieleKarte(karte | null)` → sets the level (null = the factory level, exactly as before) and gives back the key (`LAYOUT_KEY`).
 *   The Sim calls it when it is given `opts.karte` (src/game/sim.ts); the picture rebuilds the world when the key changed (src/game/game.ts).
 * - `karteFuer(planetId)` → the map the planet plays (`aktiveKarte`) – what game.ts hands the Sim at the start of a run.
 * - `bodenHier(x, z)` → the `BodenInfo` under a point (null on the factory level / outside the field) – the Sim's ground effects. */
import { FELS_MASS, ZELLE, aktiveKarte, halfOf, landeplatzOf, weltPos, BODEN_INFO, BODEN_LIST, BODEN_ZEICHEN, type BodenInfo, type Boden, type Karte } from './karte.ts';
import { standardStationKarte } from './stationkarten.ts';
import { groundChar, setLayout, LAYOUT_KEY, type LayoutData, type Obstacle } from './layout.ts';

/** a small, stable hash of a text (the key of a map's content) */
function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
/** 0–1, stable per cell */
const cellRand = (cx: number, cz: number, k = 0) => { const v = Math.sin(cx * 127.1 + cz * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };

/** the level of a map */
export function layoutAus(k: Karte): LayoutData {
  const { halfX, halfZ } = halfOf(k);
  const at = (o: { cx: number; cz: number }) => weltPos(k, o.cx, o.cz);
  const d: LayoutData = {
    key: `karte:${k.breite}x${k.hoehe}:${hash(JSON.stringify({ b: k.boden, o: k.objekte }))}`,
    halfX, halfZ, landing: at(landeplatzOf(k)), pond: null, caterpillar: null,
    meteors: [], plants: [], stalks: [], boulders: [], stones: [], snares: [], deko: [], secrets: [], spawns: [],
    grid: { breite: k.breite, hoehe: k.hoehe, cell: ZELLE, rows: [...k.boden] }, extra: [],
  };
  for (const o of k.objekte) {
    const p = at(o);
    switch (o.typ) {
      case 'sporenpflanze': { const s = 0.95 + cellRand(o.cx, o.cz) * 0.35; d.plants.push({ x: p.x, z: p.z, s, r: s * 0.8, seed: (o.cx * 31 + o.cz * 17) % 97 }); break; }
      case 'strahlstein': d.stones.push(p); break;
      case 'fangpflanze': d.snares.push(p); break;
      case 'stengel': d.stalks.push([p.x, p.z, 0.85 + cellRand(o.cx, o.cz, 1) * 0.35]); break;
      case 'felsen': d.boulders.push([p.x, p.z, FELS_MASS[o.groesse]]); break;
      case 'deko': d.deko.push({ x: p.x, z: p.z, art: o.art, seed: (o.cx * 13 + o.cz * 7) % 89 }); break;
      // the editor's cell is the middle of the body; layout.ts counts from its head end (werkskarte puts it at CATERPILLAR + (1, -0.4))
      case 'raupe': d.caterpillar = { x: p.x - 1, z: p.z + 0.4 }; break;
      case 'meteor': d.meteors.push({ x: p.x, z: p.z, artefact: o.artefakt }); break;
      case 'spawn': d.spawns.push({ x: p.x, z: p.z, arten: [...o.arten], anzahl: o.anzahl, stufe: o.stufe }); break;
      case 'geheimnis': d.secrets.push({ id: o.id, x: p.x, z: p.z, cx: o.cx, cz: o.cz, aussehen: o.aussehen, sichtbarkeit: o.sichtbarkeit, text: o.text, belohnung: o.belohnung, menge: o.menge, artefakt: o.artefakt }); break;
      default: break;
    }
  }
  // water: walkers go round its shore cells (a circle round each covers the cell), fliers cross
  const wet = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < k.breite && cz < k.hoehe && k.boden[cz][cx] === 'w';
  const shore: Obstacle[] = [];
  for (let cz = 0; cz < k.hoehe; cz++) for (let cx = 0; cx < k.breite; cx++) {
    if (!wet(cx, cz)) continue;
    const inner = wet(cx - 1, cz) && wet(cx + 1, cz) && wet(cx, cz - 1) && wet(cx, cz + 1);
    if (inner) continue;
    const p = weltPos(k, cx, cz);
    shore.push({ x: p.x, z: p.z, r: ZELLE * 0.72, low: true });
  }
  d.extra = shore;
  return d;
}

/** set the level of a map (null = the factory level); gives back the key of what plays now */
export function spieleKarte(k: Karte | null): string {
  setLayout(k ? layoutAus(k) : null);
  return LAYOUT_KEY;
}

/** the map a planet plays (null = the factory map). Mit Station: eigene GM-Karte `planet::station`, sonst die erzeugte Stationskarte. */
export function karteFuer(planetId: string, stationId?: string | null): Karte | null {
  if (!stationId) return aktiveKarte(planetId);
  const eigen = aktiveKarte(`${planetId}::${stationId}`);
  if (eigen) return eigen;
  return standardStationKarte(planetId, stationId);
}

const INFO_BY_CHAR: Record<string, BodenInfo> = Object.fromEntries(BODEN_LIST.map((b: Boden) => [BODEN_ZEICHEN[b], BODEN_INFO[b]]));
/** what the ground under a point does (null on the factory level and outside the field) */
export function bodenHier(x: number, z: number): BodenInfo | null {
  const c = groundChar(x, z);
  return c ? INFO_BY_CHAR[c] ?? null : null;
}
