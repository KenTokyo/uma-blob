/** Gespräch 14: Erfahrung, Levelkurve, Gegner-XP und die Balancing-Rechnung – eine Quelle für Kampf, GM-Seite und Prüfungen.
 *
 * Regeln:
 *  - Charaktererfahrung gibt es ausschließlich für besiegte gegnerische UMAs (jeder Gegner einmal, auch durch Mutationen, Beschwörungen,
 *    Teilung, Reflexion und Schaden über Zeit). Zeit, Bewegung, Wellen-/Stationsabschluss, Schaden, Heilung und Gegenstände geben keine EP.
 *  - Von Gegnern beschworene Helfer (Teilung, Brut, Adds, Beschwörer-Helfer) geben standardmäßig keine EP (`beschworeneGebenXp` = false).
 *  - Die Kurve ist dynamisch: Bedarf für Level L → L+1 = `basis + linear·(L−1) + quadratisch·(L−1)²`.
 *    Werksstand: 80 + 30·(L−1) + 5·(L−1)² (Level 1→2 = 80, 2→3 = 115, 3→4 = 160 …).
 *  - Gegner-XP: Basis je Gegnerklasse (Schwarm 3, schwach 6, normal 10, Fernkämpfer 12, Unterstützer/Heiler 15, schwer 20, Elite 40,
 *    Miniboss 80, Boss 150) plus individuelle Zuordnung je UMA-Art nach Leben, Schaden, Tempo und besonderen Fähigkeiten.
 *    Keine Skalierung mit dem Spielerlevel; nur die konfigurierten Multiplikatoren (global, Planet, Station, Schwierigkeitsgrad) und
 *    der Evolutionswert „Erfahrung“ wirken darauf.
 *  - Gespeichert unter `ab.erfahrung.v1`; Wellen selbst liegen in der GM-Welt (`ab.stationen.gm.v1`).
 */
import { BASE_SPECIES, MAX_LEVEL, SPECIES, XP_BASIS, type Species } from './data.ts';
import { GEGNER_TYP_IDS, GEGNER_TYPEN, isGegnerTyp, type GegnerTypId } from './gegnertypen.ts';
import {
  ALLE_PLANET_IDS, STATION_ROLLEN, sanitizeWelle, stationWellenAnzahl, stationenGm, stationenVon, welleDaten,
  type GmWelt, type StationConfig, type StationGegner, type StationRolle, type StationWelle,
} from './stationen.ts';

/** Leben der Gegner nach ihrem Level (wie bisher in sim.ts) */
export const HP_BY_LEVEL = [1.5, 1.5, 2.7, 3.4, 4.1, 4.8, 5.5, 6.2, 6.9, 7.6, 8.3];

// ================================================================ Gegnerklassen und XP-Werte
export type GegnerKlasse = 'schwarm' | 'schwach' | 'normal' | 'fernkaempfer' | 'unterstuetzer' | 'schwer' | 'elite' | 'miniboss' | 'boss';
export const GEGNER_KLASSEN: readonly GegnerKlasse[] = ['schwarm', 'schwach', 'normal', 'fernkaempfer', 'unterstuetzer', 'schwer', 'elite', 'miniboss', 'boss'];
export const KLASSEN_NAMEN: Readonly<Record<GegnerKlasse, string>> = {
  schwarm: 'Schwarmgegner', schwach: 'Schwacher UMA', normal: 'Normaler UMA', fernkaempfer: 'Fernkämpfer',
  unterstuetzer: 'Unterstützer und Heiler', schwer: 'Schwerer UMA', elite: 'Elitegegner', miniboss: 'Miniboss', boss: 'Planetenboss',
};
/** Werkswerte (Gespräch 14, „vorläufige Basiswerte“) */
export const KLASSEN_XP_WERK: Readonly<Record<GegnerKlasse, number>> = {
  schwarm: 3, schwach: 6, normal: 10, fernkaempfer: 12, unterstuetzer: 15, schwer: 20, elite: 40, miniboss: 80, boss: 150,
};

export type SchwierigkeitsGrad = 'leicht' | 'mittel' | 'schwer';
export const GRAD_LISTE: readonly SchwierigkeitsGrad[] = ['leicht', 'mittel', 'schwer'];
export const GRAD_NAMEN: Readonly<Record<SchwierigkeitsGrad, string>> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer' };

export interface WellenVorlage { name: string; welle: StationWelle }

export interface ErfahrungConfig {
  version: 1;
  basis: number;
  linear: number;
  quadratisch: number;
  global: number;
  proPlanet: Record<string, number>;
  proStation: Record<string, number>;
  proSchwierigkeit: Record<SchwierigkeitsGrad, number>;
  klassenXp: Record<GegnerKlasse, number>;
  /** individuelle XP je UMA-Art (überschreibt den Klassenwert); fehlt = aus Klasse + Gefährlichkeit berechnet */
  umaXp: Record<string, number>;
  /** von Gegnern beschworene Helfer geben Erfahrung (Werksstand: nein) */
  beschworeneGebenXp: boolean;
  /** gespeicherte Gegnergruppen als Vorlage für den Welleneditor */
  vorlagen: WellenVorlage[];
}

export const ERFAHRUNG_KEY = 'ab.erfahrung.v1';
export const ERFAHRUNG_LIMITS = {
  basis: [0, 2000] as readonly [number, number],
  linear: [0, 1000] as readonly [number, number],
  quadratisch: [0, 500] as readonly [number, number],
  mult: [0.1, 5] as readonly [number, number],
  xp: [0, 5000] as readonly [number, number],
} as const;

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function werksErfahrung(): ErfahrungConfig {
  return {
    version: 1, basis: XP_BASIS.basis, linear: XP_BASIS.linear, quadratisch: XP_BASIS.quadratisch,
    global: 1, proPlanet: {}, proStation: {},
    proSchwierigkeit: { leicht: 1, mittel: 1, schwer: 1 },
    klassenXp: { ...KLASSEN_XP_WERK }, umaXp: {}, beschworeneGebenXp: false, vorlagen: [],
  };
}

export function sanitizeErfahrung(raw: unknown): ErfahrungConfig {
  try {
    let data: unknown = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return werksErfahrung(); } }
    if (!obj(data)) return werksErfahrung();
    const w = werksErfahrung();
    w.basis = Math.round(num(data.basis, ERFAHRUNG_LIMITS.basis[0], ERFAHRUNG_LIMITS.basis[1], w.basis));
    w.linear = Math.round(num(data.linear, ERFAHRUNG_LIMITS.linear[0], ERFAHRUNG_LIMITS.linear[1], w.linear));
    w.quadratisch = Math.round(num(data.quadratisch, ERFAHRUNG_LIMITS.quadratisch[0], ERFAHRUNG_LIMITS.quadratisch[1], w.quadratisch));
    w.global = r3(num(data.global, ERFAHRUNG_LIMITS.mult[0], ERFAHRUNG_LIMITS.mult[1], 1));
    if (obj(data.proPlanet)) for (const [k, v] of Object.entries(data.proPlanet)) {
      if (!ALLE_PLANET_IDS.includes(k)) continue;
      const n = r3(num(v, ERFAHRUNG_LIMITS.mult[0], ERFAHRUNG_LIMITS.mult[1], 1));
      if (n !== 1) w.proPlanet[k] = n;
    }
    if (obj(data.proStation)) for (const [k, v] of Object.entries(data.proStation)) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(k)) continue;
      const n = r3(num(v, ERFAHRUNG_LIMITS.mult[0], ERFAHRUNG_LIMITS.mult[1], 1));
      if (n !== 1) w.proStation[k] = n;
    }
    if (obj(data.proSchwierigkeit)) for (const g of GRAD_LISTE) {
      const n = r3(num((data.proSchwierigkeit as Record<string, unknown>)[g], ERFAHRUNG_LIMITS.mult[0], ERFAHRUNG_LIMITS.mult[1], 1));
      if (n !== 1) w.proSchwierigkeit[g] = n;
    }
    if (obj(data.klassenXp)) for (const k of GEGNER_KLASSEN) {
      w.klassenXp[k] = Math.round(num((data.klassenXp as Record<string, unknown>)[k], ERFAHRUNG_LIMITS.xp[0], ERFAHRUNG_LIMITS.xp[1], KLASSEN_XP_WERK[k]));
    }
    if (obj(data.umaXp)) for (const [k, v] of Object.entries(data.umaXp)) {
      if (!isGegnerTyp(k)) continue;
      w.umaXp[k] = Math.round(num(v, ERFAHRUNG_LIMITS.xp[0], ERFAHRUNG_LIMITS.xp[1], 0));
    }
    w.beschworeneGebenXp = data.beschworeneGebenXp === true;
    if (Array.isArray(data.vorlagen)) {
      for (const rawV of data.vorlagen) {
        if (!obj(rawV)) continue;
        const name = typeof rawV.name === 'string' ? rawV.name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
        if (!name) continue;
        w.vorlagen.push({ name, welle: sanitizeWelle(rawV.welle) });
        if (w.vorlagen.length >= 30) break;
      }
    }
    return w;
  } catch { return werksErfahrung(); }
}

let current: ErfahrungConfig = werksErfahrung();
let loaded = false;
let store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = null;
const listeners = new Set<() => void>();
const defaultStore = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function persist() {
  try {
    if (JSON.stringify(current) === JSON.stringify(werksErfahrung())) store?.removeItem(ERFAHRUNG_KEY);
    else store?.setItem(ERFAHRUNG_KEY, JSON.stringify(current));
  } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* Zuhörer */ } });
}

export function ladeErfahrung(s: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = defaultStore()): ErfahrungConfig {
  store = s; loaded = true;
  let text: string | null = null;
  try { text = store?.getItem(ERFAHRUNG_KEY) ?? null; } catch { text = null; }
  current = text ? sanitizeErfahrung(text) : werksErfahrung();
  return copy(current);
}
export function currentErfahrung(): ErfahrungConfig { if (!loaded) ladeErfahrung(); return current; }
export function speichereErfahrung(raw: unknown): ErfahrungConfig { if (!loaded) ladeErfahrung(); current = sanitizeErfahrung(raw); persist(); return copy(current); }
export function aendereErfahrung(fn: (draft: ErfahrungConfig) => ErfahrungConfig | void): ErfahrungConfig {
  if (!loaded) ladeErfahrung();
  const draft = copy(current);
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return copy(current); }
  current = sanitizeErfahrung(next); persist(); return copy(current);
}
export function erfahrungZurueck(): ErfahrungConfig { if (!loaded) ladeErfahrung(); current = werksErfahrung(); persist(); return copy(current); }
export function istWerkErfahrung(cfg: ErfahrungConfig = current): boolean { return JSON.stringify(cfg) === JSON.stringify(werksErfahrung()); }
export function onErfahrung(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

// ================================================================ Levelkurve
/** XP für den Schritt von `level` auf `level + 1` (dynamische Kurve) */
export function xpFuerLevel(level: number, cfg: ErfahrungConfig = currentErfahrung()): number {
  const n = Math.max(0, Math.round(level) - 1);
  return Math.max(1, Math.round(cfg.basis + cfg.linear * n + cfg.quadratisch * n * n));
}
/** XP, die man ab Level 1 bis zum Erreichen von `level` insgesamt braucht */
export function kumulierteXp(level: number, cfg: ErfahrungConfig = currentErfahrung()): number {
  let s = 0;
  const lv = Math.min(MAX_LEVEL, Math.max(1, Math.round(level)));
  for (let l = 1; l < lv; l++) s += xpFuerLevel(l, cfg);
  return s;
}
/** Level und Rest-XP nach `gesamt` verdienten EP (Überschuss bleibt vollständig erhalten) */
export function levelAusXp(gesamt: number, cfg: ErfahrungConfig = currentErfahrung()): { level: number; rest: number; levelups: number } {
  let lv = 1, rest = Math.max(0, Math.round(gesamt));
  while (lv < MAX_LEVEL && rest >= xpFuerLevel(lv, cfg)) { rest -= xpFuerLevel(lv, cfg); lv++; }
  return { level: lv, rest, levelups: lv - 1 };
}

export interface KurvenZeile { level: number; bedarf: number; kumuliert: number; kills: number; killsGesamt: number; steigerung: number }
/** Vorschautabelle für die GM-Seite: Level, Bedarf, kumulierte XP, Ø Gegnerkills, Steigerung zum vorherigen Level */
export function kurvenTabelle(cfg: ErfahrungConfig = currentErfahrung(), avgKill = 10, bis = 20): KurvenZeile[] {
  const out: KurvenZeile[] = [];
  let kum = 0;
  let prev = 0;
  const avg = Math.max(0.01, avgKill);
  for (let lv = 1; lv <= Math.min(MAX_LEVEL, Math.max(1, bis)); lv++) {
    const bedarf = xpFuerLevel(lv, cfg);
    out.push({
      level: lv, bedarf, kumuliert: kum, kills: Math.round((bedarf / avg) * 10) / 10, killsGesamt: Math.round((kum / avg) * 10) / 10,
      steigerung: prev > 0 ? Math.round(((bedarf - prev) / prev) * 1000) / 10 : 0,
    });
    kum += bedarf; prev = bedarf;
  }
  return out;
}

// ================================================================ Gegnerrollen, Klassen, individuelle XP
export const KAMPF_ROLLEN: readonly StationRolle[] = STATION_ROLLEN;
export const KAMPF_ROLLEN_NAMEN: Readonly<Record<StationRolle, string>> = {
  schwarm: 'Schwarm', nah: 'Nahkämpfer', fern: 'Fernkämpfer', tank: 'Tank', assassine: 'Assassine',
  heiler: 'Heiler', unterstuetzer: 'Unterstützer', kontrolle: 'Kontrollgegner', elite: 'Elite', boss: 'Boss',
};

export const istEliteTypId = (typ: string): boolean => /e$/.test(typ) && typ !== 'gweep';

export function klasseVonTyp(typ: GegnerTypId): GegnerKlasse {
  const t = GEGNER_TYPEN[typ];
  if (!t) return 'normal';
  if (istEliteTypId(typ)) return 'elite';
  if (t.rolle === 'fern') return 'fernkaempfer';
  if (t.rolle === 'heiler' || t.rolle === 'beschwoerer') return 'unterstuetzer';
  if (t.rolle === 'tank') return 'schwer';
  if (/2$/.test(typ)) return 'schwarm';
  if (typ === 'flitzkebo' || /1$/.test(typ)) return 'schwach';
  if (typ === 'peckmo' || typ === 'helmpeckmo') return 'schwer';
  return 'normal';
}

export function rolleVonTyp(typ: GegnerTypId): StationRolle {
  const t = GEGNER_TYPEN[typ];
  if (!t) return 'nah';
  if (istEliteTypId(typ)) return 'elite';
  if (t.rolle === 'fern') return 'fern';
  if (t.rolle === 'heiler') return 'heiler';
  if (t.rolle === 'beschwoerer') return 'unterstuetzer';
  if (t.rolle === 'tank') return 'tank';
  if (t.rolle === 'springer') return 'assassine';
  return klasseVonTyp(typ) === 'schwarm' ? 'schwarm' : 'nah';
}

/** Gefährlichkeit aus Leben, Schaden, Tempo und besonderen Fähigkeiten (Faktor 0,75 … 1,5) */
export function gefahrFaktor(sp: Species, typ?: GegnerTypId): number {
  const base = BASE_SPECIES[sp] ?? SPECIES[sp];
  if (!base) return 1;
  const t = typ ? GEGNER_TYPEN[typ] : undefined;
  const hp = base.hp * (t?.hpMul ?? 1);
  const dmg = base.dmg * (t?.dmgMul ?? 1);
  const speed = base.speed;
  const mods = t?.mods.length ?? 0;
  const f = 0.8 + 0.25 * (hp / 50) + 0.15 * (dmg / 10) + 0.10 * (speed / 3) + 0.03 * mods;
  return Math.min(1.5, Math.max(0.75, f));
}

/** individuelle XP einer UMA-Art ohne GM-Überschreibung (Klasse × Gefährlichkeit) */
export function standardUmaXp(typ: GegnerTypId, cfg: ErfahrungConfig = currentErfahrung()): number {
  if (!GEGNER_TYPEN[typ]) return cfg.klassenXp.normal;
  const klasse = klasseVonTyp(typ);
  const sp = GEGNER_TYPEN[typ].sp;
  const basis = cfg.klassenXp[klasse] ?? KLASSEN_XP_WERK[klasse];
  if (klasse === 'elite') return Math.max(1, Math.round(basis * Math.min(1.25, gefahrFaktor(sp, typ))));
  return Math.max(1, Math.round(basis * gefahrFaktor(sp, typ)));
}

/** wirksame individuelle XP einer UMA-Art (GM-Wert oder Standard) */
export function umaXp(typ: GegnerTypId, cfg: ErfahrungConfig = currentErfahrung()): number {
  const own = cfg.umaXp[typ];
  if (typeof own === 'number' && Number.isFinite(own)) return Math.max(0, Math.round(own));
  return standardUmaXp(typ, cfg);
}

export function klasseVonArten(sp: Species, o: { typ?: string; elite?: boolean; boss?: boolean; lead?: boolean } = {}): GegnerKlasse {
  if (o.boss) return 'boss';
  if (o.elite) return 'elite';
  if (o.lead) return 'miniboss';
  if (o.typ && isGegnerTyp(o.typ)) return klasseVonTyp(o.typ);
  const def = BASE_SPECIES[sp] ?? SPECIES[sp];
  if (!def) return 'normal';
  if (def.healer) return 'unterstuetzer';
  if (def.ranged) return 'fernkaempfer';
  if (sp === 'falter' || sp === 'schimmerfalter') return 'normal';
  if (sp === 'panzer') return 'schwer';
  if (/e$/.test(sp)) return 'elite';
  if (/b$/.test(sp)) return 'boss';
  if (/2$/.test(sp)) return 'schwarm';
  if (/1$/.test(sp)) return 'schwach';
  return 'normal';
}

export interface XpKontext { planet?: string; stationId?: string; grad?: SchwierigkeitsGrad; evoEp?: number }
export function xpMultiplikator(cfg: ErfahrungConfig, ctx: XpKontext = {}): number {
  const g = ctx.grad ?? 'mittel';
  return (cfg.global || 0)
    * (ctx.planet ? (cfg.proPlanet[ctx.planet] ?? 1) : 1)
    * (ctx.stationId ? (cfg.proStation[ctx.stationId] ?? 1) : 1)
    * (cfg.proSchwierigkeit[g] ?? 1);
}

export interface GegnerXpOptionen { typ?: string; elite?: boolean; boss?: boolean; lead?: boolean; mini?: boolean; brood?: boolean; add?: boolean; herr?: boolean; bossXp?: number; evoEp?: number; /** Gegnerstufe (nicht Spielerlevel!): höhere Stufen geben etwas mehr */ level?: number }

/** XP für einen besiegten Gegner (ohne Berücksichtigung von „nur einmal“ – das macht der Kampf über `alive`) */
export function xpFuerGegner(sp: Species, o: GegnerXpOptionen, cfg: ErfahrungConfig = currentErfahrung(), ctx: XpKontext = {}): number {
  if (!cfg.beschworeneGebenXp && (o.mini || o.brood || o.add || o.herr)) return 0;
  const typ = o.typ && isGegnerTyp(o.typ) ? o.typ : undefined;
  let basis: number;
  if (o.boss) {
    basis = cfg.klassenXp.boss * ((o.bossXp ?? 150) / 150);
  } else if (o.elite) {
    basis = cfg.klassenXp.elite * Math.min(1.5, gefahrFaktor(sp, typ));
  } else if (o.lead) {
    basis = cfg.klassenXp.miniboss * Math.min(1.5, gefahrFaktor(sp, typ));
  } else if (typ) {
    basis = umaXp(typ, cfg);
  } else {
    const klasse = klasseVonArten(sp, o);
    basis = (cfg.klassenXp[klasse] ?? KLASSEN_XP_WERK[klasse]) * gefahrFaktor(sp);
  }
  const mult = xpMultiplikator(cfg, ctx) * (o.evoEp ?? 1);
  return basis > 0 ? Math.max(1, Math.round(basis * mult)) : 0;
}

// ================================================================ Balancing-Rechnung
export interface RollenVerteilung { [rolle: string]: number }
export interface WelleAnalyse {
  nr: number; anzahl: number; xpGesamt: number; xpErwartet: number; elites: number; hp: number; rollen: RollenVerteilung;
}
export interface StationAnalyse {
  stationId: string; planet: string; name: string; typ: string; nr: number;
  gesamtGegner: number; wellen: number; eliteAnzahl: number;
  xpGesamt: number; xpErwartet: number;
  levelStart: number; levelEnde: number; levelups: number;
  rollen: RollenVerteilung; hp: number;
  ziel?: readonly [number, number]; zielOk?: boolean;
  wellenDetails: WelleAnalyse[];
}

/** Zielbereiche nach Station (Gespräch 14, Abschnitt 7) */
export const ZIEL_LEVEL: Readonly<Record<number, readonly [number, number]>> = {
  1: [2, 3], 2: [3, 4], 3: [4, 5], 4: [4, 6], 5: [6, 8], 6: [7, 10], 7: [8, 12],
};
export const ZIEL_TEXT = 'Nach Station 1: Level 2–3 · Station 2: 3–4 · Station 3: 4–5 · Station 4: 4–6 · Station 5: 6–8 · Station 6: 7–10 · Station 7: 8–12';

const rollenLeer = (): RollenVerteilung => Object.fromEntries(KAMPF_ROLLEN.map((r) => [r, 0])) as RollenVerteilung;

function welleAnalyse(cfgWelle: StationWelle, cfgStation: StationConfig, stationId: string, planet: string, erf: ErfahrungConfig, ctxGrad: SchwierigkeitsGrad): { anzahl: number; xpGesamt: number; xpErwartet: number; elites: number; hp: number; rollen: RollenVerteilung } {
  const rollen = rollenLeer();
  const gueltig = cfgWelle.gegner.filter((g) => isGegnerTyp(g.typ));
  const explizit = gueltig.some((g) => (g.anzahl ?? 0) > 0);
  const summeAnteil = gueltig.filter((g) => g.anteil > 0).reduce((n, g) => n + g.anteil, 0) || 1;
  const zeilen: { g: StationGegner; n: number }[] = [];
  if (explizit) {
    for (const g of gueltig) {
      const n = Math.min(20, Math.max(0, Math.floor(g.anzahl ?? 0)));
      if (n > 0) zeilen.push({ g, n });
    }
  } else {
    for (const g of gueltig) if (g.anteil > 0) zeilen.push({ g, n: (cfgWelle.anzahl * g.anteil) / summeAnteil });
  }
  let anzahl = 0, xpGesamt = 0, xpErwartet = 0, elites = 0, hp = 0;
  const eliteChance = Math.max(0, Math.min(1, (cfgWelle.eliteChance ?? 0) / 100));
  const xpCtx: XpKontext = { planet, stationId, grad: ctxGrad };
  for (const { g, n } of zeilen) {
    const T = GEGNER_TYPEN[g.typ]; if (!T) continue;
    const klasse = klasseVonTyp(g.typ);
    const eliteImmer = g.elite === true || klasse === 'elite';
    const typRolle = g.rolle && (KAMPF_ROLLEN as readonly string[]).includes(g.rolle) ? g.rolle : rolleVonTyp(g.typ);
    const xpNormal = xpFuerGegner(T.sp, { typ: g.typ, elite: false, level: g.level }, erf, xpCtx);
    const xpElite = xpFuerGegner(T.sp, { typ: g.typ, elite: true, level: g.level }, erf, xpCtx);
    const xpJe = eliteImmer ? xpElite : xpNormal;
    xpGesamt += n * xpJe;
    xpErwartet += n * (eliteImmer ? xpElite : (1 - eliteChance) * xpNormal + eliteChance * xpElite);
    const eliteN = n * (eliteImmer ? 1 : eliteChance);
    elites += eliteN;
    anzahl += n;
    rollen[typRolle] = (rollen[typRolle] ?? 0) + n;
    const hpF = HP_BY_LEVEL[Math.max(0, Math.min(HP_BY_LEVEL.length - 1, Math.round(g.level) - 1))];
    const basisHp = BASE_SPECIES[T.sp]?.hp ?? 10;
    const eliteHp = eliteImmer ? 1.6 : 1 + eliteChance * 0.6;
    hp += n * basisHp * hpF * T.hpMul * eliteHp * (cfgStation.schwierigkeit?.leben ?? 1);
  }
  return { anzahl, xpGesamt, xpErwartet, elites, hp, rollen };
}

export function stationAnalyse(cfgStation: StationConfig, stationId: string, planet: string, erf: ErfahrungConfig = currentErfahrung(), start: { level: number; xp: number } = { level: 1, xp: 0 }, grad: SchwierigkeitsGrad = 'mittel'): StationAnalyse {
  const nW = stationWellenAnzahl(cfgStation);
  // NPC-Stationen (Händler, Begegnung, Artefaktsammler) haben keinen Kampf und geben keine Erfahrung
  if (cfgStation.typ === 'npc') {
    return {
      stationId, planet, name: cfgStation.name, typ: cfgStation.typ, nr: 0,
      gesamtGegner: 0, wellen: 0, eliteAnzahl: 0, xpGesamt: 0, xpErwartet: 0,
      levelStart: start.level, levelEnde: start.level, levelups: 0,
      rollen: rollenLeer(), hp: 0, wellenDetails: [],
    };
  }
  const wellenDetails: WelleAnalyse[] = [];
  const rollen = rollenLeer();
  let gesamt = 0, xpG = 0, xpE = 0, elite = 0, hp = 0;
  for (let i = 1; i <= nW; i++) {
    const w = welleDaten(cfgStation, i);
    const a = welleAnalyse(w, cfgStation, stationId, planet, erf, grad);
    wellenDetails.push({ nr: i, anzahl: a.anzahl, xpGesamt: a.xpGesamt, xpErwartet: a.xpErwartet, elites: a.elites, hp: a.hp, rollen: a.rollen });
    gesamt += a.anzahl; xpG += a.xpGesamt; xpE += a.xpErwartet; elite += a.elites; hp += a.hp;
    for (const r of KAMPF_ROLLEN) rollen[r] = (rollen[r] ?? 0) + (a.rollen[r] ?? 0);
  }
  const gesamtXpBisher = kumulierteXp(start.level, erf) + Math.max(0, start.xp);
  const levelEnde = levelAusXp(gesamtXpBisher + Math.round(xpE), erf);
  return {
    stationId, planet, name: cfgStation.name, typ: cfgStation.typ, nr: 0,
    gesamtGegner: Math.round(gesamt * 10) / 10, wellen: nW, eliteAnzahl: Math.round(elite * 10) / 10,
    xpGesamt: Math.round(xpG), xpErwartet: Math.round(xpE),
    levelStart: start.level, levelEnde: levelEnde.level, levelups: Math.max(0, levelEnde.level - start.level),
    rollen, hp: Math.round(hp),
    wellenDetails,
  };
}

/** Zielbereich nach Stationsposition; bei 7 Stationen genau die Tabelle, bei mehr/weniger dynamisch auf die 7er-Position umgelegt */
export function zielFuer(index: number, anzahl: number): readonly [number, number] {
  if (anzahl === 7) return ZIEL_LEVEL[Math.max(1, Math.min(7, index + 1))];
  const pos = anzahl > 0 ? ((index + 1) / anzahl) * 7 : 7;
  const lo = Math.max(1, Math.min(7, Math.floor(pos)));
  const hi = Math.max(1, Math.min(7, Math.ceil(pos)));
  const a = ZIEL_LEVEL[lo], b = ZIEL_LEVEL[hi];
  const t = hi === lo ? 0 : pos - lo;
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];
}

/** ganze Planetensicht: jede aktive Station der Reihe nach, XP wandert mit, Zielbereiche werden geprüft */
export function planetAnalyse(planet: string, gm?: GmWelt, erf: ErfahrungConfig = currentErfahrung(), grad: SchwierigkeitsGrad = 'mittel'): { planet: string; stationen: StationAnalyse[]; gesamtGegner: number; wellen: number; eliteAnzahl: number; xpGesamt: number; xpErwartet: number; levelEnde: number; hp: number; rollen: RollenVerteilung } {
  const welt = gm ?? stationenGm();
  const planetEintrag = welt.planeten.find((p) => p.id === planet);
  const ids = (planetEintrag?.stationen ?? []).filter((id) => welt.stationen[id]?.aktiv);
  const defs = stationenVon(planet);
  const out: StationAnalyse[] = [];
  let level = 1, xpRest = 0, gesamt = 0, wellen = 0, elite = 0, xpG = 0, xpE = 0, hp = 0;
  const rollen = rollenLeer();
  ids.forEach((id, index) => {
    const entry = welt.stationen[id]; if (!entry) return;
    const cfg = entry.config;
    const nr = index + 1;
    const a = stationAnalyse(cfg, id, planet, erf, { level, xp: xpRest }, grad);
    a.nr = nr;
    if (a.typ !== 'npc') {
      a.ziel = zielFuer(index, ids.length);
      a.zielOk = a.levelEnde >= a.ziel[0] && a.levelEnde <= a.ziel[1];
    }
    out.push(a);
    gesamt += a.gesamtGegner; wellen += a.wellen; elite += a.eliteAnzahl; xpG += a.xpGesamt; xpE += a.xpErwartet; hp += a.hp;
    for (const r of KAMPF_ROLLEN) rollen[r] = (rollen[r] ?? 0) + (a.rollen[r] ?? 0);
    const cum = kumulierteXp(level, erf) + xpRest + Math.round(a.xpErwartet);
    const neu = levelAusXp(cum, erf);
    level = neu.level; xpRest = neu.rest;
  });
  return {
    planet, stationen: out, gesamtGegner: Math.round(gesamt * 10) / 10, wellen, eliteAnzahl: Math.round(elite * 10) / 10,
    xpGesamt: Math.round(xpG), xpErwartet: Math.round(xpE), levelEnde: level, hp: Math.round(hp), rollen,
  };
}

/** durchschnittliche XP eines Gegners über alle UMA-Arten (für die Vorschautabelle) */
export function durchschnittXpProKill(erf: ErfahrungConfig = currentErfahrung()): number {
  const liste = GEGNER_TYP_IDS.filter((t) => GEGNER_TYPEN[t]);
  if (!liste.length) return 10;
  return liste.reduce((n, t) => n + umaXp(t, erf), 0) / liste.length;
}

/** Kennzahlen eines Planeten mit einer Station direkt (für die GM-Anzeige nach jeder Änderung) */
export function stationKennzahlen(planet: string, stationId: string, erf: ErfahrungConfig = currentErfahrung(), grad: SchwierigkeitsGrad = 'mittel', start: { level: number; xp: number } = { level: 1, xp: 0 }): StationAnalyse | null {
  const welt = stationenGm();
  const entry = welt.stationen[stationId];
  if (!entry) return null;
  return stationAnalyse(entry.config, stationId, planet, erf, start, grad);
}

/** gespeicherte Vorlage anwenden (Kopie, bereinigt) */
export function vorlageWelle(v: WellenVorlage): StationWelle {
  return sanitizeWelle(v.welle);
}
