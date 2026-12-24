/** Gespräch 6 (Overnight 3/3): der permanente Sternenshop. Sterne kommen aus Erfolgen (freischalt.ts `punkte` ist das Sternkonto,
 * damit bleiben vorhandene Guthaben und die Lobby-Anzeige erhalten). Die gekauften Ränge stehen in `ab.sternshop.v1`:
 *   `{ version: 1, raenge: { maxHp: 0…10, schaden: …, … } }`.
 * Kaufen zieht die Sterne frisch ab (zwei Tabs können nichts doppelt kaufen) und schreibt dann den Rang; Laden bereinigt und
 * wendet nichts doppelt an – die Boni werden bei jedem `heroValues` frisch aus den Rängen gerechnet. */
import { freischalt, ladeFreischalt, onFreischalt, sterneKonto, zieheSterne } from './freischalt.ts';
import { SHOP_BY_ID, SHOP_MAX_RANG, SHOP_STATS, leereRaenge, rangKosten, type ShopRanks, type ShopStatId } from './sternshopWerte.ts';

export const SHOP_KEY = 'ab.sternshop.v1';
export { SHOP_BY_ID, SHOP_MAX_RANG, SHOP_STATS, leereRaenge, rangKosten, type ShopRanks, type ShopStatId };
export interface ShopStand { version: 1; raenge: ShopRanks }

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const leer = (): ShopStand => ({ version: 1, raenge: leereRaenge() });

/** jede Eingabe (kaputt, alt, JSON-Text) → gültiger Stand: bekannte Werte, ganze Ränge 0 … 10 */
export function sanitizeSternshop(raw: unknown): ShopStand {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return leer(); } }
    if (!obj(d) || !obj(d.raenge)) return leer();
    const out = leer();
    for (const s of SHOP_STATS) {
      const v = d.raenge[s.id];
      if (typeof v === 'number' && Number.isFinite(v)) out.raenge[s.id] = Math.min(SHOP_MAX_RANG, Math.max(0, Math.floor(v)));
    }
    return out;
  } catch { return leer(); }
}

let store: Store | null = null;
let current: ShopStand = leer();
let geladen = false;
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function lies(): ShopStand {
  let t: string | null = null;
  try { t = store?.getItem(SHOP_KEY) ?? null; } catch { t = null; }
  return t ? sanitizeSternshop(t) : (store ? leer() : current);
}
export function ladeSternshop(storage: Store | null = defaultStore()): ShopStand {
  store = storage; geladen = true; current = store ? lies() : leer();
  return current;
}
const ensure = () => { if (!geladen) ladeSternshop(); };
export const sternshopStand = (): ShopStand => { ensure(); current = lies(); return current; };
export function onSternshop(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
function schreib(next: ShopStand): void {
  current = sanitizeSternshop(next);
  try { store?.setItem(SHOP_KEY, JSON.stringify(current)); } catch { /* Speicher voll/gesperrt */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* Zuhörer brechen das Speichern nicht */ } });
}
/** die rohen Ränge 0 … 10 je Wert (für heroValues / Sim) */
export function shopRanks(s: ShopStand = sternshopStand()): ShopRanks { return { ...s.raenge }; }

export interface ShopKauf { ok: boolean; grund?: 'unbekannt' | 'max' | 'teuer'; rang: number; kosten: number; fehlt?: number; sterne: number }
/** EINEN Rang kaufen: kostet `rangKosten(id, aktuellerRang)` Sterne. Liest frisch, zieht Sterne ab und schreibt den Rang. */
export function kaufeRang(id: ShopStatId, sterne: number = sterneKonto()): ShopKauf {
  ensure();
  const def = SHOP_BY_ID[id];
  if (!def) return { ok: false, grund: 'unbekannt', rang: 0, kosten: 0, sterne };
  const s = lies();
  const rang = s.raenge[id] ?? 0;
  if (rang >= SHOP_MAX_RANG) return { ok: false, grund: 'max', rang, kosten: 0, sterne };
  const kosten = rangKosten(id, rang)!;
  if (sterne < kosten) return { ok: false, grund: 'teuer', rang, kosten, fehlt: kosten - sterne, sterne };
  if (!zieheSterne(kosten)) {
    const jetzt = sterneKonto();
    return { ok: false, grund: 'teuer', rang, kosten, fehlt: Math.max(0, kosten - jetzt), sterne: jetzt };
  }
  const frisch = lies();
  const neu: ShopStand = { version: 1, raenge: { ...frisch.raenge, [id]: Math.min(SHOP_MAX_RANG, (frisch.raenge[id] ?? 0) + 1) } };
  schreib(neu);
  return { ok: true, rang: neu.raenge[id], kosten, sterne: sterneKonto() };
}

export interface ShopZeile { def: (typeof SHOP_STATS)[number]; rang: number; max: number; kosten: number | null; kaufbar: boolean; naechsteWirkung: string }
/** Zeilen für die Shop-Seite: Rang, nächster Preis, kaufbar? (rein aus Stand + Sternen) */
export function shopZeilen(sterne: number = sterneKonto(), s: ShopStand = sternshopStand()): ShopZeile[] {
  return SHOP_STATS.map((def) => {
    const rang = s.raenge[def.id] ?? 0, kosten = rang >= SHOP_MAX_RANG ? null : rangKosten(def.id, rang);
    return { def, rang, max: SHOP_MAX_RANG, kosten, kaufbar: kosten !== null && sterne >= kosten, naechsteWirkung: def.proRang };
  });
}

/** Sternenkonto (frisch aus dem Freischalt-Speicher) */
export const sterne = (): number => sterneKonto();
export { onFreischalt };
