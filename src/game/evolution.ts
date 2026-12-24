/** Gespräch 6 (Lowkey Skilltree): die dauerhafte Entwicklung – 5 Pfade, 130 Skills, 380 Ränge, 250 Punkte.
 *
 * Daten: src/game/skilltree/daten.ts (Tabelle, Voraussetzungen, Platzer). Zahlen: src/game/skilltree/werte.ts.
 * Dieses Modul: Punkte-Konto, DNA-Kauf (steigende Preise), Investieren, Neuverteilen, Spielstand-Migration und die Werte-Boni
 * (`evoBoni`) für game.ts → heroValues. Alte Stände aus `ab.evolution.v1` (version 1, `stufen`) werden beim Laden übernommen.
 *
 * Speicher `ab.evolution.v1`: `{ version: 2, punkte, verbraucht: { [skillId]: Rang } }`
 *   - `punkte` = dauerhaft erworbene Skillpunkte (nie mehr als 250, fallen nie → Neuverteilen erstattet nur `verbraucht`).
 *   - `verbraucht[id]` = investierte Ränge (je Rang 1 Punkt); Voraussetzungen und Hybrid-Bedingung (5 / 10 / 15 Punkte in beiden Pfaden, je Hybrid)
 *     werden bei jedem Investieren und Neuverteilen frisch geprüft.
 *   - Kauf eines Punktes kostet `punktKosten(punkte)` DNA (steigend, zentral in werte.ts), ab über `gibDnaAus`.
 *   - Kaufbar ist nur, was `implementiert` ist (src/game/skilltree/daten.ts); fehlende Effekte lassen sich nicht kaufen.
 * Rein: kein DOM, kein three. */
import {
  EVO_WERTE, EVO_WERT_INFO, EVO_GRENZEN, ZWEIGE, EVO_KNOTEN, knoten, zweig, knotenXY, pruefeBaum, keineEvo, SKILL_RADIUS, SKILL_ART_INFO,
  hybridSchwelle, type EvoWert, type EvoBoni, type PfadId, type SkillDef, type SkillVoraus, type SkillArt,
} from './skilltree/daten.ts';
import { SKILL_PUNKTE, HYBRID_PUNKTE, HYBRID_SCHWELLEN, SKILL_WERTE, punktKosten, punkteDna } from './skilltree/werte.ts';
import { dnaKonto, gibDnaAus } from './dna.ts';
import { heroValues, type HeroValues } from './heldenkampf.ts';
import { heroOf, type HeroId } from './helden.ts';
import { FACTORY_BLOB } from './blobprofile.ts';

export {
  EVO_WERTE, EVO_WERT_INFO, EVO_GRENZEN, ZWEIGE, EVO_KNOTEN, knoten, zweig, knotenXY, pruefeBaum, keineEvo, SKILL_RADIUS, SKILL_ART_INFO,
  hybridSchwelle, type EvoWert, type EvoBoni, type PfadId, type SkillDef, type SkillVoraus, type SkillArt,
};
export type EvoKnoten = SkillDef;
export type { SkillDef as EvoSkill };
export { HYBRID_PUNKTE, HYBRID_SCHWELLEN };
/** alter Name der Pfad-Id (Spielstände/Prüfungen) */
export type ZweigIdAlt = PfadId;

// ---------------------------------------------------------------- Speicher
export const EVO_KEY = 'ab.evolution.v1';
export interface EvoStand { version: 2; punkte: number; verbraucht: Record<string, number> }
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const leer = (): EvoStand => ({ version: 2, punkte: 0, verbraucht: {} });
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const NACH_ID = new Map(EVO_KNOTEN.map((k) => [k.id, k]));
const naechster = (id: string): SkillDef | undefined => NACH_ID.get(id);

/** Punkte in einem Pfad (zählt alle investierten Ränge seiner Pfad-Skills; Hybride gehören keinem Pfad an) */
export function punkteImPfad(pfad: PfadId, s: EvoStand = evoStand()): number {
  let n = 0;
  for (const k of EVO_KNOTEN) if (k.pfad === pfad) n += s.verbraucht[k.id] ?? 0;
  return n;
}
/** investierte Punkte insgesamt */
export const punkteVerbraucht = (s: EvoStand = evoStand()): number => {
  let n = 0;
  for (const k of EVO_KNOTEN) n += s.verbraucht[k.id] ?? 0;
  return n;
};

/** Voraussetzungen eines Knotens (bei Hybriden die Schwelle des Hybrids: 5, 10 oder 15 Punkte in beiden Pfaden) */
export function vorausErfuellt(k: SkillDef, s: EvoStand = evoStand()): boolean {
  if (k.art === 'hybrid') { const sw = hybridSchwelle(k); return !!k.paar && k.paar.every((p) => punkteImPfad(p, s) >= sw); }
  return k.voraus.every((v) => (s.verbraucht[v.id] ?? 0) >= v.rang);
}
/** jede Voraussetzung mit „erfüllt?“ – für Blatt und Tooltip */
export function vorausStand(k: SkillDef, s: EvoStand = evoStand()): { id: string; name: string; stufe: number; hat: number; ok: boolean }[] {
  if (k.art === 'hybrid') {
    const sw = hybridSchwelle(k);
    return (k.paar ?? []).map((p) => ({ id: `pfad:${p}`, name: `Pfad ${zweig(p).name}`, stufe: sw, hat: punkteImPfad(p, s), ok: punkteImPfad(p, s) >= sw }));
  }
  return k.voraus.map((v) => { const hat = s.verbraucht[v.id] ?? 0; return { id: v.id, name: naechster(v.id)?.name ?? v.id, stufe: v.rang, hat, ok: hat >= v.rang }; });
}

/** Rang eines Skills im Stand */
export const stufeVon = (id: string, s: EvoStand = evoStand()): number => s.verbraucht[id] ?? 0;
/** Art in Alltagswörtern (Passiv, Spezialisierung, …) */
export const artName = (art: SkillArt): string => SKILL_ART_INFO[art].name;
/** wie viele Ränge jetzt investierbar wären (Voraussetzungen erfüllt und freier Punkt da oder DNA für den nächsten Punkt reicht) */
export function kaufbar(s: EvoStand = evoStand(), konto: number = dnaKonto()): number {
  const frei = s.punkte - punkteVerbraucht(s), kannPunkt = s.punkte < SKILL_PUNKTE.max && konto >= naechsterPunktPreis(s);
  if (frei < 1 && !kannPunkt) return 0;
  return EVO_KNOTEN.filter((k) => k.implementiert && stufeVon(k.id, s) < k.rang && vorausErfuellt(k, s) && (frei > 0 || kannPunkt)).length;
}

/** Kauf-Lage eines Rangs: 'max' ausgebaut · 'gesperrt' Voraussetzungen fehlen · 'nicht-verfuegbar' Effekt fehlt ·
 *  'keine-punkte' kein freier Punkt · 'bereit' kaufbar für 1 Punkt */
export type KaufLage = 'max' | 'gesperrt' | 'nicht-verfuegbar' | 'keine-punkte' | 'bereit';
export function kaufLage(k: SkillDef, s: EvoStand = evoStand(), _dna: number = dnaKonto()): { lage: KaufLage; kosten: number; stufe: number } {
  const stufe = stufeVon(k.id, s);
  if (stufe >= k.rang) return { lage: 'max', kosten: 0, stufe };
  if (!k.implementiert) return { lage: 'nicht-verfuegbar', kosten: 1, stufe };
  if (!vorausErfuellt(k, s)) return { lage: 'gesperrt', kosten: 1, stufe };
  if (s.punkte - punkteVerbraucht(s) < 1) return { lage: 'keine-punkte', kosten: 1, stufe };
  return { lage: 'bereit', kosten: 1, stufe };
}
/** wie ein Knoten im Netz aussieht: 'gekauft', 'verfuegbar' (kaufbar oder nur noch Punkte/DNA nötig) oder 'gesperrt' */
export const knotenZustand = (k: SkillDef, s: EvoStand = evoStand()): 'gesperrt' | 'verfuegbar' | 'gekauft' => {
  if (stufeVon(k.id, s) > 0) return 'gekauft';
  if (!k.implementiert) return 'gesperrt';
  return vorausErfuellt(k, s) ? 'verfuegbar' : 'gesperrt';
};

/** EINE Stufe investieren (kostet 1 freien Skillpunkt). Liest frisch (zwei Tabs), prüft alles, schreibt nur bei Erfolg. */
export function kaufeKnoten(id: string): { ok: true; stufe: number; kosten: 1 } | { ok: false; grund: 'unbekannt' | Exclude<KaufLage, 'bereit'> } {
  ensure();
  const k = naechster(id);
  if (!k) return { ok: false, grund: 'unbekannt' };
  const s = lies();
  const l = kaufLage(k, s);
  if (l.lage !== 'bereit') return { ok: false, grund: l.lage };
  const d: EvoStand = { version: 2, punkte: s.punkte, verbraucht: { ...s.verbraucht, [k.id]: l.stufe + 1 } };
  schreib(d);
  return { ok: true, stufe: l.stufe + 1, kosten: 1 };
}

// ---------------------------------------------------------------- DNA → Skillpunkte
export interface PunktKauf { ok: boolean; grund?: 'max' | 'teuer' | 'ungueltig'; punkte: number; kosten: number; fehlt?: number }
/** nächster Preis in DNA für einen weiteren dauerhaften Punkt (mit frischem Stand) */
export function naechsterPunktPreis(s: EvoStand = evoStand()): number {
  return s.punkte >= SKILL_PUNKTE.max ? 0 : punktKosten(s.punkte);
}
/** DNA gegen `n` zusätzliche dauerhafte Skillpunkte (Standard 1; höchstens `SKILL_PUNKTE.stapel`, nie über 250) */
export function kaufePunkte(n = 1, dna: number = dnaKonto()): PunktKauf {
  ensure();
  const s = lies();
  const anzahl = Math.floor(n);
  if (!Number.isFinite(anzahl) || anzahl < 1) return { ok: false, grund: 'ungueltig', punkte: s.punkte, kosten: 0 };
  const freiBisMax = SKILL_PUNKTE.max - s.punkte;
  if (freiBisMax <= 0) return { ok: false, grund: 'max', punkte: s.punkte, kosten: 0 };
  const menge = Math.min(anzahl, freiBisMax, SKILL_PUNKTE.stapel);
  let kosten = 0;
  for (let i = 0; i < menge; i++) kosten += punktKosten(s.punkte + i);
  if (dna < kosten) return { ok: false, grund: 'teuer', punkte: s.punkte, kosten, fehlt: kosten - dna };
  if (!gibDnaAus(kosten)) return { ok: false, grund: 'teuer', punkte: s.punkte, kosten, fehlt: Math.max(0, kosten - dnaKonto()) };
  const frisch = lies();
  const d: EvoStand = { version: 2, punkte: Math.min(SKILL_PUNKTE.max, frisch.punkte + menge), verbraucht: { ...frisch.verbraucht } };
  schreib(d);
  return { ok: true, punkte: menge, kosten };
}
/** alle investierten Ränge zurück in freie Punkte (Punkte selbst bleiben für immer erhalten, Voraussetzungen werden neu geprüft) */
export function verteileNeu(): { ok: true; erstattet: number; frei: number } {
  ensure();
  const s = lies();
  const erstattet = punkteVerbraucht(s);
  if (erstattet > 0) schreib({ version: 2, punkte: s.punkte, verbraucht: {} });
  return { ok: true, erstattet, frei: s.punkte };
}
export const kannNeuVerteilen = (s: EvoStand = evoStand()): boolean => punkteVerbraucht(s) > 0;

/** Punkte-Konto: verdient, verbraucht, frei */
export function punkteStand(s: EvoStand = evoStand()): { verdient: number; verbraucht: number; frei: number; max: number; naechsterPreis: number } {
  const verbraucht = punkteVerbraucht(s);
  return { verdient: s.punkte, verbraucht, frei: Math.max(0, s.punkte - verbraucht), max: SKILL_PUNKTE.max, naechsterPreis: naechsterPunktPreis(s) };
}

// ---------------------------------------------------------------- Speicher lesen / schreiben
const roh = (v: unknown): Record<string, number> => {
  if (!obj(v)) return {};
  const out: Record<string, number> = {};
  for (const k of EVO_KNOTEN) {
    const r = v[k.id];
    if (typeof r === 'number' && Number.isFinite(r)) { const n = Math.min(k.rang, Math.max(0, Math.floor(r))); if (n > 0) out[k.id] = n; }
  }
  return out;
};
/** Voraussetzungen herstellen (nur für alte v1-Stände: fehlende Voraussetzungs-Ränge werden auf den geforderten Rang gehoben) */
function voraussetzungenHerstellen(v: Record<string, number>): Record<string, number> {
  const out = { ...v };
  for (let runde = 0; runde < 8; runde++) {
    let geaendert = false;
    for (const k of EVO_KNOTEN) {
      if (!out[k.id] || k.art === 'hybrid') continue;
      for (const p of k.voraus) {
        if ((out[p.id] ?? 0) < p.rang) {
          const z = naechster(p.id)!;
          out[p.id] = Math.min(z.rang, p.rang);
          geaendert = true;
        }
      }
    }
    if (!geaendert) break;
  }
  return out;
}
/** entfernt Ränge, deren Voraussetzungen (oder Hybrid-Punkte) nicht (mehr) erfüllt sind, und kappt über 250 Punkte */
function bereinige(punkte: number, verbraucht: Record<string, number>): EvoStand {
  const v = { ...verbraucht };
  for (let runde = 0; runde < 8; runde++) {
    let geaendert = false;
    for (const k of EVO_KNOTEN) {
      if (!v[k.id]) continue;
      const s: EvoStand = { version: 2, punkte: SKILL_PUNKTE.max, verbraucht: v };
      if (!vorausErfuellt(k, s)) { delete v[k.id]; geaendert = true; }
    }
    if (!geaendert) break;
  }
  let sum = 0;
  for (const n of Object.values(v)) sum += n;
  if (sum > SKILL_PUNKTE.max) {
    // von hinten kürzen (zu viel in kaputten/manipulierten Ständen)
    for (let i = EVO_KNOTEN.length - 1; i >= 0 && sum > SKILL_PUNKTE.max; i--) {
      const k = EVO_KNOTEN[i], n = v[k.id] ?? 0;
      if (!n) continue;
      const weg = Math.min(n, sum - SKILL_PUNKTE.max);
      if (n - weg > 0) v[k.id] = n - weg; else delete v[k.id];
      sum -= weg;
    }
  }
  return { version: 2, punkte: Math.min(SKILL_PUNKTE.max, Math.max(sum, Math.floor(punkte))), verbraucht: v };
}
/** jede Eingabe (kaputt, alt, JSON-Text) → gültiger Stand: bekannte Skills, Ränge in den Grenzen, Voraussetzungen erfüllt.
 *  Alte Stände (version 1, `stufen`) behalten ihre Ränge; fehlende neue Voraussetzungen werden einmalig ergänzt. */
export function sanitizeEvo(raw: unknown): EvoStand {
  try {
    let d: unknown = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return leer(); } }
    if (!obj(d)) return leer();
    // alter Stand: version 1 mit `stufen` (auch ohne Versionsfeld)
    if (obj(d.stufen) && !obj(d.verbraucht)) {
      const alt = roh(d.stufen);
      let sum = 0;
      for (const n of Object.values(alt)) sum += n;
      if (sum === 0) return leer();
      const gehoben = voraussetzungenHerstellen(alt);
      let neu = 0;
      for (const n of Object.values(gehoben)) neu += n;
      return bereinige(Math.max(sum, neu), gehoben);
    }
    if (!obj(d.verbraucht)) return typeof d.punkte === 'number' ? bereinige(d.punkte, {}) : leer();
    const p = typeof d.punkte === 'number' && Number.isFinite(d.punkte) ? Math.min(SKILL_PUNKTE.max, Math.max(0, Math.floor(d.punkte))) : 0;
    return bereinige(p, roh(d.verbraucht));
  } catch { return leer(); }
}

let store: Store | null = null;
let current: EvoStand = leer();
let geladen = false;
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function lies(): EvoStand {
  let t: string | null = null;
  try { t = store?.getItem(EVO_KEY) ?? null; } catch { t = null; }
  return t ? sanitizeEvo(t) : (store ? leer() : current);
}
/** den Stand laden (Tests geben ihren eigenen Speicher) */
export function ladeEvo(storage: Store | null = defaultStore()): EvoStand {
  store = storage; geladen = true;
  current = store ? lies() : leer();
  return current;
}
const ensure = () => { if (!geladen) ladeEvo(); };
/** der Stand jetzt (frisch gelesen: ein anderer Tab kann investiert haben) */
export const evoStand = (): EvoStand => { ensure(); current = lies(); return current; };
export function onEvo(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
function schreib(next: EvoStand) {
  current = sanitizeEvo(next);
  try { store?.setItem(EVO_KEY, JSON.stringify(current)); } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer bricht das Speichern nicht */ } });
}

// ---------------------------------------------------------------- Werte-Boni
/** alle Werte-Wirkungen der investierten Ränge zusammengezählt (Passive, Spezialisierungen; situative Skills haben eigene Logik) */
export function evoBoni(s: EvoStand = evoStand()): EvoBoni {
  const b = keineEvo();
  for (const k of EVO_KNOTEN) {
    const n = Math.min(k.rang, Math.max(0, s.verbraucht[k.id] ?? 0));
    if (n > 0) for (const w of Object.keys(k.wirkung) as EvoWert[]) b[w] += (k.wirkung[w] ?? 0) * n;
  }
  b.abkling = Math.min(EVO_GRENZEN.abkling, b.abkling);
  b.heilcd = Math.min(EVO_GRENZEN.heilcd, b.heilcd);
  for (const w of EVO_WERTE) b[w] = Math.round(b[w] * 1e6) / 1e6;
  return b;
}
/** investierte Ränge / alle möglichen Ränge + was die erworbenen Punkte an DNA gekostet haben (für Anzeige) */
export function evoSumme(s: EvoStand = evoStand()): { stufen: number; von: number; dna: number; skills: number } {
  let stufen = 0, von = 0, skills = 0;
  for (const k of EVO_KNOTEN) { const n = stufeVon(k.id, s); stufen += n; von += k.rang; if (n > 0) skills++; }
  return { stufen, von, dna: punkteDna(s.punkte), skills };
}
/** kopiert einen Stand mit einer Stufe mehr (für Vorschau, ohne zu speichern) */
export function mitRang(s: EvoStand, id: string, delta = 1): EvoStand {
  const k = naechster(id), v = { ...s.verbraucht };
  if (!k) return s;
  const n = Math.min(k.rang, Math.max(0, (v[id] ?? 0) + delta));
  if (n > 0) v[id] = n; else delete v[id];
  return { version: 2, punkte: s.punkte, verbraucht: v };
}

// ---------------------------------------------------------------- Vorschau (Detailblatt)
const zahl = (v: number, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: 3 });
const prozent = (v: number) => `${zahl(v * 100)} %`;
/** die Werte eines Helden auf Level 1 ohne Karten, mit dieser Evolution (Werk-Blob, keine Mutationen) */
export function heldMitEvo(held: HeroId, e: EvoBoni): HeroValues {
  return heroValues(heroOf(held), { blob: FACTORY_BLOB, perks: { ...FACTORY_BLOB.perks }, level: 1, parts: new Map(), flying: false, evo: e });
}
export interface VorschauZeile { wert: EvoWert; name: string; jetzt: string; dann: string }
/** „Leben 140 → 144“: was die nächste Stufe dieses Skills am gewählten Helden ändert (leer bei situativen Skills oder ausgebaut) */
export function vorschau(held: HeroId, k: SkillDef, s: EvoStand = evoStand()): VorschauZeile[] {
  const st = stufeVon(k.id, s);
  if (st >= k.rang || !Object.keys(k.wirkung).length) return [];
  const a = evoBoni(s), b = evoBoni(mitRang(s, k.id, 1)), va = heldMitEvo(held, a), vb = heldMitEvo(held, b), h = heroOf(held);
  const cd = h.special.cooldown;
  return (Object.keys(k.wirkung) as EvoWert[]).map((w) => {
    const name = EVO_WERT_INFO[w].name;
    const z = (jetzt: string, dann: string): VorschauZeile => ({ wert: w, name, jetzt, dann });
    switch (w) {
      case 'leben': return z(zahl(va.hp), zahl(vb.hp));
      case 'panzer': return z(zahl(va.armour), zahl(vb.armour));
      case 'heilung': return z(`${zahl(va.regen, 1)}/s`, `${zahl(vb.regen, 1)}/s`);
      case 'heilmenge': return z(zahl(va.heal), zahl(vb.heal));
      case 'heilcd': return z(`${zahl(va.healCd)} s`, `${zahl(vb.healCd)} s`);
      case 'str': return z(zahl(va.str, 1), zahl(vb.str, 1));
      case 'agi': return z(zahl(va.agi, 1), zahl(vb.agi, 1));
      case 'int': return z(zahl(va.int, 1), zahl(vb.int, 1));
      case 'mana': return z(zahl(va.mana), zahl(vb.mana));
      case 'abkling': return z(`${zahl(cd * va.abkling, 2)} s`, `${zahl(cd * vb.abkling, 2)} s`);
      case 'tempo': return z(`×${zahl(va.atk, 2)}`, `×${zahl(vb.atk, 2)}`);
      case 'lauf': return z(`${zahl(va.speed, 2)} m/s`, `${zahl(vb.speed, 2)} m/s`);
      case 'krit': return z(prozent(va.crit), prozent(vb.crit));
      case 'ep': return z(`+${prozent(a.ep)}`, `+${prozent(b.ep)}`);
      case 'mutation': return z(zahl(va.partBase, 1), zahl(vb.partBase, 1));
    }
  });
}
/** „+3 % Leben, +1 Panzer“: die Wirkung EINES Rangs als kurzer Text (leer bei reinen Situations-Skills) */
export function wirkungText(k: Pick<SkillDef, 'wirkung'>, mal = 1): string {
  return (Object.keys(k.wirkung) as EvoWert[]).map((w) => {
    const v = (k.wirkung[w] ?? 0) * mal, i = EVO_WERT_INFO[w];
    const n = zahl(i.art === 'punkte' ? v : v * 100);
    const vz = w === 'abkling' || w === 'heilcd' ? '−' : '+';
    return `${vz}${n}${i.art === 'prozent' ? ' %' : i.art === 'pkt' ? ' %-Pkt.' : ''} ${i.name}`;
  }).join(', ');
}

export interface Fortschritt { text: string; wert: number; ziel: number; einheit: string; voll: boolean }
/** Fortschritt bis zur nächsten Schwelle als Zahlen (für Balken) und Text – rein aus Stand + gewähltem Helden */
export function fortschrittDaten(k: SkillDef, held: HeroId = 'uma', s: EvoStand = evoStand()): Fortschritt | null {
  const h = heroOf(held), v = heldMitEvo(held, evoBoni(s));
  if (k.id === 'riesenzelle') {
    const ratio = v.hp / h.stats.hp, st = SKILL_WERTE.riesenzelle.schwellen;
    const erreicht = [...st].reverse().find((x) => ratio >= x.ab);
    const naechste = st.find((x) => ratio < x.ab);
    const ziel = naechste ? naechste.ab : st[st.length - 1].ab;
    return {
      wert: Math.round(ratio * 1000) / 10, ziel: Math.round(ziel * 100), einheit: '% Basis-Leben', voll: !naechste,
      text: `Jetzt ${prozent(ratio)} Basis-Leben${erreicht ? ` · aktiv ${prozent(erreicht.regen)}/s` : ''}${naechste ? ` · nächste Schwelle ${prozent(naechste.ab)} (noch ${zahl((naechste.ab - ratio) * 100)} %-Punkte)` : ' · höchste Schwelle erreicht'}`,
    };
  }
  if (k.id === 'geschwindigkeitsrausch') {
    const grund = heroValues(h, { blob: FACTORY_BLOB, perks: { ...FACTORY_BLOB.perks }, level: 1, parts: new Map(), flying: false, evo: keineEvo() }).speed;
    const ratio = grund > 0 ? v.speed / grund : 1, ziel = SKILL_WERTE.geschwindigkeitsrausch.schwelle;
    return {
      wert: Math.round(ratio * 1000) / 10, ziel: Math.round(ziel * 100), einheit: '% Grundtempo', voll: ratio >= ziel,
      text: `Jetzt ${prozent(ratio)} Grund-Bewegungstempo · Schwelle ${prozent(ziel)}${ratio >= ziel ? ' erreicht' : ` (noch ${zahl((ziel - ratio) * 100)} %-Punkte)`}`,
    };
  }
  if (k.art === 'hybrid' && k.paar) {
    const sw = hybridSchwelle(k);
    const paare = k.paar.map((p) => ({ p, hat: punkteImPfad(p, s) }));
    const min = Math.min(...paare.map((x) => x.hat));
    return {
      wert: Math.min(min, sw), ziel: sw, einheit: 'Punkte je Pfad', voll: vorausErfuellt(k, s),
      text: paare.map((x) => `${zweig(x.p).name}: ${x.hat}/${sw} Punkte`).join(' · ') + (vorausErfuellt(k, s) ? ' · erfüllt' : ''),
    };
  }
  return null;
}
/** aktueller Fortschritt bis zur nächsten Schwelle (für Tooltip/Blatt) – Text oder null */
export function fortschrittText(k: SkillDef, held: HeroId = 'uma', s: EvoStand = evoStand()): string | null {
  const f = fortschrittDaten(k, held, s);
  if (f) return f.text;
  if (k.id === 'massentraegheit') return `Jetzt 0 m Weg · Höchstwert ${prozent(SKILL_WERTE.massentraegheit.max)} ab ${Math.ceil(SKILL_WERTE.massentraegheit.max / SKILL_WERTE.massentraegheit.proMeter)} m · Schaden im Kampf wächst mit gelaufenem Weg`;
  if (['fluchtinstinkt', 'manamembran', 'evolutionsdruck', 'hinrichtung', 'koloss', 'kinetischeEnergie'].includes(k.id)) return `Bedingung: ${k.bedingung}`;
  return null;
}

/** nächste Verbesserung als Text (für Blatt/Tooltip): Wirkung des nächsten Rangs oder die Situationsbeschreibung */
export function naechsteVerbesserung(k: SkillDef, s: EvoStand = evoStand()): string {
  const st = stufeVon(k.id, s);
  if (st >= k.rang) return 'Voll ausgebaut';
  if (Object.keys(k.wirkung).length) {
    const text = wirkungText(k);
    return k.rang > 1 ? `Rang ${st + 1}/${k.rang}: ${text} (je Rang)` : `Rang 1: ${text}`;
  }
  return k.text;
}
/** aktuelle Wirkung als Text */
export function aktuelleWirkung(k: SkillDef, s: EvoStand = evoStand()): string {
  const st = stufeVon(k.id, s);
  if (st <= 0) return 'Noch nicht aktiv';
  if (Object.keys(k.wirkung).length) return `${wirkungText(k)} · auf Rang ${st} zusammen ${wirkungText(k, st)}`;
  return k.text;
}
export const aktuellWirkungText = aktuelleWirkung;
export const dnaKontoFuer = (_s?: EvoStand): number => dnaKonto();
export function _unusedAktuelle(k: SkillDef, s: EvoStand = evoStand()): string {
  const st = stufeVon(k.id, s);
  if (st <= 0) return 'Noch nicht aktiv';
  if (Object.keys(k.wirkung).length) return `${wirkungText(k)} · auf Rang ${st} zusammen ${wirkungText(k, st)}`;
  return k.text;
}

/** dasselbe wie zuvor, aber ohne Zierrat: „+3 % Leben“ je Stufe (alte Aufrufer) */
export const knotenKurz = (k: SkillDef): string => wirkungText(k);
