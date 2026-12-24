/** Die Kampfanalyse (Gespräch 1, Schritt 7): ein Sammler, der nur LIEST, was die Sim (src/game/sim.ts) ohnehin an Ereignissen ausgibt,
 * und daraus je Lauf misst:
 *  - Schaden pro Sekunde des Blobs: Verlauf in Sekunden-Eimern (Kampfzeit `sim.time`, die Level-up-Wahl zählt nicht), Spitze, Schnitt.
 *    Die Summen kommen aus `sim.damage` (je Quelle, ohne Überschuss – genau das, was die Sim selbst zählt); Treffer und Krits aus den 'hit'-Ereignissen.
 *  - Schaden je Fähigkeit / Teil / Artefakt (`SOURCE_NAMES` in data.ts: Tackle, Schere, Flügel, Panzer, Sporen, Fühler, Sterne, Glut).
 *  - Erlittenen Schaden je Gegnerart, Wächter und Anführer mit Namen: das 'hurt'-Ereignis trägt dafür `by` (die Gegner-Id); Gift und Blutung
 *    gehören dem, dessen Treffer sie zuletzt ausgelöst hat ('afflict' folgt dem 'hurt' im selben Schritt); Stacheln und Explosion erkennt der
 *    Sammler an ihrem 'mod'-Ereignis direkt davor.
 *  - Heilung: die Fähigkeit „Heilen“ ('heal') und die Heilung des Leuchtfühlers (je Sprung 1,5 % des Lebens, aus 'zap'); beides Nennwerte.
 *  - Todesursache (der letzte Schaden am letzten Blob vor 'lose'), den letzten erlittenen Treffer überhaupt, besiegte Gegner je Art (ohne die
 *    kleinen Helfer aus „Teilen“/„Ruft Hilfe“, wie `sim.kills`) und die besiegten Wächter/Anführer mit Namen.
 *  - Kampfdauer gesamt und je Abschnitt: jede Stufe ('stage'; Stufe 1 ab 0 s), jede Zufalls-Begegnung ('encounter' … 'encounterEnd'), das Finale ('swarm'),
 *    jede Phase des Bosses ('bossArrive' / 'bossPhase' … 'bossDown'; Art 'boss').
 *  - Der Boss (src/game/boss.ts): sein Name, Schaden an ihm und von ihm (aus `sim.boss.stats`), erreichte Phasen, besiegt ja/nein (`boss`).
 *  - Planet (`sim.mapDef.id`) und Seed, wenn die Sim ihn trägt (`sim.seed`; heute nicht – dann leer) oder wenn er beim Start genannt wird (Schnelltest).
 *
 * Der Haken im Spiel ist eine Zeile in game.ts: `kampf.feed(sim, sim.events)` vor dem Abarbeiten der Ereignisse. Eine neue Sim beginnt einen neuen
 * Lauf (ein alter, nicht beendeter Lauf ab 3 s Kampfzeit wird als „abgebrochen“ gespeichert), 'win'/'lose' beendet und speichert ihn.
 * Gespeichert werden die letzten 10 Läufe im localStorage unter `ab.kampf.v1`; beim Laden wird jeder Eintrag geprüft und bereinigt (Unsinn fällt weg,
 * Zahlen werden begrenzt), ohne Speicher gilt alles nur für diesen Besuch.
 *
 * Dazu der „Schnelltest“ (`Schnelltest`): N Kämpfe (1–50) ohne Bild mit Seed, Seed + 1, … (immer die erste Karte beim
 * Level-up, auf Wunsch mit Heilen/Teilen), in Häppchen mit Zeitbudget (`schritt(ms)`), damit eine Seite dabei nicht einfriert.
 * Die GM-Seite dazu: src/ui/gmkampf.ts. Geprüft von tools/kampfanalyse-check.mts. */
import { BASE_SPECIES, SOURCE_NAMES, type Source, type Species } from './data.ts';
import { GROUND_BY, Sim, type Ev } from './sim.ts';
/** Gespräch 8: wer am Gift/Lava-Boden einer eigenen Karte Schaden macht (eine Quelle ohne Art) */
const BODEN_WER = { sp: null, name: 'Gift-/Lavaboden' } as const;
import { triff } from './freischalt.ts';

export const KAMPF_KEY = 'ab.kampf.v1';
/** so viele Läufe bleiben gespeichert */
export const KAMPF_MAX = 10;
/** längster gespeicherter DPS-Verlauf in Sekunden (danach zählt der letzte Eimer weiter) */
export const KAMPF_SEK = 1200;
/** ein nicht beendeter Lauf wird erst ab so viel Kampfzeit als „abgebrochen“ gespeichert */
export const KAMPF_MIN = 3;
/** Schnelltest: höchstens so viele Kämpfe, so lange Kampfzeit je Kampf */
export const TEST_MAX = 50;
export const TEST_ZEIT = 600;
const STEP = 1 / 60;

export const QUELLEN = Object.keys(SOURCE_NAMES) as Source[];
const ARTEN = Object.keys(BASE_SPECIES) as Species[];

export type Ende = 'sieg' | 'niederlage' | 'abbruch' | 'laeuft';
export type TodArt = 'schlag' | 'schuss' | 'stacheln' | 'explosion' | 'gift' | 'blut' | 'unbekannt';
const TOD_ARTEN: readonly TodArt[] = ['schlag', 'schuss', 'stacheln', 'explosion', 'gift', 'blut', 'unbekannt'];
export interface Tod { art: TodArt; sp: Species | null; name: string; menge: number; zeit: number }
export interface Abschnitt { art: 'stufe' | 'begegnung' | 'finale' | 'boss'; name: string; start: number; dauer: number }
/** der Boss eines Laufs: Schaden an ihm (`schaden`) und von ihm (`erlitten`), erreichte Phasen von `von`, besiegt, Kampfdauer mit ihm (s) */
export interface BossBilanz { name: string; schaden: number; erlitten: number; phasen: number; von: number; besiegt: boolean; dauer: number }
export interface Erlitten { key: string; sp: Species | null; name: string; sum: number; n: number }
export interface Quelle { sum: number; n: number; krit: number }
export interface KampfLauf {
  v: 1; id: string; at: number; seed: number | null; planet: string; test: boolean;
  ende: Ende; dauer: number; level: number; besiegt: number;
  /** Schaden je Kampfsekunde (Eimer 0 = 0–1 s) */
  dps: number[]; spitze: number; schnitt: number; gesamt: number;
  schaden: Partial<Record<Source, Quelle>>;
  erlitten: Erlitten[]; erlittenGesamt: number;
  heilung: { heilen: number; fuehler: number };
  /** nur bei „niederlage“: was den letzten Blob umwarf */
  tod: Tod | null;
  /** der letzte Schaden, den ein Blob überhaupt nahm */
  letzter: Tod | null;
  kills: Partial<Record<Species, number>>;
  namen: string[];
  abschnitte: Abschnitt[];
  /** der Boss, wenn er kam (null: keiner) */
  boss: BossBilanz | null;
}

// ---------------------------------------------------------------- Texte
export const ENDE_TEXT: Record<Ende, string> = { sieg: 'Sieg', niederlage: 'Niederlage', abbruch: 'Abgebrochen', laeuft: 'Läuft' };
const ART_TEXT: Record<TodArt, string> = { schlag: 'Schlag', schuss: 'Schuss', stacheln: 'Stacheln', explosion: 'Explosion', gift: 'Gift', blut: 'Blutung', unbekannt: 'Unbekannt' };
export const spName = (sp: Species | null) => (sp && Object.hasOwn(BASE_SPECIES, sp) ? BASE_SPECIES[sp].name : 'Unbekannt');
export const werText = (t: { sp: Species | null; name: string }) => (t.name ? (t.sp ? `${t.name} (${spName(t.sp)})` : t.name) : spName(t.sp));
/** „Schlag von Zwickkäfer“, „Gift von Knirps (Nippelzwicker)“ … */
export function todText(t: Tod | null): string {
  if (!t) return '–';
  if (t.art === 'unbekannt' && !t.sp) return 'Unbekannt';
  return `${ART_TEXT[t.art]} von ${werText(t)}`;
}

// ---------------------------------------------------------------- kleine Helfer
const r1 = (n: number) => Math.round(n * 10) / 10;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v: unknown, max = 60) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : '');
const isSp = (v: unknown): v is Species => typeof v === 'string' && (ARTEN as string[]).includes(v);
let idNo = 0;
const neueId = (at: number) => `${at.toString(36)}-${(idNo++).toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`;

/** wer ein Gegner war (auch nach seinem Tod: Gift und Explosion wirken danach noch) */
interface Steckbrief { sp: Species | null; name: string; fern: boolean }

/** Sammelt einen Lauf nach dem anderen. `speichern`: beendete Läufe landen im Speicher (das Spiel); der Schnelltest sammelt ohne. */
export class Sammler {
  private sim: Sim | null = null;
  private lauf: KampfLauf | null = null;
  private prev: Partial<Record<Source, number>> = {};
  private wer = new Map<number, Steckbrief>();
  private erl = new Map<string, Erlitten>();
  /** je Blob: der letzte Treffer (für Gift / Blutung danach), wer vergiftet / blutig gemacht hat, der letzte Schaden überhaupt */
  private zuletzt = new Map<number, { by: number; art: TodArt }>();
  private giftVon = new Map<number, number>();
  private blutVon = new Map<number, number>();
  private letzterSchaden = new Map<number, Tod>();
  private offen: Abschnitt | null = null;
  private seedVorgabe: number | null = null;
  private testLauf = false;
  private wach = false;
  /** Gegner-Ids dieser Sim, die das Bestiarium schon gezählt hat */
  private gesehen = new Set<number>();
  /** wird nach dem Speichern eines Laufs gerufen */
  onSave: ((l: KampfLauf) => void) | null = null;

  readonly speichern: boolean;
  constructor(speichern = true) { this.speichern = speichern; }

  /** der Lauf, der gerade gesammelt wird (null: keiner) */
  get aktiv() { return this.lauf; }
  /** die gerade gefütterte Sim */
  get aktuelleSim() { return this.sim; }

  /** Seed und Testkennzeichen für den NÄCHSTEN neuen Lauf (der Schnelltest; das Spiel braucht es nicht) */
  vorgabe(seed: number | null, test = false) { this.seedVorgabe = seed; this.testLauf = test; }

  /** Nach jedem Schritt der Sim mit den Ereignissen dieses Schritts (bevor sie abgearbeitet und geleert werden). Eine andere Sim als zuletzt
   * beginnt einen neuen Lauf. */
  feed(sim: Sim, events: readonly Ev[]) {
    if (sim !== this.sim) { this.beginne(sim); this.gesehen.clear(); }
    // das Bestiarium (src/game/freischalt.ts): jeder neue echte Gegner auf dem Feld zählt einmal – nur im Spiel, nicht im Schnelltest
    if (this.speichern) for (const e of sim.enemies) if (!e.dummy && !e.mini && !e.boss && !this.gesehen.has(e.id)) { this.gesehen.add(e.id); triff(e.sp); }
    const l = this.lauf;
    if (!l) return;
    // Schaden je Quelle: was die Sim seit dem letzten Mal gezählt hat
    const t = Math.max(0, sim.time);
    const eimer = Math.min(KAMPF_SEK - 1, Math.floor(t));
    let neu = 0;
    for (const q of QUELLEN) {
      const jetzt = sim.damage[q] ?? 0, d = jetzt - (this.prev[q] ?? 0);
      if (d > 0) {
        const s = (l.schaden[q] ??= { sum: 0, n: 0, krit: 0 });
        s.sum += d; neu += d; this.prev[q] = jetzt;
      }
    }
    if (neu > 0) {
      while (l.dps.length <= eimer) l.dps.push(0);
      l.dps[eimer] += neu;
      l.gesamt += neu;
    }
    l.dauer = t;
    let mod: { mod: string; id: number } | null = null;
    let neueGegner = false;
    for (const ev of events) {
      switch (ev.e) {
        case 'spawn': neueGegner = true; break;
        // ein neuer Schlag beginnt: ein 'mod' davor gehört nicht mehr zum nächsten 'hurt'
        case 'strike': mod = null; break;
        case 'burst': if (ev.foe && ev.r < 1) mod = null; break;
        case 'hit':
          mod = null;
          if (!ev.dummy) { const s = (l.schaden[ev.source] ??= { sum: 0, n: 0, krit: 0 }); s.n++; if (ev.crit) s.krit++; }
          break;
        case 'mod': mod = { mod: ev.mod, id: ev.id }; break;
        case 'hurt': {
          const by = ev.by ?? 0;
          // Gespräch 8: Gift/Lava-Boden einer eigenen Karte (sim.ts GROUND_BY) – eine eigene Quelle mit Namen
          if (by === GROUND_BY) { this.zuletzt.set(ev.who, { by, art: 'gift' }); this.nimm(l, ev.who, by, 'gift', ev.amount, t); break; }
          if (by && !this.wer.has(by)) this.kenne(sim);
          const steck = this.wer.get(by);
          const art: TodArt = !steck ? 'unbekannt' : mod && mod.id === by && (mod.mod === 'stacheln' || mod.mod === 'explosion') ? mod.mod : steck.fern ? 'schuss' : 'schlag';
          this.zuletzt.set(ev.who, { by, art });
          this.nimm(l, ev.who, by, art, ev.amount, t);
          break;
        }
        case 'afflict': {
          const z = this.zuletzt.get(ev.who);
          if (ev.kind === 'gift') this.giftVon.set(ev.who, z?.by ?? 0);
          else if (ev.kind === 'blut') this.blutVon.set(ev.who, z?.by ?? 0);
          break;
        }
        case 'poison': this.nimm(l, ev.who, this.giftVon.get(ev.who) ?? 0, 'gift', ev.amount, t); break;
        case 'bleed': this.nimm(l, ev.who, this.blutVon.get(ev.who) ?? 0, 'blut', ev.amount, t); break;
        case 'heal': l.heilung.heilen += ev.amount; break;
        case 'zap': {
          const b = sim.blobs.find((x) => x.id === ev.who);
          if (b) l.heilung.fuehler += Math.round(b.max * 0.015) * Math.max(0, ev.pts.length - 1);
          break;
        }
        case 'kill':
          // die kleinen Helfer (aus „Teilen“ / „Ruft Hilfe“) geben nichts und zählen nicht – wie `sim.kills`
          // der Boss und seine Brut zählen für sich (wie in der Sim: nicht in `sim.kills`), sein Name kommt zu den Namen
          if ((ev.xp > 0 || ev.dna > 0) && !ev.boss && !ev.brood) { l.kills[ev.sp] = (l.kills[ev.sp] ?? 0) + 1; l.besiegt++; }
          if (ev.boss && sim.boss && !l.namen.includes(sim.boss.name)) l.namen.push(sim.boss.name);
          if (ev.unique && !l.namen.includes(ev.unique)) l.namen.push(ev.unique);
          break;
        case 'die': {
          const c = this.letzterSchaden.get(ev.id);
          if (c) l.tod = { ...c };
          break;
        }
        case 'stage': this.abschnitt('stufe', ev.name || `Stufe ${ev.index + 1}`, t); break;
        case 'encounter': this.abschnitt('begegnung', ev.name || 'Begegnung', t); break;
        case 'encounterEnd': this.schliesse(t); break;
        case 'swarm': this.abschnitt('finale', 'Finale', t); break;
        case 'bossArrive': this.abschnitt('boss', `${sim.boss?.name ?? 'Boss'} · ${sim.bossSet?.phasen[0]?.name ?? 'Phase 1'}`, t); this.bossBilanz(sim); break;
        case 'bossPhase': this.abschnitt('boss', `${sim.boss?.name ?? 'Boss'} · ${ev.name || `Phase ${ev.index + 1}`}`, t); this.bossBilanz(sim); break;
        // der letzte Abschnitt bleibt bis zum Sieg offen (er kommt kurz nach dem Tod), so ergeben die Abschnitte die ganze Dauer
        case 'bossDown': this.bossBilanz(sim); break;
        case 'levelup': l.level = Math.max(l.level, ev.level); break;
        case 'win': this.bossBilanz(sim); this.beende('sieg'); return;
        case 'lose': this.bossBilanz(sim); this.beende('niederlage'); return;
      }
    }
    if (neueGegner) this.kenne(sim);
  }

  /** ein Lauf endet von außen (Zeit um im Schnelltest, die Seite wird verlassen): gespeichert, wenn er lang genug war */
  abbrechen() {
    if (this.lauf && this.lauf.dauer >= KAMPF_MIN) this.beende('abbruch');
    else { this.lauf = null; this.sim = null; }
  }

  /** eine fertige Kopie des laufenden Laufs (Ende „läuft“), oder null */
  jetzt(): KampfLauf | null {
    if (!this.lauf) return null;
    return abschluss(structuredCloneSafe(this.lauf), 'laeuft', this.offen ? { ...this.offen } : null, this.erl);
  }

  private beginne(sim: Sim) {
    if (this.lauf) this.abbrechen();
    this.sim = sim;
    this.prev = {};
    this.wer.clear(); this.erl.clear(); this.zuletzt.clear(); this.giftVon.clear(); this.blutVon.clear(); this.letzterSchaden.clear();
    const s = (sim as unknown as { seed?: unknown }).seed;
    const seed = this.seedVorgabe ?? (typeof s === 'number' && Number.isFinite(s) ? s : null);
    const at = Date.now();
    this.lauf = {
      v: 1, id: neueId(at), at, seed, planet: sim.mapDef?.id ?? '', test: this.testLauf,
      ende: 'laeuft', dauer: 0, level: sim.level, besiegt: 0,
      dps: [], spitze: 0, schnitt: 0, gesamt: 0, schaden: {}, erlitten: [], erlittenGesamt: 0,
      heilung: { heilen: 0, fuehler: 0 }, tod: null, letzter: null, kills: {}, namen: [], abschnitte: [], boss: null,
    };
    // Stufe 1 steht beim Start schon da (ohne Ereignis)
    this.offen = { art: 'stufe', name: sim.stageName || 'Stufe 1', start: Math.max(0, sim.time), dauer: 0 };
    // was die Sim schon an Schaden gezählt hat, gehört nicht zu diesem Lauf (der Sammler kam zu spät)
    for (const q of QUELLEN) this.prev[q] = sim.damage[q] ?? 0;
    this.kenne(sim);
    this.seedVorgabe = null;
    this.testLauf = false;
    if (this.speichern && !this.wach) {
      this.wach = true;
      // die Seite wird geschlossen oder neu geladen: ein laufender Lauf ist dann abgebrochen
      try { globalThis.addEventListener?.('pagehide', () => this.abbrechen()); } catch { /* ohne Fenster */ }
    }
  }

  private kenne(sim: Sim) {
    for (const e of sim.enemies) {
      if (e.dummy || this.wer.has(e.id)) continue;
      this.wer.set(e.id, { sp: e.boss ? null : e.sp, name: e.boss ? sim.boss?.name ?? e.def.name : e.unique?.name ?? '', fern: !!e.def.ranged });
    }
  }

  /** die Zahlen des Bosses aus der Sim (nur wenn er schon kam) */
  private bossBilanz(sim: Sim) {
    const B = sim.boss, l = this.lauf;
    if (!B || !l || B.state === 'warten' || B.state === 'auftritt') return;
    l.boss = { name: B.name, schaden: B.stats.taken, erlitten: B.stats.dealt, phasen: B.stats.phases.length, von: B.of, besiegt: B.state === 'tot' && !!sim.boss && sim.enemies.every((e) => e.id !== B.id || !e.alive), dauer: Math.max(0, sim.time - B.stats.came) };
  }

  private nimm(l: KampfLauf, who: number, by: number, art: TodArt, menge: number, t: number) {
    if (!(menge > 0)) return;
    const s: { sp: Species | null; name: string } | undefined = by === GROUND_BY ? BODEN_WER : by ? this.wer.get(by) : undefined;
    const sp = s?.sp ?? null, name = s?.name ?? '';
    const key = !s ? 'x' : name ? `u:${name}` : `sp:${sp}`;
    let e = this.erl.get(key);
    if (!e) { e = { key, sp, name, sum: 0, n: 0 }; this.erl.set(key, e); }
    e.sum += menge; e.n++;
    l.erlittenGesamt += menge;
    const tod: Tod = { art: s ? art : 'unbekannt', sp, name, menge, zeit: r1(t) };
    this.letzterSchaden.set(who, tod);
    l.letzter = tod;
  }

  private abschnitt(art: Abschnitt['art'], name: string, t: number) {
    this.schliesse(t);
    this.offen = { art, name: str(name, 40) || 'Abschnitt', start: t, dauer: 0 };
  }

  private schliesse(t: number) {
    if (!this.offen || !this.lauf) return;
    this.offen.dauer = Math.max(0, t - this.offen.start);
    this.lauf.abschnitte.push(this.offen);
    this.offen = null;
  }

  private beende(ende: Exclude<Ende, 'laeuft'>) {
    const l = this.lauf;
    if (!l) return;
    this.schliesse(l.dauer);
    if (ende !== 'niederlage') l.tod = null;
    if (this.sim) { l.level = Math.max(l.level, this.sim.level); }
    const fertig = abschluss(l, ende, null, this.erl);
    this.lauf = null;
    this.sim = null;
    this.letzteFertig = fertig;
    if (this.speichern) speichereLauf(fertig);
    this.onSave?.(fertig);
  }

  /** der zuletzt beendete Lauf */
  letzteFertig: KampfLauf | null = null;
}

const structuredCloneSafe = (l: KampfLauf): KampfLauf => JSON.parse(JSON.stringify(l)) as KampfLauf;

/** rechnet Spitze, Schnitt und die Liste „erlitten“ und rundet alles (für das Speichern und die Anzeige) */
function abschluss(l: KampfLauf, ende: Ende, offen: Abschnitt | null, erl: Map<string, Erlitten>): KampfLauf {
  l.ende = ende;
  if (offen) { offen.dauer = Math.max(0, l.dauer - offen.start); l.abschnitte.push(offen); }
  l.dauer = r1(l.dauer);
  l.dps = l.dps.map(r1);
  l.gesamt = r1(l.gesamt);
  l.spitze = l.dps.reduce((m, v) => Math.max(m, v), 0);
  l.schnitt = l.dauer > 0 ? r1(l.gesamt / Math.max(1, l.dauer)) : 0;
  // feste Reihenfolge (wie nach dem Speichern und Laden)
  const schaden: Partial<Record<Source, Quelle>> = {};
  for (const q of QUELLEN) { const s = l.schaden[q]; if (s) schaden[q] = { sum: r1(s.sum), n: s.n, krit: s.krit }; }
  l.schaden = schaden;
  const kills: Partial<Record<Species, number>> = {};
  for (const sp of ARTEN) { const k = l.kills[sp]; if (k) kills[sp] = k; }
  l.kills = kills;
  l.erlitten = [...erl.values()].map((e) => ({ ...e, sum: r1(e.sum) })).sort((a, b) => b.sum - a.sum);
  l.erlittenGesamt = r1(l.erlittenGesamt);
  l.abschnitte = l.abschnitte.map((a) => ({ ...a, start: r1(a.start), dauer: r1(a.dauer) }));
  l.boss = l.boss ? { ...l.boss, schaden: r1(l.boss.schaden), erlitten: r1(l.boss.erlitten), dauer: r1(l.boss.dauer) } : null;
  return l;
}

// ---------------------------------------------------------------- Speicher
/** was zuletzt geschrieben wurde, für einen Browser ohne Speicher (gilt dann für diesen Besuch) */
let memory: KampfLauf[] = [];
const store = (): Storage | null => { try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; } };

function cleanTod(v: unknown): Tod | null {
  if (!isObj(v)) return null;
  const art = TOD_ARTEN.includes(v.art as TodArt) ? (v.art as TodArt) : 'unbekannt';
  return { art, sp: isSp(v.sp) ? v.sp : null, name: str(v.name), menge: r1(num(v.menge, 0, 1e6)), zeit: r1(num(v.zeit, 0, 1e5)) };
}

/** ein gespeicherter Lauf, geprüft: Unbrauchbares wird null, alles andere begrenzt und vervollständigt */
export function cleanLauf(v: unknown): KampfLauf | null {
  if (!isObj(v)) return null;
  const ende = (['sieg', 'niederlage', 'abbruch'] as Ende[]).includes(v.ende as Ende) ? (v.ende as Ende) : null;
  const dauer = num(v.dauer, 0, 1e5, -1);
  if (!ende || dauer < 0) return null;
  const at = num(v.at, 0, 1e14, 0);
  const dps = (Array.isArray(v.dps) ? v.dps : []).slice(0, KAMPF_SEK).map((x) => r1(num(x, 0, 1e6)));
  const schaden: Partial<Record<Source, Quelle>> = {};
  if (isObj(v.schaden)) for (const q of QUELLEN) {
    const s = v.schaden[q];
    if (isObj(s)) schaden[q] = { sum: r1(num(s.sum, 0, 1e7)), n: Math.round(num(s.n, 0, 1e6)), krit: Math.round(num(s.krit, 0, 1e6)) };
  }
  const erlitten: Erlitten[] = (Array.isArray(v.erlitten) ? v.erlitten : []).slice(0, 40).filter(isObj).map((e) => ({
    key: str(e.key, 80) || 'x', sp: isSp(e.sp) ? e.sp : null, name: str(e.name), sum: r1(num(e.sum, 0, 1e7)), n: Math.round(num(e.n, 0, 1e6)),
  }));
  const kills: Partial<Record<Species, number>> = {};
  if (isObj(v.kills)) for (const sp of ARTEN) { const k = Math.round(num(v.kills[sp], 0, 1e5)); if (k > 0) kills[sp] = k; }
  const abschnitte: Abschnitt[] = (Array.isArray(v.abschnitte) ? v.abschnitte : []).slice(0, 60).filter(isObj).map((a) => ({
    art: a.art === 'begegnung' || a.art === 'finale' || a.art === 'boss' ? a.art : 'stufe', name: str(a.name, 40) || 'Abschnitt', start: r1(num(a.start, 0, 1e5)), dauer: r1(num(a.dauer, 0, 1e5)),
  }));
  const heil = isObj(v.heilung) ? v.heilung : {};
  const bo = isObj(v.boss) ? v.boss : null;
  const von = bo ? Math.round(num(bo.von, 1, 9, 1)) : 1;
  const boss: BossBilanz | null = bo ? { name: str(bo.name, 40) || 'Boss', schaden: r1(num(bo.schaden, 0, 1e7)), erlitten: r1(num(bo.erlitten, 0, 1e7)), phasen: Math.round(num(bo.phasen, 0, von, 0)), von, besiegt: bo.besiegt === true, dauer: r1(num(bo.dauer, 0, 1e5)) } : null;
  const gesamt = Object.values(schaden).reduce((n, s) => n + (s?.sum ?? 0), 0);
  const seed = typeof v.seed === 'number' && Number.isFinite(v.seed) ? Math.round(v.seed) : null;
  return {
    v: 1, id: str(v.id, 40) || neueId(at), at, seed, planet: str(v.planet, 40), test: v.test === true,
    ende, dauer: r1(dauer), level: Math.round(num(v.level, 1, 99, 1)), besiegt: Math.round(num(v.besiegt, 0, 1e5)),
    dps, spitze: dps.reduce((m, x) => Math.max(m, x), 0), schnitt: dauer > 0 ? r1(gesamt / Math.max(1, dauer)) : 0, gesamt: r1(gesamt),
    schaden, erlitten, erlittenGesamt: r1(erlitten.reduce((n, e) => n + e.sum, 0)),
    heilung: { heilen: Math.round(num(heil.heilen, 0, 1e7)), fuehler: Math.round(num(heil.fuehler, 0, 1e7)) },
    tod: ende === 'niederlage' ? cleanTod(v.tod) : null, letzter: cleanTod(v.letzter),
    kills, namen: (Array.isArray(v.namen) ? v.namen : []).map((n) => str(n)).filter(Boolean).slice(0, 40), abschnitte, boss,
  };
}

/** die gespeicherten Läufe, neuester zuerst, bereinigt (was sich beim Bereinigen änderte, wird gleich so zurückgeschrieben) */
export function ladeLaeufe(): KampfLauf[] {
  const s = store();
  let raw: string | null = null;
  try { raw = s ? s.getItem(KAMPF_KEY) : null; } catch { return memory.map(structuredCloneSafe); }
  if (!s) return memory.map(structuredCloneSafe);
  if (raw === null) return [];
  let data: unknown = null;
  try { data = JSON.parse(raw); } catch { data = null; }
  const ids = new Set<string>();
  const list = (Array.isArray(data) ? data : []).map(cleanLauf).filter((l): l is KampfLauf => {
    if (!l || ids.has(l.id)) return false;
    ids.add(l.id);
    return true;
  }).sort((a, b) => b.at - a.at).slice(0, KAMPF_MAX);
  const tidy = JSON.stringify(list);
  if (tidy !== raw) { try { s.setItem(KAMPF_KEY, tidy); } catch { /* bleibt im Speicher des Besuchs */ } }
  return list;
}

function schreibe(list: KampfLauf[]) {
  memory = list.map(structuredCloneSafe);
  const s = store();
  try { s?.setItem(KAMPF_KEY, JSON.stringify(list)); } catch { /* bleibt in `memory` */ }
}

/** ein beendeter Lauf vorn dazu; mehr als `KAMPF_MAX` fallen hinten weg */
export function speichereLauf(l: KampfLauf) {
  const c = cleanLauf(l);
  if (!c) return;
  schreibe([c, ...ladeLaeufe().filter((x) => x.id !== c.id)].slice(0, KAMPF_MAX));
}

export function loescheLaeufe() {
  memory = [];
  const s = store();
  try { s?.removeItem(KAMPF_KEY); } catch { /* nichts */ }
}

/** der Sammler des Spiels (game.ts füttert ihn, die GM-Seite liest) */
export const kampf = new Sammler(true);

// ---------------------------------------------------------------- Schnelltest
export interface TestOpts { n: number; seed: number; hilfe: boolean; planet?: string; maxZeit?: number }
export interface TestErgebnis {
  n: number; siege: number; quote: number; dauer: number; dps: number; spitze: number; level: number; erlitten: number;
  /** häufigste Todesursache (Text) und wie oft; null ohne Niederlage */
  tod: { text: string; n: number } | null;
  /** abgebrochen, weil die Zeit um war */
  zeitUm: number;
  schaden: Partial<Record<Source, number>>;
}

/** N Kämpfe ohne Bild, einer nach dem anderen, in Häppchen: `schritt(ms)` rechnet höchstens so lange (mindestens einen Schritt) und sagt,
 * ob alles fertig ist. Seeds: `seed`, `seed + 1`, … – gleicher Seed, gleicher Kampf. */
export class Schnelltest {
  readonly n: number;
  readonly seed: number;
  readonly hilfe: boolean;
  readonly planet: string | undefined;
  readonly maxZeit: number;
  laeufe: KampfLauf[] = [];
  private sim: Sim | null = null;
  private sammler = new Sammler(false);
  private i = 0;
  abgebrochen = false;

  constructor(o: TestOpts) {
    this.n = Math.round(Math.min(TEST_MAX, Math.max(1, Number.isFinite(o.n) ? o.n : 1)));
    this.seed = Math.round(Number.isFinite(o.seed) ? o.seed : 1);
    this.hilfe = !!o.hilfe;
    this.planet = o.planet;
    this.maxZeit = Math.max(10, o.maxZeit ?? TEST_ZEIT);
  }

  get fertig() { return this.abgebrochen || this.laeufe.length >= this.n; }
  /** 0 … 1 (der laufende Kampf anteilig nach seiner Kampfzeit) */
  get fortschritt() { return Math.min(1, (this.laeufe.length + (this.sim ? Math.min(0.95, this.sim.time / 150) : 0)) / this.n); }
  stopp() { this.abgebrochen = true; this.sim = null; }

  /** rechnet höchstens `ms` Millisekunden (Uhr: `uhr`); true = alles fertig */
  schritt(ms = 8, uhr: () => number = () => (globalThis.performance?.now?.() ?? Date.now())): boolean {
    const bis = uhr() + ms;
    let k = 0;
    while (!this.fertig) {
      if (!this.sim) {
        const seed = this.seed + this.i++;
        this.sim = new Sim(seed, this.planet ? { map: this.planet } : {});
        this.sammler.vorgabe(seed, true);
      }
      const sim = this.sim;
      for (let j = 0; j < 30 && !sim.over; j++) this.einSchritt(sim);
      if (sim.over || sim.time >= this.maxZeit) {
        if (!sim.over) this.sammler.abbrechen();
        const l = this.sammler.letzteFertig;
        if (l) this.laeufe.push(l);
        this.sammler.letzteFertig = null;
        this.sim = null;
      }
      if ((++k & 1) === 0 && uhr() >= bis) break;
    }
    return this.fertig;
  }

  private einSchritt(sim: Sim) {
    sim.step(STEP);
    this.sammler.feed(sim, sim.events);
    sim.events.length = 0;
    // Wie im Spiel geht der Kampf direkt nach der Wahl weiter.
    if (sim.pending > 0 && !sim.over) sim.choose(sim.offers()[0]);
    if (this.hilfe && !sim.over) {
      const b = sim.main;
      if (b.hp / b.max < 0.5) sim.heal();
      if (sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    }
  }

  ergebnis(): TestErgebnis {
    return fasse(this.laeufe);
  }
}

/** Schnittwerte über mehrere Läufe */
export function fasse(list: readonly KampfLauf[]): TestErgebnis {
  const n = list.length || 1;
  const sum = (f: (l: KampfLauf) => number) => list.reduce((s, l) => s + f(l), 0);
  const tode = new Map<string, number>();
  for (const l of list) if (l.ende === 'niederlage') { const t = todText(l.tod); tode.set(t, (tode.get(t) ?? 0) + 1); }
  const top = [...tode].sort((a, b) => b[1] - a[1])[0];
  const schaden: Partial<Record<Source, number>> = {};
  for (const l of list) for (const q of QUELLEN) { const s = l.schaden[q]; if (s?.sum) schaden[q] = r1((schaden[q] ?? 0) + s.sum / n); }
  const siege = list.filter((l) => l.ende === 'sieg').length;
  return {
    n: list.length, siege, quote: list.length ? siege / list.length : 0,
    dauer: r1(sum((l) => l.dauer) / n), dps: r1(sum((l) => l.schnitt) / n), spitze: r1(sum((l) => l.spitze) / n),
    level: r1(sum((l) => l.level) / n), erlitten: r1(sum((l) => l.erlittenGesamt) / n),
    tod: top ? { text: top[0], n: top[1] } : null,
    zeitUm: list.filter((l) => l.ende === 'abbruch').length,
    schaden,
  };
}
