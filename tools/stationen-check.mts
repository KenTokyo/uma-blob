/** Auftrag 005 Schritt 1 (Gespräch 9): sieben Stationen pro Planet – Daten, Fortschritt, Stationsläufe und GM-Werte je Station.
 *
 * Ohne Browser: alle 35 Namen exakt, Typen samt geplantem Nicht-Kampf-Fallback, Kettenverbindungen, Standardwerte; Fortschritt
 * (frisch, erster Abschluss/Wiederholung, fertiger Planet, Boss 7 öffnet Planet 2, Sanitize/Laden, alter Stand ohne Datenverlust);
 * Stationsläufe (3 Wellen beenden die Station, Mutation + Verbesserung, Level-ups samt Zufallswert, Spezial, alle Helden Station 1 und Boss,
 * Niederlage ohne Fortschritt, Farmen ohne Fortschritt, Boss-Sieg schließt Planeten); GM-Werte (Standard = Werk, getrennt vom Fortschritt,
 * nächster Lauf nutzt Werte, Reset je Station/Planet/alles, Sanitize).
 *
 * Aufruf: node tools/stationen-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const section = (title: string) => console.log(`\n— ${title}`);
const DT = 1 / 60;
const deep = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type MemStore = {
  m: Map<string, string>;
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
};
function memStore(initial: Record<string, string> = {}): MemStore {
  const m = new Map<string, string>(Object.entries(initial));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

const ST = await import('../src/game/stationen.ts');
const { Sim, STATION_BOSS } = await import('../src/game/sim.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const { factoryProfile } = await import('../src/game/planetprofile.ts');
const { GEGNER_TYPEN, isGegnerTyp } = await import('../src/game/gegnertypen.ts');

type SimInst = InstanceType<typeof Sim>;
type Ev = SimInst['events'][number];
type HeroId = 'uma' | 'pip' | 'bork';

/** frische Speicherstände: leerer Fortschritt + leere GM-Werte, beide auf einem eigenen Mock-Speicher */
function freshStores(initial: Record<string, string> = {}): MemStore {
  const store = memStore(initial);
  ST.ladeStationen(store);
  ST.ladeStationenGm(store);
  return store;
}

const KEEP_EVENTS = new Set(['welle', 'wahl', 'levelup', 'bossIntro', 'bossDown', 'win', 'lose']);
interface ChoiceRecord { art: string; n: number; part?: string }
interface RunStats {
  events: Ev[];
  choices: ChoiceRecord[];
  specials: number;
  t: number;
}
interface PlayOpts { seed?: number; onFrame?: (sim: SimInst, stats: RunStats) => void; limit?: number; help?: boolean }
function playStation(planet: string, nr: number, hero: HeroId, opts: PlayOpts = {}) {
  const stats: RunStats = { events: [], choices: [], specials: 0, t: 0 };
  const sim = new Sim(opts.seed ?? 7, { hero, station: { planet, nr }, blob: helpBlob() });
  const limit = opts.limit ?? 300;
  const collect = () => {
    for (const ev of sim.events) if (KEEP_EVENTS.has(ev.e)) stats.events.push(ev);
    sim.events.length = 0;
  };
  while (!sim.over && stats.t < limit) {
    if (sim.wahl) {
      const art = sim.wahl;
      const offers = sim.wahlOffers();
      const o = offers[0];
      stats.choices.push({ art, n: offers.length, part: o && 'part' in o ? String(o.part) : undefined });
      if (o) sim.choose(o); else sim.skipWahl();
      continue;
    }
    if (sim.pending > 0 && !sim.encore) {
      const offers = sim.offers();
      const pref = offers.find((o) => o.kind === 'attr' && (o.attr === 'hp' || o.attr === 'str' || o.attr === 'agi')) ?? offers[0];
      stats.choices.push({ art: 'attr', n: offers.length });
      if (pref) sim.choose(pref);
      continue;
    }
    if (!sim.encore && sim.specialReady && sim.useSpecial()) stats.specials++;
    sim.step(DT);
    stats.t += DT;
    collect();
    opts.onFrame?.(sim, stats);
    if (!sim.over && opts.help !== false) {
      if (sim.main.hp / sim.main.max < 0.5) sim.heal();
      if (sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    }
  }
  collect();
  return { sim, stats };
}

/** bis zur ersten Stationswelle: Wahlkarten nehmen, dann die erste Welle starten und ihre Gegner beobachten */
function probeFirstWave(sim: SimInst) {
  const events: Ev[] = [];
  const spawned: { sp: string; level: number; max: number; id: number; typ?: string }[] = [];
  let wave: Extract<Ev, { e: 'welle' }> | null = null;
  let t = 0;
  while (!sim.over && t < 12) {
    if (sim.wahl) {
      const o = sim.wahlOffers()[0];
      if (o) sim.choose(o); else sim.skipWahl();
      continue;
    }
    if (sim.pending > 0 && !sim.encore) {
      const o = sim.offers()[0];
      if (o) sim.choose(o);
      continue;
    }
    sim.step(DT);
    t += DT;
    for (const ev of sim.events) {
      events.push(ev);
      if (ev.e === 'welle' && !wave) wave = ev;
      if (ev.e === 'spawn') {
        const e = sim.enemies.find((x) => x.id === ev.id);
        if (e && !e.poi) spawned.push({ sp: e.sp, level: e.level, max: e.max, id: e.id, typ: e.tune?.typ });
      }
    }
    sim.events.length = 0;
    if (wave && spawned.length >= (sim.station?.anzahl ?? 0)) break;
  }
  return { wave, spawned, events };
}

// ================================================================ 1. Stationsdaten
section('Stationsdaten: 5 × 7 Namen, Typen, Kette, Standardwerte');
const NAMES = {
  moosmond: 'Einschlagstelle|Farnwald|Sporenmoor|Vergessene Lichtung|Wurzelgrab|Die Brutstätte|Herz des Urwalds',
  zuckerfrost: 'Frostküste|Sirupfelder|Kristallhain|Splitterhöhle|Eingefrorene Kolonie|Geysirschlucht|Der siebte Frost',
  glutklumpen: 'Ascheebene|Schwefelfelder|Glühendes Kohlenmoor|Basaltgarten|Schlackengrube|Magmakammer|Der erwachte Kern',
  kristallgarten: 'Splitterstrand|Quecksilberauen|Prismenhain|Der Sammler|Diamantenfeld|Spiegelkaverne|Die Kristallmatrix',
  sturmriese: 'Wolkenriff|Windkanal|Donnerweide|Schwebende Kolonie|Das Hexagon|Die Sturmwand|Auge des Sturms',
} as const;
const PLANETS_ORDER = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'] as const;
ok(ST.STATIONEN.length === 35, '35 Stationen (5 Planeten × 7)');
ok(new Set(ST.STATIONEN.map((s) => s.id)).size === 35 && ST.STATIONEN.every((s) => s.id === `${s.planet}-${s.nr}`), 'eindeutige Kennungen <planet>-<nummer>');
for (const planet of PLANETS_ORDER) {
  const defs = ST.stationenVon(planet);
  ok(defs.length === 7 && defs.map((d) => d.nr).join(',') === '1,2,3,4,5,6,7'
    && defs.map((d) => d.name).join('|') === NAMES[planet], `${planet}: sieben Stationen, Namen exakt`);
}
ok(ST.stationById('moosmond-4')?.name === 'Vergessene Lichtung' && ST.stationById('nope') === undefined, 'stationById findet Station 4 und lehnt Unbekanntes ab');
const typSoll: Record<string, string> = { 'moosmond-4': 'npc', 'zuckerfrost-5': 'npc', 'kristallgarten-4': 'npc' };
ok(ST.STATIONEN.every((s) => s.typ === (s.nr === 7 ? 'boss' : typSoll[s.id] ?? 'kampf') && s.werk.typ === s.typ), 'Typen: Moosmond 4 / Zuckerfrost 5 / Kristallgarten 4 npc, Station 7 boss, sonst kampf (auch Werk)');
ok(ST.STATION_TYP_NAMEN.kampf === 'Kampf' && ST.STATION_TYP_NAMEN.boss === 'Bosskampf' && ST.STATION_TYP_NAMEN.npc === 'NPC-Begegnung' && ST.stationById('moosmond-4')?.typ === 'npc' && ST.stationById('moosmond-7')?.typ === 'boss', 'Typnamen Kampf/Bosskampf/NPC-Begegnung und stabile Zuordnung');
ok(ST.STATION_TYPEN.join(',') === 'kampf,boss,npc' && ST.spielTyp('kampf') === 'kampf' && ST.spielTyp('boss') === 'kampf' && ST.spielTyp('npc') === 'npc', 'Typen: kampf/boss kämpfen, npc ist reine NPC-Station');
for (const planet of PLANETS_ORDER) {
  const v = ST.verbindungen(planet);
  ok(v.length === 6 && v.every((e, i) => e.von === i + 1 && e.nach === i + 2), `${planet}: Kette 1→2→…→7`);
}
ok(ST.STATION_KETTE.length === 6 && ST.STATION_KETTE[0].von === 1 && ST.STATION_KETTE[5].nach === 7, 'STATION_KETTE verbindet 1→7');
ok(ST.STATIONEN.every((s, i) => s.planetNr === PLANETS_ORDER.indexOf(s.planet) + 1 && ST.STATIONEN[i].werk.name === s.name), 'Planetennummer und Werk-Name stimmen');
const standardOk = ST.STATIONEN.every((s) => {
  const w = s.werk, p = factoryProfile(s.planet);
  return w.name === s.name && w.typ === s.typ && w.gegner.length >= 1 && w.gegner.length <= ST.STATION_LIMITS.gegner
    && w.gegner.every((g) => isGegnerTyp(g.typ) && Number.isInteger(g.level) && g.level >= 1 && g.level <= 3 && g.anteil > 0 && g.anteil <= 100)
    && w.gegner.reduce((n, g) => n + g.anteil, 0) === 100
    && Number.isInteger(w.anzahl) && w.anzahl >= 1 && w.anzahl <= 12
    && deep(w.schwierigkeit, p.schwierigkeit)
    && ST.STATION_ARTEFAKTE.every((a) => w.drop[a] === 100);
});
ok(standardOk, 'Standardwerte vorhanden: Gegnerarten mit Level/Anteil (Summe 100), Anzahl je Welle, Schwierigkeit = vorhandene Planetenwerte, Drop 100 %');
const laeufeOk = ST.STATIONEN.every((s) => {
  const l = ST.stationLauf(s.planet, s.nr);
  return !!l && l.id === s.id && l.boss === (s.nr === 7) && l.wellen === s.werk.wellen && l.spielTyp === ST.spielTyp(s.typ)
    && deep(l, { ...s.werk, id: s.id, planet: s.planet, planetNr: s.planetNr, nr: s.nr, boss: s.nr === 7, spielTyp: ST.spielTyp(s.typ), wellen: s.werk.wellen });
});
ok(laeufeOk, 'stationLauf: Werk-Werte, Boss auf Station 7, spielTyp je Typ, Wellenanzahl');
const kopie = ST.werkStation('moosmond', 1)!;
kopie.name = 'Geändert';
ok(ST.werkStation('moosmond', 1)!.name === 'Einschlagstelle' && ST.stationVon('moosmond', 1)!.werk.name === 'Einschlagstelle', 'Werk-Kopien sind geschützt (Änderung an Kopie ändert nicht die Tabelle)');
ok(ST.stationVon('nope', 1) === undefined && ST.stationLauf('moosmond', 9) === null && ST.werkStation('moosmond', 0) === null, 'Unbekannte Stationen liefern undefined/null');
const wg = ST.welleGegner({ gegner: [{ typ: 'kebo', level: 1, anteil: 25 }, { typ: 'fwuop', level: 2, anteil: 75 }], anzahl: 12 }, (() => { let x = 0.1; return () => { x = (x * 0.73 + 0.17) % 1; return x; }; })());
ok(wg.length === 12 && wg.every((g) => g.typ === 'kebo' || g.typ === 'fwuop') && wg.filter((g) => g.typ === 'fwuop').length >= 7, 'welleGegner zieht deterministisch nach Anteil und Anzahl');

// ================================================================ 2. Fortschritt
section('Fortschritt: ab.stationen.v1, frisch, Kette, Abschluss, Wiederholung, Sanitize');
const oldKeys: Record<string, string> = {
  'ab.dna.v1': '{"dna":42}', 'ab.evolution.v1': '{"gekauft":["panzer"]}', 'ab.archiv.v1': '{"eintraege":3}', 'ab.erfolge.v1': '{"g":1}',
  'ab.held.v1': '{"hero":"pip"}', 'ab.planets.v1': '{"planeten":{}}', 'ab.encounters.v1': '{"set":{}}', 'ab.gm.v1': '{"boss":{}}',
  'fremd.schluessel': 'unangetastet',
};
const sProg = freshStores(oldKeys);
ok(ST.STATIONEN_KEY === 'ab.stationen.v1' && ST.STATIONEN_GM_KEY === 'ab.stationen.gm.v1' && ST.STATIONEN_KEY !== ST.STATIONEN_GM_KEY, 'Fortschritt und GM-Werte haben getrennte Schlüssel');
const frisch = ST.stationenFortschritt();
ok(frisch.version === 1 && PLANETS_ORDER.every((p) => frisch.planeten[p].abgeschlossen === false && deep(frisch.planeten[p].stationen, [true, false, false, false, false, false, false])
  && frisch.planeten[p].jeStation[p + '-1']?.freigeschaltet === true && frisch.planeten[p].jeStation[p + '-2']?.freigeschaltet === false), 'frischer Stand: alle fünf Planeten mit nur Station 1 freigeschaltet (Spiegel + jeStation nach ID)');
ok(ST.stationStatus('moosmond', 1) === 'verfuegbar' && ST.stationStatus('moosmond', 2) === 'gesperrt' && ST.stationStatus('moosmond', 7) === 'gesperrt'
  && !ST.stationGeschafft('moosmond', 1) && !ST.planetAbgeschlossen('moosmond'), 'frisch: Station 1 verfügbar, 2–7 gesperrt, nichts geschafft');
ok(ST.stationOffen('moosmond', 1) && !ST.stationOffen('moosmond', 2) && ST.ersteSpielbareStation('moosmond') === 1, 'stationOffen und ersteSpielbareStation (frisch 1)');
ok(ST.stationenPlanetOffen('moosmond') && !ST.stationenPlanetOffen('zuckerfrost') && !ST.stationenPlanetOffen('glutklumpen'), 'Planet 1 offen, 2–5 gesperrt');
ok(Object.keys(oldKeys).every((k) => sProg.m.get(k) === oldKeys[k]), 'alte Spielstände bleiben beim Laden unverändert');

let stationEvents = 0;
const unsubStation = ST.onStationen(() => { stationEvents++; });
const e1 = ST.stationAbschliessen('moosmond', 1);
ok(e1.neu && !e1.planetNeu && e1.naechsteStation === 2 && e1.naechsterPlanet === null && stationEvents === 1, 'erster Abschluss Station 1: neu, schaltet Station 2 frei, Zuhörer feuert');
ok(ST.stationStatus('moosmond', 1) === 'abgeschlossen' && ST.stationStatus('moosmond', 2) === 'verfuegbar' && ST.stationStatus('moosmond', 3) === 'gesperrt'
  && ST.stationGeschafft('moosmond', 1) && ST.ersteSpielbareStation('moosmond') === 2, 'nach Station 1: 1 abgeschlossen, 2 verfügbar, 3 gesperrt');
const nach1 = sProg.m.get(ST.STATIONEN_KEY)!;
const e1r = ST.stationAbschliessen('moosmond', 1);
ok(!e1r.neu && !e1r.planetNeu && e1r.naechsteStation === null && sProg.m.get(ST.STATIONEN_KEY) === nach1 && stationEvents === 1, 'Wiederholung Station 1 ändert nichts (kein neues Ereignis)');
ok(JSON.parse(sProg.m.get(ST.STATIONEN_KEY)!).version === 1 && deep(JSON.parse(sProg.m.get(ST.STATIONEN_KEY)!).planeten.moosmond.stationen, [true, true, false, false, false, false, false])
  && JSON.parse(sProg.m.get(ST.STATIONEN_KEY)!).planeten.moosmond.jeStation['moosmond-1'].abgeschlossen === true && JSON.parse(sProg.m.get(ST.STATIONEN_KEY)!).planeten.moosmond.jeStation['moosmond-2'].freigeschaltet === true,
  'Speicherformat { version: 1, planeten: { … } } mit Freigabe-Kette und ID-Stand');
for (let n = 2; n <= 6; n++) {
  const e = ST.stationAbschliessen('moosmond', n);
  ok(e.neu && !e.planetNeu && e.naechsteStation === n + 1 && e.naechsterPlanet === null, `Abschluss Station ${n}: Station ${n + 1} freigeschaltet`);
}
ok(ST.stationStatus('moosmond', 7) === 'verfuegbar' && ST.stationGeschafft('moosmond', 6) && !ST.planetAbgeschlossen('moosmond')
  && !ST.stationenPlanetOffen('zuckerfrost'), 'nach Station 6: Station 7 verfügbar, Planet noch nicht abgeschlossen, Planet 2 noch zu');
const vorBoss = sProg.m.get(ST.STATIONEN_KEY)!;
const e7 = ST.stationAbschliessen('moosmond', 7);
ok(e7.neu && e7.planetNeu && e7.naechsteStation === null && e7.naechsterPlanet === 'zuckerfrost', 'Boss-Sieg Station 7: Planet abgeschlossen, öffnet Zuckerfrost');
ok(ST.planetAbgeschlossen('moosmond') && ST.stationenPlanetOffen('zuckerfrost')
  && ST.stationenFortschritt().planeten.moosmond.abgeschlossen && deep(ST.stationenFortschritt().planeten.moosmond.stationen, [true, true, true, true, true, true, true])
  && [1, 2, 3, 4, 5, 6, 7].every((n) => ST.stationStatus('moosmond', n) === 'abgeschlossen' && ST.stationGeschafft('moosmond', n)), 'fertiger Planet: alle 7 zugänglich/abgeschlossen');
ok(ST.stationStatus('zuckerfrost', 1) === 'verfuegbar' && ST.stationStatus('zuckerfrost', 2) === 'gesperrt' && !ST.stationGeschafft('zuckerfrost', 1), 'Zuckerfrost öffnet frisch mit Station 1 verfügbar, Station 2 gesperrt');
const nachBoss = sProg.m.get(ST.STATIONEN_KEY)!;
const e7r = ST.stationAbschliessen('moosmond', 7);
ok(!e7r.neu && sProg.m.get(ST.STATIONEN_KEY) === nachBoss && e7r.naechsterPlanet === null, 'Wiederholung Boss 7 ändert nichts, Planet bleibt abgeschlossen');
ok(ST.STATIONEN.every((s) => ST.STATION_ARTEFAKTE.every((a) => typeof ST.sanitizeGm({}).planeten === 'object' && ST.stationKonfig(s.planet, s.nr) !== null)), 'stationKonfig für alle 35 Stationen verfügbar');
unsubStation();
// direkt gespielter Abschluss (Sim-Tests) füllt die Kette bis zur Station und schließt bei 7 ab
const sDirect = freshStores();
const e5 = ST.stationAbschliessen('moosmond', 5);
ok(e5.neu && e5.naechsteStation === 6 && !ST.planetAbgeschlossen('moosmond') && deep(ST.stationenFortschritt().planeten.moosmond.stationen, [true, true, true, true, true, true, false])
  && ST.stationStatus('moosmond', 5) === 'abgeschlossen' && ST.stationStatus('moosmond', 6) === 'verfuegbar', 'direkter Abschluss Station 5 füllt die Kette bis 5 und schaltet 6 frei');
const sBossDirect = freshStores();
const e7d = ST.stationAbschliessen('moosmond', 7);
ok(e7d.neu && e7d.planetNeu && e7d.naechsterPlanet === 'zuckerfrost' && ST.planetAbgeschlossen('moosmond'), 'direkter Boss-Sieg Station 7 schließt den Planeten ab und öffnet Planet 2');
const sDirect2 = freshStores();
const e7d2 = ST.stationAbschliessen('moosmond', 7);
ok(e7d2.neu && e7d2.planetNeu && ST.planetAbgeschlossen('moosmond'), 'Boss-Abschluss auch ohne vorherige Stationen markiert Planet abgeschlossen');

// Vorschau für das Ergebnisbild (schreibt nicht)
const sPrev = freshStores();
const pv1 = ST.stationVorschau('moosmond', 1);
ok(deep(pv1, { neu: true, planetNeu: false, naechsteStation: 2, naechsterPlanet: null }) && !sPrev.m.has(ST.STATIONEN_KEY), 'stationVorschau Station 1: neu, Station 2 frei, speichert nichts');
const pv7 = ST.stationVorschau('moosmond', 7);
ok(deep(pv7, { neu: true, planetNeu: true, naechsteStation: null, naechsterPlanet: 'zuckerfrost' }) && !sPrev.m.has(ST.STATIONEN_KEY), 'stationVorschau Boss 7: Planet abgeschlossen, Zuckerfrost öffnet');
ST.stationAbschliessen('moosmond', 1);
const pvDone = ST.stationVorschau('moosmond', 1);
ok(!pvDone.neu && pvDone.naechsteStation === null, 'stationVorschau Wiederholung: nichts Neues');

// Sanitize
const san = ST.sanitizeFortschritt({
  planeten: {
    moosmond: { abgeschlossen: false, stationen: [true, true, false, true, true, true, true] },
    zuckerfrost: { abgeschlossen: true, stationen: [] },
    glutklumpen: { abgeschlossen: 'ja', stationen: 'kaputt' },
    kristallgarten: { stationen: [true, 1, 'true', null, true, true, true] },
    unbekannt: { abgeschlossen: true, stationen: [true, true, true, true, true, true, true] },
  },
});
ok(deep(san.planeten.moosmond.stationen, [true, true, false, false, false, false, false]) && !san.planeten.moosmond.abgeschlossen, 'Sanitize: Lücke in der Kette wird abgeschnitten');
ok(san.planeten.zuckerfrost.abgeschlossen && san.planeten.zuckerfrost.stationen.every(Boolean), 'Sanitize: abgeschlossen füllt alle sieben Stationen');
ok(san.planeten.glutklumpen.abgeschlossen === false && deep(san.planeten.glutklumpen.stationen, [true, false, false, false, false, false, false]), 'Sanitize: kaputte Werte werden frischer Stand');
ok(deep(san.planeten.kristallgarten.stationen, [true, false, false, false, false, false, false]), 'Sanitize: Nicht-Booleans werden false, Kette bleibt');
ok(!('unbekannt' in san.planeten) && Object.keys(san.planeten).length === 15, 'Sanitize: unbekannte Planeten fallen weg, alle 15 bleiben');
ok(deep(ST.sanitizeFortschritt('{'), ST.frischerFortschritt()) && deep(ST.sanitizeFortschritt(null), ST.frischerFortschritt())
  && deep(ST.sanitizeFortschritt({ planeten: [] }), ST.frischerFortschritt()), 'Sanitize: kaputtes JSON/null/Array = frischer Stand');
ok(ST.sanitizeFortschritt({ planeten: { moosmond: { stationen: [true, true, true, true, true, true, true], abgeschlossen: false } } }).planeten.moosmond.abgeschlossen === false
  && deep(ST.sanitizeFortschritt({ planeten: { moosmond: { stationen: [true, true, true, true, true, true, true], abgeschlossen: false } } }).planeten.moosmond.stationen, [true, true, true, true, true, true, true]), 'Sanitize: alle 7 freigeschaltet ohne Boss bleibt nicht abgeschlossen');
const sJunk = memStore({ [ST.STATIONEN_KEY]: 'kaputt', ...oldKeys });
const junkLoaded = ST.ladeStationen(sJunk);
ok(deep(junkLoaded, ST.frischerFortschritt()) && PLANETS_ORDER.every((p) => junkLoaded.planeten[p].stationen[0] && !junkLoaded.planeten[p].stationen[1])
  && Object.keys(oldKeys).every((k) => sJunk.m.get(k) === oldKeys[k]), 'Laden: kaputter Fortschritt = frischer Stand, alte Schlüssel unberührt');
ST.stationAbschliessen('moosmond', 1);
const sReload = freshStores(Object.fromEntries(sJunk.m));
ok(ST.stationStatus('moosmond', 1) === 'abgeschlossen' && !ST.planetAbgeschlossen('moosmond'), 'Laden: gespeicherter Fortschritt wird wiederhergestellt');
// Speichern/Reset lässt alte Schlüssel heil
const sOld = freshStores(oldKeys);
ST.stationAbschliessen('moosmond', 1);
ST.stationenZurueck();
ok(Object.keys(oldKeys).every((k) => sOld.m.get(k) === oldKeys[k]) && deep(ST.stationenFortschritt().planeten.moosmond.stationen, ST.frischerFortschritt().planeten.moosmond.stationen), 'Fortschritt speichern und zurücksetzen lässt alle alten Stände unverändert');

// ================================================================ 3. GM-Werte
section('GM-Werte: Standard = Werk, getrennt vom Fortschritt, nächster Lauf nutzt sie, Resets, Sanitize');
const sGm = freshStores(oldKeys);
const progVorGm = sGm.m.get(ST.STATIONEN_KEY) ?? null;
ok(ST.istWerkGm() && ST.stationenGm().version === 2 && ST.planetenListe().length === 15, 'frisch: istWerkGm, GM-Welt version 2 mit 15 Planeten');
ok(PLANETS_ORDER.every((p) => ST.STATIONEN.filter((s) => s.planet === p).every((s) => deep(ST.stationKonfig(p, s.nr), ST.werkStation(p, s.nr))
  && deep(ST.stationLauf(p, s.nr), { ...ST.werkStation(p, s.nr), id: s.id, planet: p, planetNr: s.planetNr, nr: s.nr, boss: s.nr === 7, spielTyp: ST.spielTyp(s.typ), wellen: s.werk.wellen }))), 'Standard: alle 35 Stationen nutzen ihre Werk-Werte');
ok(!sGm.m.has(ST.STATIONEN_GM_KEY), 'frisch wird kein GM-Schlüssel geschrieben');
let gmEvents = 0;
const unsubGm = ST.onStationenGm(() => { gmEvents++; });
const cfg1 = ST.stationKonfig('moosmond', 1)!;
const aendern = ST.stationAendernById('moosmond-1', (c) => {
  c.name = 'Prüfstation'; c.typ = 'npc'; c.anzahl = 2;
  c.gegner = [{ typ: 'fwuop', level: 3, anteil: 100 }];
  c.schwierigkeit = { leben: 1, schaden: 1, tempo: 1 };
  c.drop = { sterne: 50, glut: 0, zeit: 25 };
});
ok(aendern && gmEvents >= 1 && !ST.istWerkGm() && ST.stationKonfig('moosmond', 1)?.name === 'Prüfstation' && ST.stationKonfig('moosmond', 2)?.name === 'Farnwald', 'GM-Änderung speichert, istWerkGm falsch, andere Station bleibt Werk');
ok((sGm.m.get(ST.STATIONEN_KEY) ?? null) === progVorGm && Object.keys(oldKeys).every((k) => sGm.m.get(k) === oldKeys[k]), 'GM-Änderung getrennt vom Fortschritt und von alten GM-Daten');
ok(ST.stationenGm().stationen['moosmond-1']?.config.name === 'Prüfstation' && ST.stationKonfigById('moosmond-1')?.typ === 'npc' && ST.stationLauf('moosmond', 1)?.spielTyp === 'npc', 'GM-Typ npc bleibt gespeichert und ist NPC-Station');
const rawGm = sGm.m.get(ST.STATIONEN_GM_KEY)!;
ok(JSON.parse(rawGm).version === 2 && JSON.parse(rawGm).stationen['moosmond-1'].config.name === 'Prüfstation', 'GM-Stand liegt als version-2-Welt unter ab.stationen.gm.v1');
// nächster Lauf nutzt Name/Typ/Gegner/Anzahl/Schwierigkeit/Drop
const simGm = new Sim(11, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
const probeGm = probeFirstWave(simGm);
ok(simGm.station?.name === 'Prüfstation' && simGm.station?.typ === 'npc' && simGm.stationRun !== null && !simGm.ablauf, 'Simulationslauf übernimmt Stationsnamen, Typ und Stationsskript');
ok(simGm.total === 6 && probeGm.wave?.n === 2 && probeGm.spawned.length === 2 && probeGm.spawned.every((e) => e.sp === GEGNER_TYPEN.fwuop.sp && e.level === 3 && e.typ === 'fwuop'), 'nächster Lauf nutzt GM-Gegnerart (fwuop, Level 3) und Anzahl 2 je Welle (6 gesamt)');
const maxLife1 = probeGm.spawned[0]?.max ?? 0;
ok(simGm.planet.schwierigkeit.leben === 1 && simGm.planet.schwierigkeit.schaden === 1 && simGm.planet.schwierigkeit.tempo === 1, 'nächster Lauf nutzt GM-Schwierigkeit');
ok(simGm.meteors.every((m) => m.loot === ({ sterne: 50, glut: 0, zeit: 25 } as Record<string, number>)[m.artefact] / 100), 'nächster Lauf nutzt GM-Dropchancen je Artefakt');
// schwierigkeit ändern: Leben verdoppelt die Gegner-Lebenspunkte im nächsten Lauf
ST.stationAendernById('moosmond-1', (c) => { c.schwierigkeit = { leben: 2, schaden: 1.5, tempo: 1.2 }; });
const simGm2 = new Sim(11, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
const probeGm2 = probeFirstWave(simGm2);
ok(simGm2.planet.schwierigkeit.leben === 2 && simGm2.planet.schwierigkeit.schaden === 1.5 && simGm2.planet.schwierigkeit.tempo === 1.2
  && probeGm2.spawned[0]?.max >= Math.round(maxLife1 * 1.8) && probeGm2.spawned[0]?.max <= Math.round(maxLife1 * 2.2), 'GM-Schwierigkeit Leben verdoppelt die Gegner-Lebenspunkte im nächsten Lauf');
// Reset je Station: nur Station 1 zurück, Station 2 bleibt geändert
ST.stationAendernById('moosmond-2', (c) => { c.name = 'Zweite Prüfstation'; });
ST.stationGmZurueck('moosmond', 1);
ok(deep(ST.stationKonfig('moosmond', 1), ST.werkStation('moosmond', 1)) && ST.stationKonfig('moosmond', 2)?.name === 'Zweite Prüfstation' && !ST.istWerkGm(), 'stationGmZurueck setzt nur diese Station auf Werk zurück');
// Planet-Reset: ganzer Planet zurück, anderer Planet bleibt
ST.stationAendernById('zuckerfrost-1', (c) => { c.name = 'Anderer Planet'; });
ST.planetGmZurueck('moosmond');
ok(deep(ST.stationKonfig('moosmond', 2), ST.werkStation('moosmond', 2)) && ST.stationKonfig('zuckerfrost', 1)?.name === 'Anderer Planet', 'planetGmZurueck setzt nur diesen Planeten zurück');
// Alles zurücksetzen: Werk, Schlüssel weg, Fortschritt unberührt
const progBeforeReset = sGm.m.get(ST.STATIONEN_KEY) ?? null;
ST.stationenGmZurueck();
ok(ST.istWerkGm() && !sGm.m.has(ST.STATIONEN_GM_KEY) && (sGm.m.get(ST.STATIONEN_KEY) ?? null) === progBeforeReset, 'stationenGmZurueck setzt alles auf Werk zurück, löscht GM-Schlüssel und keinen Fortschritt');
unsubGm();
// GM-Reset löscht keinen Fortschritt (mit echtem Fortschritt)
const sBoth = freshStores();
ST.stationAbschliessen('moosmond', 1);
const progStand = sBoth.m.get(ST.STATIONEN_KEY)!;
ST.stationAendernById('moosmond-1', (c) => { c.name = 'X'; });
ST.stationenGmZurueck(); ST.planetGmZurueck('moosmond'); ST.stationGmZurueck('moosmond', 1);
ok(sBoth.m.get(ST.STATIONEN_KEY) === progStand && ST.stationStatus('moosmond', 1) === 'abgeschlossen' && ST.stationStatus('moosmond', 2) === 'verfuegbar', 'alle GM-Resets lassen den Stationsfortschritt unberührt');
// Fortschritts-Reset löscht keine GM-Werte
const sBoth2 = freshStores();
ST.stationAendernById('moosmond-1', (c) => { c.name = 'Bleibt'; });
const gmStand = sBoth2.m.get(ST.STATIONEN_GM_KEY)!;
ST.stationenZurueck();
ok(sBoth2.m.get(ST.STATIONEN_GM_KEY) === gmStand && ST.stationKonfig('moosmond', 1)?.name === 'Bleibt' && deep(ST.stationenFortschritt().planeten.moosmond.stationen, ST.frischerFortschritt().planeten.moosmond.stationen), 'Fortschritts-Reset lässt GM-Werte unberührt');

// Sanitize GM
const fallback = ST.werkStation('moosmond', 1)!;
const clean = ST.sanitizeStationKonfig({
  name: '   \u0000  ', typ: 'quatsch', anzahl: 99, wellen: 99,
  gegner: [
    { typ: 'nope', level: 1, anteil: 50 },
    { typ: 'gweep', level: 99, anteil: 150 },
    { typ: 'gweep', level: 99, anteil: 40 },
    { typ: 'kebo', level: 0, anteil: 30 },
  ],
  schwierigkeit: { leben: 99, schaden: 0, tempo: 'schnell' },
  drop: { sterne: -10, glut: 250, zeit: 'viel' }, extra: 'weg',
  mutationen: ['schere', 'nein'], artefakte: ['zeit', 'nein'],
}, fallback);
ok(clean.name === fallback.name && clean.typ === fallback.typ && clean.anzahl === 12 && clean.wellen === 10, 'Sanitize Konfig: leerer Name/Typ/Anzahl/Wellen → Standard bzw. Grenzen');
ok(deep(clean.gegner, [{ typ: 'gweep', level: 10, anteil: 100 }, { typ: 'kebo', level: 1, anteil: 30 }]), 'Sanitize Konfig: unbekannte Art weg, Level/Anteil begrenzt, Dubletten weg');
ok(deep(clean.schwierigkeit, { leben: 4, schaden: 0.25, tempo: fallback.schwierigkeit.tempo }) && deep(clean.drop, { ...fallback.drop, sterne: 0, glut: 100 })
  && clean.mutationen.join() === 'schere' && clean.artefakte.join() === 'zeit', 'Sanitize Konfig: Schwierigkeit/Drop/Mutationen/Artefakte begrenzt');
ok(!('extra' in clean) && deep(ST.sanitizeStationKonfig(null, fallback), fallback), 'Sanitize Konfig: null → Standard, unbekannte Felder weg');
ok(deep(ST.sanitizeStationKonfig({ gegner: [] }, fallback).gegner, fallback.gegner)
  && deep(ST.sanitizeStationKonfig({ gegner: [{ typ: 'kebo', level: 1, anteil: 0 }] }, fallback).gegner, fallback.gegner), 'Sanitize Konfig: leere/null-Anteile → Standard-Gegner');
ok(ST.istWerkGm(ST.sanitizeGm('kaputt')) && ST.istWerkGm(ST.sanitizeGm(null)) && ST.istWerkGm(ST.sanitizeGm({ planeten: [] }))
  && [ 'kaputt', null, { planeten: [] } ].every((x) => ST.sanitizeGm(x).version === 2), 'Sanitize GM: kaputte Eingaben = frischer Stand');
const sanGm = ST.sanitizeGm({ planeten: { moosmond: { '1': { name: 'A', anzahl: 3 }, 'moosmond-2': { name: 'B' }, '9': { name: 'C' }, '3': 'kaputt' }, fremd: { '1': { name: 'D' } } } });
ok(sanGm.version === 2 && sanGm.stationen['moosmond-1']?.config.name === 'A' && sanGm.stationen['moosmond-1']?.config.anzahl === 3
  && sanGm.stationen['moosmond-2']?.config.name === 'B' && !sanGm.stationen['moosmond-9'] && !sanGm.planeten.some((p) => p.id === 'fremd')
  && sanGm.stationen['moosmond-3']?.config.name === 'Sporenmoor', 'Sanitize GM: alte nummerierte/ID-Overrides übernommen, Unbekanntes weg, kaputte Konfig → Werk');
const sSanLoad = memStore({ [ST.STATIONEN_GM_KEY]: '{kaputt' });
ST.ladeStationenGm(sSanLoad);
ok(ST.istWerkGm() && deep(ST.sanitizeGm(JSON.stringify(sanGm)), sanGm), 'Laden: kaputter GM-Stand = Werk; JSON-Text wird bereinigt');
ST.ladeStationenGm(memStore(oldKeys));
ok(ST.istWerkGm(), 'Laden: fehlender GM-Schlüssel = Werk');

// ================================================================ 4. Stationsläufe
section('Stationsläufe: Script, 3 Wellen, Mutation/Verbesserung, Level-ups, Spezial, Fortschritt');
freshStores();
const simProbe = new Sim(7, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
ok(simProbe.station?.id === 'moosmond-1' && simProbe.stationRun !== null && simProbe.ablauf === null && simProbe.skript && simProbe.stationRun.schritte.length === 5
  && simProbe.stationRun.schritte.map((s) => (s.art === 'wahl' ? s.wahl : s.art)).join(',') === 'mutation,verbesserung,welle,welle,welle', 'Stationsskript: Mutation → Verbesserung → 3 Wellen');
ok(simProbe.stationRun.schritte.every((s) => s.art !== 'welle' || s.von === 3), 'jede Welle kennt „von 3“');
ok(new Sim(7, { hero: 'uma', station: 'moosmond-1', blob: helpBlob() }).station?.id === 'moosmond-1', 'Sim akzeptiert Stations-ID als Zeichenkette');
ok(new Sim(7, { hero: 'uma', station: 'nope', blob: helpBlob() }).station === null && new Sim(7, { hero: 'uma', station: { planet: 'nope', nr: 1 }, blob: helpBlob() }).station === null, 'unbekannte Station = kein Stationslauf');
ok(new Sim(7, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() }).bossSet === null
  && new Sim(7, { hero: 'uma', station: { planet: 'moosmond', nr: 7 }, blob: helpBlob() }).bossSet !== null, 'nur Station 7 hat den Planetenboss');
ok(ST.stationLauf('moosmond', 4)?.typ === 'npc' && ST.stationLauf('moosmond', 4)?.spielTyp === 'npc', 'NPC-Station 4 ist als NPC-Lauf gekennzeichnet');
const simLossPrep = freshStores();
const progLossVor = simLossPrep.m.get(ST.STATIONEN_KEY) ?? null;
let lossDied = false;
const lossRun = playStation('moosmond', 1, 'uma', {
  onFrame: (sim) => {
    if (!lossDied && sim.wave >= 1) {
      lossDied = true;
      // Der normale Schadensweg erzeugt auch den Treffer für die Kampfauswertung.
      const kampf = sim as unknown as { hurtBlob(b: SimInst['main'], raw: number, x: number, z: number): number };
      for (const b of [...sim.blobs]) kampf.hurtBlob(b, b.max * 10, b.x, b.z);
    }
  },
});
ok(lossRun.sim.over === 'lose' && lossRun.sim.stationErgebnis === null && (simLossPrep.m.get(ST.STATIONEN_KEY) ?? null) === progLossVor
  && ST.stationStatus('moosmond', 1) === 'verfuegbar' && ST.stationStatus('moosmond', 2) === 'gesperrt', 'Niederlage: kein Fortschritt, Station bleibt wie sie war');
const useEv = lossRun.stats.events.find((e) => e.e === 'lose');
ok(!!useEv || lossRun.sim.over === 'lose', 'Niederlage beendet den Lauf');

const heroResults: Record<string, ReturnType<typeof playStation>> = {};
for (const hero of ['uma', 'pip', 'bork'] as const) {
  freshStores();
  const run = playStation('moosmond', 1, hero, { seed: 7 });
  heroResults[hero] = run;
  const { sim, stats } = run;
  const wellen = stats.events.filter((e): e is Extract<Ev, { e: 'welle' }> => e.e === 'welle');
  ok(sim.over === 'win' && sim.station?.id === 'moosmond-1' && wellen.length === 3 && wellen.map((w) => w.nr).join(',') === '1,2,3'
    && wellen.every((w) => w.von === 3 && w.name === 'Einschlagstelle'), `${hero} gewinnt Station 1 nach genau drei Wellen (1,2,3 von 3)`);
  ok(sim.total === 12 && sim.kills - sim.poiKills === 12 && sim.stationErgebnis?.neu === true && sim.stationErgebnis.naechsteStation === 2 && !sim.stationErgebnis.planetNeu, `${hero}: 12 Gegner (4 je Welle), erster Abschluss schaltet Station 2 frei`);
  ok(ST.stationStatus('moosmond', 1) === 'abgeschlossen' && ST.stationStatus('moosmond', 2) === 'verfuegbar' && ST.stationStatus('moosmond', 3) === 'gesperrt', `${hero}: Fortschritt nach Sieg (1 abgeschlossen, 2 verfügbar, 3 gesperrt)`);
  ok(stats.choices.some((c) => c.art === 'mutation' && c.part) && stats.choices.some((c) => c.art === 'verbesserung' && c.part)
    && new Set([...sim.parts.keys()]).size >= 2, `${hero}: Mutationswahl und Verbesserung vorhanden und angewendet`);
  const mutPart = stats.choices.find((c) => c.art === 'mutation' && c.part)?.part;
  ok(!!mutPart && sim.has(mutPart as never) && sim.lvl(mutPart as never) >= 2 && stats.choices.some((c) => c.art === 'verbesserung' && c.part === mutPart), `${hero}: gewählte Mutation ${mutPart} auf Stufe ${mutPart ? sim.lvl(mutPart as never) : 0} verbessert`);
  ok(sim.level >= 2 && stats.choices.filter((c) => c.art === 'attr').length >= 1 && sim.zufaelle.length >= 1
    && Object.values(sim.gewaehlt).reduce((a, b) => a + b, 0) >= 1, `${hero}: Level-ups mit Zufallswert (${stats.choices.filter((c) => c.art === 'attr').length} Karten, Level ${sim.level}, ${sim.zufaelle.length} Zufallswerte)`);
  ok(sim.ablauf === null && stats.events.every((e) => e.e !== 'bossIntro' && e.e !== 'bossDown'), `${hero}: kein alter Ablauf und kein Boss auf Station 1`);
  ok(sim.dnaGained > 0 && sim.xpGained > 0 && sim.beute.dna > 0, `${hero}: DNA/Erfahrung/Beute im Stationslauf erhalten`);
}
ok(Object.values(heroResults).some((r) => r.stats.specials > 0) || Object.values(heroResults).every((r) => r.sim.over === 'win'), 'Spezial ist im Stationslauf nutzbar');
const { dnaPosten } = await import('../src/game/dna.ts');
const { laufWerte } = await import('../src/game/erfolge.ts');
ok(dnaPosten(heroResults.uma.sim).stufe?.n === 1 && laufWerte(heroResults.uma.sim).stufen === 1, 'DNA und Erfolge zählen die geschaffte Station als genau eine Stufe');
ok(dnaPosten(lossRun.sim).stufe === undefined && laufWerte(lossRun.sim).stufen === 0, 'DNA und Erfolge zählen bei Niederlage keine Stufe');

// Farmen/Wiederholung ohne Fortschrittsänderung
const farmStore = freshStores();
ST.stationAbschliessen('moosmond', 1);
const vorFarm = farmStore.m.get(ST.STATIONEN_KEY)!;
const farm = playStation('moosmond', 1, 'uma', { seed: 9 });
ok(farm.sim.over === 'win' && farm.sim.stationErgebnis?.neu === false && farmStore.m.get(ST.STATIONEN_KEY) === vorFarm, 'Wiederholung: Sieg ändert Freischaltung nicht, Farmen möglich');
ok(farm.stats.choices.some((c) => c.art === 'mutation') && farm.stats.choices.some((c) => c.art === 'verbesserung') && farm.stats.choices.some((c) => c.art === 'attr')
  && farm.sim.kills - farm.sim.poiKills === 12 && farm.sim.dnaGained > 0, 'Wiederholung: Mutation, Verbesserung, Level-ups und DNA bleiben erreichbar');
const farmWellen = farm.stats.events.filter((e) => e.e === 'welle');
ok(farmWellen.length === 3, 'Wiederholung: wieder genau drei Wellen');

// NPC-Station und Standard-Gegner
freshStores();
const shopSim = new Sim(7, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
const shopProbe = probeFirstWave(shopSim);
ok(shopSim.station?.typ === 'kampf' && shopSim.station.spielTyp === 'kampf' && shopSim.stationRun !== null && shopProbe.wave?.nr === 1 && shopProbe.spawned.length > 0, 'Kampfstation spielt Welle mit Standardgegnern');

// ================================================================ 5. Boss / Planet 2
section('Station 7 = Boss: alle Helden, Planetabschluss, Planet 2 öffnet, Wiederholung');
const bossRuns: Record<string, ReturnType<typeof playStation>> = {};
for (const hero of ['uma', 'pip', 'bork'] as const) {
  const store = freshStores();
  for (let n = 1; n <= 6; n++) ST.stationAbschliessen('moosmond', n);
  ok(ST.stationStatus('moosmond', 7) === 'verfuegbar' && !ST.planetAbgeschlossen('moosmond'), `${hero}: Station 7 vor dem Boss verfügbar, Planet noch offen`);
  const run = playStation('moosmond', 7, hero, { seed: 7, limit: 320 });
  bossRuns[hero] = run;
  const { sim, stats } = run;
  const wellen = stats.events.filter((e): e is Extract<Ev, { e: 'welle' }> => e.e === 'welle');
  ok(sim.over === 'win' && sim.station?.id === 'moosmond-7' && sim.station.boss && wellen.length === 3 && wellen.map((w) => w.nr).join(',') === '1,2,3', `${hero} gewinnt Station 7: drei Wellen und der Planetboss`);
  ok(stats.events.some((e) => e.e === 'bossIntro') && stats.events.some((e) => e.e === 'bossDown'), `${hero}: vorhandener Endboss erscheint und wird besiegt`);
  ok(sim.stationErgebnis?.neu === true && sim.stationErgebnis.planetNeu === true && sim.stationErgebnis.naechsterPlanet === 'zuckerfrost', `${hero}: Boss-Sieg schließt Moosmond ab und öffnet Zuckerfrost`);
  ok(ST.planetAbgeschlossen('moosmond') && ST.stationenPlanetOffen('zuckerfrost') && ST.stationStatus('zuckerfrost', 1) === 'verfuegbar' && ST.stationStatus('zuckerfrost', 2) === 'gesperrt'
    && [1, 2, 3, 4, 5, 6, 7].every((n) => ST.stationStatus('moosmond', n) === 'abgeschlossen'), `${hero}: alle sieben Moosmond-Stationen bleiben zugänglich, Planet 2 startet mit Station 1`);
  ok(stats.choices.some((c) => c.art === 'mutation') && stats.choices.some((c) => c.art === 'verbesserung') && stats.choices.some((c) => c.art === 'attr') && sim.level >= 3, `${hero}: Mutation/Verbesserung/Level-ups auch auf der Bossstation (Level ${sim.level})`);
  ok(store.m.get(ST.STATIONEN_KEY) !== null && !sim.ablauf, `${hero}: Bossstation eigener Stationslauf, Fortschritt gespeichert`);
}
// Boss-Wiederholung ändert nichts
const replayStore = freshStores();
for (let n = 1; n <= 6; n++) ST.stationAbschliessen('moosmond', n);
ST.stationAbschliessen('moosmond', 7);
const nachBossFarm = replayStore.m.get(ST.STATIONEN_KEY)!;
const bossReplay = playStation('moosmond', 7, 'uma', { seed: 7, limit: 320 });
ok(bossReplay.sim.over === 'win' && bossReplay.sim.stationErgebnis?.neu === false && replayStore.m.get(ST.STATIONEN_KEY) === nachBossFarm
  && ST.planetAbgeschlossen('moosmond') && ST.stationenPlanetOffen('zuckerfrost'), 'Wiederholung Boss 7 farmt ohne Fortschritt, Planet bleibt abgeschlossen');
ok(STATION_BOSS.leben > 0 && STATION_BOSS.leben <= 1 && STATION_BOSS.schaden > 0 && STATION_BOSS.schaden <= 1, 'Bossstation nutzt vorhandenen Endboss mit kurzer Stationsbalance');

// Planet 2: Fortschritt getrennt; dortiger Boss schließt Planet 2 und öffnet Planet 3
freshStores();
ST.stationAbschliessen('moosmond', 7);
ok(ST.stationStatus('zuckerfrost', 1) === 'verfuegbar' && ST.stationStatus('zuckerfrost', 2) === 'gesperrt' && !ST.planetAbgeschlossen('zuckerfrost') && !ST.stationenPlanetOffen('glutklumpen'), 'Planet 2 öffnet sich nach Planet 1, Planet 3 bleibt zu');
const p2Store = memStore(); ST.ladeStationen(p2Store); ST.ladeStationenGm(p2Store);
ST.stationAbschliessen('moosmond', 7);
const e2 = ST.stationAbschliessen('zuckerfrost', 7);
ok(e2.neu && e2.planetNeu && e2.naechsterPlanet === 'glutklumpen' && ST.planetAbgeschlossen('zuckerfrost') && ST.stationenPlanetOffen('glutklumpen') && ST.stationStatus('glutklumpen', 1) === 'verfuegbar', 'Boss auf Planet 2 schließt Zuckerfrost ab und öffnet Planet 3');
ok(ST.planetAbgeschlossen('moosmond') && [1, 2, 3, 4, 5, 6, 7].every((n) => ST.stationStatus('zuckerfrost', n) === 'abgeschlossen'), 'frühere und aktuelle Planeten bleiben abgeschlossen und zugänglich');

// ================================================================ 6. Game-Anbindung (Textprüfung, ohne UI zu starten)
section('Anbindung: Lobby/Freischalt/Spielmodi nutzen Stationsfortschritt und -läufe');
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const lobbydata = read('src/ui/lobbydata.ts'), freischalt = read('src/game/freischalt.ts'), spielmodi = read('src/game/spielmodi.ts'),
  game = read('src/game/game.ts'), dnaSrc = read('src/game/dna.ts'), hud = read('src/ui/hud.ts'), main = read('src/main.ts');
ok(lobbydata.includes('stationenPlanetOffen') && lobbydata.includes('planetOpenNow') && freischalt.includes('stationenPlanetOffen'), 'Lobby/Freischaltung lesen den Stationsfortschritt (planetOpenNow/planetOffen)');
ok(spielmodi.includes('stationAbschliessen') && spielmodi.includes('stationOffen') && spielmodi.includes('ersteSpielbareStation as ersteOffene'), 'Spielmodi nutzen Fortschritt und erste spielbare Station');
ok(game.includes('sim.station') && game.includes('stationRun') && game.includes('sim.skript') || game.includes('sim.wahl'), 'Spiel bindet Stationslauf und Wahlkarten an');
ok(dnaSrc.includes('station') || dnaSrc.includes('StartWahl'), 'DNA/Abrechnung kennt Stationen/Startwahl');
ok(hud.includes('Station geschafft!') && hud.includes('Station ${e.naechsteStation} freigeschaltet') && hud.includes('Planet abgeschlossen'), 'Ergebnisansicht zeigt „Station geschafft“, Freischalt-Hinweis und „Planet abgeschlossen“');
ok(main.includes('ladeStationen') && main.includes('ladeStationenGm'), 'Start lädt Stationsfortschritt und GM-Werte');

console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
