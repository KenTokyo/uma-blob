/** Runde 3, Phase 2/3 (Gespräch 10): DNA-Fragmente als bleibende Ressource – Belohnungen, Konto, einmal verbuchen. Rein: kein DOM, kein three.
 *
 * ## Belohnungen (nur hier, `DNA_BELOHNUNG`)
 *   normaler Gegner 1 · Elitegegner 10 · Zwischenboss 25 · Endboss 50 · Stufe geschafft 10 · erster Sieg auf einem Planeten 100.
 *   - Elite = die Elite des Ablaufs (Planet 1), jeder Gegner der Variante „Elite“, Anführer einer Begegnung, Set-Mutanten.
 *   - Zwischenboss = ein Wächter einer Stufe (benannter Einzelgegner der Karte). Endboss = der Boss des Planeten.
 *   - **Helfer geben nichts** (`DNA_HELFER` = 0): die Mini-Kebos des Brutrufers, die Mini-Käfer aus „Teilen“/„Ruft Hilfe“ und die Brut des
 *     Endbosses. Sie kommen nach, solange ihr Rufer lebt – sonst ließe sich DNA farmen. (Erfahrung der Boss-Brut bleibt wie sie war.)
 *   - Stufen: „geschafft“ ist jede Stufe vor der, die gerade läuft; beim Sieg alle (`sim.stufen.gesamt`). Eine Einzelmission zählt nur ihre eigene Station.
 *   - Erster Planetensieg: nur beim Sieg, einmal je Planet für immer (`siege` im Speicher).
 *   Die Sim rechnet die Gegner selbst (`dnaFuerGegner` in `Sim.kill`, `sim.dna`/`sim.dnaGained`/`sim.dnaQuellen`); Stufen und Planetensieg
 *   kommen hier dazu (`dnaPosten`). Das HUD oben zeigt `dnaImLauf(sim)` (Gegner + geschaffte Stufen).
 *
 * ## Konto und Lauf-ID (localStorage `ab.dna.v1`)
 *   `{ version, konto, verbucht: [Lauf-IDs], siege: [Planeten], offen: Zwischenstand | null, letzte: Abrechnung | null }`.
 *   - Jeder Spieler-Lauf bekommt eine Lauf-ID (`DnaLauf`, angelegt in game.ts `newSim` mit `spielen`, nie im GM-Testlauf).
 *   - Verbucht wird genau einmal (`verbucheDna`): die ID steht danach in `verbucht` (die letzten `DNA_GRENZEN.ids`). Ein zweites Sieg-/Todes-
 *     Ereignis, Neustart, „Held wechseln“, „Zur Lobby“ nach dem Ergebnis: dieselbe ID → nichts mehr dazu.
 *   - Abbruch mitten im Lauf (Beenden, Zur Lobby aus der Pause, Neustart, Held wechseln): **das bis dahin Gesammelte wird einmal verbucht**
 *     (Gegner + geschaffte Stufen, kein Planetensieg) – wer abbricht, steht nie schlechter da als wer stirbt.
 *   - Neuladen/Schließen der Seite mitten im Lauf: der Lauf schreibt seinen Zwischenstand bei jeder Änderung nach `offen`; beim nächsten Laden
 *     wird er als Abbruch verbucht (`nachgeholt`). Verbuchen schreibt Konto, ID und `offen = null` in EINEM Schreiben.
 *   - Vor jedem Schreiben wird der Speicher neu gelesen (zwei Tabs überschreiben sich nicht das Konto).
 *
 * ## Für die Evolution (später): `dnaKonto()`, `gibDnaAus(kosten)` (false = zu wenig, nichts abgezogen), `onDna(fn)`.
 */

import { EXPEDITION_BONUS, planetStationen, schliesseExpeditionAb, schliesseStationAb, STATION_ANZAHL, type StartWahl } from './spielmodi.ts';
import { pflichtStationen, planetZiele, versuchAbschliessen, versuchFehlgeschlagen, ZIEL_IDS, GRAD_IDS, type PlanetGrad, type ZusatzWerte } from './galaxien.ts';
import { bucheKristalle } from './freischalt.ts';

export type DnaQuelle = 'gegner' | 'elite' | 'zwischenboss' | 'endboss' | 'stufe' | 'planetensieg' | 'expedition';
export const DNA_QUELLEN: readonly DnaQuelle[] = ['gegner', 'elite', 'zwischenboss', 'endboss', 'stufe', 'planetensieg', 'expedition'];

/** DIE Tabelle: wie viel DNA jede Quelle gibt (je Stück) */
export const DNA_BELOHNUNG: Readonly<Record<DnaQuelle, number>> = { gegner: 1, elite: 10, zwischenboss: 25, endboss: 50, stufe: 10, planetensieg: 100, expedition: EXPEDITION_BONUS.dna };
/** beschworene / geteilte Helfer und die Brut des Endbosses */
export const DNA_HELFER = 0;
/** Namen in der Abrechnung (Einzahl, Mehrzahl) */
export const DNA_NAMEN: Readonly<Record<DnaQuelle, readonly [string, string]>> = {
  expedition: ['Expeditionsbonus', 'Expeditionsboni'],
  gegner: ['Gegner', 'Gegner'], elite: ['Elitegegner', 'Elitegegner'], zwischenboss: ['Zwischenboss', 'Zwischenbosse'],
  endboss: ['Endboss', 'Endbosse'], stufe: ['Stufe geschafft', 'Stufen geschafft'], planetensieg: ['Erster Sieg auf dem Planeten', 'Erste Siege'],
};
export const DNA_KEY = 'ab.dna.v1';
export const DNA_GRENZEN = { konto: 9_999_999, ids: 200 } as const;

export type DnaPosten = Partial<Record<DnaQuelle, { n: number; dna: number }>>;
export type DnaEnde = 'sieg' | 'niederlage' | 'abbruch';
export interface DnaAbrechnung {
  id: string; planet: string; ende: DnaEnde;
  /** je Quelle Anzahl und DNA */
  posten: DnaPosten;
  verdient: number; vorher: number; neu: number;
  /** dieser Lauf gab den ersten Sieg auf dem Planeten */
  ersterSieg: boolean;
  /** Overnight 01: neu verdiente Planetensterne eines vollständigen Planetenversuchs (nur mit gewähltem Grad) */
  planetenSterne?: { neueSterne: number; ziele: string[]; erreicht?: string[]; grad?: PlanetGrad;
    versuch?: { kampfzeit: number; zeitlimit: number; werte: ZusatzWerte; zusatz: boolean } };
}
interface Offen { id: string; planet: string; posten: DnaPosten }
export interface DnaStand {
  version: 1; konto: number; verbucht: string[]; siege: string[]; offen: Offen | null; letzte: DnaAbrechnung | null;
}

// ---------------------------------------------------------------- Gegner → Quelle
/** was die Sim von einem besiegten Gegner weiß (sim.ts `Enemy`, nur gelesen) */
export interface DnaGegner {
  mini?: boolean; brood?: boolean; herr?: number; boss?: boolean; variant?: string | null;
  unique?: { lead?: boolean; elite?: boolean; set?: unknown } | null;
}
/** welche Quelle ein besiegter Gegner ist; null = ein Helfer (gibt `DNA_HELFER`) */
export function dnaQuelle(e: DnaGegner): DnaQuelle | null {
  if (e.mini || e.brood || e.herr) return null;
  if (e.boss) return 'endboss';
  const u = e.unique;
  if (u && !u.lead && !u.elite && !u.set) return 'zwischenboss';
  if (u || e.variant === 'elite') return 'elite';
  return 'gegner';
}
export function dnaFuerGegner(e: DnaGegner): { quelle: DnaQuelle | null; dna: number } {
  const quelle = dnaQuelle(e);
  return { quelle, dna: quelle ? DNA_BELOHNUNG[quelle] : DNA_HELFER };
}

// ---------------------------------------------------------------- der Lauf (liest die Sim)
/** was die Rechnung von der Sim braucht */
export interface DnaSim {
  startWahl?: StartWahl | null;
  station?: unknown;
  dnaQuellen: DnaPosten; over: 'win' | 'lose' | null; stufe: number; stufen: { gesamt: number };
}
/** wie viele Stufen schon geschafft sind: beim Sieg alle, sonst die vor der laufenden */
export function stufenGeschafft(sim: DnaSim): number {
  if (sim.startWahl?.modus === 'einzelmission' || (!!sim.station && sim.startWahl?.modus !== 'expedition')) return sim.over === 'win' ? 1 : 0;
  return Math.max(0, sim.over === 'win' ? sim.stufen.gesamt : sim.stufe - 1);
}
/** die Posten des Laufs bis jetzt (Gegner aus der Sim + geschaffte Stufen; der Planetensieg kommt erst beim Verbuchen) */
export function dnaPosten(sim: DnaSim): DnaPosten {
  const out: DnaPosten = {};
  for (const q of DNA_QUELLEN) { const p = sim.dnaQuellen[q]; if (p && p.n > 0) out[q] = { n: p.n, dna: p.dna }; }
  const st = stufenGeschafft(sim);
  if (st > 0) out.stufe = { n: st, dna: st * DNA_BELOHNUNG.stufe };
  return out;
}
export const dnaSumme = (p: DnaPosten): number => DNA_QUELLEN.reduce((s, q) => s + (p[q]?.dna ?? 0), 0);
/** die DNA, die das HUD im Lauf zeigt */
export const dnaImLauf = (sim: DnaSim): number => dnaSumme(dnaPosten(sim));

// ---------------------------------------------------------------- Speicher
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const ganz = (v: unknown, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 80;
const leer = (): DnaStand => ({ version: 1, konto: 0, verbucht: [], siege: [], offen: null, letzte: null });

function cleanPosten(raw: unknown): DnaPosten {
  const out: DnaPosten = {};
  if (!obj(raw)) return out;
  for (const q of DNA_QUELLEN) { const p = raw[q]; if (obj(p)) { const n = ganz(p.n, 99999), dna = ganz(p.dna, DNA_GRENZEN.konto); if (n > 0 || dna > 0) out[q] = { n, dna }; } }
  return out;
}
/** jede Eingabe (kaputt, alt, JSON-Text) → ein gültiger Stand; wirft nie */
export function sanitizeDna(raw: unknown): DnaStand {
  try {
    let d = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return leer(); } }
    if (!obj(d)) return leer();
    const out = leer();
    out.konto = ganz(d.konto, DNA_GRENZEN.konto);
    if (Array.isArray(d.verbucht)) out.verbucht = [...new Set(d.verbucht.filter(text))].slice(-DNA_GRENZEN.ids);
    if (Array.isArray(d.siege)) out.siege = [...new Set(d.siege.filter(text))];
    if (obj(d.offen) && text(d.offen.id) && text(d.offen.planet)) out.offen = { id: d.offen.id, planet: d.offen.planet, posten: cleanPosten(d.offen.posten) };
    const l = d.letzte;
    if (obj(l) && text(l.id) && text(l.planet) && (l.ende === 'sieg' || l.ende === 'niederlage' || l.ende === 'abbruch')) {
      out.letzte = { id: l.id, planet: l.planet, ende: l.ende, posten: cleanPosten(l.posten), verdient: ganz(l.verdient, DNA_GRENZEN.konto),
        vorher: ganz(l.vorher, DNA_GRENZEN.konto), neu: ganz(l.neu, DNA_GRENZEN.konto), ersterSieg: l.ersterSieg === true };
    }
    return out;
  } catch { return leer(); }
}

let store: Store | null = null;
let current: DnaStand = leer();
let geladen = false;
/** was beim Laden aus einem offenen Lauf (Seite neu geladen / geschlossen) nachgeholt wurde */
let nachgeholt: DnaAbrechnung | null = null;
const listeners = new Set<() => void>();
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** den Speicher frisch lesen (andere Tabs, Neuladen) */
function lies(): DnaStand {
  let t: string | null = null;
  try { t = store?.getItem(DNA_KEY) ?? null; } catch { t = null; }
  return t ? sanitizeDna(t) : (store ? leer() : current);
}
function schreib(next: DnaStand) {
  current = next;
  try { store?.setItem(DNA_KEY, JSON.stringify(next)); } catch { /* Speicher voll/gesperrt: gilt bis die Seite zugeht */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* ein Zuhörer darf das Speichern nicht brechen */ } });
}
/** lesen – ändern – schreiben in einem Zug */
function aendere(fn: (d: DnaStand) => void): DnaStand {
  if (!geladen) ladeDna();
  const d = lies();
  fn(d);
  schreib(sanitizeDna(d));
  return current;
}

/** den Stand laden; ein offener Lauf vom letzten Mal wird dabei einmal als Abbruch verbucht (`dnaNachgeholt`) */
export function ladeDna(storage: Store | null = defaultStore()): DnaStand {
  store = storage;
  geladen = true;
  current = store ? lies() : leer();
  nachgeholt = null;
  const o = current.offen;
  if (o) nachgeholt = verbucheDna({ id: o.id, planet: o.planet }, o.posten, 'abbruch');
  return current;
}
const ensure = () => { if (!geladen) ladeDna(); };
export const dnaStand = (): DnaStand => (ensure(), current);
export const dnaKonto = (): number => dnaStand().konto;
export const dnaNachgeholt = (): DnaAbrechnung | null => (ensure(), nachgeholt);
export const planetBesiegt = (planet: string): boolean => dnaStand().siege.includes(planet);
export function onDna(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** für die Evolution: `kosten` DNA ausgeben; false = zu wenig (nichts abgezogen) */
export function gibDnaAus(kosten: number): boolean {
  const k = Math.round(kosten);
  if (!(k >= 0)) return false;
  let ok = false;
  aendere((d) => { if (d.konto >= k) { d.konto -= k; ok = true; } });
  return ok;
}


/** DNA gutschreiben (Erfolgs-Belohnungen, nur positive ganze Zahlen); gibt das neue Konto zurück */
export function gibDna(menge: number): number {
  const k = Math.round(menge);
  if (!(k > 0)) return dnaKonto();
  let neu = 0;
  aendere((d) => { neu = Math.min(DNA_GRENZEN.konto, Math.max(0, d.konto + k)); d.konto = neu; });
  return neu;
}

/** der Zwischenstand eines laufenden Laufs (für Neuladen/Schließen der Seite); ein schon verbuchter Lauf schreibt nichts mehr */
export function merkeOffen(lauf: { id: string; planet: string }, posten: DnaPosten) {
  aendere((d) => { if (!d.verbucht.includes(lauf.id)) d.offen = { id: lauf.id, planet: lauf.planet, posten }; });
}

/** EINMAL verbuchen: Posten (+ erster Planetensieg beim Sieg) aufs Konto, ID merken, `offen` weg – alles in einem Schreiben.
 * Dieselbe ID noch einmal: nichts dazu; zurück kommt die gespeicherte Abrechnung dieses Laufs (sonst null). */
export function verbucheDna(lauf: { id: string; planet: string }, posten: DnaPosten, ende: DnaEnde, wahl?: StartWahl | null, daten?: { erledigt?: string[]; kampfzeit?: number; zielZaehler?: Record<string, number> }): DnaAbrechnung | null {
  let neuerSieg = false;
  let out: DnaAbrechnung | null = null;
  aendere((d) => {
    if (d.offen?.id === lauf.id) d.offen = null;
    if (d.verbucht.includes(lauf.id)) { out = d.letzte?.id === lauf.id ? d.letzte : null; return; }
    const p: DnaPosten = cleanPosten(posten);
    // Ein offener Zwischenstand darf keinen Abschlussbonus mitbringen.
    delete p.expedition;
    neuerSieg = ende === 'sieg';
    const stationenAnzahl = wahl ? Math.max(1, planetStationen(wahl.planet).length || STATION_ANZAHL) : STATION_ANZAHL;
    const planetensieg = wahl?.modus !== 'einzelmission' || wahl.station >= stationenAnzahl;
    const ersterSieg = neuerSieg && planetensieg && !d.siege.includes(lauf.planet);
    if (neuerSieg && wahl?.modus === 'expedition') p.expedition = { n: 1, dna: EXPEDITION_BONUS.dna };
    if (ersterSieg) { p.planetensieg = { n: 1, dna: DNA_BELOHNUNG.planetensieg }; d.siege.push(lauf.planet); }
    const verdient = dnaSumme(p), vorher = d.konto, neu = Math.min(DNA_GRENZEN.konto, vorher + verdient);
    d.konto = neu;
    d.verbucht = [...d.verbucht, lauf.id].slice(-DNA_GRENZEN.ids);
    out = { id: lauf.id, planet: lauf.planet, ende, posten: p, verdient: neu - vorher, vorher, neu, ersterSieg };
    d.letzte = out;
  });
  // Erst nach dem Speichern der Lauf-ID dürfen weitere Speicher und deren Listener reagieren.
  if (neuerSieg && wahl) {
    if (wahl.modus === 'expedition') {
      schliesseExpeditionAb(lauf.planet);
      bucheKristalle(EXPEDITION_BONUS.kristalle);
      const grad = wahl.grad;
      if (grad && GRAD_IDS.includes(grad) && wahl.planet === lauf.planet) {
        // Der Versuch beginnt beim Start. Am Ende nur den tatsächlich laufenden Versuch auswerten.
        const r = versuchAbschliessen(lauf.planet, grad, daten);
        if (out && r.ok && r.stand && r.ergebnis) {
          const z = planetZiele(lauf.planet, grad);
          (out as DnaAbrechnung).planetenSterne = {
            neueSterne: r.neueSterne, ziele: r.ziele, erreicht: ZIEL_IDS.filter(id => z[id]), grad,
            versuch: { kampfzeit: r.stand.kampfzeit, zeitlimit: r.stand.zeitlimit,
              werte: r.stand.zielZaehler, zusatz: r.ergebnis.zusatz },
          };
        }
      }
    } else schliesseStationAb(lauf.planet, wahl.station);
  } else if (wahl?.modus === 'expedition' && wahl.grad && ende !== 'sieg') {
    versuchFehlgeschlagen(lauf.planet, wahl.grad as PlanetGrad);
  }
  return out;
}

// ---------------------------------------------------------------- ein Lauf (game.ts)
let zaehler = 0;
/** eine neue Lauf-ID: Zeit + Zufall + Zähler (eindeutig auch bei vielen Läufen in derselben Millisekunde) */
export const neueLaufId = (now = Date.now(), rnd = Math.random): string =>
  `${now.toString(36)}-${Math.floor(rnd() * 36 ** 6).toString(36).padStart(6, '0')}-${(zaehler++).toString(36)}`;

/** ein Spieler-Lauf: merkt seinen Zwischenstand, verbucht sich genau einmal. game.ts: `new DnaLauf(planet)` in `newSim` (nur `spielen`,
 * kein GM-Testlauf), `frame(sim)` je Bild im Kampf, `ende(sim)` bei Sieg/Niederlage und bevor ein neuer Lauf beginnt (Abbruch) */
export class DnaLauf {
  readonly id: string;
  readonly planet: string;
  abrechnung: DnaAbrechnung | null = null;
  private zuletzt = 0;
  private fertig = false;
  constructor(planet: string, id = neueLaufId()) { this.planet = planet; this.id = id; }
  /** schreibt den Zwischenstand, sobald sich die DNA des Laufs ändert */
  frame(sim: DnaSim) {
    if (this.fertig) return;
    const p = dnaPosten(sim), s = dnaSumme(p);
    if (s === this.zuletzt) return;
    this.zuletzt = s;
    merkeOffen(this, p);
  }
  /** verbucht den Lauf (Sieg / Niederlage nach `sim.over`, sonst Abbruch) – nur beim ersten Aufruf; danach die Abrechnung von damals */
  ende(sim: DnaSim): DnaAbrechnung | null {
    if (this.fertig) return this.abrechnung;
    this.fertig = true;
    const erweitert = sim as DnaSim & { time?: number; healCount?: number; specialUses?: number; blobsLost?: number; zielDaten?: Record<string, number> };
    const zd = erweitert.zielDaten ?? {};
    const daten = {
      // Nur die gewonnene Expedition bis zur letzten Stufe mit besiegtem Boss deckt alle Pflichtstationen ab.
      erledigt: sim.startWahl?.modus === 'expedition' && sim.startWahl.grad && !sim.station
        && sim.over === 'win' && sim.stufe === sim.stufen.gesamt && sim.dnaQuellen.endboss?.n
        ? pflichtStationen(this.planet) : undefined,
      kampfzeit: typeof erweitert.time === 'number' ? erweitert.time : 0,
      zielZaehler: {
        heilungen: zd.heilungen ?? erweitert.healCount ?? 0, bossHeilungen: zd.bossHeilungen ?? 0, bossKampfzeit: zd.bossKampfzeit ?? 0,
        bossHpPct: zd.bossHpPct ?? 100, minStationHpPct: zd.minStationHpPct ?? 100, artefakteBoss: zd.artefakteBoss ?? 0,
        mutationenBoss: zd.mutationenBoss ?? 0, eliteTag: zd.eliteTag ?? 0, eliteNacht: zd.eliteNacht ?? 0, markierteKills: zd.markierteKills ?? 0,
        impulszyklen: zd.impulszyklen ?? 0, bossPhase: zd.bossPhase ?? 0,
        ausfaelle: erweitert.blobsLost ?? 0, speziale: erweitert.specialUses ?? 0,
      },
    };
    this.abrechnung = verbucheDna(this, dnaPosten(sim), sim.over === 'win' ? 'sieg' : sim.over === 'lose' ? 'niederlage' : 'abbruch', sim.startWahl, daten);
    return this.abrechnung;
  }
}
