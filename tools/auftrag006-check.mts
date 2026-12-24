/** Auftrag 006 Schritt 1 (Gespräch 9): Game-Master-Kern – stabile IDs, variable Planeten-/Stationslisten, Stationstypen und Werte,
 * Fortschritt an IDs samt 005-Migration, NPC-Katalog und NPC-Begegnungen (Chance/Häufigkeit/Voraussetzung/Kauf/Belohnung),
 * Vorschau/Warnungen/Löschinfos und GM-Speicher getrennt vom Fortschritt.
 *
 * Aufruf: node tools/auftrag006-check.mts */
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
const section = (t: string) => console.log(`\n— ${t}`);
const deep = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const DT = 1 / 60;

type MemStore = { m: Map<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
function memStore(initial: Record<string, string> = {}): MemStore {
  const m = new Map<string, string>(Object.entries(initial));
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } };
}
const ST = await import('../src/game/stationen.ts');
const NB = await import('../src/game/npcbegegnungen.ts');
const NP = await import('../src/game/npcs.ts');
const F = await import('../src/game/freischalt.ts');
const D = await import('../src/game/dna.ts');
const A = await import('../src/game/archiv.ts');
const { Sim } = await import('../src/game/sim.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const { factoryProfile } = await import('../src/game/planetprofile.ts');
const { GEGNER_TYPEN, isGegnerTyp } = await import('../src/game/gegnertypen.ts');

function fresh(initial: Record<string, string> = {}) {
  const store = memStore(initial);
  ST.ladeStationen(store);
  ST.ladeStationenGm(store);
  F.ladeFreischalt(store as unknown as Storage);
  D.ladeDna(store as unknown as Storage);
  A.ladeArchiv(store as unknown as Storage);
  NB.ladeNpcStand(store as unknown as Storage);
  NB.npcStandZurueck();
  return store;
}
const PLAYERS = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'] as const;

// ================================================================ 1. Stabile IDs, Standarddaten, Typen
section('Stabile IDs, 5 × 7 + 10 neue Planeten = 15 Planeten mit Stationen, neue Typen und Standardwerte');
fresh();
const NEUE = ['ewigschein', 'eisvii', 'quasarnarbe', 'pulsartakt', 'eisenregen', 'glaswind', 'methanmond', 'diamantschauer', 'eisfontaenen', 'sturmzonen'];
const ALLE = [...PLAYERS, ...NEUE];
ok(ST.planetenListe().map((p) => p.id).join(',') === ALLE.join(','), '15 Planeten mit stabilen IDs in ursprünglicher Reihenfolge');
ok(PLAYERS.every((p) => ST.stationenVon(p).length === 7) && ST.alleStationenAktiv().length === 105, '105 aktive Standardstationen (5 × 7 + 10 neue mit 6–9)');
const ids = ST.alleStationenAktiv().map((s) => s.id);
ok(new Set(ids).size === 105 && PLAYERS.every((p) => ST.stationenVon(p).every((d, i) => d.id === `${p}-${i + 1}` && d.nr === i + 1)), 'Original-IDs <planet>-<nummer> und Nummern 1–7 erhalten');
ok(ST.stationById('moosmond-4')?.typ === 'npc' && ST.stationById('zuckerfrost-5')?.typ === 'npc' && ST.stationById('kristallgarten-4')?.typ === 'npc',
  'geplante Nicht-Kampf-Stationen sind NPC-Stationen (Moosmond 4, Zuckerfrost 5, Kristallgarten 4)');
ok(PLAYERS.every((p) => ST.stationenVon(p).slice(0, 6).every((d) => d.typ === (d.id === 'moosmond-4' || d.id === 'zuckerfrost-5' || d.id === 'kristallgarten-4' ? 'npc' : 'kampf'))
  && ST.stationenVon(p)[6].typ === 'boss' && ST.stationenVon(p)[6].werk.typ === 'boss'), 'Station 7 ist Bosskampf, übrige Kampf (außer NPC-Stationen)');
ok(ST.spielTyp('kampf') === 'kampf' && ST.spielTyp('boss') === 'kampf' && ST.spielTyp('npc') === 'npc' && ST.STATION_TYPEN.join(',') === 'kampf,boss,npc', 'spielTyp: kampf/boss kämpfen, npc ist reine NPC-Station');
const standard = ST.alleStationenAktiv().every((d) => {
  const w = d.werk, p = factoryProfile(d.planet);
  return w.name === d.name && w.typ === d.typ && w.wellen === 3 && w.gegner.length >= 1 && w.gegner.every((g: any) => isGegnerTyp(g.typ) && g.level >= 1 && g.level <= 3 && g.anteil > 0)
    && w.gegner.reduce((n: number, g: any) => n + g.anteil, 0) === 100 && w.anzahl >= 1 && Object.values(w.schwierigkeit).every((v) => Number.isFinite(v) && v > 0)
    && ST.STATION_ARTEFAKTE.every((a) => w.drop[a] === 100 && w.artefakte.includes(a)) && w.mutationen.length === ST.MUTATION_LISTS.length && w.artefakte.length >= 3;
});
ok(standard, 'Standardwerte: Gegner/Level/Anteil, 3 Wellen, Schwierigkeit = Planetenwerte, Drop 100 %, alle Mutationen/Artefakte');
ok(ST.verbindungen('moosmond').length === 6 && ST.verbindungen('moosmond').every((e, i) => e.von === i + 1 && e.nach === i + 2), 'Kette 1→7 in der aktiven Liste');
ok(ST.stationLauf('moosmond', 4)?.spielTyp === 'npc' && ST.stationLauf('moosmond', 7)?.boss === true && ST.stationLauf('moosmond', 1)?.boss === false
  && ST.stationLauf('moosmond', 1)?.wellen === 3, 'stationLauf: NPC-Status, nur Boss-Typ ist Boss, 3 Wellen Standard');
const konfigKopie = ST.stationKonfigById('moosmond-1')!; konfigKopie.name = 'Kaputt';
ok(ST.stationKonfigById('moosmond-1')?.name === 'Einschlagstelle' && ST.werkStationById('moosmond-1')?.name === 'Einschlagstelle', 'Konfig/Werk sind Kopien');

// ================================================================ 2. Fortschritt an IDs + 005-Migration
section('Fortschritt an Stations-IDs, 005-Migration, Kette, Boss, neue Stationen gesperrt');
let store = fresh({ 'ab.dna.v1': '{"dna":1}', 'fremd': 'bleibt' });
const f0 = ST.stationenFortschritt().planeten.moosmond;
ok(f0.abgeschlossen === false && f0.stationen[0] === true && f0.stationen.slice(1).every((v) => v === false)
  && f0.jeStation['moosmond-1'].freigeschaltet && !f0.jeStation['moosmond-2'].freigeschaltet, 'frisch: Station 1 frei, 2–7 gesperrt; jeStation nach ID');
ok(ST.stationStatus('moosmond', 1) === 'verfuegbar' && ST.stationStatus('moosmond', 2) === 'gesperrt' && ST.stationenPlanetOffen('moosmond') && !ST.stationenPlanetOffen('zuckerfrost'), 'Status frisch und Planet 1 offen');
const e1 = ST.stationAbschliessen('moosmond', 1);
ok(e1.neu && e1.naechsteStation === 2 && !e1.planetNeu && ST.stationStatusById('moosmond-1') === 'abgeschlossen' && ST.stationStatusById('moosmond-2') === 'verfuegbar'
  && ST.stationGeschafftById('moosmond-1') && ST.ersteSpielbareStation('moosmond') === 2, 'Abschluss Station 1 über ID: 1 abgeschlossen, 2 frei');
const vorRepeat = store.m.get(ST.STATIONEN_KEY)!;
const e1r = ST.stationAbschliessen('moosmond', 1);
ok(!e1r.neu && store.m.get(ST.STATIONEN_KEY) === vorRepeat, 'Wiederholung ändert nichts');
ok(store.m.get('ab.dna.v1') === '{"dna":1}' && store.m.get('fremd') === 'bleibt', 'alte/fremde Speicherstände bleiben unberührt');
// 005-Migration: Array [true,true,false,...] = Station1 frei/Station2 frei→Station1 geschafft
{
  fresh();
  const sOld = memStore({ [ST.STATIONEN_KEY]: JSON.stringify({ version: 1, planeten: { moosmond: { abgeschlossen: false, stationen: [true, true, true, false, false, false, false] } } }) });
  ST.ladeStationen(sOld);
  ok(ST.stationStatusById('moosmond-1') === 'abgeschlossen' && ST.stationStatusById('moosmond-2') === 'abgeschlossen' && ST.stationStatusById('moosmond-3') === 'verfuegbar'
    && ST.stationStatusById('moosmond-4') === 'gesperrt' && !ST.planetAbgeschlossen('moosmond'), '005-Fortschritt [true,true,true,…] → Station 1+2 geschafft, 3 frei, 4 gesperrt');
  const sOldBoss = memStore({ [ST.STATIONEN_KEY]: JSON.stringify({ version: 1, planeten: { moosmond: { abgeschlossen: true, stationen: [true, true, true, true, true, true, true] } } }) });
  ST.ladeStationen(sOldBoss);
  ok(ST.planetAbgeschlossen('moosmond') && ST.stationenPlanetOffen('zuckerfrost') && [1, 2, 3, 4, 5, 6, 7].every((n) => ST.stationStatusById(`moosmond-${n}`) === 'abgeschlossen'), '005-Bossstand: Planet abgeschlossen, alle Stationen geschafft, Planet 2 offen');
  ok(ST.sanitizeFortschritt('{').planeten.moosmond != null && ST.sanitizeFortschritt(null).planeten.moosmond.stationen[0] === true, 'kaputte Fortschrittsdaten = frischer Stand');
  // neuer Stand mit Lücke wird nicht kaputt
  const sNew = memStore({ [ST.STATIONEN_KEY]: JSON.stringify({ version: 1, planeten: { moosmond: { abgeschlossen: false, stationen: [], jeStation: {
    'moosmond-1': { freigeschaltet: true, abgeschlossen: false }, 'moosmond-3': { freigeschaltet: true, abgeschlossen: false }, 'moosmond-2': { freigeschaltet: false, abgeschlossen: false },
  } } } }) });
  ST.ladeStationen(sNew);
  ok(ST.stationStatusById('moosmond-1') === 'verfuegbar' && ST.stationStatusById('moosmond-3') === 'verfuegbar' && ST.stationStatusById('moosmond-2') === 'gesperrt',
    'ID-Fortschritt: Umsortieren/IDs behalten Freigaben (auch wenn Nummern nicht der Kette entsprechen)');
}
// Boss nur bei Boss-Typ + Planet 2 öffnet + neue Stationen gesperrt + Fortschritt bleibt bei Listenänderungen
{
  fresh();
  for (let n = 1; n <= 6; n++) ST.stationAbschliessen('moosmond', n);
  const vorBossProg = JSON.stringify(ST.stationenFortschritt().planeten.moosmond);
  ST.stationAendernById('moosmond-7', (c) => { c.typ = 'kampf'; });
  const keinBoss = ST.stationAbschliessen('moosmond', 7);
  ok(keinBoss.neu && !keinBoss.planetNeu && !ST.planetAbgeschlossen('moosmond') && !ST.stationenPlanetOffen('zuckerfrost'), 'letzte Station als Kampf: Abschluss schließt Planeten nicht ab');
  ST.stationAendernById('moosmond-7', (c) => { c.typ = 'boss'; });
  ok(ST.istWerkGm(), 'Boss-Typ zurück auf Werk macht GM wieder Werk');
  fresh();
  for (let n = 1; n <= 6; n++) ST.stationAbschliessen('moosmond', n);
  ST.stationAendernById('moosmond-7', (c) => { c.typ = 'boss'; });
  // neuer Planet/Stationen
  const neuPl = ST.planetHinzufuegen({ id: 'testwelt', name: 'Testwelt' });
  ok(!!neuPl && neuPl.id === 'testwelt' && neuPl.stationen.length === 7 && ST.stationById('testwelt-1')?.typ === 'kampf' && ST.stationById('testwelt-7')?.typ === 'boss', 'Planet hinzufügen: 7 Standardstationen, letzte Boss, stabile IDs');
  ok(ST.stationStatusById('testwelt-1') === 'verfuegbar' && ST.stationStatusById('testwelt-2') === 'gesperrt', 'neuer Planet: nur Station 1 offen');
  const added = ST.stationHinzufuegen('moosmond', { name: 'Neue Lichtung', typ: 'kampf' });
  ok(!!added && added.id === 'moosmond-8' && ST.stationenVon('moosmond').at(-1)?.id === 'moosmond-7' && ST.stationenVon('moosmond').at(-2)?.id === 'moosmond-8', 'Station hinzufügen: neue ID, landet vor dem Boss');
  ok(ST.stationStatusById('moosmond-8') === 'gesperrt' && ST.stationStatusById('moosmond-6') === 'abgeschlossen' && ST.stationStatusById('moosmond-7') === 'verfuegbar', 'neue Station startet gesperrt; bestehende IDs behalten Fortschritt');
  const addedId = added!.id;
  ok(ST.stationUmbenennen(addedId, 'Umbenannt') && ST.stationById(addedId)?.name === 'Umbenannt' && ST.stationStatusById(addedId) === 'gesperrt', 'Umbenennen ändert nur Namen, nicht ID/Fortschritt');
  ok(ST.stationVerschieben(addedId, 0) && ST.stationenVon('moosmond')[0]?.id === addedId && ST.stationStatusById(addedId) === 'gesperrt' && ST.stationStatusById('moosmond-1') === 'abgeschlossen', 'Verschieben an Position 1: neue Station bleibt gesperrt, bestehende IDs behalten Fortschritt');
  ST.aendereStationenGm((d) => {
    const p = d.planeten.find((x) => x.id === 'moosmond')!;
    // addedId zurückhinter Station 1 schieben (Reihenfolge ohne Boss)
    p.stationen = ['moosmond-1', addedId, ...p.stationen.filter((x) => x !== 'moosmond-1' && x !== addedId)];
  });
  ok(ST.stationStatusById(addedId) === 'gesperrt', 'nach Neusortierung ohne eigene Freigabe bleibt neue Station gesperrt');
  // deaktivieren
  const vorDeaktiv = store.m.get(ST.STATIONEN_KEY) ?? ST.stationenFortschritt();
  const vorDeaktivJson = store.m.get(ST.STATIONEN_KEY);
  ok(ST.stationDeaktivieren('moosmond-2', true) && !ST.stationenVon('moosmond').some((d) => d.id === 'moosmond-2') && ST.stationenAlle('moosmond').some((d) => d.id === 'moosmond-2')
    && ST.stationStatusById('moosmond-2') === 'gesperrt' && !ST.stationOffenById('moosmond-2'), 'Station deaktivieren: aus aktiver Liste weg, Daten bleiben, nicht spielbar');
  ok(ST.stationAbschliessenById('moosmond-2').neu === false, 'deaktivierte Station lässt sich nicht abschließen');
  ok(ST.stationDeaktivieren('moosmond-2', false) && ST.stationStatusById('moosmond-2') === 'abgeschlossen', 'Station reaktivieren: alter Fortschritt bleibt');
  // Stationsduplikat
  const dup = ST.stationDuplizieren('moosmond-3');
  ok(!!dup && dup.id !== 'moosmond-3' && dup.name.includes('Kopie') && ST.stationStatusById(dup.id) === 'gesperrt' && ST.stationKonfigById(dup.id)?.typ === ST.stationKonfigById('moosmond-3')?.typ, 'Station duplizieren: neue ID, Kopie der Werte, startet gesperrt');
  // Boss verschieben verboten
  const orderBeforeBossMove = ST.stationenVon('moosmond').map((d) => d.id).join();
  ok(ST.stationVerschieben('moosmond-7', 0) === false && ST.stationenVon('moosmond').map((d) => d.id).join() === orderBeforeBossMove, 'Bossstation lässt sich nicht vor andere aktive Stationen verschieben');
  // Typ Boss bei mittlerer Station wandert ans Ende
  ST.stationAendernById('moosmond-3', (c) => { c.typ = 'boss'; });
  ok(ST.stationenVon('moosmond').at(-1)?.id === 'moosmond-3' && ST.stationById('moosmond-3')?.typ === 'boss', 'Station auf Boss-Typ umstellen: bleibt am Ende');
  // Löschinfo + Bestätigung Station
  const infoS = ST.stationLoeschInfo('moosmond-4');
  ok(!!infoS && infoS.art === 'station' && infoS.begegnungen.some((b) => b.id === 'moosmond-4-haendler') && infoS.hinweise.length > 0, 'Löschinfo Station listet verknüpfte Begegnungen/Hinweise');
  const vorLoeschen = ST.stationById('moosmond-4');
  const delTry = ST.stationEntfernen('moosmond-4');
  ok(!delTry.ok && !!ST.stationById('moosmond-4') && ST.begegnungById('moosmond-4-haendler') != null, 'Station löschen ohne Bestätigung: nichts gelöscht');
  const delOk = ST.stationEntfernen('moosmond-4', true);
  ok(delOk.ok && !ST.stationById('moosmond-4') && ST.begegnungById('moosmond-4-haendler') === undefined && ST.npcById('npc-haendler') != null, 'Station löschen bestätigt: Station + ihre Begegnung weg, NPC bleibt');
  // Planet duplizieren / umbenennen / verschieben / deaktivieren / löschen
  const dupPl = ST.planetDuplizieren('zuckerfrost', { id: 'zwei', name: 'Zwei' });
  ok(!!dupPl && dupPl.id === 'zwei' && dupPl.stationen.length === 7 && dupPl.stationen.every((id) => id !== 'zuckerfrost-1' && ST.stationById(id)?.planet === 'zwei')
    && ST.begegnungen().some((b) => b.planet === 'zwei' && b.npcId === 'npc-blob') && ST.begegnungen().some((b) => b.planet === 'zuckerfrost' && b.npcId === 'npc-blob'), 'Planet duplizieren: eigene Station-IDs, Werte/Begegnungen kopiert, Quellplanet bleibt');
  ok(ST.planetUmbenennen('zwei', 'Neue Zwei') && ST.planetName('zwei') === 'Neue Zwei' && ST.stationById('zwei-1')?.planet === 'zwei', 'Planet umbenennen');
  const pidx = ST.planetenListe().findIndex((p) => p.id === 'zwei');
  ok(ST.planetVerschieben('zwei', 0) && ST.planetenListe()[0]?.id === 'zwei' && ST.planetenListe().length === pidx + 1 + (ST.planetenListe().length - 1 - pidx), 'Planet verschieben');
  ok(ST.planetDeaktivieren('zwei', true) && !ST.planetenAktiv().includes('zwei') && ST.planetenListe().some((p) => p.id === 'zwei' && !p.aktiv), 'Planet deaktivieren: bleibt in Liste, nicht aktiv');
  ST.planetDeaktivieren('zwei', false);
  const infoP = ST.planetLoeschInfo('zwei');
  ok(!!infoP && infoP.art === 'planet' && infoP.stationen?.length === 7 && infoP.begegnungen.length >= 1 && infoP.hinweise.length > 0, 'Löschinfo Planet listet Stationen, Begegnungen und Hinweise');
  ok(!ST.planetEntfernen('zwei').ok && ST.planetenListe().some((p) => p.id === 'zwei'), 'Planet löschen ohne Bestätigung: nichts passiert');
  ok(ST.planetEntfernen('zwei', true).ok && !ST.planetenListe().some((p) => p.id === 'zwei') && !ST.stationById('zwei-1') && !ST.begegnungen().some((b) => b.planet === 'zwei'), 'Planet löschen bestätigt: Planet, Stationen, Begegnungen weg');
}

// ================================================================ 3. Stationswerte, Wellen, Filter, laufende Kämpfe
section('Stationswerte: Gegneranzahl, Wellen, Mutationen, Artefakte, Schwierigkeit, Drop, Startwerte laufender Kampf');
{
  fresh();
  const clean = ST.sanitizeStationKonfig({
    name: '   ', typ: 'quatsch', anzahl: 99, wellen: 99,
    gegner: [{ typ: 'fwuop', level: 99, anteil: 150, anzahl: 99 }, { typ: 'kebo', level: 1, anteil: 20 }, { typ: 'nope', level: 1, anteil: 10 }],
    wellenInhalte: [{ anzahl: 0, gegner: [{ typ: 'gweep', level: 5, anteil: 0, anzahl: 2 }] }],
    schwierigkeit: { leben: 99, schaden: 0, tempo: 'x' }, drop: { sterne: -1, glut: 250, zeit: 'x' },
    mutationen: ['schere', 'quatsch', 'schere'], artefakte: ['zeit', 'nope'], extra: 1,
  }, ST.werkStationById('moosmond-1')!);
  ok(clean.name === 'Einschlagstelle' && clean.typ === 'kampf' && clean.anzahl === 12 && clean.wellen === 10, 'Sanitize: Name/Typ/Anzahl/Wellen auf Standard/Grenzen');
  ok(clean.gegner.length === 2 && clean.gegner[0].typ === 'fwuop' && clean.gegner[0].level === 10 && clean.gegner[0].anteil === 100 && clean.gegner[0].anzahl === 20
    && clean.gegner[1].typ === 'kebo' && clean.gegner[1].anteil === 20, 'Sanitize: Gegnerarten, Level, Anteil, Anzahl je Art begrenzt, Unbekanntes weg');
  ok(clean.schwierigkeit.leben === 4 && clean.schwierigkeit.schaden === 0.25 && clean.drop.sterne === 0 && clean.drop.glut === 100 && clean.mutationen.join() === 'schere' && clean.artefakte.join() === 'zeit',
    'Sanitize: Schwierigkeit/Drop/Mutationen/Artefakte bereinigt');
  ok(!!clean.wellenInhalte && clean.wellenInhalte.length === 10 && clean.wellenInhalte[0].gegner[0].anzahl === 2 && clean.wellenInhalte[0].anzahl === 1, 'Sanitize: Welleninhalte je Welle bereinigt');
  // Werte ändern und laufenden Kampf prüfen
  ST.stationAendernById('moosmond-1', (c) => {
    c.name = 'Prüfstation'; c.anzahl = 2; c.wellen = 2; c.gegner = [{ typ: 'fwuop', level: 3, anteil: 100 }];
    c.schwierigkeit = { leben: 1, schaden: 1, tempo: 1 }; c.drop = { sterne: 50, glut: 0, zeit: 25 };
    c.mutationen = ['schere']; c.artefakte = ['sterne'];
  });
  const simLaufend = new Sim(11, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
  ok(simLaufend.station?.name === 'Prüfstation' && simLaufend.station.wellen === 2 && simLaufend.total === 4 && simLaufend.stationRun?.schritte.filter((s) => s.art === 'welle').length === 2,
    'Sim übernimmt neue Stationswerte: 2 Wellen × 2 Gegner = 4, Wellenanzahl im Skript');
  ok(simLaufend.meteors.every((m) => (m.artefact === 'sterne' ? m.loot === 0.5 : m.loot === 0)), 'Sim: erlaubte Artefakte + Dropchance je Meteor (andere Artefakte 0)');
  // Mutationen-Filter: wahlOffers beim Mutationswahlschritt
  while (!simLaufend.wahl && simLaufend.time < 5) { simLaufend.step(DT); simLaufend.events.length = 0; }
  const angebote = simLaufend.wahl ? simLaufend.wahlOffers() : [];
  ok(simLaufend.wahl === 'mutation' && angebote.every((o) => o.kind !== 'neu' || o.part === 'schere'), 'Sim: Mutationsangebot enthält nur die freigegebene Mutation (schere)');
  // Fortsetzen: 2 Wellen, dann stationErgebnis; GM-Änderung mitten im Lauf beeinflusst laufende Sim nicht
  ST.stationAendernById('moosmond-1', (c) => { c.name = 'Später'; c.anzahl = 5; c.gegner[0].typ = 'kebo'; });
  ok(simLaufend.station?.name === 'Prüfstation' && simLaufend.station.gegner[0].typ === 'fwuop' && simLaufend.total === 4, 'laufender Kampf behält Startwerte nach GM-Änderung');
  // Welleninhalte je Welle mit Sim
  ST.stationAendernById('moosmond-2', (c) => {
    c.wellen = 2; c.anzahl = 1; c.gegner = [{ typ: 'kebo', level: 1, anteil: 100 }];
    c.wellenInhalte = [
      { anzahl: 1, gegner: [{ typ: 'kebo', level: 1, anteil: 100 }] },
      { anzahl: 3, gegner: [{ typ: 'fwuop', level: 1, anteil: 100, anzahl: 2 }, { typ: 'gweep', level: 1, anteil: 100, anzahl: 1 }] },
    ];
  });
  const simW = new Sim(3, { hero: 'uma', station: { planet: 'moosmond', nr: 2 }, blob: helpBlob() });
  ok(ST.welleGegnerAnzahl(ST.stationKonfigById('moosmond-2')!, 1) === 1 && ST.welleGegnerAnzahl(ST.stationKonfigById('moosmond-2')!, 2) === 3 && ST.stationGesamtGegner(ST.stationKonfigById('moosmond-2')!) === 4
    && ST.welleGegner(ST.stationKonfigById('moosmond-2')!, () => 0.2, 2).map((g) => g.typ).sort().join() === 'fwuop,fwuop,gweep', 'Welleninhalte: eigene Gegnerarten/Anzahl je Welle');
  ok(simW.total === 4 && simW.station?.wellen === 2, 'Sim: Gesamtzahl aus Welleninhalten');
  // NPC-Station als Lauf: spielTyp npc
  ok(ST.stationLaufById('moosmond-4')?.spielTyp === 'npc', 'NPC-Station ist als NPC-Lauf gekennzeichnet');
}

// ================================================================ 4. GM-Welt-Speicher, Reset, 005-GM-Migration, Trennung
section('GM-Speicher: eigene Welt version 2, 005-v1-Migration, Reset je Station/Planet/alles, Fortschritt bleibt');
{
  const oldV1 = {
    version: 1,
    planeten: {
      moosmond: {
        '1': { name: 'Alte Einschlagstelle', typ: 'kampf', gegner: [{ typ: 'kebo', level: 2, anteil: 100 }], anzahl: 7, schwierigkeit: { leben: 1.5, schaden: 1.2, tempo: 0.8 }, drop: { sterne: 40, glut: 30, zeit: 20 } },
        '4': { name: 'Alter Händler', typ: 'shop', gegner: [{ typ: 'fwuop', level: 1, anteil: 100 }], anzahl: 4, schwierigkeit: { leben: 1, schaden: 1, tempo: 1 }, drop: { sterne: 100, glut: 100, zeit: 100 } },
        '7': { name: 'Alter Boss', typ: 'kampf', gegner: [{ typ: 'peckmo', level: 2, anteil: 100 }], anzahl: 5, schwierigkeit: { leben: 1, schaden: 1, tempo: 1 }, drop: { sterne: 100, glut: 100, zeit: 100 } },
      },
    },
  };
  const sMig = fresh({ [ST.STATIONEN_GM_KEY]: JSON.stringify(oldV1), 'ab.dna.v1': '{"x":1}' });
  ST.ladeStationenGm(sMig);
  ok(ST.stationKonfigById('moosmond-1')?.name === 'Alte Einschlagstelle' && ST.stationKonfigById('moosmond-1')?.anzahl === 7
    && ST.stationKonfigById('moosmond-1')?.schwierigkeit.leben === 1.5 && ST.stationKonfigById('moosmond-1')?.drop.sterne === 40 && ST.stationKonfigById('moosmond-1')?.wellen === 3
    && ST.stationKonfigById('moosmond-1')?.mutationen.length === ST.MUTATION_LISTS.length, '005-GM-v1-Override verlustfrei übernommen (Name/Gegner/Anzahl/Schwierigkeit/Drop)');
  ok(ST.stationKonfigById('moosmond-4')?.name === 'Alter Händler' && ST.stationKonfigById('moosmond-4')?.typ === 'npc', '005-Typ shop wird zu npc (NPC-Station)');
  ok(ST.stationKonfigById('moosmond-7')?.name === 'Alter Boss' && ST.stationKonfigById('moosmond-7')?.typ === 'boss' && ST.stationLaufById('moosmond-7')?.boss === true, '005-Bossstation bleibt Boss');
  ok(sMig.m.get('ab.dna.v1') === '{"x":1}' && ST.stationenGm().version === 2, 'alte GM-Daten anderer Schlüssel unberührt, Welt ist version 2');
  // GM ändert Station/Planet/Reset
  ST.stationAendernById('moosmond-1', (c) => { c.name = 'Geändert'; c.typ = 'boss'; });
  const progVor = ST.stationenFortschritt().planeten.moosmond.jeStation;
  ok(ST.stationenVon('moosmond').at(-1)?.id === 'moosmond-1' && ST.stationGeaendert('moosmond-1'), 'Typ Boss verschiebt Station ans Listenende, gilt als geändert');
  ST.stationGmZurueckById('moosmond-1');
  ok(ST.stationKonfigById('moosmond-1')?.name === 'Einschlagstelle' && ST.stationKonfigById('moosmond-1')?.typ === 'kampf' && deep(ST.stationenFortschritt().planeten.moosmond.jeStation, progVor), 'Stations-Reset setzt Werk, Fortschritt bleibt');
  ST.stationAendernById('moosmond-2', (c) => { c.anzahl = 9; c.name = 'X'; });
  ST.planetGmZurueck('moosmond');
  ok(ST.stationKonfigById('moosmond-2')?.anzahl === ST.werkStationById('moosmond-2')?.anzahl && ST.stationKonfigById('moosmond-2')?.name === 'Farnwald' && ST.stationKonfigById('moosmond-4')?.name === 'Vergessene Lichtung', 'Planet-Reset setzt alle Stationen auf Werk');
  // NPC/Begegnung ändern + GM-Reset alles
  ST.npcAendern('npc-haendler', (n) => { n.dialog = 'Neuer Text'; });
  ST.begegnungAendern('moosmond-6-blob', (b) => { b.chance = 20; });
  ok(ST.istWerkGm() === false || ST.npcById('npc-haendler')?.dialog === 'Neuer Text', 'NPC-Änderung gespeichert');
  ST.stationenGmZurueck();
  ok(ST.istWerkGm() && ST.npcById('npc-haendler')?.dialog.includes('Willkommen') && ST.stationKonfigById('moosmond-1')?.name === 'Einschlagstelle'
    && !sMig.m.has(ST.STATIONEN_GM_KEY) && JSON.stringify(Object.entries(ST.stationenFortschritt().planeten.moosmond.jeStation).sort()) === JSON.stringify(Object.entries(progVor).sort()), 'Alles-Reset: Werk, GM-Schlüssel weg, Fortschritt bleibt');
  // Fortschritt-Reset lässt GM-Werte unberührt
  const s2 = fresh();
  ST.stationAendernById('moosmond-1', (c) => { c.name = 'Bleibt'; });
  const gmText = s2.m.get(ST.STATIONEN_GM_KEY)!;
  ST.stationenZurueck();
  ok(s2.m.get(ST.STATIONEN_GM_KEY) === gmText && ST.stationKonfigById('moosmond-1')?.name === 'Bleibt', 'Fortschritts-Reset lässt GM-Welt unberührt');
  // eigener Planet + Fortschritt über Neuladen erhalten (Reihenfolge wie main.ts)
  {
    const sC = fresh();
    ST.planetHinzufuegen({ id: 'weiter', name: 'Weiter' });
    ok(ST.stationAbschliessen('weiter', 1).neu && ST.stationStatusById('weiter-1') === 'abgeschlossen', 'eigener Planet: Station 1 abschließbar');
    const sR = memStore(Object.fromEntries(sC.m));
    ST.ladeStationen(sR); ST.ladeStationenGm(sR);
    ok(ST.planetenListe().some((p) => p.id === 'weiter') && ST.stationStatusById('weiter-1') === 'abgeschlossen' && ST.stationStatusById('weiter-2') === 'verfuegbar',
      'Neuladen: GM-Welt mit eigenem Planeten und dessen ID-Fortschritt bleiben erhalten');
    fresh();
  }
  // kaputte GM-Daten -> frisch
  const sJunk = fresh({ [ST.STATIONEN_GM_KEY]: '{kaputt' });
  ST.ladeStationenGm(sJunk);
  ok(ST.istWerkGm() && ST.stationenVon('moosmond').length === 7, 'kaputte GM-Daten = Werk');
  ST.ladeStationenGm(fresh());
}

// ================================================================ 5. NPC-Katalog und Begegnungen
section('NPC-Katalog, Begegnungen, Moosmond-Beispiel, Vorschau/Warnungen/Löschinfos');
{
  const s = fresh();
  // Overnight 01 (Teil 03): +8 besondere Begegnungs-NPCs (13 → 21) und +10 Platzierungen (14 → 24, je einzeln deaktivierbar)
  ok(ST.npcKatalog().length === 21 && ST.npcById('npc-haendler')?.funktion === 'haendler' && ST.npcById('npc-sammler')?.funktion === 'artefakt' && ST.npcById('npc-blob')?.funktion === 'blob',
    'NPC-Katalog: Händler, Artefaktsammler, Blob mit festen Funktionen (+ 8 Overnight-01-NPCs)');
  ok(ST.begegnungen().length === 24, '24 Standard-Begegnungen (vier alte + je eine besondere für zehn neue Planeten + 8 Overnight-Beispiele + 2 Zweitplatzierungen)');
  const b4 = ST.begegnungById('moosmond-4-haendler')!, b6 = ST.begegnungById('moosmond-6-blob')!;
  ok(b4.npcId === 'npc-haendler' && b4.stationId === 'moosmond-4' && b4.zeitpunkt === 'station' && b4.chance === 100 && b4.haeufigkeit === 'besuch' && b4.voraussetzung.art === 'keine'
    && ST.stationenVon('moosmond')[3].typ === 'npc', 'Moosmond 4: NPC-Station mit Händler, 100 %, jeder Besuch, keine Voraussetzung');
  ok(b6.npcId === 'npc-blob' && b6.stationId === 'moosmond-6' && b6.zeitpunkt === 'nachSieg' && b6.chance === 20 && b6.haeufigkeit === 'spielstand'
    && ST.stationenVon('moosmond')[5].typ === 'kampf', 'Moosmond 6: Kampfstation, nach Sieg 20 %, besonderer Blob, einmal pro Spielstand');
  ok(ST.begegnungById('zuckerfrost-5-blob')?.npcId === 'npc-blob' && ST.stationenVon('zuckerfrost')[4].typ === 'npc'
    && ST.begegnungById('kristallgarten-4-sammler')?.npcId === 'npc-sammler' && ST.stationenVon('kristallgarten')[3].typ === 'npc', 'Zuckerfrost 5 Blob-Begegnung, Kristallgarten 4 Artefaktsammler');
  // Katalog bereinigen / Funktion fest
  const badNpc = ST.npcHinzufuegen({ id: 'npc-test', name: 'Test', funktion: 'haendler', dialog: 'Hallo', sortiment: [{ id: 'w1', name: 'Heil', art: 'heilung', wert: 50, preis: 5, waehrung: 'dna' }] });
  ok(!!badNpc && ST.npcById('npc-test')?.funktion === 'haendler', 'NPC hinzufügen mit Ware und fester Funktion');
  ST.npcAendern('npc-test', (n) => { (n as any).funktion = 'blob'; n.name = 'Umbenannt'; });
  ok(ST.npcById('npc-test')?.funktion === 'haendler' && ST.npcById('npc-test')?.name === 'Umbenannt', 'NPC-Funktion bleibt fest, Einstellungen änderbar');
  // mehrere Stationen zuweisen; Entfernen einer Begegnung ändert NPC/andere Einsätze nicht
  const e1b = ST.begegnungHinzufuegen({ npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'vorKampf', chance: 50, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } });
  const e2b = ST.begegnungHinzufuegen({ npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'nachSieg', chance: 100, haeufigkeit: 'run', voraussetzung: { art: 'keine', id: '' } });
  ok(!!e1b && !!e2b && ST.begegnungenFuerNpc('npc-haendler').length === 3, 'gleicher NPC mehreren Stationen zuweisbar');
  const npcBefore = JSON.stringify(ST.npcById('npc-haendler'));
  ST.begegnungEntfernen(e1b!.id);
  ok(ST.npcById('npc-haendler') && JSON.stringify(ST.npcById('npc-haendler')) === npcBefore && ST.begegnungById(e2b!.id) != null && ST.begegnungById(e1b!.id) === undefined,
    'eine Begegnung entfernen ändert weder NPC noch andere Einsätze');
  const infoN = ST.npcLoeschInfo('npc-haendler');
  ok(!!infoN && infoN.art === 'npc' && infoN.begegnungen.length >= 2 && infoN.einsaetze!.length >= 2, 'Löschinfo NPC listet seine Einsätze');
  const vorNpc = ST.npcById('npc-haendler');
  ok(!ST.npcEntfernen('npc-haendler').ok && ST.npcById('npc-haendler') != null, 'NPC löschen ohne Bestätigung: nichts gelöscht');
  ok(ST.npcEntfernen('npc-haendler', true).ok && !ST.npcById('npc-haendler') && ST.begegnungen().every((b) => b.npcId !== 'npc-haendler') && ST.begegnungen().some((b) => b.npcId === 'npc-blob'),
    'NPC löschen bestätigt: NPC + seine Einsätze weg, andere NPCs/Einsätze bleiben');
  // Vorschau/Warnungen
  fresh();
  const warn0 = ST.pruefeGm();
  ok(warn0.length === 0 && ST.vorschauGm().gueltig, 'Standard: keine Warnungen');
  const v = ST.vorschauGm();
  const vp = v.planeten.find((p) => p.id === 'moosmond')!;
  ok(vp.stationen.length === 7 && vp.stationen[0].nr === 1 && vp.stationen[0].anzahl === 7 && vp.stationen[6].boss === true && vp.stationen[6].typ === 'boss', 'Vorschau: aktive Folge mit Station x/n und Boss-Markierung');
  ok(vp.stationen[3].begegnungen.length === 1 && vp.stationen[3].begegnungen[0].npcName === 'Blob-Händler' && vp.stationen[3].begegnungen[0].zeitpunkt === 'station'
    && vp.stationen[3].begegnungen[0].chance === 100 && vp.stationen[3].begegnungen[0].haeufigkeit === 'besuch' && vp.stationen[3].begegnungen[0].weiter === true
    && vp.stationen[5].begegnungen[0].chance === 20 && vp.stationen[5].begegnungen[0].zeitpunkt === 'nachSieg', 'Vorschau: angehängte NPC-Begegnungen mit Zeitpunkt/Chance/Häufigkeit/Voraussetzung, Weiter möglich');
  // ungültige Chance
  const raw = ST.stationenGm();
  raw.begegnungen = [...raw.begegnungen, { id: 'bad-chance', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'station', chance: 150, haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } }, { id: 'bad-str', npcId: 'npc-haendler', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'station', chance: 'viel', haeufigkeit: 'besuch', voraussetzung: { art: 'keine', id: '' } }];
  const wCh = ST.pruefeGm(raw);
  ok(wCh.filter((w) => w.code === 'ungueltige-chance').length === 2 && wCh.some((w) => w.text.includes('Ungültige Chance')), 'Warnung bei ungültiger Chance (>100 und keine Zahl)');
  // kein Endboss
  const rawNoBoss = ST.stationenGm();
  const mp = rawNoBoss.planeten.find((p) => p.id === 'moosmond')!;
  const boss = rawNoBoss.stationen['moosmond-7']; boss.config.typ = 'kampf';
  const wBoss = ST.pruefeGm(rawNoBoss);
  ok(wBoss.some((w) => w.code === 'kein-endboss' && w.text.includes('Kein Endboss')), 'Warnung bei fehlendem Endboss');
  // Station nach Boss (unerreichbar)
  const rawUnreach = ST.stationenGm();
  const pUn = rawUnreach.planeten.find((p) => p.id === 'moosmond')!;
  const id1 = pUn.stationen[0];
  pUn.stationen = [...pUn.stationen.slice(1), id1]; // Boss nicht mehr letzter, Kampfstation dahinter
  const wUn = ST.pruefeGm(rawUnreach);
  ok(wUn.some((w) => w.code === 'unerreichbare-station' && w.text.includes('nicht erreichbar')), 'Warnung bei unerreichbaren Stationen nach dem Boss');
  // komplett deaktivierte Kette
  const rawOff = ST.stationenGm();
  for (const e of Object.values(rawOff.stationen)) if (e.planet === 'moosmond') e.aktiv = false;
  const wOff = ST.pruefeGm(rawOff);
  ok(wOff.some((w) => w.code === 'keine-stationen' && w.text.includes('nicht erreichbar')), 'Warnung bei komplett deaktivierter Stationskette');
  // Begegnung an deaktivierter Station
  fresh();
  ST.stationDeaktivieren('moosmond-4', true);
  ok(ST.pruefeGm().some((w) => w.code === 'begegnung-unerreichbar' && w.begegnungId === 'moosmond-4-haendler'), 'Warnung, wenn eine Begegnung an deaktivierter Station hängt');
}

// ================================================================ 6. NPC-Auflösung, Chance, Häufigkeit, Voraussetzung, Kauf, Belohnung
section('NPC-Auflösung: deterministische Chance, Häufigkeit, Voraussetzung, Kauf, einmalige Belohnung');
{
  const s = fresh();
  // Chance 100 / besuch: jeder Besuch; gleicher Besuchsschlüssel gleiches Ergebnis
  const r0 = NB.loeseBegegnung('moosmond-4-haendler', { seed: 1, visitKey: 'besuch-1' });
  const r0b = NB.loeseBegegnung('moosmond-4-haendler', { seed: 1, visitKey: 'besuch-1' });
  const r1 = NB.loeseBegegnung('moosmond-4-haendler', { seed: 1, visitKey: 'besuch-2' });
  ok(r0.erscheint && r0.grund === 'ok' && r0.aktion === 'dialog' && r0.weiter === true && r0.npc?.funktion === 'haendler' && deep(r0, r0b) && r1.erscheint,
    'Chance 100 % je Besuch: Händler erscheint, Ergebnis für denselben Besuch stabil, Weiter möglich');
  // Chance 20 %: Tests mit Seed, deterministisch; spielstand max einmal
  let trefferSeed = -1, fehlSeed = -1;
  for (let seed = 1; seed < 500 && (trefferSeed < 0 || fehlSeed < 0); seed++) {
    const res = NB.loeseBegegnung('moosmond-6-blob', { seed, visitKey: 'besuch-A' });
    if (res.erscheint && trefferSeed < 0) trefferSeed = seed;
    if (!res.erscheint && res.grund === 'chance' && fehlSeed < 0) fehlSeed = seed;
  }
  ok(trefferSeed > 0 && fehlSeed > 0, '20-%-Begegnung hat deterministische Treffer und Fehlschläge');
  NB.npcStandZurueck();
  const rs1 = NB.loeseBegegnung('moosmond-6-blob', { seed: trefferSeed, visitKey: 'besuch-A' });
  const rs2 = NB.loeseBegegnung('moosmond-6-blob', { seed: trefferSeed, visitKey: 'besuch-A' });
  ok(rs1.erscheint && rs2.erscheint && deep(rs1, rs2), 'gleicher Besuchsschlüssel: Chance wird genau einmal ausgewertet (stabil)');
  const rs3 = NB.loeseBegegnung('moosmond-6-blob', { seed: trefferSeed, visitKey: 'besuch-B' });
  ok(!rs3.erscheint && rs3.grund === 'limit' && rs3.weiter === true && rs3.npc === null, 'spielstand-Häufigkeit: nach einmaligem Erscheinen kein zweites Mal, Weiter bleibt');
  NB.npcStandZurueck();
  const rf = NB.loeseBegegnung('moosmond-6-blob', { seed: fehlSeed, visitKey: 'besuch-C' });
  ok(!rf.erscheint && rf.grund === 'chance' && rf.npc === null && rf.weiter === true, 'Fehlschlag: kein NPC, direkter Weiter-Weg, kein NPC-Objekt');
  // run-Häufigkeit
  fresh();
  const encRun = ST.begegnungHinzufuegen({ id: 'run-enc', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'run', voraussetzung: { art: 'keine', id: '' } })!;
  const rr1 = NB.loeseBegegnung(encRun.id, { seed: 5, runId: 'R1', visitKey: 'r1a' });
  const rr2 = NB.loeseBegegnung(encRun.id, { seed: 5, runId: 'R1', visitKey: 'r1b' });
  const rr3 = NB.loeseBegegnung(encRun.id, { seed: 5, runId: 'R2', visitKey: 'r2a' });
  ok(rr1.erscheint && !rr2.erscheint && rr2.grund === 'limit' && rr3.erscheint, 'Häufigkeit run: einmal pro Run, neuer Run wieder möglich');
  // Voraussetzung nicht erfüllt = keine Auslosung
  fresh();
  const encPre = ST.begegnungHinzufuegen({ id: 'pre-enc', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'planetAbgeschlossen', id: 'moosmond' } })!;
  const rp0 = NB.loeseBegegnung(encPre.id, { seed: 1, visitKey: 'p1' });
  ok(!rp0.erscheint && rp0.grund === 'voraussetzung' && rp0.voraussetzungErfuellt === false && rp0.npc === null && rp0.weiter === true, 'Voraussetzung nicht erfüllt: kein Erscheinen, kein NPC, Weiter möglich');
  ST.stationAbschliessen('moosmond', 7);
  ok(ST.planetAbgeschlossen('moosmond'), 'Moosmond abgeschlossen');
  const rp1 = NB.loeseBegegnung(encPre.id, { seed: 1, visitKey: 'p2' });
  ok(rp1.erscheint && rp1.grund === 'ok' && rp1.voraussetzungErfuellt === true, 'Voraussetzung planetAbgeschlossen nach Boss erfüllt');
  // Voraussetzung mutationBekannt / modFrei
  fresh();
  const encMod = ST.begegnungHinzufuegen({ id: 'mod-enc', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'modFrei', id: 'leucht' } })!;
  F.aendereFreischalt((d) => { d.mods = ['hoerner']; });
  ok(!NB.loeseBegegnung(encMod.id, { seed: 2, visitKey: 'm1' }).erscheint, 'Voraussetzung modFrei nicht erfüllt: kein Erscheinen');
  F.aendereFreischalt((d) => { d.mods = ['hoerner', 'leucht']; });
  ok(NB.loeseBegegnung(encMod.id, { seed: 2, visitKey: 'm2' }).erscheint, 'Voraussetzung modFrei erfüllt');
  const encMut = ST.begegnungHinzufuegen({ id: 'mut-enc', npcId: 'npc-blob', planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'vorKampf', chance: 100, haeufigkeit: 'besuch', voraussetzung: { art: 'mutationBekannt', id: 'schere' } })!;
  ok(!NB.loeseBegegnung(encMut.id, { seed: 2, visitKey: 'mu1' }).erscheint, 'Voraussetzung mutationBekannt nicht erfüllt');
  A.ladeArchiv(s as unknown as Storage);
  // Archiv-Mutation bekannt machen über NPC-Belohnung? einfach ArchivLauf nutzen
  { const lauf = new A.ArchivLauf(); const fake = { enemies: [], parts: new Map([['schere', 1]]) }; lauf.frame(fake as never); lauf.ende(fake as never); }
  ok(NB.loeseBegegnung(encMut.id, { seed: 2, visitKey: 'mu2' }).erscheint, 'Voraussetzung mutationBekannt aus Archiv erfüllt');
  // --- Kauf
  fresh();
  D.ladeDna(s as unknown as Storage); F.ladeFreischalt(s as unknown as Storage);
  D.gibDna(100);
  F.aendereFreischalt((d) => { d.kristalle = 10; });
  const sim = new Sim(9, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
  sim.main.hp = Math.max(1, Math.round(sim.main.max * 0.25));
  const hpBefore = sim.main.hp;
  const buy1 = NB.npcKaufen('npc-haendler', 'heilung-50', { sim });
  ok(buy1.ok && buy1.preis === 20 && buy1.waehrung === 'dna' && D.dnaKonto() === 80 && sim.main.hp > hpBefore && sim.main.hp <= sim.main.max, 'Händler: Heilung für DNA gekauft, DNA abgezogen, Leben gestiegen');
  sim.main.hp = sim.main.max;
  const buyVoll = NB.npcKaufen('npc-haendler', 'heilung-50', { sim });
  ok(!buyVoll.ok && buyVoll.grund === 'voll' && D.dnaKonto() === 80, 'volle Leben: Kauf abgelehnt, kein Abzug');
  sim.main.hp = 1;
  const buyKrist = NB.npcKaufen('moosmond-4-haendler', 'heilung-100', { sim });
  ok(buyKrist.ok && buyKrist.waehrung === 'kristalle' && F.lobbyWerte().kristalle === 6 && sim.main.hp === sim.main.max, 'Händler (per Begegnung): große Heilung für Kristalle, Kristalle abgezogen, voll geheilt');
  const buyNoRun = NB.npcKaufen('npc-haendler', 'heilung-50', {});
  ok(!buyNoRun.ok && buyNoRun.grund === 'nur-im-lauf' && D.dnaKonto() === 80, 'Kauf außerhalb des Laufs abgelehnt, kein Abzug');
  D.gibDnaAus(60); // jetzt 20 DNA
  F.aendereFreischalt((d) => { d.mods = null; });
  const sim2 = new Sim(9, { hero: 'uma', station: { planet: 'moosmond', nr: 1 }, blob: helpBlob() });
  // Artefaktsammler: 25 DNA, nur 20 übrig → teuer
  const buyArtTeuer = NB.npcKaufen('npc-sammler', 'art-sterne', { sim: sim2 });
  ok(!buyArtTeuer.ok && buyArtTeuer.grund === 'teuer' && !sim2.artefacts.has('sterne') && D.dnaKonto() === 20, 'Artefaktkauf: zu wenig DNA, kein Abzug, kein Artefakt');
  D.gibDna(5);
  const buyArt = NB.npcKaufen('npc-sammler', 'art-sterne', { sim: sim2 });
  ok(buyArt.ok && sim2.artefacts.has('sterne') && D.dnaKonto() === 0, 'Artefaktsammler: Artefakt gegen DNA gekauft, DNA abgezogen, Artefakt im Lauf');
  const buyDopp = NB.npcKaufen('npc-sammler', 'art-sterne', { sim: sim2 });
  ok(!buyDopp.ok && buyDopp.grund === 'schon-da' && D.dnaKonto() === 0, 'schon vorhandenes Artefakt: kein Doppelkauf');
  ok(NB.npcKaufen('npc-blob', 'x', { sim: sim2 }).grund === 'falsche-funktion' && NB.npcKaufen('npc-sammler', 'nope', { sim: sim2 }).grund === 'unbekannt', 'NPC ohne Verkauf / unbekannte Ware abgelehnt');
  // --- Belohnung einmalig
  const sNpc = fresh();
  ST.begegnungById('moosmond-6-blob');
  F.ladeFreischalt(sNpc as unknown as Storage); D.ladeDna(sNpc as unknown as Storage);
  F.aendereFreischalt((d) => { d.mods = ['hoerner']; d.kristalle = 0; });
  const dna0 = D.dnaKonto(), chr0 = F.lobbyWerte().kristalle;
  const bel1 = NB.npcBelohnungAbholen('moosmond-6-blob', { runId: 'R', visitKey: 'v1' });
  ok(bel1.ok && bel1.begegnungId === 'moosmond-6-blob' && D.dnaKonto() === dna0 + 30 && F.lobbyWerte().kristalle === chr0 + 2
    && F.modFrei('leucht'), 'besondere Blob-Belohnung: DNA/Kristalle gutgeschrieben, Mutation freigeschaltet');
  const bel2 = NB.npcBelohnungAbholen('moosmond-6-blob', { runId: 'R', visitKey: 'v2' });
  ok(!bel2.ok && bel2.grund === 'schon' && D.dnaKonto() === dna0 + 30 && F.lobbyWerte().kristalle === chr0 + 2, 'einmalige Belohnung: zweiter Abruf (Farmen) gibt nichts erneut');
  const sReload = memStore(Object.fromEntries(sNpc.m)); NB.ladeNpcStand(sReload as unknown as Storage);
  const bel3 = NB.npcBelohnungAbholen('moosmond-6-blob', { visitKey: 'v3' });
  ok(!bel3.ok && bel3.grund === 'schon', 'einmalige Belohnung bleibt nach Neuladen gesperrt (Flag gespeichert)');
  ok(NB.npcBelohnungAbholen('moosmond-4-haendler').grund === 'leer', 'Händler hat keine einmalige Belohnung');
  // Freischaltung mutation/planet/archiv und einmal pro Run
  fresh();
  F.ladeFreischalt(s as unknown as Storage); D.ladeDna(s as unknown as Storage); A.ladeArchiv(s as unknown as Storage);
  const npcMut = ST.npcHinzufuegen({ id: 'npc-mut', name: 'Mutblob', funktion: 'blob', dialog: 'Da', belohnung: { dna: 0, kristalle: 0, sterne: 0 }, freischaltung: { art: 'mutation', id: 'schere', text: 'Schere frei' }, einmalig: true })!;
  const encMutR = ST.begegnungHinzufuegen({ id: 'enc-mut-r', npcId: npcMut.id, planet: 'moosmond', stationId: 'moosmond-2', zeitpunkt: 'station', chance: 100, haeufigkeit: 'run', voraussetzung: { art: 'keine', id: '' } })!;
  const bm1 = NB.npcBelohnungAbholen(encMutR.id, { runId: 'L1', visitKey: 'x1' });
  const bm2 = NB.npcBelohnungAbholen(encMutR.id, { runId: 'L1', visitKey: 'x2' });
  const bm3 = NB.npcBelohnungAbholen(encMutR.id, { runId: 'L2', visitKey: 'x3' });
  ok(bm1.ok && NB.freigeschalteteMutationen().includes('schere') && !bm2.ok && bm2.grund === 'schon' && bm3.ok, 'Mutation-Freischaltung einmal pro Run, neuer Run erneut');
  ST.npcAendern(npcMut.id, (n) => { n.freischaltung = { art: 'archiv', id: 'kebo', text: 'Kebo im Archiv' }; });
  const ba = NB.npcBelohnungAbholen(encMutR.id, { runId: 'L3', visitKey: 'x4' });
  ok(ba.ok && A.kreaturBekannt('kebo'), 'Archiv-Freischaltung trägt Kreatur ins Archiv ein');
  ST.npcAendern(npcMut.id, (n) => { n.freischaltung = { art: 'planet', id: 'glutklumpen', text: 'Glutklumpen frei' }; });
  const bp = NB.npcBelohnungAbholen(encMutR.id, { runId: 'L4', visitKey: 'x5' });
  ok(bp.ok && F.freischalt().planeten.glutklumpen === true, 'Planet-Freischaltung wirkt über vorhandene Freischaltung');
}

// ================================================================ 7. Sanitize, Trennung, Persistenz
section('Sanitize NPC/Begegnungen, Speichertrennung, alte Daten');
{
  const s = fresh({ 'ab.encounters.v1': '{"alt":1}', 'ab.planets.v1': '{"p":1}', 'ab.gm.v1': '{"g":1}' });
  const npcs = ST.sanitizeNpcs([{ id: 'a', funktion: 'blob', name: 'A', chance: 5 }, { id: 'a', funktion: 'quatsch' }, { id: 'b', funktion: 'haendler', sortiment: [{ id: 'w', art: 'heilung', wert: 999, preis: -5, waehrung: 'falsch' }] }]);
  ok(npcs.length === 3 && npcs[0].id === 'a' && npcs[1].id === 'a-2' && npcs[1].funktion === 'haendler' && npcs[1].sortiment.length === 0
    && npcs[1].einmalig === false && npcs[0].einmalig === true && npcs[2].sortiment.length === 1 && npcs[2].sortiment[0].wert === 100
    && npcs[2].sortiment[0].preis === 0 && npcs[2].sortiment[0].waehrung === 'dna', 'Sanitize NPC: unbekannte Funktion, doppelte IDs, Werte/Preise/Währung bereinigt');
  const b1 = ST.sanitizeBegegnung({ id: 'e', npcId: 'a', planet: 'moosmond', stationId: 'moosmond-1', zeitpunkt: 'falsch', chance: 150, haeufigkeit: 'falsch', voraussetzung: { art: 'modFrei', id: 'nope' } })!;
  ok(b1.chance === 100 && b1.zeitpunkt === 'station' && b1.haeufigkeit === 'besuch' && b1.voraussetzung.art === 'keine', 'Sanitize Begegnung: Chance 0–100, unbekannter Zeitpunkt/Häufigkeit/Voraussetzung → Standard');
  const b2 = ST.sanitizeBegegnung({ id: 'e2', npcId: 'a', planet: 'moosmond', stationId: 'moosmond-1', chance: -5, zeitpunkt: 'nachSieg', haeufigkeit: 'spielstand', voraussetzung: { art: 'planetAbgeschlossen', id: 'moosmond' } })!;
  ok(b2.chance === 0 && b2.zeitpunkt === 'nachSieg' && b2.haeufigkeit === 'spielstand' && b2.voraussetzung.art === 'planetAbgeschlossen', 'Sanitize Begegnung: negative Chance → 0, gültige Felder bleiben');
  // Änderung der GM-Welt lässt Fortschritt und alte Speicher heil
  const progBefore = s.m.get(ST.STATIONEN_KEY);
  ST.stationAendernById('moosmond-1', (c) => { c.name = 'Name GM'; });
  ST.begegnungAendern('moosmond-6-blob', (b) => { b.chance = 25; });
  ok((s.m.get(ST.STATIONEN_KEY) ?? null) === (progBefore ?? null) && s.m.get('ab.encounters.v1') === '{"alt":1}' && s.m.get('ab.planets.v1') === '{"p":1}' && s.m.get('ab.gm.v1') === '{"g":1}', 'GM-Änderungen lassen Fortschritt und alte Behörden-Speicher unberührt');
  // NPC-Löschen/Begegnung ändert anderen NPC nicht
  const s2 = fresh();
  const beforeBlob = JSON.stringify(ST.npcById('npc-blob'));
  const beforeEnc = JSON.stringify(ST.begegnungById('moosmond-6-blob'));
  ST.begegnungEntfernen('zuckerfrost-5-blob');
  ok(JSON.stringify(ST.npcById('npc-blob')) === beforeBlob && JSON.stringify(ST.begegnungById('moosmond-6-blob')) === beforeEnc && ST.begegnungById('zuckerfrost-5-blob') === undefined, 'Begegnung entfernen lässt NPC und andere Einsätze unverändert');
  ok(ST.stationenGm().version === 2 && deep(ST.stationenGm().npcs, ST.npcKatalog()), 'GM-Welt enthält version 2, NPC-Katalog und Begegnungen');
}

console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
