/** Ein Stand pro Planetenversuch. Nur JSON-Daten, keine Karte, keine Buchung auf permanente Konten.
 * Die Reihenfolge der Teile ist relevant. Grad und Setbonus folgen aus Stufen und Leihgaben.
 * Sim.runState() liefert einen unabhängigen Stand. Nach einer Wahl diesen Stand (inkl. Beleg)
 * speichern, nach Sieg das Ergebnis von completeStation. Nur dieses an die nächste Sim geben. */
import { ARTEFACTS, COMMANDS, MAX_LEVEL, PARTS, SPECIES, type PartId } from './data.ts';
import { PART_MAX, PERK_IDS, sanitizeBlob } from './blobprofile.ts';
import { ATTR_IDS, HERO_IDS } from './helden.ts';
import { GRAD_IDS, type PlanetGrad } from './galaxien.ts';
import { planetenAktiv, stationenVon } from './stationen.ts';
import { EVO_GRENZEN, EVO_KNOTEN, EVO_WERTE } from './skilltree/daten.ts';
import { SHOP_BY_ID, SHOP_MAX_RANG } from './sternshopWerte.ts';
import { DNA_QUELLEN } from './dna.ts';
import type { OvLauf } from './overnightBegegnungen.ts';

export const RUN_KEY = 'ab.run.v1';
export function newRunId(): string {
  return globalThis.crypto?.randomUUID?.() ?? [Date.now(), Math.random(), Math.random()].map(n => n.toString(36)).join('-');
}

// Lesen und Typdefinition zusammenhalten. Nur bekannte Felder kopieren, nie Eingabeobjekte weiterreichen.
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Ungültiger Run');
}
function record(x: unknown) {
  check(x && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype);
  return x as Record<string, unknown>;
}
function list<T>(x: unknown, read: (x: unknown) => T, max = 1024) {
  check(Array.isArray(x) && x.length <= max);
  return Array.from(x, v => read(v));
}
function unique<T>(xs: T[]) { return [...new Set(xs)]; }
function number(x: unknown, max = 1e9, min = 0) {
  check(typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max);
  return x;
}
function count(x: unknown, max = 1e9, min = 0) {
  check(Number.isInteger(x));
  return number(x, max, min);
}
function flag(x: unknown) { check(typeof x === 'boolean'); return x; }
const validToken = (x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(x);
function token(x: unknown) {
  check(validToken(x));
  return x;
}
function member<T extends string>(x: unknown, ids: readonly T[]): T {
  check(typeof x === 'string' && ids.includes(x as T));
  return x as T;
}
function key<T extends string>(x: unknown, table: Record<T, unknown>): T {
  check(typeof x === 'string' && Object.hasOwn(table, x));
  return x as T;
}
function values<K extends string>(x: unknown, names: readonly K[], read: (v: unknown) => number = number) {
  const obj = record(x);
  return Object.fromEntries(names.map(k => [k, read(obj[k])])) as Record<K, number>;
}
const part = (x: unknown) => key(x, PARTS);
const artefact = (x: unknown) => key(x, ARTEFACTS);
const grade = (x: unknown) => count(x, PART_MAX, 1);
function parts(x: unknown) {
  const out = new Map<PartId, number>();
  for (const pair of list(x, v => v)) {
    check(Array.isArray(pair) && pair.length === 2);
    out.set(part(pair[0]), grade(pair[1]));
  }
  return [...out];
}
function fighter(x: unknown) {
  const f = record(x), max = number(f.max, 1e7, 1);
  const cds: Partial<Record<PartId, number>> = {};
  for (const [k, v] of Object.entries(record(f.cds))) cds[part(k)] = number(v, 86400, -1e9);
  return { max, hp: number(f.hp, max), cds, owe: number(f.owe, 1, -1e-8), ruhe: number(f.ruhe), schild: number(f.schild) };
}

function buffs(x: unknown): OvLauf {
  const o = record(x), out: OvLauf = {};
  if (o.russbert !== undefined) out.russbert = member(o.russbert, ['tempo', 'schild'] as const);
  if (o.spiegler !== undefined) out.spiegler = member(o.spiegler, ['leihe', 'wurf'] as const);
  if (o.schatten !== undefined) out.schatten = member(o.schatten, ['schutz', 'schaden'] as const);
  for (const k of ['tick', 'tack', 'boe', 'molliTempo'] as const) if (o[k] !== undefined) out[k] = flag(o[k]);
  if (o.tempoExtra !== undefined) out.tempoExtra = number(o.tempoExtra, 1);
  if (o.molliNeu !== undefined) out.molliNeu = count(o.molliNeu, 1000);
  return out;
}

export const skillTimers = ['frauschStapel', 'frauschT', 'ueberT', 'adrenStapel', 'adrenT', 'primBonus',
  'heilT', 'konterT', 'jagdT', 'geistT', 'primBonusGeist'] as const;
export const skillCounters = ['distanz', 'apexZaehler', 'doppelZaehler', 'spezialSeit', 'spezialZaehler', 'neuUebrig'] as const;
function skillState(x: unknown) {
  const s = record(x), profil: Record<string, number> = {};
  for (const [id, n] of Object.entries(record(s.profil))) {
    const def = EVO_KNOTEN.find(k => k.effekt === id);
    check(def);
    profil[id] = count(n, def.rang);
  }
  return { profil, lazarusBenutzt: flag(s.lazarusBenutzt), ersteMutationsId: s.ersteMutationsId === null ? null : part(s.ersteMutationsId),
    zweitTeile: unique(list(s.zweitTeile, part)), ...values(s, skillCounters), ...values(s, skillTimers) };
}
function profile(x: unknown) {
  const b = record(x);
  check(b.version === 1);
  for (const p of Object.keys(record(b.parts))) part(p);
  const clean = sanitizeBlob(b);
  // Kein stiller Rückfall aufs Werksprofil bei fehlenden oder beschädigten Basiswerten.
  for (const k of ['look', 'stats', 'abilities', 'parts', 'perks'] as const) {
    const input = record(b[k]);
    for (const [id, v] of Object.entries(clean[k])) check(input[id] === v);
  }
  const mods = b.mods;
  check(Array.isArray(mods) && mods.length === clean.mods.length && clean.mods.every((m, i) => mods[i] === m));
  return clean;
}

export const zielKeys = ['heilungen', 'bossHeilungen', 'bossKampfzeit', 'bossHpPct', 'minStationHpPct', 'artefakteBoss',
  'mutationenBoss', 'eliteTag', 'eliteNacht', 'markierteKills', 'impulszyklen', 'bossPhase'] as const;
const attr = (x: unknown) => values(x, ATTR_IDS, n => count(n, MAX_LEVEL * 2));
function character(r: Record<string, unknown>) {
  const own = parts(r.parts), manaMax = number(r.manaMax), shieldMax = number(r.shieldMax);
  check(own.some(([p]) => p === 'tackle'));
  const evo = r.evo === null ? null : values(r.evo, EVO_WERTE, n => number(n, 100));
  if (evo) check(evo.abkling <= EVO_GRENZEN.abkling && evo.heilcd <= EVO_GRENZEN.heilcd);
  const shop = r.shop === null ? null : values(r.shop, Object.keys(SHOP_BY_ID) as (keyof typeof SHOP_BY_ID)[], n => count(n, SHOP_MAX_RANG));
  const splitLeft = number(r.splitLeft), companions = list(r.companions, fighter, 2);
  check((splitLeft > 0) === (companions.length > 0));
  const dnaQuellen: Partial<Record<typeof DNA_QUELLEN[number], { n: number; dna: number }>> = {};
  for (const [k, v] of Object.entries(record(r.dnaQuellen))) {
    const q = record(v);
    dnaQuellen[member(k, DNA_QUELLEN)] = { n: count(q.n), dna: count(q.dna) };
  }
  const zielZaehler = values(r.zielZaehler, zielKeys);
  check(zielZaehler.bossHpPct <= 100 && zielZaehler.minStationHpPct <= 100);
  const level = count(r.level, MAX_LEVEL, 1), xp = count(r.xp), xpNeed = count(r.xpNeed, 1e9, 1);
  check(level === MAX_LEVEL || xp < xpNeed);
  return {
    hero: member(r.hero, HERO_IDS), blob: profile(r.blob), evo, shop, command: key(r.command, COMMANDS),
    level, xp, xpNeed, xpGained: count(r.xpGained), pending: count(r.pending, MAX_LEVEL),
    levelups: list(r.levelups, n => count(n, MAX_LEVEL)), neuRotation: count(r.neuRotation),
    boni: attr(r.boni), gewaehlt: attr(r.gewaehlt), zufaelle: list(r.zufaelle, z => member(z, ATTR_IDS), MAX_LEVEL),
    perks: values(r.perks, PERK_IDS, n => count(n, 1024)), parts: own,
    partWahl: list(r.partWahl, item => {
      const o = record(item);
      return { part: part(o.part), art: member(o.art, ['neu', 'stufe']), to: grade(o.to) };
    }),
    artefacts: unique(list(r.artefacts, artefact)), pendingArtefact: list(r.pendingArtefact, item => {
      const p = record(item);
      return { a: artefact(p.a), t: number(p.t, 5) };
    }),
    ov: buffs(r.ov), ovLeih: parts(r.ovLeih), skill: r.skill === null ? null : skillState(r.skill),
    ...fighter(r), splitLeft, companions, manaMax, mana: number(r.mana, manaMax),
    shieldMax, shield: number(r.shield, shieldMax), shieldT: number(r.shieldT),
    tally: values(r.tally, ['raw', 'reduced', 'shielded', 'specials']),
    specialCd: number(r.specialCd), healCd: number(r.healCd), splitCd: number(r.splitCd), schimmerT: number(r.schimmerT),
    usedSplit: flag(r.usedSplit), healedLow: flag(r.healedLow), healCount: count(r.healCount), healLowCount: count(r.healLowCount),
    fuehlerHeilung: number(r.fuehlerHeilung), bilanz: values(r.bilanz, ['erlitten', 'schild', 'geheilt']),
    dna: count(r.dna), dnaGained: count(r.dnaGained), dnaQuellen, secretCrystals: count(r.secretCrystals),
    kills: count(r.kills), poiKills: count(r.poiKills), killedKinds: unique(list(r.killedKinds, k => key(k, SPECIES))),
    seenKinds: unique(list(r.seenKinds, k => key(k, SPECIES))), zielZaehler, kampfzeit: number(r.kampfzeit),
  };
}

export interface RunProgress {
  version: 1;
  runId: string;
  planet: string;
  grad: PlanetGrad;
  route: string[];
  stationId: string | null;
  erledigt: string[];
  rewards: { stationId: string; slot: string }[];
}
export type RunState = RunProgress & ReturnType<typeof character>;

export function startProgress(planet: string, grad: PlanetGrad, stationId?: string): RunProgress {
  const route = stationenVon(planet).map(s => s.id);
  check(route.length && (!stationId || route.includes(stationId)));
  return { version: 1, runId: newRunId(), planet, grad, route, stationId: stationId ?? route[0], erledigt: [], rewards: [] };
}

export function sanitizeRun(raw: unknown): RunState | null {
  try {
    const r = record(typeof raw === 'string' ? JSON.parse(raw) : raw);
    check(r.version === 1);
    const planet = member(r.planet, planetenAktiv()), grad = member(r.grad, GRAD_IDS);
    const ids = stationenVon(planet).map(s => s.id);
    const route = unique(list(r.route, id => member(id, ids)));
    check(route.length === ids.length && route.every((id, i) => id === ids[i]));
    const stationId = r.stationId === null ? null : member(r.stationId, route);
    const erledigt = unique(list(r.erledigt, id => member(id, route)));
    const index = stationId === null ? route.length : route.indexOf(stationId);
    check(erledigt.every((id, i) => route.indexOf(id) === index - erledigt.length + i));
    check(index < route.length || erledigt.length > 0);
    const rewards: RunProgress['rewards'] = [];
    const seen = new Set<string>();
    for (const item of list(r.rewards, record, 4096)) {
      const id = member(item.stationId, route), slot = token(item.slot);
      check(id === stationId || erledigt.includes(id));
      const receipt = route.indexOf(id) + ':' + slot;
      if (!seen.has(receipt)) rewards.push({ stationId: id, slot });
      seen.add(receipt);
    }
    return { version: 1, runId: token(r.runId), planet, grad, route, stationId, erledigt, rewards, ...character(r) };
  } catch { return null; }
}

/** Slot bezeichnet die Entscheidung (z.B. mutation), niemals das gewählte Teil. Bei null nichts gewähren. */
export function claimReward<T extends RunProgress>(run: T, runId: string, stationId: string, slot: string): T | null {
  if (run.runId !== runId || run.stationId !== stationId || run.erledigt.includes(stationId)
    || !validToken(slot) || run.rewards.some(b => b.stationId === stationId && b.slot === slot)) return null;
  return { ...run, rewards: [...run.rewards, { stationId, slot }] };
}

export interface TransitionSettings {
  heilungZwischenStationen: number;
  manaRegenZwischenStationen: number;
  cooldownsBehalten: boolean;
  buffsUeberStationen: boolean;
}
function refill(value: number, max: number, percent: number) {
  const pct = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  return Math.min(max, value + max * pct / 100);
}

/** Einmaliger Übergang inklusive Beleg. Kein Übergang bei Tod, Wiederholung oder fremdem Versuch.
 * stationId === null am Ende. Kampf-Siege führen die Teilstücke schon in Sim.stationWin zusammen. */
export function completeStation(run: RunState, runId: string, stationId: string, settings: TransitionSettings): RunState | null {
  if (run.runId !== runId || run.stationId !== stationId || run.erledigt.includes(stationId) || run.hp <= 0 || run.splitLeft > 0) return null;
  const index = run.route.indexOf(stationId);
  if (index < 0) return null;
  const next = structuredClone(run);
  next.erledigt.push(stationId);
  next.stationId = run.route[index + 1] ?? null;
  if (!next.stationId) return next;
  next.hp = refill(run.hp, run.max, settings.heilungZwischenStationen);
  next.mana = refill(run.mana, run.manaMax, settings.manaRegenZwischenStationen);
  if (!settings.cooldownsBehalten) {
    next.healCd = next.splitCd = next.specialCd = next.schimmerT = 0;
    next.cds = {};
  }
  if (!settings.buffsUeberStationen) {
    next.shield = next.shieldMax = next.shieldT = next.schild = next.ruhe = 0;
    next.ov = run.ov.molliNeu === undefined ? {} : { molliNeu: run.ov.molliNeu };
    next.ovLeih = [];
    if (next.skill) for (const k of skillTimers) next.skill[k] = 0;
  }
  return next;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const listeners = new Set<() => void>();
export function onRun(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function notify() {
  for (const fn of listeners) try { fn(); } catch { /* unabhängig vom Speichern */ }
}
export function loadRun(store: Store | null = defaultStore()): RunState | null {
  try { return sanitizeRun(store?.getItem(RUN_KEY)); } catch { return null; }
}
export function continueRun(store: Store | null = defaultStore()) {
  const run = loadRun(store);
  return run?.stationId && run.hp > 0 ? run : null;
}
/** Veraltete Kopien dürfen bereits bestätigte Entscheidungen nicht wieder öffnen. */
function writeRun(run: RunState, store: Store | null, automatic: boolean): boolean {
  try {
    const clean = sanitizeRun(run);
    if (!store || !clean) return false;
    const old = sanitizeRun(store.getItem(RUN_KEY));
    if (automatic && old && old.runId !== clean.runId) return false;
    if (old && old.runId === clean.runId) {
      if (old.planet !== clean.planet || old.grad !== clean.grad || old.kampfzeit > clean.kampfzeit
        || (old.stationId !== clean.stationId && (!old.stationId || !clean.erledigt.includes(old.stationId)))
        || old.erledigt.some((id, i) => clean.erledigt[i] !== id)
        || old.rewards.some(b => !clean.rewards.some(c => c.stationId === b.stationId && c.slot === b.slot))) return false;
    }
    store.setItem(RUN_KEY, JSON.stringify(clean));
    notify();
    return true;
  } catch { return false; }
}
export function saveRun(run: RunState, store: Store | null = defaultStore()): boolean {
  return writeRun(run, store, false);
}
export function autosaveRun(run: RunState, enabled: boolean, store: Store | null = defaultStore()): boolean {
  return enabled && writeRun(run, store, true);
}
export function clearRun(store: Store | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    store.removeItem(RUN_KEY);
    notify();
    return true;
  } catch { return false; }
}
