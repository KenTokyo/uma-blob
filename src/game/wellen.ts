/** Gespräch 14: die Werks-Gegnerwellen der Stationen – Rollen, thematische Mischung, Zahlen und Wellenverteilung an EINER Stelle.
 *
 * Jeder Planet hat einen eigenen Gegnerpool (die fünf alten Planeten ihre bisherigen Arten, die zehn neuen ihre fünf Arten + Elite).
 * Die Stationen folgen der Reihe Einstieg → Erweiterung → Kombination → Besonderheit → Spezialisierung → Herausforderung → Boss:
 *   Stufe 1: 12–18 Gegner, 2–3 Arten, überwiegend schwache Nahkämpfer/Schwärme, keine komplexen Synergien
 *   Stufe 2: 18–24 Gegner, 3–4 Arten, Nahkämpfer, Schwärme und erste Fernkämpfer
 *   Stufe 3: 24–32 Gegner, 3–5 Arten, erste Tanks, Unterstützer/Heiler und ein möglicher Elitegegner
 *   Stufe 4: 24–32 Gegner (wenn gekämpft wird), komplexere Kombinationen (Tanks schützen Fernkämpfer, Heiler unterstützen Panzer)
 *   Stufe 5: 30–40 Gegner, 4–6 Arten, Elitegegner, Heiler und synergierende Gruppen
 *   Stufe 6: 38–50 Gegner, 5–7 Arten, mehrere Elitegegner, anspruchsvolle Rollenmischung
 *   Stufe 7: Boss mit Begleitwellen (der Boss selbst kommt aus src/game/boss.ts)
 * Die Zahlen gelten je Station und werden auf drei Wellen verteilt; die erste Welle bleibt einfach, die letzte trägt Elite/Heiler.
 * `standardWellen(planet, index, anzahl, grad)` liefert die Werkswellen; der GM-Welleneditor und „Gegnerwellen vorschlagen“ nutzen
 * dieselbe Verteilung mit einem gewählten Schwierigkeitsgrad.
 */
import { GEGNER_TYPEN, type GegnerTypId, type Rolle } from './gegnertypen.ts';
import { ERW_GEGNER_JE_PLANET, ERW_PLANET_IDS } from './erweiterungDaten.ts';
import type { StationGegner, StationWelle } from './stationen.ts';

export type WellenGrad = 'leicht' | 'mittel' | 'schwer';
export const WELLEN_GRADE: readonly WellenGrad[] = ['leicht', 'mittel', 'schwer'];
export const WELLEN_GRAD_NAMEN: Readonly<Record<WellenGrad, string>> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer' };

/** Gegnerpool je Planet (Ids der Gegnertypen) */
const ALTE_POOLS: Readonly<Record<string, readonly GegnerTypId[]>> = {
  moosmond: ['kebo', 'fwuop', 'flitzkebo', 'trisdy', 'hopsbock', 'peckmo', 'gribber', 'brutrufer', 'helmpeckmo'],
  zuckerfrost: ['fwuop', 'kebo', 'flitzkebo', 'peckmo', 'trisdy', 'hopsbock', 'helmpeckmo', 'gribber'],
  glutklumpen: ['peckmo', 'kebo', 'trisdy', 'flitzkebo', 'hopsbock', 'helmpeckmo', 'brutrufer'],
  kristallgarten: ['gweep', 'fwuop', 'flitzkebo', 'gribber', 'trisdy', 'peckmo', 'helmpeckmo'],
  sturmriese: ['fwuop', 'kebo', 'flitzkebo', 'trisdy', 'hopsbock', 'brutrufer', 'peckmo', 'helmpeckmo'],
};

export function planetenTypen(planet: string): GegnerTypId[] {
  if (ALTE_POOLS[planet]) return [...ALTE_POOLS[planet]];
  if (ERW_GEGNER_JE_PLANET[planet]) return [...ERW_GEGNER_JE_PLANET[planet]];
  return [...ALTE_POOLS.moosmond];
}

type Kategorie = 'melee' | 'swarm' | 'ranged' | 'tank' | 'heiler' | 'support' | 'assassin' | 'elite';
const KAT_REIHENFOLGE: readonly Kategorie[] = ['melee', 'swarm', 'ranged', 'tank', 'heiler', 'support', 'assassin', 'elite'];

export const istEliteTyp = (typ: GegnerTypId): boolean => /e$/.test(typ) && !['gweep'].includes(typ);

export function kategorieVonTyp(typ: GegnerTypId): Kategorie {
  const t = GEGNER_TYPEN[typ];
  if (!t) return 'melee';
  if (istEliteTyp(typ)) return 'elite';
  const r: Rolle = t.rolle;
  if (r === 'fern') return 'ranged';
  if (r === 'tank') return 'tank';
  if (r === 'heiler') return 'heiler';
  if (r === 'beschwoerer') return 'support';
  if (r === 'springer') return 'assassin';
  // flinke, zerbrechliche Flieger/Läufer sind die Schwarmgegner; die zäheren Nahkämpfer stehen für Nahkampf
  if (typ === 'fwuop' || typ === 'flitzkebo' || /2$/.test(typ)) return 'swarm';
  return 'melee';
}

interface KategoriePool { melee: GegnerTypId[]; swarm: GegnerTypId[]; ranged: GegnerTypId[]; tank: GegnerTypId[]; heiler: GegnerTypId[]; support: GegnerTypId[]; assassin: GegnerTypId[]; elite: GegnerTypId[] }

function poolNachKategorie(planet: string): KategoriePool {
  const out: KategoriePool = { melee: [], swarm: [], ranged: [], tank: [], heiler: [], support: [], assassin: [], elite: [] };
  for (const typ of planetenTypen(planet)) {
    if (!GEGNER_TYPEN[typ]) continue;
    out[kategorieVonTyp(typ)].push(typ);
  }
  return out;
}

/** eine sinnvolle Ersatzart, wenn eine Rolle im Pool des Planeten fehlt */
function ersatz(pool: KategoriePool, kat: Kategorie): GegnerTypId | null {
  const order: Record<Kategorie, Kategorie[]> = {
    melee: ['melee', 'swarm', 'assassin', 'ranged', 'tank', 'heiler', 'support', 'elite'],
    swarm: ['swarm', 'melee', 'assassin', 'ranged', 'tank', 'heiler', 'support', 'elite'],
    ranged: ['ranged', 'melee', 'swarm', 'assassin', 'support', 'tank', 'heiler', 'elite'],
    tank: ['tank', 'melee', 'swarm', 'ranged', 'support', 'heiler', 'assassin', 'elite'],
    heiler: ['heiler', 'ranged', 'tank', 'melee', 'swarm', 'assassin', 'support', 'elite'],
    support: ['support', 'heiler', 'ranged', 'tank', 'melee', 'swarm', 'assassin', 'elite'],
    assassin: ['assassin', 'swarm', 'melee', 'ranged', 'tank', 'heiler', 'support', 'elite'],
    elite: ['elite', 'tank', 'melee', 'ranged', 'support', 'heiler', 'swarm', 'assassin'],
  };
  for (const k of order[kat]) if (pool[k].length) return pool[k][0];
  return null;
}

/** Anteil der Rollen je Stationsstufe (Summe 1); Elite/Heiler/Tanks kommen erst später dazu */
const MISCHUNG: Readonly<Record<number, readonly (readonly [Kategorie, number])[]>> = {
  1: [['melee', 0.55], ['swarm', 0.30], ['melee', 0.15]],
  2: [['melee', 0.40], ['swarm', 0.25], ['ranged', 0.20], ['assassin', 0.15]],
  3: [['melee', 0.30], ['swarm', 0.15], ['ranged', 0.20], ['tank', 0.15], ['heiler', 0.10], ['support', 0.10]],
  4: [['melee', 0.25], ['swarm', 0.15], ['ranged', 0.20], ['tank', 0.20], ['heiler', 0.10], ['assassin', 0.10]],
  5: [['melee', 0.20], ['ranged', 0.20], ['tank', 0.15], ['heiler', 0.15], ['elite', 0.10], ['swarm', 0.10], ['support', 0.10]],
  6: [['melee', 0.15], ['ranged', 0.20], ['tank', 0.20], ['heiler', 0.15], ['elite', 0.15], ['support', 0.10], ['assassin', 0.05]],
  7: [['melee', 0.30], ['ranged', 0.25], ['tank', 0.30], ['heiler', 0.15]],
};

/** Gegnerzahlen je Stationsstufe (gesamte Station, auf die Wellen verteilt) */
const GESAMT: Readonly<Record<number, number>> = { 1: 12, 2: 20, 3: 28, 4: 28, 5: 36, 6: 44, 7: 15 };
const ABSTAND: Readonly<Record<number, number>> = { 1: 0.34, 2: 0.32, 3: 0.30, 4: 0.29, 5: 0.27, 6: 0.24, 7: 0.28 };
/** früheste Welle (0-basiert), in der eine Rolle auftauchen darf */
const FRUEHESTENS: Readonly<Record<Kategorie, number>> = { melee: 0, swarm: 0, ranged: 0, assassin: 1, tank: 1, heiler: 1, support: 1, elite: 2 };

/** Stationsstufe (1 … 7) aus Position und Stationsanzahl: 1 Einstieg, 2 Erweiterung, 3 Kombination, 4 Besonderheit,
 * 5 Spezialisierung, 6 Herausforderung, 7 Boss. Bei 6–9 Stationen werden die mittleren Stufen dynamisch verteilt. */
export function stationsStufe(index: number, anzahl: number): number {
  if (anzahl <= 1) return 7;
  if (index >= anzahl - 1) return 7;
  if (anzahl === 7) return Math.max(1, Math.min(6, index + 1));
  const t = anzahl - 2;
  if (t <= 1) return 1;
  return Math.max(1, Math.min(6, 1 + Math.round((index * 5) / t)));
}

function rundenVerteilen(total: number, anteile: readonly number[]): number[] {
  const sum = anteile.reduce((a, b) => a + b, 0) || 1;
  const roh = anteile.map((a) => (total * a) / sum);
  const out = roh.map(Math.floor);
  let rest = total - out.reduce((a, b) => a + b, 0);
  const reihe = roh.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || b.i - a.i);
  for (let k = 0; rest > 0; k++, rest--) out[reihe[k % reihe.length].i]++;
  return out;
}

interface Eintrag { typ: GegnerTypId; kat: Kategorie; anzahl: number; level: number; elite: boolean }

/** Werkswellen einer Station. `planet` = Planeten-ID, `index` = 0-basierte Position in der Stationsliste, `anzahl` = Stationszahl,
 * `grad` = gewünschter Schwierigkeitsgrad (leicht/mittel/schwer). Deterministisch (keine Zufallszahlen). */
export function standardWellen(planet: string, index: number, anzahl: number, grad: WellenGrad = 'mittel'): StationWelle[] {
  const stufe = stationsStufe(index, anzahl);
  const pool = poolNachKategorie(planet);
  const istNeu = ERW_PLANET_IDS.includes(planet as never);
  const faktor = grad === 'leicht' ? 0.88 : grad === 'schwer' ? 1.12 : 1;
  // Stufe 1 bleibt in der Vorgabe (12–18) auch bei leicht/schwer; die anderen skalieren leicht
  let gesamt = GESAMT[stufe] ?? 12;
  if (stufe === 1) gesamt = planet === 'moosmond' ? 12 : 14;
  else gesamt = Math.max(6, Math.round(gesamt * faktor));
  // Elitezahl deckeln, damit die Mischung nicht in Elite-Rudeln kippt
  const maxElite = grad === 'schwer' ? (stufe >= 6 ? 4 : stufe >= 5 ? 3 : stufe >= 3 ? 2 : 1) : stufe >= 6 ? 3 : stufe >= 5 ? 2 : stufe >= 3 ? 1 : 0;
  const mix = MISCHUNG[stufe] ?? MISCHUNG[1];
  // Rollenmischung auf echte Kategorien legen (fehlende Rollen fallen auf Ersatzarten zurück)
  const katAnteil = new Map<Kategorie, number>();
  for (const [kat, w] of mix) {
    const ers = ersatz(pool, kat);
    if (!ers) continue;
    const echte = pool[kat].length ? kat : kategorieVonTyp(ers);
    katAnteil.set(echte, (katAnteil.get(echte) ?? 0) + w);
  }
  const kats = [...katAnteil.keys()];
  if (!kats.length) kats.push('melee');
  const zahlen = rundenVerteilen(gesamt, kats.map((k) => katAnteil.get(k) ?? 1));
  let eliteN = 0;
  const eintraege: Eintrag[] = [];
  const level = stufe <= 2 ? 1 : stufe <= 6 ? 2 : 2;
  kats.forEach((kat, ki) => {
    let n = zahlen[ki];
    const liste = pool[kat].length ? pool[kat] : [ersatz(pool, kat)!];
    if (kat === 'elite') {
      n = Math.min(n, maxElite);
      eliteN += n;
    }
    if (n <= 0) return;
    // auf die Arten der Kategorie verteilen (jede Art bekommt möglichst gleich viele, verschiedene Arten wechseln sich ab)
    for (let j = 0; j < n; j++) {
      const typ = liste[j % liste.length];
      const vorhanden = eintraege.find((e) => e.typ === typ);
      if (vorhanden) vorhanden.anzahl++;
      else eintraege.push({ typ, kat, anzahl: 1, level, elite: false });
    }
  });
  // bei alten Planeten ohne eigene Eliteart wird die stärkste Panzer-/Nahkampfart zur Elite markiert (nur Stufe 5–7)
  if (!istNeu && eliteN === 0 && stufe >= 5) {
    const kandidat = eintraege.find((e) => e.typ === 'helmpeckmo') ?? eintraege.find((e) => e.typ === 'gribber') ?? eintraege.find((e) => e.kat === 'tank');
    if (kandidat) { kandidat.elite = true; eliteN = 1; }
  }
  // Wellen: Zielanteile [0.28, 0.33, 0.39]; jede Rolle darf erst ab ihrer frühesten Welle kommen
  const wellen: { typ: GegnerTypId; kat: Kategorie; anzahl: number; level: number; elite: boolean }[][] = [[], [], []];
  for (const e of eintraege) {
    const start = Math.min(2, FRUEHESTENS[e.kat] ?? 0);
    const erlaubt = [start, start + 1, start + 2].filter((i) => i <= 2);
    const teile = [0, 0, 0];
    if (e.anzahl <= erlaubt.length) {
      // wenige Gegner: jede erlaubte Welle bekommt einen, beginnend bei der frühesten
      for (let k = 0; k < e.anzahl; k++) teile[erlaubt[k]]++;
    } else {
      const basis = Math.floor(e.anzahl / erlaubt.length), rest = e.anzahl % erlaubt.length;
      for (const wi of erlaubt) teile[wi] = basis;
      // Überschuss nach hinten (die letzte Welle ist die schwerste)
      for (let r = 0; r < rest; r++) teile[erlaubt[erlaubt.length - 1 - r]]++;
    }
    teile.forEach((n, wi) => { if (n > 0) wellen[wi].push({ typ: e.typ, kat: e.kat, anzahl: n, level: e.level, elite: e.elite }); });
  }
  // falls eine Welle leer bleibt (sehr wenige Arten), aus der größten Welle etwas abgeben
  for (let wi = 0; wi < 3; wi++) {
    if (wellen[wi].length) continue;
    const quelle = [...wellen].map((w, i) => ({ w, i })).sort((a, b) => b.w.reduce((n, e) => n + e.anzahl, 0) - a.w.reduce((n, e) => n + e.anzahl, 0))[0];
    const gros = quelle.w.sort((a, b) => b.anzahl - a.anzahl)[0];
    if (gros && gros.anzahl > 1) { gros.anzahl--; wellen[wi].push({ ...gros, anzahl: 1 }); }
  }
  return wellen.map((w) => {
    const summe = w.reduce((n, e) => n + e.anzahl, 0);
    const gegner: StationGegner[] = w.map((e) => ({
      typ: e.typ, level: e.level, anteil: Math.max(1, Math.round((e.anzahl / Math.max(1, summe)) * 100)), anzahl: e.anzahl,
      ...(e.elite ? { elite: true } : {}),
    }));
    return {
      anzahl: Math.min(12, Math.max(1, summe)),
      gegner,
      abstand: ABSTAND[stufe] ?? 0.3,
      eliteChance: 0,
    };
  });
}

/** Wellen für den Vorschlag „Gegnerwellen vorschlagen“ (gleiche Verteilung, gewählter Grad) */
export function wellenVorschlag(planet: string, index: number, anzahl: number, grad: WellenGrad = 'mittel'): StationWelle[] {
  return standardWellen(planet, index, anzahl, grad);
}
