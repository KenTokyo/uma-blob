/** GM-Balancing ohne Oberfläche. Einstieg: testkampfOptionen().standard → new TestkampfLauf(…).
 * Pro Bild schritt() aufrufen, bis fertig. ergebnis() kann explizit gespeichert oder exportiert werden. */
import { Sim, type SimOptions } from './sim.ts';
import { naechsteWahl } from './ablauf.ts';
import { currentSet } from './encounters.ts';
import { currentBoss } from './boss.ts';
import { currentBlob } from './blobprofile.ts';
import { HERO_IDS, isHero, type HeroId } from './helden.ts';
import { PLANET_IDS, currentPlanets } from './planetprofile.ts';
import { planetName, stationenVon } from './stationen.ts';
import { EVO_KNOTEN, evoBoni, vorausErfuellt, type EvoStand } from './evolution.ts';
import { SKILL_PUNKTE } from './skilltree/werte.ts';
import { skillProfil, type SkillProfil } from './skilltree/lauf.ts';
import { SHOP_STATS, SHOP_MAX_RANG, leereRaenge, rangKosten, type ShopRanks } from './sternshopWerte.ts';
import { ERFOLGE } from './erfolge.ts';
import { PARTS } from './data.ts';

export const TESTKAMPF_KEY = 'ab.testkampf.v1';
const MAX_SEED = 999_999_999;
const IDS = ['A', 'B', 'C', 'D'] as const;
export type ProfilId = typeof IDS[number];
const faktoren = {
  leicht: { leben: 0.85, schaden: 0.85, tempo: 0.95 },
  normal: { leben: 1, schaden: 1, tempo: 1 },
  schwer: { leben: 1.15, schaden: 1.15, tempo: 1.05 },
};
export interface TestkampfKonfig {
  planet: string;
  station: string | null;
  schwierigkeit: keyof typeof faktoren;
  blob: HeroId | 'alle';
  profil: ProfilId | 'alle';
  seed: number;
  anzahlSeeds: number;
  automatik: boolean;
}
export type Testprofil = Readonly<{
  id: ProfilId;
  name: string;
  beschreibung: string;
  theoretisch: boolean;
  punkte: number;
  raenge: Readonly<Record<string, number>>;
  evo: ReturnType<typeof evoBoni> | null;
  skills: SkillProfil | null;
  shopRaenge: ShopRanks | null;
  kosten: number;
  erfolgssterne: number;
}>;

// Je Durchgang in Datenreihenfolge einen Rang pro aktuell legalem Knoten, auch bei Hybriden.
// Die Funktionen bekommen immer unseren eigenen Stand (kein implizites Laden des Spielstands).
function baum() {
  const s: EvoStand = { version: 2, punkte: SKILL_PUNKTE.max, verbraucht: {} };
  let rest = s.punkte;
  while (rest > 0) {
    const vorher = rest;
    for (const k of EVO_KNOTEN) {
      const n = s.verbraucht[k.id] ?? 0;
      if (!k.implementiert || n >= k.rang || !vorausErfuellt(k, s)) continue;
      s.verbraucht[k.id] = n + 1;
      if (--rest === 0) break;
    }
    if (vorher === rest) throw new Error('Zu wenige legale Skillränge für den Testbaum.');
  }
  return s;
}

/** Finanzierbarkeit anhand der einmaligen Erfolgssterne, unabhängig vom persönlichen Konto. */
export function testprofile(erfolgssterne = ERFOLGE.reduce((n, e) => n + e.sterne, 0)): readonly Testprofil[] {
  const stand = baum(), shop = leereRaenge();
  let preis = 0;
  for (const { id } of SHOP_STATS) {
    shop[id] = SHOP_MAX_RANG;
    for (let i = 0; i < SHOP_MAX_RANG; i++) preis += rangKosten(id, i) ?? Infinity;
  }
  const namen = { A: 'Frisch', B: 'Skilltree legal', C: 'Sternenshop maximal', D: 'Skilltree und Sternenshop' };
  return Object.freeze(IDS.map(id => {
    const b = id === 'B' || id === 'D', c = id === 'C' || id === 'D';
    const kosten = c ? preis : 0, theoretisch = kosten > erfolgssterne;
    const punkte = b ? stand.punkte : 0;
    const beschreibung = (theoretisch ? 'Theoretischer Belastungstest · ' : '') +
      punkte + ' Skillpunkte · ' + (c ? 'alle Shopwerte Rang ' + SHOP_MAX_RANG + ' (' + preis + ' Sterne)' : 'ohne Shop');
    return Object.freeze({ id, name: namen[id], beschreibung, theoretisch, kosten, erfolgssterne, punkte,
      raenge: Object.freeze(b ? { ...stand.verbraucht } : {}),
      evo: b ? Object.freeze(evoBoni(stand)) : null, skills: b ? Object.freeze(skillProfil(stand)) : null,
      shopRaenge: c ? Object.freeze({ ...shop }) : null });
  }));
}

export const testkampfSeed = () => 1 + Math.floor(Math.random() * MAX_SEED);
const aktiv = (planet: string) => stationenVon(planet).filter(d => d.aktiv !== false);
const ersatz = 'Keine aktive Station – Ersatz durch Planetenlauf.';
export function testkampfOptionen(planet = 'moosmond') {
  if (!PLANET_IDS.includes(planet)) planet = 'moosmond';
  const stationen = aktiv(planet).map(({ id, nr, name }) => ({ id, nr, name }));
  const standard: TestkampfKonfig = { planet, station: stationen[0]?.id ?? null, schwierigkeit: 'leicht',
    blob: 'alle', profil: 'alle', seed: testkampfSeed(), anzahlSeeds: 10, automatik: true };
  return { standard, planeten: PLANET_IDS.map(id => ({ id, name: planetName(id) })), stationen,
    hinweis: stationen.length ? '' : ersatz, blobs: [...HERO_IDS], profile: testprofile(),
    schwierigkeiten: (Object.keys(faktoren) as (keyof typeof faktoren)[]).map(id => ({ id, ...faktoren[id] })) };
}

export type TestkampfStatus = 'sieg' | 'niederlage' | 'abbruch' | 'zeitlimit' | 'stillstand' | 'fehler';
export interface Entscheidung { zeit: number; art: 'heilung' | 'spezial' | 'wahl'; wert: string }
interface Start {
  held: HeroId;
  profil: ProfilId;
  seed: number;
  probelauf: boolean;
}
interface Messwerte {
  schadenJeQuelle: Record<string, number>;
  wirksameHeilung: number;
  heilknopf: number;
  leuchtfuehler: number;
  schildAbsorbiert: number;
  stillstand: { anzahl: number; sekunden: number };
}
export interface TestkampfEintrag extends Start, Messwerte {
  konfig: TestkampfKonfig;
  simuliert: true;
  status: TestkampfStatus;
  kampfzeit: number;
  restHpProzent: number | null;
  besiegt: number;
  level: number;
  entscheidungen: Entscheidung[];
  fehler: string;
}
export interface TestkampfErgebnis {
  konfig: TestkampfKonfig;
  einzeln: boolean;
  laeufe: TestkampfEintrag[];
}

function spieldaten() {
  return structuredClone({ set: currentSet(), boss: currentBoss(), planets: currentPlanets(), blob: currentBlob() });
}

/** Dieselben Optionen für den direkten Sim-Abgleich. Sim kopiert/säubert die aktiven
 * Daten und multipliziert erst nach Auflösung der Stations-ID (auch für den Boss). */
export function testkampfSimOptionen(k: TestkampfKonfig, held: HeroId, p: Testprofil, daten = spieldaten()): SimOptions {
  return { planet: k.planet, station: k.station ?? undefined, hero: held, evo: p.evo, skills: p.skills,
    shop: p.shopRaenge, startArtefakte: [], testkampf: { ...faktoren[k.schwierigkeit] },
    ...daten };
}

function leer(): Messwerte {
  return { schadenJeQuelle: {}, wirksameHeilung: 0, heilknopf: 0, leuchtfuehler: 0,
    schildAbsorbiert: 0, stillstand: { anzahl: 0, sekunden: 0 } };
}
const LIMIT = 300, RUHE = 4;
class Kampf {
  sim?: Sim;
  daten: TestkampfEintrag;
  private letzteAktion = 0;
  private ticks = 0;

  constructor(konfig: TestkampfKonfig, start: Start) {
    this.daten = { ...start, konfig, simuliert: true, ...leer(), kampfzeit: 0, status: 'abbruch',
      restHpProzent: null, besiegt: 0, level: 1, entscheidungen: [], fehler: '' };
  }

  private automatik(s: Sim): boolean {
    const d = this.daten;
    const log = (art: Entscheidung['art'], wert: string) => d.entscheidungen.push({ zeit: s.time, art, wert });
    if (!d.konfig.automatik) return !s.wahl && !s.pending;
    // Jede Karte muss die offene Wahl beenden oder die Warteschlange verkürzen.
    while (s.wahl || s.pending > 0) {
      const art = naechsteWahl(s) === 'level' ? null : s.wahl, n = s.pending;
      const karte = (art ? s.wahlOffers() : s.offers())[0];
      if (karte) s.choose(karte);
      else if (art) s.skipWahl();
      else return false;
      log('wahl', JSON.stringify(karte ?? { skip: art }));
      if (art ? s.wahl : s.pending >= n) return false;
    }
    const b = s.main;
    if (b.hp < 0.4 * b.max && s.healCd <= 0) {
      const vor = s.bilanz.geheilt;
      if (s.heal()) {
        const hp = s.bilanz.geheilt - vor;
        d.heilknopf += hp;
        log('heilung', String(hp));
      }
    }
    if (s.specialReady && s.enemies.some(e => e.alive && e.hp > 0 && !e.dummy && (!e.poi || e.aggro || s.focus === e.id))
      && s.useSpecial()) log('spezial', s.hero.special.kind);
    return true;
  }

  private pause() {
    const dauer = this.sim!.time - this.letzteAktion;
    if (dauer >= RUHE - 1e-9) {
      this.daten.stillstand.anzahl++;
      this.daten.stillstand.sekunden += dauer;
    }
    this.letzteAktion = this.sim!.time;
  }

  tick(): TestkampfStatus | undefined {
    const s = this.sim!, vor = s.time;
    s.step(1 / 60);
    this.ticks++;
    const weiter = s.over || this.automatik(s);
    let aktiv = s.bilanz.geheilt > this.daten.wirksameHeilung;
    this.daten.wirksameHeilung = s.bilanz.geheilt;
    for (const ev of s.events) {
      if (ev.e === 'shield' && (ev.state === 'treffer' || ev.state === 'zerbrochen')) {
        this.daten.schildAbsorbiert += ev.amount;
        if (ev.amount > 0) aktiv = true;
      }
      if (ev.e === 'kill' || (ev.e === 'hit' && !ev.dummy && ev.amount > 0)
        || ((ev.e === 'hurt' || ev.e === 'poison' || ev.e === 'bleed') && ev.amount > 0)) aktiv = true;
    }
    s.events.length = 0;
    if (aktiv) this.pause();
    if (s.over) return s.over === 'win' ? 'sieg' : 'niederlage';
    if (!weiter || s.time <= vor || this.ticks > LIMIT * 60 + 600) return 'stillstand';
    if (s.time >= LIMIT - 1e-9) return 'zeitlimit';
  }

  ende(status: TestkampfStatus, fehler = '') {
    const d = this.daten, s = this.sim;
    d.status = status;
    d.fehler = fehler;
    if (s) {
      this.pause();
      d.kampfzeit = s.time;
      d.besiegt = s.kills;
      d.level = s.level;
      d.schadenJeQuelle = {};
      for (const [quelle, schaden] of Object.entries(s.damage)) {
        if (schaden !== undefined) d.schadenJeQuelle[quelle] = schaden;
      }
      d.wirksameHeilung = s.bilanz.geheilt;
      d.leuchtfuehler = s.fuehlerHeilung;
      if (status === 'sieg') d.restHpProzent = 100 * s.main.hp / s.main.max;
    }
    if (status === 'stillstand') d.stillstand.anzahl++;
    return d;
  }
}

function serie(k: TestkampfKonfig): Start[] {
  const plan: Start[] = [];
  for (const held of HERO_IDS) for (const profil of IDS) {
    if ((k.blob !== 'alle' && k.blob !== held) || (k.profil !== 'alle' && k.profil !== profil)) continue;
    for (let i = -1; i < k.anzahlSeeds; i++) {
      plan.push({ held, profil, seed: k.seed + Math.max(0, i), probelauf: i < 0 });
    }
  }
  return plan;
}

/** Ein Job führt genau eine Serie oder einen gespeicherten Kampf aus. schritt(ms) liefert
 * true am Ende. wiederholen() liefert einen neuen Job und lässt die bisherigen Daten stehen. */
export class TestkampfLauf {
  readonly konfig: TestkampfKonfig;
  readonly hinweis: string;
  readonly laeufe: TestkampfEintrag[] = [];
  private plan: Start[];
  private profile = testprofile();
  private daten = spieldaten();
  private kampf?: Kampf;
  private einzel?: Start;
  private gestoppt = false;

  constructor(k: TestkampfKonfig = testkampfOptionen().standard, einzel?: Start) {
    const planet = PLANET_IDS.includes(k.planet) ? k.planet : 'moosmond';
    const liste = aktiv(planet);
    const station = liste.find(d => d.id === k.station)?.id ?? liste[0]?.id ?? null;
    this.hinweis = !station ? ersatz : station !== k.station ? 'Station fehlt oder ist inaktiv – erste aktive Station gewählt.' : '';
    const zahl = (n: number, max: number) => Number.isFinite(n) ? Math.min(max, Math.max(1, Math.trunc(n))) : 1;
    this.konfig = Object.freeze({ planet, station, seed: zahl(k.seed, MAX_SEED), anzahlSeeds: zahl(k.anzahlSeeds, 10),
      schwierigkeit: Object.hasOwn(faktoren, k.schwierigkeit) ? k.schwierigkeit : 'leicht',
      automatik: k.automatik !== false, blob: isHero(k.blob) ? k.blob : 'alle',
      profil: k.profil !== 'alle' && IDS.includes(k.profil) ? k.profil : 'alle' });
    if (einzel) {
      const { held, profil, seed, probelauf } = einzel;
      this.einzel = { held, profil, seed, probelauf };
    }
    this.plan = this.einzel ? [this.einzel] : serie(this.konfig);
  }

  get gesamt() { return this.plan.length; }
  get abgebrochen() { return this.gestoppt; }
  get fertig() { return this.gestoppt || this.laeufe.length === this.gesamt; }
  get aktuell() { return this.fertig ? null : { ...this.plan[this.laeufe.length], kampfzeit: this.kampf?.sim?.time ?? 0 }; }
  get fortschritt() { return this.laeufe.length / this.gesamt; }

  schritt(ms = 8): boolean {
    const bis = performance.now() + ms;
    while (!this.fertig) {
      const start = this.plan[this.laeufe.length];
      const kampf = this.kampf ??= new Kampf(this.konfig, start);
      try {
        if (!kampf.sim) {
          const profil = this.profile.find(p => p.id === start.profil)!;
          kampf.sim = new Sim(start.seed, testkampfSimOptionen(this.konfig, start.held, profil, this.daten));
        }
        const status = kampf.tick();
        if (status) {
          this.laeufe.push(kampf.ende(status));
          this.kampf = undefined;
        }
      } catch (e) {
        this.laeufe.push(kampf.ende('fehler', (e instanceof Error ? e.message : String(e)).slice(0, 1000)));
        this.kampf = undefined;
      }
      if (performance.now() >= bis) break;
    }
    return this.fertig;
  }

  abbrechen() {
    if (this.fertig) return;
    this.gestoppt = true;
    if (this.kampf) this.laeufe.push(this.kampf.ende('abbruch'));
    this.kampf = undefined;
  }
  wiederholen() { return new TestkampfLauf(this.konfig, this.einzel); }
  ergebnis(): TestkampfErgebnis { return { konfig: this.konfig, einzeln: !!this.einzel, laeufe: [...this.laeufe] }; }
}

/** „Gleicher Kampf nochmal“ behält auch das Probelauf-Kennzeichen. */
export function gleicherKampf(l: TestkampfEintrag) { return new TestkampfLauf(l.konfig, l); }

function median(werte: number[]) {
  const n = werte.length;
  werte.sort((a, b) => a - b);
  return n ? (werte[Math.floor((n - 1) / 2)] + werte[Math.floor(n / 2)]) / 2 : null;
}

/** Proben auslassen. Versuche und Kampfsummen nur aus entschiedenen Kämpfen.
 * Stillstände einschließlich blockierter Läufe, Status separat. Leere Mittelwerte sind null. */
export function fasseTestkampfZusammen(laeufe: readonly TestkampfEintrag[]) {
  const gruppen = new Map<string, TestkampfEintrag[]>();
  for (const l of laeufe) if (!l.probelauf) {
    const key = l.held + l.profil;
    if (!gruppen.has(key)) gruppen.set(key, []);
    gruppen.get(key)!.push(l);
  }
  return [...gruppen.values()].map(liste => {
    const { held, profil } = liste[0], m = leer();
    const mit = (status: TestkampfStatus) => liste.filter(l => l.status === status);
    const siege = mit('sieg'), tote = mit('niederlage');
    for (const l of liste) {
      m.stillstand.anzahl += l.stillstand.anzahl;
      m.stillstand.sekunden += l.stillstand.sekunden;
      if (l.status !== 'sieg' && l.status !== 'niederlage') continue;
      for (const [q, n] of Object.entries(l.schadenJeQuelle)) m.schadenJeQuelle[q] = (m.schadenJeQuelle[q] ?? 0) + n;
      m.wirksameHeilung += l.wirksameHeilung;
      m.heilknopf += l.heilknopf;
      m.leuchtfuehler += l.leuchtfuehler;
      m.schildAbsorbiert += l.schildAbsorbiert;
    }
    return { held, profil, ...m, siege: siege.length, niederlagen: tote.length, versuche: siege.length + tote.length,
      restHpProzent: siege.length ? siege.reduce((sum, l) => sum + l.restHpProzent!, 0) / siege.length : null,
      siegzeit: median(siege.map(l => l.kampfzeit)), todeszeit: median(tote.map(l => l.kampfzeit)),
      abbrueche: mit('abbruch').length, fehler: mit('fehler').length, zeitlimits: mit('zeitlimit').length,
      blockiert: mit('stillstand').length };
  });
}

/** Eine Zeile pro Lauf einschließlich Proben. Strukturierte Felder sind JSON. */
export function testkampfCsv(ergebnis: TestkampfErgebnis): string {
  const zeile = (werte: unknown[]) => werte.map(v => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return '"' + s.replaceAll('"', '""') + '"';
  }).join(';');
  return [zeile(['Planet','Station','Schwierigkeit','Blobauswahl','Profilauswahl','Startwert','AnzahlSeeds','Automatik',
    'Profil','Held','Seed','Probelauf','Simuliert','Status','Kampfzeit','Rest-HP %','Schaden je Quelle','Wirksame Heilung',
    'Heilknopf','Leuchtfühler','Schild absorbiert','Stillstände','Stillstand Sekunden','Besiegt','Level','Entscheidungen','Fehler']),
    ...ergebnis.laeufe.map(l => {
      const k = l.konfig;
      return zeile([k.planet,k.station,k.schwierigkeit,k.blob,k.profil,k.seed,k.anzahlSeeds,k.automatik,
        l.profil,l.held,l.seed,l.probelauf,l.simuliert,l.status,l.kampfzeit,l.restHpProzent,l.schadenJeQuelle,l.wirksameHeilung,
        l.heilknopf,l.leuchtfuehler,l.schildAbsorbiert,l.stillstand.anzahl,l.stillstand.sekunden,l.besiegt,l.level,l.entscheidungen,l.fehler]);
    })].join('\r\n');
}

// Speicher ist nicht vertrauenswürdig. Nur bekannte Felder übernehmen, auch in Unterobjekten.
// Bei widersprüchlichen Paarungen das Ergebnis verwerfen statt Gruppen unbemerkt zu verfälschen.
const objekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const zahl = (v: unknown, max = 1e12): v is number => typeof v === 'number' && v >= 0 && v <= max;
const ganz = (v: unknown, max = 1e8): v is number => zahl(v, max) && Number.isInteger(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 1000;
const quelle = new Set([...Object.keys(PARTS), 'sterne', 'glut']);
function liesKonfig(o: unknown): TestkampfKonfig | null {
  if (!objekt(o)) return null;
  const { planet, station, blob, profil, schwierigkeit, seed, anzahlSeeds, automatik } = o;
  if (!text(planet) || !PLANET_IDS.includes(planet) ||
      !(station === null || (text(station) && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(station))) ||
      !(isHero(blob) || blob === 'alle') || !(profil === 'alle' || IDS.some(id => id === profil)) ||
      !text(schwierigkeit) || !Object.hasOwn(faktoren, schwierigkeit) || typeof automatik !== 'boolean' ||
      !ganz(seed, MAX_SEED) || !seed || !ganz(anzahlSeeds, 10) || !anzahlSeeds) return null;
  return { planet, station, blob, profil: profil as TestkampfKonfig['profil'],
    schwierigkeit: schwierigkeit as keyof typeof faktoren, seed, anzahlSeeds, automatik };
}
const statusListe: TestkampfStatus[] = ['sieg','niederlage','abbruch','zeitlimit','stillstand','fehler'];
function bereinige(raw: unknown): TestkampfErgebnis | null {
  if (!objekt(raw) || typeof raw.einzeln !== 'boolean' || !Array.isArray(raw.laeufe)) return null;
  const konfig = liesKonfig(raw.konfig);
  if (!konfig) return null;
  const plan = serie(konfig), laeufe: TestkampfEintrag[] = [];
  if (raw.einzeln ? raw.laeufe.length !== 1 : raw.laeufe.length > plan.length) return null;
  for (const o of raw.laeufe as unknown[]) {
    if (!objekt(o) || JSON.stringify(liesKonfig(o.konfig)) !== JSON.stringify(konfig)) return null;
    const passt = (p: Start) => p.held === o.held && p.profil === o.profil && p.seed === o.seed && p.probelauf === o.probelauf;
    const start = raw.einzeln ? plan.find(passt) : plan[laeufe.length];
    const status = statusListe.find(id => id === o.status);
    const { kampfzeit, restHpProzent, besiegt, level, wirksameHeilung, heilknopf, leuchtfuehler, schildAbsorbiert, stillstand, fehler } = o;
    if (!start || !passt(start) || !status || o.simuliert !== true || !zahl(kampfzeit, LIMIT + 0.02) ||
        (restHpProzent !== null && !zahl(restHpProzent, 100.000001)) || (restHpProzent !== null) !== (status === 'sieg') ||
        !ganz(besiegt) || !ganz(level) || !level || !text(fehler) || !zahl(wirksameHeilung) || !zahl(heilknopf) ||
        !zahl(leuchtfuehler) || !zahl(schildAbsorbiert) || !objekt(stillstand) || !ganz(stillstand.anzahl) ||
        !zahl(stillstand.sekunden, kampfzeit + 1e-6) || !objekt(o.schadenJeQuelle) ||
        !Array.isArray(o.entscheidungen) || o.entscheidungen.length > 5000) return null;
    const schadenJeQuelle: Record<string, number> = {}, entscheidungen: Entscheidung[] = [];
    for (const [key, n] of Object.entries(o.schadenJeQuelle)) {
      if (!quelle.has(key) || !zahl(n)) return null;
      schadenJeQuelle[key] = n;
    }
    for (const e of o.entscheidungen as unknown[]) {
      if (!objekt(e) || !zahl(e.zeit, kampfzeit) || !text(e.wert) ||
          !(e.art === 'heilung' || e.art === 'spezial' || e.art === 'wahl')) return null;
      entscheidungen.push({ zeit: e.zeit, art: e.art, wert: e.wert });
    }
    laeufe.push({ ...start, konfig, simuliert: true, status, kampfzeit, restHpProzent, besiegt, level, fehler, schadenJeQuelle,
      entscheidungen, wirksameHeilung, heilknopf, leuchtfuehler, schildAbsorbiert,
      stillstand: { anzahl: stillstand.anzahl, sekunden: stillstand.sekunden } });
  }
  return { konfig, einzeln: raw.einzeln, laeufe };
}

/** Letzte Serie oder Einzellauf. Gesperrter/voller Speicher lässt das Ergebnis im Job verfügbar. */
export function speichereTestkampf(e: TestkampfErgebnis): boolean {
  try {
    const sauber = bereinige(e);
    if (!sauber) return false;
    localStorage.setItem(TESTKAMPF_KEY, JSON.stringify(sauber));
    return true;
  } catch { return false; }
}
export function ladeTestkampf(): TestkampfErgebnis | null {
  try { return bereinige(JSON.parse(localStorage.getItem(TESTKAMPF_KEY) ?? 'null')); }
  catch { return null; }
}
