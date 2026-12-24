/** Orts-Kreaturen. Nur updatePois/resetPois ändern die gespeicherte Liste. */
import { hasVariants, type ModId, type VariantId } from './aliens.ts';
import { BASE_SPECIES, type Species } from './data.ts';
import { cleanMods, cleanText, freeSpot, freshId, LIMITS, sameSet } from './encounters.ts';
import { WERK_LAYOUT } from './layout.ts';
import { PLANET_IDS } from './planetprofile.ts';

export interface PoiDef {
  id: string;
  name: string;
  planet: (typeof PLANET_IDS)[number] | '*';
  x: number;
  z: number;
  enabled: boolean;
  species: Species;
  count: number;
  level: number;
  variant: VariantId | null;
  mods: ModId[];
  hpMul: number;
  dmgMul: number;
  sizeMul: number;
  xpMul: number;
  aggroRadius: number;
  leashRadius: number;
  displayName?: string;
}

export const POI_KEY = 'ab.pois.v1';
export const POI_LIMIT = 20;
export const POND_POI_ID = 'leuchtteich';
const pond = WERK_LAYOUT.pond!;
export const FACTORY_POIS: readonly PoiDef[] = Object.freeze([{
  id: POND_POI_ID, name: 'Leuchtteich', planet: 'moosmond', enabled: true,
  x: pond.x, z: pond.z + pond.r + 1.05, species: 'schimmerlaeufer' as const,
  count: 1, level: 2, variant: null, mods: [], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1,
  aggroRadius: 3.5, leashRadius: 8, displayName: 'Leuchtteich-Wächter',
}]);
Object.freeze(FACTORY_POIS[0].mods);
Object.freeze(FACTORY_POIS[0]);

const copy = (list: readonly PoiDef[]) => list.map(p => ({ ...p, mods: [...p.mods] }));
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const mul = (v: unknown) => num(v, ...LIMITS.mul, 1);

export function sanitizePois(raw: unknown): PoiDef[] {
  try {
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(list)) return copy(FACTORY_POIS);
    const out: PoiDef[] = [], ids = new Set<string>();
    for (const p of list) {
      if (!p || typeof p.species !== 'string' || !Object.hasOwn(BASE_SPECIES, p.species)) continue;
      if (p.planet !== '*' && !PLANET_IDS.includes(p.planet)) continue;
      const id = freshId(ids, typeof p.id === 'string' && p.id ? p.id : 'ort');
      ids.add(id);
      const species = p.species as Species;
      const variant = hasVariants(species) && ['hypnose', 'blutung', 'elite'].includes(p.variant) ? p.variant : null;
      const displayName = cleanText(p.displayName, LIMITS.name, '');
      const aggroRadius = num(p.aggroRadius, 2, 10, 4);
      out.push({
        id, name: cleanText(p.name, LIMITS.name, 'Neuer Ort'), planet: p.planet, enabled: p.enabled !== false,
        ...freeSpot(p.x, p.z), species, count: Math.round(num(p.count, 1, 3, 1)), level: Math.round(num(p.level, 1, 10, 1)),
        variant, mods: cleanMods(p.mods), hpMul: mul(p.hpMul), dmgMul: mul(p.dmgMul), sizeMul: mul(p.sizeMul), xpMul: mul(p.xpMul),
        aggroRadius, leashRadius: num(p.leashRadius, aggroRadius, 15, Math.max(8, aggroRadius)),
        ...(displayName ? { displayName } : {}),
      });
      if (out.length === POI_LIMIT) break;
    }
    return out;
  } catch { return copy(FACTORY_POIS); }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let current = copy(FACTORY_POIS);
const listeners = new Set<() => void>();

/** Beim Start laden. Ohne Speicher gilt das Werk. */
export function ladePois(storage?: Store | null): PoiDef[] {
  store = null;
  try {
    store = storage === undefined ? globalThis.localStorage ?? null : storage;
    current = sanitizePois(store?.getItem(POI_KEY));
  } catch { current = copy(FACTORY_POIS); }
  return currentPois();
}

/** Kopie für den Editor, einschließlich ausgeschalteter Orte. */
export const currentPois = () => copy(current);
export const poisFuer = (planet: string) => copy(current.filter(p => p.enabled && (p.planet === '*' || p.planet === planet)));

function persist(list: PoiDef[]) {
  current = list;
  try {
    if (sameSet(current, FACTORY_POIS)) store?.removeItem(POI_KEY);
    else store?.setItem(POI_KEY, JSON.stringify(current));
  } catch { /* Bei gesperrtem Speicher gilt die Änderung für diese Sitzung. */ }
  listeners.forEach(fn => { try { fn(); } catch { /* unabhängig voneinander */ } });
  return currentPois();
}

export function updatePois(fn: (draft: PoiDef[]) => PoiDef[] | void): PoiDef[] {
  const draft = currentPois();
  let next: PoiDef[] | void;
  try { next = fn(draft); } catch { return currentPois(); }
  return persist(sanitizePois(Array.isArray(next) ? next : draft));
}

export const resetPois = () => persist(copy(FACTORY_POIS));
export function onPois(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
