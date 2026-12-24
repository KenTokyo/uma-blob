/** Auftrag 006 Schritt 1: Auflösung der NPC-Begegnungen und ihre Mechaniken (Chance, Häufigkeit, Voraussetzung, Kauf, Belohnung).
 *
 * - `loeseBegegnung` prüft Zeitpunkt/Voraussetzung, Höchstzahl (Häufigkeit `besuch` | `run` | `spielstand`) und würfelt die Chance
 *   deterministisch aus Seed + Besuchsschlüssel. Die Chance wird einmal je passendem Besuch ausgewertet; erscheint kein NPC, ist
 *   `weiter: true` (direkter „Weiter“-Knopf, kein Kaufzwang).
 * - `npcKaufen` nutzt die vorhandenen Währungen: DNA (`gibDnaAus`), Sterne (`zieheSterne`), Kristalle (`freischalt`); Heilung wirkt
 *   im laufenden Blob, Artefakte kommen in `sim.artefacts`. Zu wenig Guthaben oder volle Leben ziehen nichts ab.
 * - `npcBelohnungAbholen` vergibt DNA/Kristalle/Sterne (`gibDna`, `bucheKristalle`, `gibSterne`) und Freischaltungen über die
 *   vorhandenen Wege (Planet/Mod in `freischalt`, Spieler-Mutation im NPC-Stand, Archiv über `ArchivLauf`) – einmalig je
 *   Spielstand/Run gespeichert unter `ab.stationen.npc.v1`; Wiederholung/Farmen gibt nichts erneut.
 * - Voraussetzungen: Planet/Boss abgeschlossen, Mutation frei (`freischalt.mods`), Mutation/Archiv bekannt (`archiv`/NPC-Stand). */
import type { PartId, ArtefactId } from './data.ts';
import { ArchivLauf, isKreatur, isMutation, kreaturBekannt, mutationBekannt } from './archiv.ts';
import { dnaKonto, gibDna, gibDnaAus, planetBesiegt } from './dna.ts';
import { aendereFreischalt, bucheKristalle, gibSterne, lobbyWerte, modFrei, sterneKonto, zieheSterne } from './freischalt.ts';
import type { Sim } from './sim.ts';
import { ovGewaehlt, ovOptionen, ovVoraussetzung, ovWaehle, type OvOption, type OvWahlErgebnis } from './overnightBegegnungen.ts';
import {
  begegnungById, begegnungenFuerStationEffektiv, npcById, planetAbgeschlossen, type VorschauBegegnungInfo,
} from './stationen.ts';
import {
  leereBelohnung, keineFreischaltung, npcChanceTrifft, npcEffektiv, voraussetzungText, istArtefaktId,
  type NpcBegegnung, type NpcBelohnung, type NpcDef, type NpcFreischaltung, type NpcHaeufigkeit, type NpcVoraussetzung, type NpcWare, type NpcWaehrung, type NpcZeitpunkt,
} from './npcs.ts';

export const NPC_STAND_KEY = 'ab.stationen.npc.v1';
export interface NpcStand { version: 1; erschienen: Record<string, number>; belohnt: Record<string, number>; mutationen: string[]; /** außerhalb eines Laufs gekaufte Artefakte für den nächsten Lauf */ artefakte: string[] }
const leer = (): NpcStand => ({ version: 1, erschienen: {}, belohnt: {}, mutationen: [], artefakte: [] });
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null, current: NpcStand = leer(), geladen = false;
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const ensures = () => { if (!geladen) ladeNpcStand(); };
const visitCache = new Map<string, NpcErgebnis>();

export function sanitizeNpcStand(raw: unknown): NpcStand {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return leer(); } }
    if (!obj(d)) return leer();
    const out = leer();
    if (obj(d.erschienen)) for (const [k, v] of Object.entries(d.erschienen)) if (typeof v === 'number' && Number.isFinite(v) && k.length <= 180) out.erschienen[k] = Math.max(0, Math.round(v));
    if (obj(d.belohnt)) for (const [k, v] of Object.entries(d.belohnt)) if (typeof v === 'number' && Number.isFinite(v) && k.length <= 180) out.belohnt[k] = Math.max(0, Math.round(v));
    if (Array.isArray(d.mutationen)) out.mutationen = [...new Set(d.mutationen.filter((x): x is string => typeof x === 'string' && isMutation(x)))];
    if (Array.isArray(d.artefakte)) out.artefakte = [...new Set(d.artefakte.filter((x): x is string => typeof x === 'string' && istArtefaktId(x)))];
    return out;
  } catch { return leer(); }
}
export function ladeNpcStand(storage: Store | null = defaultStore()): NpcStand {
  store = storage; geladen = true;
  let text: string | null = null;
  try { text = store?.getItem(NPC_STAND_KEY) ?? null; } catch { text = null; }
  current = text ? sanitizeNpcStand(text) : leer();
  visitCache.clear();
  return copy(current);
}
export const npcStand = (): NpcStand => { ensures(); return copy(current); };
export function npcStandZurueck(): NpcStand { ensures(); current = leer(); visitCache.clear(); persist(); return copy(current); }
export function onNpcStand(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
function persist() {
  try {
    if (!Object.keys(current.erschienen).length && !Object.keys(current.belohnt).length && !current.mutationen.length && !current.artefakte.length) store?.removeItem(NPC_STAND_KEY);
    else store?.setItem(NPC_STAND_KEY, JSON.stringify(current));
  } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* Zuhörer */ } });
}
function aendereStand(fn: (d: NpcStand) => void) {
  ensures(); const d = copy(current); fn(d); current = sanitizeNpcStand(d); persist();
}
export const freigeschalteteMutationen = (): string[] => { ensures(); return [...current.mutationen]; };
/** außerhalb eines Laufs gekaufte Artefakte (Startgeschenk für den nächsten Lauf) */
export const npcStartArtefakte = (): string[] => { ensures(); return [...current.artefakte]; };
/** nimmt die Startartefakte für einen neuen Spieler-Lauf einmalig heraus */
export function verbraucheNpcStartArtefakte(): ArtefactId[] {
  ensures(); if (!current.artefakte.length) return [];
  const out = [...current.artefakte] as ArtefactId[];
  aendereStand((d) => { d.artefakte = []; });
  return out;
}

export interface NpcKontext {
  /** Seed des Laufs (deterministische Chance) */
  seed?: number;
  /** Lauf-ID für „einmal pro Run“ und einmalige Belohnungen */
  runId?: string;
  /** eindeutiger Besuchsschlüssel (Station/Kampf/Zeitpunkt); fehlt: aus Station, Begegnung, Zeitpunkt und Seed gebildet */
  visitKey?: string;
  /** Zeitpunkt, an dem die Begegnung ausgelöst wird; muss zum Eintrag passen (fehlt = egal) */
  zeitpunkt?: NpcZeitpunkt;
  /** laufende Sim (für Kauf von Heilung/Artefakten und Voraussetzung Mutation im Lauf) */
  sim?: Sim | null;
  planet?: string;
  stationId?: string;
}
export interface NpcErgebnis {
  erscheint: boolean;
  weiter: true;
  aktion: 'dialog' | 'weiter';
  grund: 'ok' | 'chance' | 'voraussetzung' | 'limit' | 'zeitpunkt' | 'kein-npc' | 'unbekannt';
  begegnungId: string;
  stationId: string;
  zeitpunkt: NpcZeitpunkt | null;
  chance: number;
  voraussetzungErfuellt: boolean;
  npc: NpcDef | null;
  begegnung: NpcBegegnung | null;
  visitKey: string;
}
const keinErgebnis = (grund: NpcErgebnis['grund'], visitKey = '', b?: NpcBegegnung | null): NpcErgebnis => ({
  erscheint: false, weiter: true, aktion: 'weiter', grund, begegnungId: b?.id ?? '', stationId: b?.stationId ?? '', zeitpunkt: b?.zeitpunkt ?? null,
  chance: b?.chance ?? 0, voraussetzungErfuellt: false, npc: null, begegnung: b ? copy(b) : null, visitKey,
});

/** Voraussetzung prüfen (nutzt vorhandene Freischaltung/Archiv/DNA-Siege + NPC-Stand) */
export function pruefeVoraussetzung(v: NpcVoraussetzung, ctx: NpcKontext = {}): boolean {
  switch (v.art) {
    case 'keine': return true;
    case 'planetAbgeschlossen': return planetAbgeschlossen(v.id) || planetBesiegt(v.id);
    case 'bossBesiegt': return planetAbgeschlossen(v.id) || planetBesiegt(v.id);
    case 'modFrei': return modFrei(v.id);
    case 'mutationBekannt': {
      const id = v.id;
      if (!isMutation(id)) return false;
      if (mutationBekannt(id)) return true;
      if ((ctx.sim?.parts as Map<string, number> | undefined)?.has(id)) return true;
      ensures(); return current.mutationen.includes(id);
    }
    case 'archivBekannt':
      if (isKreatur(v.id)) return kreaturBekannt(v.id);
      if (isMutation(v.id)) return mutationBekannt(v.id);
      return false;
    default: return true;
  }
}

/** wirksamen NPC + Begegnung holen (mit Überschreibungen der Begegnung) */
export function npcFuerBegegnung(bOrId: NpcBegegnung | string): { begegnung: NpcBegegnung; npc: NpcDef } | null {
  const b = typeof bOrId === 'string' ? begegnungById(bOrId) : bOrId;
  if (!b) return null;
  const n = npcById(b.npcId); if (!n) return null;
  return { begegnung: copy(b), npc: npcEffektiv(n, b) };
}

/** Chance/Häufigkeit auswerten; Ergebnis für denselben Besuchsschlüssel ist stabil. */
export function loeseBegegnung(encOrId: NpcBegegnung | string, ctx: NpcKontext = {}): NpcErgebnis {
  ensures();
  const pair = npcFuerBegegnung(encOrId);
  const b = pair?.begegnung ?? null;
  if (!pair || !b) return keinErgebnis('unbekannt');
  if (ctx.zeitpunkt && ctx.zeitpunkt !== b.zeitpunkt) return { ...keinErgebnis('zeitpunkt', '', b), zeitpunkt: b.zeitpunkt };
  const visitKey = ctx.visitKey || `${ctx.runId ?? 'stand'}:${ctx.stationId ?? b.stationId}:${b.id}:${ctx.zeitpunkt ?? b.zeitpunkt}`;
  const cacheKey = `${ctx.seed ?? 0}|${b.id}|${visitKey}`;
  const cached = visitCache.get(cacheKey); if (cached) return copy(cached);
  // Voraussetzung: keine Auslosung, wenn nicht erfüllt (Overnight 01: z. B. Schraub braucht ein gefundenes Artefakt)
  if (!pruefeVoraussetzung(b.voraussetzung, ctx) || !ovVoraussetzung(b.id, ctx.sim ?? null)) {
    return { ...keinErgebnis('voraussetzung', visitKey, b), npc: null };
  }
  const base: NpcErgebnis = { ...keinErgebnis('chance', visitKey, b), voraussetzungErfuellt: true, npc: null };
  // Häufigkeit: einmal pro Run/Spielstand nur, wenn der NPC schon einmal erschien
  let limitKey: string | null = null;
  if (b.haeufigkeit === 'run') limitKey = `run:${ctx.runId ?? visitKey}:${b.id}`;
  else if (b.haeufigkeit === 'spielstand') limitKey = `stand:${b.id}`;
  if (limitKey && current.erschienen[limitKey]) {
    const res: NpcErgebnis = { ...base, erscheint: false, aktion: 'weiter', grund: 'limit' };
    visitCache.set(cacheKey, res); return copy(res);
  }
  const treffer = npcChanceTrifft(b.chance, ctx.seed ?? 0, `${b.id}|${visitKey}`);
  if (!treffer) {
    const res: NpcErgebnis = { ...base, erscheint: false, aktion: 'weiter', grund: 'chance' };
    visitCache.set(cacheKey, res); return copy(res);
  }
  if (limitKey) aendereStand((d) => { d.erschienen[limitKey!] = Date.now(); });
  const res: NpcErgebnis = { ...base, erscheint: true, aktion: 'dialog', grund: 'ok', npc: pair.npc };
  visitCache.set(cacheKey, res); return copy(res);
}

export interface NpcKaufErgebnis {
  ok: boolean;
  grund?: 'unbekannt' | 'kein-npc' | 'teuer' | 'nur-im-lauf' | 'voll' | 'schon-da' | 'nicht-erlaubt' | 'falsche-funktion';
  ware: NpcWare | null;
  preis: number;
  waehrung: NpcWaehrung | null;
  kontostand: number | null;
  text: string;
}
function waehrungStand(w: NpcWaehrung): number {
  if (w === 'dna') return dnaKonto();
  if (w === 'sterne') return sterneKonto();
  return lobbyWerte().kristalle;
}
function zahle(w: NpcWaehrung, preis: number): boolean {
  if (!(preis >= 0)) return false;
  if (preis === 0) return true;
  if (w === 'dna') return gibDnaAus(preis);
  if (w === 'sterne') return zieheSterne(preis);
  const have = lobbyWerte().kristalle;
  if (have < preis) return false;
  aendereFreischalt((d) => { const bal = d.kristalle ?? lobbyWerte().kristalle; d.kristalle = Math.max(0, bal - preis); });
  return true;
}
/** Kauf einer Ware (freiwillig); erst prüfen, dann bezahlen, dann wirken – bei Fehler wird nichts abgezogen. */
export function npcKaufen(npcOrEnc: NpcDef | NpcBegegnung | string, wareId: string, ctx: NpcKontext = {}): NpcKaufErgebnis {
  let npc: NpcDef | null = null;
  if (typeof npcOrEnc === 'string') {
    const viaEnc = begegnungById(npcOrEnc);
    if (viaEnc) npc = npcFuerBegegnung(viaEnc)?.npc ?? null;
    else { const viaNpc = npcById(npcOrEnc); npc = viaNpc ? copy(viaNpc) : null; }
  } else if ('funktion' in npcOrEnc) npc = copy(npcOrEnc);
  else npc = npcFuerBegegnung(npcOrEnc)?.npc ?? null;
  if (!npc) return { ok: false, grund: 'kein-npc', ware: null, preis: 0, waehrung: null, kontostand: null, text: 'NPC nicht gefunden.' };
  if (npc.funktion !== 'haendler' && npc.funktion !== 'artefakt') return { ok: false, grund: 'falsche-funktion', ware: null, preis: 0, waehrung: null, kontostand: null, text: 'Dieser NPC verkauft nichts.' };
  const ware = npc.sortiment.find((w) => w.id === wareId) ?? null;
  if (!ware) return { ok: false, grund: 'unbekannt', ware: null, preis: 0, waehrung: null, kontostand: null, text: 'Ware nicht gefunden.' };
  const sim = ctx.sim ?? null;
  if (ware.art === 'heilung') {
    if (!sim) return { ok: false, grund: 'nur-im-lauf', ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: waehrungStand(ware.waehrung), text: 'Heilung gibt es nur im Lauf.' };
    if (!sim.blobs.some((b) => b.alive && b.hp < b.max)) return { ok: false, grund: 'voll', ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: waehrungStand(ware.waehrung), text: 'Alles Leben ist schon voll.' };
  } else if (ware.art === 'artefakt') {
    const a = ware.wert as ArtefactId;
    if (sim) {
      if (sim.artefacts.has(a)) return { ok: false, grund: 'schon-da', ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: waehrungStand(ware.waehrung), text: 'Das Artefakt trägt der Blob schon.' };
      if (sim.station && !sim.station.artefakte.includes(a)) return { ok: false, grund: 'nicht-erlaubt', ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: waehrungStand(ware.waehrung), text: 'Dieses Artefakt ist auf der Station nicht erlaubt.' };
    } else if (npcStand().artefakte.includes(a)) {
      return { ok: false, grund: 'schon-da', ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: waehrungStand(ware.waehrung), text: 'Dieses Artefakt wartet schon auf deinen nächsten Lauf.' };
    }
  }
  const vorher = waehrungStand(ware.waehrung);
  if (vorher < ware.preis || !zahle(ware.waehrung, ware.preis)) {
    return { ok: false, grund: 'teuer', ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: vorher, text: `Zu wenig ${ware.waehrung === 'dna' ? 'DNA' : ware.waehrung === 'sterne' ? 'Sterne' : 'Kristalle'}.` };
  }
  let zusatz = '';
  if (ware.art === 'heilung') {
    const prozent = Number(ware.wert) / 100;
    for (const b of sim!.blobs) if (b.alive && b.hp < b.max) {
      const vor = b.hp, menge = Math.max(1, Math.round(b.max * prozent));
      b.hp = Math.min(b.max, vor + menge);
      sim!.messung?.heilung('Händler', menge, b.hp - vor, !b.main);
    }
  } else if (ware.art === 'artefakt') {
    const a = ware.wert as ArtefactId;
    if (sim) sim.artefacts.add(a);
    else { aendereStand((d) => { if (!d.artefakte.includes(a)) d.artefakte.push(a); }); zusatz = ' – für den nächsten Lauf gutgeschrieben'; }
  } else if (ware.art === 'dna') {
    const menge = Math.round(Number(ware.wert)); gibDna(menge); zusatz = ` · +${menge} DNA`;
  } else if (ware.art === 'kristalle') {
    const menge = Math.round(Number(ware.wert)); bucheKristalle(menge); zusatz = ` · +${menge} Kristalle`;
  }
  return { ok: true, ware: copy(ware), preis: ware.preis, waehrung: ware.waehrung, kontostand: waehrungStand(ware.waehrung), text: `${ware.name} gekauft${zusatz}.` };
}

export interface NpcBelohnungErgebnis {
  ok: boolean;
  grund?: 'unbekannt' | 'leer' | 'schon';
  begegnungId: string;
  npc: NpcDef | null;
  belohnung: NpcBelohnung;
  freischaltung: NpcFreischaltung;
  text: string;
}
function wendeFreischaltungAn(f: NpcFreischaltung): boolean {
  if (f.art === 'keine') return true;
  if (f.art === 'planet') {
    if (!f.id) return false;
    aendereFreischalt((d) => { d.planeten[f.id] = true; });
    return true;
  }
  if (f.art === 'mod') {
    if (!f.id) return false;
    aendereFreischalt((d) => { if (d.mods !== null && !d.mods.includes(f.id as never)) d.mods = [...d.mods, f.id as never]; });
    return true;
  }
  if (f.art === 'mutation') {
    if (!isMutation(f.id)) return false;
    aendereStand((d) => { if (!d.mutationen.includes(f.id)) d.mutationen.push(f.id); });
    return true;
  }
  if (f.art === 'archiv') {
    try {
      if (isKreatur(f.id)) {
        const enemy: Record<string, unknown> = { id: 1, sp: f.id === 'boss' ? 'panzer' : f.id === 'elite' ? 'nippel' : 'zwick', tune: {}, dummy: false, mini: false, boss: f.id === 'boss', brood: false, unique: {} };
        if (f.id === 'elite') enemy.unique = { elite: true };
        else if (f.id === 'boss') enemy.boss = true;
        else enemy.tune = { typ: f.id };
        const fake = { enemies: [enemy], parts: new Map() };
        const lauf = new ArchivLauf();
        lauf.feed(fake as never, [{ e: 'spawn', id: 1 }, { e: 'kill', id: 1 }]);
        lauf.ende(fake as never);
        return true;
      }
      if (isMutation(f.id)) {
        const fake = { enemies: [], parts: new Map<string, number>([[f.id, 1]]) };
        const lauf = new ArchivLauf();
        lauf.frame(fake as never);
        lauf.ende(fake as never);
        return true;
      }
      return false;
    } catch { return false; }
  }
  return false;
}
function belohnungKey(b: NpcBegegnung, npc: NpcDef, ctx: NpcKontext): string | null {
  return npc.einmalig ? (b.haeufigkeit === 'run' ? `run:${ctx.runId ?? 'stand'}:${b.id}` : `stand:${b.id}`) : null;
}
/** Ist die Belohnung/Freischaltung dieses NPCs noch abholbar? (für Dialog-Knöpfe; ändert nichts) */
export function npcBelohnungStatus(bOrId: NpcBegegnung | string, ctx: NpcKontext = {}): { hat: boolean; offen: boolean; key: string | null } {
  ensures(); const pair = npcFuerBegegnung(bOrId);
  if (!pair) return { hat: false, offen: false, key: null };
  const { begegnung: b, npc } = pair;
  const hat = npc.belohnung.dna > 0 || npc.belohnung.kristalle > 0 || npc.belohnung.sterne > 0 || npc.freischaltung.art !== 'keine';
  const key = belohnungKey(b, npc, ctx);
  return { hat, offen: hat && (!key || !current.belohnt[key]), key };
}
/** Belohnung/Freischaltung eines NPCs abholen – einmalig (Standard bei Blobs) je Spielstand bzw. Run; sonst nichts. */
export function npcBelohnungAbholen(bOrId: NpcBegegnung | string, ctx: NpcKontext = {}): NpcBelohnungErgebnis {
  ensures();
  const pair = npcFuerBegegnung(bOrId);
  if (!pair) return { ok: false, grund: 'unbekannt', begegnungId: typeof bOrId === 'string' ? bOrId : bOrId.id, npc: null, belohnung: leereBelohnung(), freischaltung: keineFreischaltung(), text: 'NPC nicht gefunden.' };
  const { begegnung: b, npc } = pair;
  const hatBelohnung = npc.belohnung.dna > 0 || npc.belohnung.kristalle > 0 || npc.belohnung.sterne > 0 || npc.freischaltung.art !== 'keine';
  if (!hatBelohnung) return { ok: false, grund: 'leer', begegnungId: b.id, npc, belohnung: copy(npc.belohnung), freischaltung: copy(npc.freischaltung), text: 'Dieser NPC hat nichts Einmaliges.' };
  const key = belohnungKey(b, npc, ctx);
  if (key && current.belohnt[key]) {
    return { ok: false, grund: 'schon', begegnungId: b.id, npc, belohnung: copy(npc.belohnung), freischaltung: copy(npc.freischaltung), text: 'Diese Belohnung wurde schon abgeholt.' };
  }
  // Freischaltung vorher prüfen (nichts halb auszahlen)
  if (npc.freischaltung.art === 'planet' && !npc.freischaltung.id) return { ok: false, grund: 'unbekannt', begegnungId: b.id, npc, belohnung: copy(npc.belohnung), freischaltung: copy(npc.freischaltung), text: 'Freischaltung ungültig.' };
  if (npc.belohnung.dna > 0) gibDna(npc.belohnung.dna);
  if (npc.belohnung.kristalle > 0) bucheKristalle(npc.belohnung.kristalle);
  if (npc.belohnung.sterne > 0) gibSterne(npc.belohnung.sterne);
  wendeFreischaltungAn(npc.freischaltung);
  if (key) aendereStand((d) => { d.belohnt[key] = Date.now(); });
  const parts: string[] = [];
  if (npc.belohnung.dna) parts.push(`+${npc.belohnung.dna} DNA`);
  if (npc.belohnung.kristalle) parts.push(`+${npc.belohnung.kristalle} Kristalle`);
  if (npc.belohnung.sterne) parts.push(`+${npc.belohnung.sterne} Sterne`);
  if (npc.freischaltung.art !== 'keine') parts.push(npc.freischaltung.text || 'Freischaltung erhalten');
  return { ok: true, begegnungId: b.id, npc, belohnung: copy(npc.belohnung), freischaltung: copy(npc.freischaltung), text: parts.join(' · ') || 'Erledigt.' };
}

/** alle Begegnungen einer Station mit wirksamem NPC und Voraussetzungs-Text (für Schritt 3) */
export function begegnungenAnStation(stationId: string, zeitpunkt?: NpcZeitpunkt): { begegnung: NpcBegegnung; npc: NpcDef; voraussetzungText: string }[] {
  return begegnungenFuerStationEffektiv(stationId, zeitpunkt).map(({ begegnung, npc }) => ({ begegnung, npc, voraussetzungText: voraussetzungText(begegnung.voraussetzung) }));
}


// ---------------------------------------------------------------- Overnight 01 (Teil 03): Entscheidungen der 8 besonderen Begegnungen
/** Optionen einer Overnight-Begegnung für den Dialog (leer bei allen anderen Begegnungen) */
export function npcOvernightOptionen(b: NpcBegegnung, ctx: NpcKontext = {}): OvOption[] {
  return ovOptionen(b.id, ctx.sim ?? null, ctx.visitKey ?? '');
}
/** schon gewählte Option dieses Besuchs (null = noch offen) */
export function npcOvernightGewaehlt(b: NpcBegegnung, ctx: NpcKontext = {}): string | null {
  return ovGewaehlt(ctx.visitKey ?? '', b.id);
}
/** eine Option wählen: einmal je Besuch, Wirkung sofort im Lauf (Sim) oder nach dem Sieg */
export function npcOvernightWaehlen(b: NpcBegegnung, optionId: string, ctx: NpcKontext = {}): OvWahlErgebnis {
  return ovWaehle(b.id, optionId, { sim: ctx.sim ?? null, visitKey: ctx.visitKey ?? '' });
}
