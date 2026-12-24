/** Runde 3, Phase 2/3: DNA-Fragmente als bleibende Ressource (src/game/dna.ts) – ohne Browser geprüft.
 * 1. Tabelle und Quellen: Gegner 1, Elite 10, Zwischenboss 25, Endboss 50, Stufe 10, erster Planetensieg 100; Helfer (Mini-Kebos des
 *    Brutrufers, Teilen/Ruft Hilfe, Boss-Brut) 0.
 * 2. Echte Läufe: Ablauf Planet 1 (alle drei Helden) und Moosmond/Zuckerfrost mit Wächtern und Endboss – jede Kill-DNA aus der Tabelle,
 *    Aufschlüsselung = Summe, Stufen, HUD-Zahl oben.
 * 3. Konto im (simulierten) Speicher: bleibt über Tod/Neustart/Neuladen, jeder Lauf genau einmal (doppelte Ereignisse, Neustart, Neuladen
 *    mitten im Lauf, zwei Tabs), erster Planetensieg nur einmal je Planet, Abbruch verbucht das Gesammelte, GM-Testlauf nichts.
 * 4. Ergebnisblatt (tools/minidom.mts, echte HUD): verdient (aufgeschlüsselt), vorher, neu – bei Sieg und Niederlage.
 * Aufruf: node tools/dna-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (c: unknown, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });

const D = await import('../src/game/dna.ts');
const { Sim } = await import('../src/game/sim.ts');
const { HERO_IDS, ABLAUF } = await import('../src/game/helden.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const { Hud, hudHtml } = await import('../src/ui/hud.ts');
type Sim = InstanceType<typeof Sim>;
type Ev = Sim['events'][number];
type KillEv = Extract<Ev, { e: 'kill' }>;
type Abr = import('../src/game/dna.ts').DnaAbrechnung;
type Posten = import('../src/game/dna.ts').DnaPosten;
const DT = 1 / 60;
const B = D.DNA_BELOHNUNG;

// ================================================================ 1. Tabelle und Quellen
console.log('\n— Tabelle und Quellen');
ok(B.gegner === 1 && B.elite === 10 && B.zwischenboss === 25 && B.endboss === 50 && B.stufe === 10 && B.planetensieg === 100 && D.DNA_HELFER === 0,
  `Tabelle: Gegner ${B.gegner}, Elite ${B.elite}, Zwischenboss ${B.zwischenboss}, Endboss ${B.endboss}, Stufe ${B.stufe}, erster Planetensieg ${B.planetensieg}, Helfer ${D.DNA_HELFER}`);
{
  const faelle: [string, import('../src/game/dna.ts').DnaGegner, string | null, number][] = [
    ['normaler Gegner', {}, 'gegner', 1],
    ['Variante Elite', { variant: 'elite' }, 'elite', 10],
    ['Elite des Ablaufs', { variant: 'elite', unique: { elite: true } }, 'elite', 10],
    ['Anführer einer Begegnung', { unique: { lead: true } }, 'elite', 10],
    ['Set-Mutant', { unique: { set: { id: 'x' } } }, 'elite', 10],
    ['Wächter (Zwischenboss)', { unique: {} }, 'zwischenboss', 25],
    ['Endboss', { boss: true }, 'endboss', 50],
    ['Mini-Kebo des Brutrufers', { mini: true, herr: 7 }, null, 0],
    ['Mini aus Teilen/Ruft Hilfe', { mini: true }, null, 0],
    ['Brut des Endbosses', { brood: true }, null, 0],
  ];
  for (const [name, e, q, n] of faelle) { const r = D.dnaFuerGegner(e); ok(r.quelle === q && r.dna === n, `${name}: ${r.quelle ?? 'Helfer'} → ${r.dna} DNA`); }
}

// ================================================================ 2. echte Läufe
console.log('\n— Echte Läufe');
/** spielt einen Ablauf-Lauf wie ein Spieler (wie endbild-check) und sammelt alle Ereignisse */
function spiele(sim: Sim): Ev[] {
  const evs: Ev[] = [];
  let t = 0, k = 0;
  while (!sim.over && t < 900) {
    if (sim.ablauf) {
      const art = naechsteWahl(sim);
      if (art === 'level') { sim.choose(sim.offers()[k++ % 3]); continue; }
      if (art) { const o = sim.wahlOffers(); sim.choose(o[0]); sim.startEncore(o[0].kind === 'neu' || o[0].kind === 'stufe' ? o[0].part : 'tackle'); continue; }
    } else if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    if (!sim.ablauf) { const b = sim.main; if (b.hp / b.max < 0.5) sim.heal(); }
    if (!sim.encore && sim.specialReady) sim.useSpecial();
    sim.step(DT); t += DT;
    evs.push(...sim.events.splice(0));
  }
  return evs;
}
const kills = (evs: Ev[]) => evs.filter((e): e is KillEv => e.e === 'kill');
const sumP = (p: Posten) => D.dnaSumme(p);
/** jede Kill-DNA passt zu ihrer Art; Summen stimmen */
function pruefeLauf(name: string, sim: Sim, evs: Ev[]) {
  const ks = kills(evs);
  const falsch = ks.filter((e) => e.dna !== (e.boss ? B.endboss : e.brood ? 0 : e.elite || e.lead || e.set ? B.elite : e.unique ? B.zwischenboss : e.xp === 0 ? 0 : e.dna));
  const normal = ks.filter((e) => !e.boss && !e.brood && !e.unique && e.xp > 0);
  ok(!falsch.length && normal.every((e) => e.dna === B.gegner || e.dna === B.elite),
    `${name}: ${ks.length} Kills, jede DNA aus der Tabelle${falsch.length ? ` – falsch: ${JSON.stringify(falsch.slice(0, 2))}` : ''}`);
  const summe = ks.reduce((n, e) => n + e.dna, 0);
  ok(summe === sim.dnaGained && sim.dna === sim.dnaGained && sumP(sim.dnaQuellen) === summe, `${name}: Kill-DNA ${summe} = sim.dnaGained = Summe der Quellen ${JSON.stringify(sim.dnaQuellen)}`);
  const helfer = ks.filter((e) => e.xp === 0 && !e.boss);
  ok(helfer.every((e) => e.dna === 0), `${name}: ${helfer.length} Helfer (Mini-Kebos/Teilen) ohne DNA`);
  const p = D.dnaPosten(sim), st = D.stufenGeschafft(sim);
  ok((p.stufe?.n ?? 0) === st && (p.stufe?.dna ?? 0) === st * B.stufe && D.dnaImLauf(sim) === summe + st * B.stufe && !p.planetensieg,
    `${name}: ${st} Stufen geschafft → +${st * B.stufe}; im Lauf ${D.dnaImLauf(sim)} DNA (Planetensieg erst beim Verbuchen)`);
  return ks;
}
const laeufe: Record<string, Sim> = {};
for (const hero of HERO_IDS) {
  const sim = new Sim(4, { hero, ablauf: true });
  const evs = spiele(sim);
  const ks = pruefeLauf(`Ablauf ${hero.toUpperCase()}`, sim, evs);
  if (sim.over === 'win') {
    // Ortswächter zählen zusätzlich zum Ablauf als Zwischenboss, jeder mit eigenem DNA-Posten.
    const waechter = ks.filter(e => e.unique && !e.lead && !e.elite && !e.set);
    ok(waechter.length === sim.poiKills && waechter.every(e => e.dna === B.zwischenboss)
      && (sim.dnaQuellen.zwischenboss?.n ?? 0) === sim.poiKills
      && (sim.dnaQuellen.zwischenboss?.dna ?? 0) === sim.poiKills * B.zwischenboss
      && sim.dnaQuellen.elite?.n === 1 && sim.dnaQuellen.elite.dna === B.elite && (sim.dnaQuellen.gegner?.n ?? 0) + 1 + sim.poiKills === sim.kills && !sim.dnaQuellen.endboss
      && D.stufenGeschafft(sim) === ABLAUF.stufen.length,
    `Ablauf ${hero.toUpperCase()} gewonnen: ${sim.dnaQuellen.gegner?.n} Gegner + 1 Elite (Gribber) + ${sim.poiKills} Ortswächter = ${sim.kills} Kills, ${ABLAUF.stufen.length} Stufen`);
    laeufe[hero] = sim;
  } else ok(sim.over === 'lose', `Ablauf ${hero.toUpperCase()}: Niederlage nach ${sim.time.toFixed(0)} s (zählt trotzdem)`);
  if (hero === 'uma') ok(ks.some((e) => e.xp === 0 && !e.boss), 'Ablauf: der Brutrufer hat Mini-Kebos gerufen (und sie gaben 0 DNA)');
}
{
  const sim = new Sim(3, { blob: helpBlob() });
  const evs = spiele(sim);
  pruefeLauf('Moosmond mit Wächtern und Endboss', sim, evs);
  const ks = kills(evs), waechter = ks.filter((e) => e.unique && !e.lead && !e.elite && !e.set).length;
  ok(sim.over === 'win' && sim.dnaQuellen.endboss?.n === 1 && sim.dnaQuellen.endboss.dna === 50 && (sim.dnaQuellen.zwischenboss?.n ?? 0) === waechter && waechter > 0
    && D.stufenGeschafft(sim) === sim.stufen.gesamt,
    `Moosmond: Endboss 1× 50, ${waechter} Wächter je 25, alle ${sim.stufen.gesamt} Stufen; Brut ${ks.filter((e) => e.brood).length}× ohne DNA`);
  laeufe.moos = sim;
}
{
  const sim = new Sim(5, { planet: 'zuckerfrost', map: 'zuckerfrost', blob: helpBlob() });
  pruefeLauf('Zuckerfrost', sim, spiele(sim));
  laeufe.zucker = sim;
}

// HUD oben zeigt die DNA des Laufs (echte HUD-Leiste)
{
  const host = new FakeEl('div'); dom.body.appendChild(host);
  const art = { hero: 'h.png', heroWith: () => 'h2.png', speciesWith: () => 's.png', part: new Proxy({}, { get: () => 'p.png' }), species: new Proxy({}, { get: () => 's.png' }) };
  host.innerHTML = hudHtml(art as never);
  const root = host.querySelector('#hud')!;
  const refs: Record<string, FakeEl> = {};
  for (const e of root.querySelectorAll('[data-r]')) refs[e.dataset.r!] = e;
  const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
  const fx = new Proxy({}, { get: () => () => {} });
  Object.assign(hud as unknown as Record<string, unknown>, {
    root, fx, audio: { play() {} }, art, h: new Proxy({}, { get: () => () => true }), overlay: null, unmount: null, sim: null, refs, cache: new Map(), labels: new Map(),
    labelPool: [], tags: [], damageRows: new Map(), buildKey: '', lastHp: 1, spReady: null, zielT: 0,
    herald: { clear() {}, say() {}, box: () => null, step() {} }, nums: { clear() {}, add() {}, step() {} }, toasts: refs.toasts,
  });
  (hud as unknown as { wireFight(): void }).wireFight();
  const s = laeufe.moos;
  hud.bind(s); hud.update(s, DT);
  ok(refs.dna?.textContent === String(D.dnaImLauf(s)) && D.dnaImLauf(s) > s.dna, `HUD oben: ${refs.dna?.textContent} DNA im Lauf (Kills ${s.dna} + Stufen)`);
}

// ================================================================ 3. Konto im Speicher
console.log('\n— Konto im Speicher');
const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } };
const FREI = '{"version":1,"planeten":{},"level":3,"punkte":10,"kristalle":42,"mods":null,"bestiarium":{}}';
mem.set('ab.freischalt.v1', FREI);
D.ladeDna(store);
ok(D.dnaKonto() === 0 && !D.dnaNachgeholt() && !mem.has(D.DNA_KEY), 'frisches Spiel: Konto 0, nichts nachzuholen, nichts geschrieben');
/** eine nachgebaute Sim (nur was die Rechnung liest) */
const fake = (o: { gegner?: number; elite?: number; stufe?: number; gesamt?: number; over?: 'win' | 'lose' | null }) => ({
  dnaQuellen: { ...(o.gegner ? { gegner: { n: o.gegner, dna: o.gegner * B.gegner } } : {}), ...(o.elite ? { elite: { n: o.elite, dna: o.elite * B.elite } } : {}) } as Posten,
  over: o.over ?? null, stufe: o.stufe ?? 1, stufen: { gesamt: o.gesamt ?? 2 },
});
{
  const s = laeufe.uma ?? laeufe.pip!;
  const L = new D.DnaLauf(ABLAUF.planet);
  const imLauf = D.dnaImLauf(s);
  L.frame(s);
  ok(D.dnaStand().offen?.id === L.id && sumP(D.dnaStand().offen!.posten) === imLauf, `im Lauf: Zwischenstand ${imLauf} unter der Lauf-ID gemerkt`);
  const a = L.ende(s)!;
  ok(a.ende === 'sieg' && a.vorher === 0 && a.ersterSieg && a.posten.planetensieg?.dna === 100 && a.verdient === imLauf + 100 && a.neu === a.verdient && D.dnaKonto() === a.neu && !D.dnaStand().offen,
    `Sieg Planet 1: vorher 0, verdient ${a.verdient} (${imLauf} + erster Sieg 100), neu ${a.neu}; Zwischenstand weg`);
  // mehrfache Sieg-Ereignisse, Neustart, „Held wechseln“, „Zur Lobby“: alles ruft ende() auf demselben Lauf
  const b = L.ende(s), c = L.ende(fake({ gegner: 99, over: 'win' }));
  ok(b === a && c === a && D.dnaKonto() === a.neu, 'zweites/drittes Ende-Ereignis (Sieg doppelt, Neustart, Held wechseln, Zur Lobby): dieselbe Abrechnung, Konto gleich');
  const d = D.verbucheDna({ id: L.id, planet: ABLAUF.planet }, { gegner: { n: 50, dna: 50 } }, 'sieg');
  ok(d?.id === L.id && d.neu === a.neu && D.dnaKonto() === a.neu, 'dieselbe Lauf-ID von außen noch einmal verbucht: nichts dazu, die gespeicherte Abrechnung kommt zurück');
  L.frame(fake({ gegner: 7 }));
  ok(!D.dnaStand().offen, 'ein verbuchter Lauf schreibt keinen Zwischenstand mehr');
  // Neuladen der Seite nach dem Ergebnis
  D.ladeDna(store);
  ok(D.dnaKonto() === a.neu && !D.dnaNachgeholt() && D.planetBesiegt(ABLAUF.planet), `Neuladen nach dem Ergebnis: Konto ${D.dnaKonto()} bleibt, nichts doppelt, Planet 1 als besiegt gemerkt`);
  ok(mem.get('ab.freischalt.v1') === FREI, 'Freischaltungen/Kristalle (ab.freischalt.v1) unberührt');
}
{
  // Tod: das Gesammelte zählt, kein Planetensieg
  const vor = D.dnaKonto();
  const L = new D.DnaLauf(ABLAUF.planet);
  const a = L.ende(fake({ gegner: 8, stufe: 2, over: 'lose' }))!;
  ok(a.ende === 'niederlage' && a.vorher === vor && a.verdient === 8 + 10 && a.neu === vor + 18 && !a.ersterSieg && !a.posten.planetensieg,
    `Niederlage in Stufe 2: 8 Gegner + 1 Stufe = +18, ${a.vorher} → ${a.neu}`);
  D.ladeDna(store);
  ok(D.dnaKonto() === vor + 18, 'nach Tod und Neustart (neu geladen): Konto bleibt');
  // zweiter Sieg auf Planet 1: kein Planetensieg mehr
  const w = new D.DnaLauf(ABLAUF.planet).ende(fake({ gegner: 10, elite: 1, stufe: 2, over: 'win' }))!;
  ok(!w.ersterSieg && !w.posten.planetensieg && w.verdient === 10 + 10 + 20, `zweiter Sieg auf Planet 1: kein Bonus mehr (+${w.verdient})`);
  // anderer Planet: einmal 100
  const z1 = new D.DnaLauf('zuckerfrost').ende(laeufe.zucker)!;
  const z2 = new D.DnaLauf('zuckerfrost').ende(laeufe.zucker)!;
  ok(z1.ersterSieg && z1.posten.planetensieg?.dna === 100 && z1.verdient === D.dnaImLauf(laeufe.zucker) + 100 && !z2.ersterSieg && z2.verdient === D.dnaImLauf(laeufe.zucker),
    `Zuckerfrost: erster Sieg +100 (${z1.verdient}), zweiter Sieg ohne (${z2.verdient})`);
  const m = new D.DnaLauf('moosmond-frei').ende(laeufe.moos)!;
  ok(m.posten.endboss?.dna === 50 && (m.posten.zwischenboss?.dna ?? 0) === (laeufe.moos.dnaQuellen.zwischenboss?.n ?? 0) * 25 && m.posten.stufe?.n === laeufe.moos.stufen.gesamt,
    `anderer Planet mit Endboss: Posten Endboss 50, Zwischenbosse ${m.posten.zwischenboss?.dna}, Stufen ${m.posten.stufe?.n}`);
}
{
  // Neuladen MITTEN im Lauf: der Zwischenstand wird beim nächsten Laden einmal als Abbruch verbucht
  const vor = D.dnaKonto();
  const L = new D.DnaLauf(ABLAUF.planet);
  L.frame(fake({ gegner: 3 }));
  L.frame(fake({ gegner: 5, stufe: 2 }));
  D.ladeDna(store); // die Seite lädt neu
  const n = D.dnaNachgeholt();
  ok(n?.id === L.id && n.ende === 'abbruch' && n.verdient === 15 && D.dnaKonto() === vor + 15 && !D.dnaStand().offen, `Neuladen mitten im Lauf: letzter Zwischenstand (5 Gegner + 1 Stufe = 15) einmal nachgeholt, ${vor} → ${D.dnaKonto()}`);
  D.ladeDna(store);
  ok(!D.dnaNachgeholt() && D.dnaKonto() === vor + 15, 'noch einmal neu geladen: nichts mehr nachzuholen');
  L.ende(fake({ gegner: 9, over: 'lose' })); // der alte Lauf (z. B. zweiter Tab) meldet sein Ende doch noch
  ok(D.dnaKonto() === vor + 15, 'der alte Lauf meldet sein Ende danach doch noch: nichts doppelt');
}
{
  // Abbruch (Beenden, Zur Lobby, Neustart, Held wechseln mitten im Lauf): das Gesammelte einmal, kein Planetensieg
  const vor = D.dnaKonto();
  const L = new D.DnaLauf('sturmriese');
  const a = L.ende(fake({ gegner: 4, stufe: 3, gesamt: 7 }))!;
  ok(a.ende === 'abbruch' && a.verdient === 4 + 20 && !a.ersterSieg && D.dnaKonto() === vor + 24 && !D.planetBesiegt('sturmriese'), `Abbruch in Stufe 3: 4 Gegner + 2 Stufen = +24, kein Planetensieg`);
  L.ende(fake({ gegner: 4, stufe: 3, over: 'win' }));
  ok(D.dnaKonto() === vor + 24, 'danach noch ein Sieg-Ereignis desselben Laufs: nichts dazu');
  const leer = new D.DnaLauf(ABLAUF.planet);
  const e = leer.ende(fake({}))!;
  ok(e.verdient === 0 && D.dnaKonto() === vor + 24, 'Abbruch gleich nach der Landung: +0');
}
{
  // zwei Tabs: vor dem Schreiben wird neu gelesen
  const st = JSON.parse(mem.get(D.DNA_KEY)!); st.konto += 50; mem.set(D.DNA_KEY, JSON.stringify(st));
  const vor = st.konto;
  const a = new D.DnaLauf(ABLAUF.planet).ende(fake({ gegner: 2, over: 'lose' }))!;
  ok(a.vorher === vor && D.dnaKonto() === vor + 2, `ein zweiter Tab hat gebucht (+50): dieser Tab rechnet weiter vom gespeicherten Stand (${a.vorher} → ${a.neu})`);
}
{
  // Ausgeben (für die Evolution)
  const vor = D.dnaKonto();
  ok(D.gibDnaAus(5) && D.dnaKonto() === vor - 5 && !D.gibDnaAus(vor * 10) && D.dnaKonto() === vor - 5, `gibDnaAus: 5 abgezogen (${vor} → ${vor - 5}); zu teuer → nichts abgezogen`);
}
{
  // kaputter Speicher
  const s = D.sanitizeDna({ konto: -5, verbucht: ['a', 'a', 7, 'b'], siege: ['x', 'x'], offen: { id: 3 }, letzte: 'quatsch' });
  ok(s.konto === 0 && s.verbucht.join() === 'a,b' && s.siege.join() === 'x' && s.offen === null && s.letzte === null, 'kaputter Stand: Konto ≥ 0, doppelte IDs/Siege weg, Unsinn fällt weg');
  ok(D.sanitizeDna('{kaputt').konto === 0 && D.sanitizeDna(null).konto === 0, 'kaputter Text / nichts: leeres Konto');
  const viele = D.sanitizeDna({ konto: 1e12, verbucht: Array.from({ length: 500 }, (_, i) => `id${i}`) });
  ok(viele.konto === D.DNA_GRENZEN.konto && viele.verbucht.length === D.DNA_GRENZEN.ids && viele.verbucht.at(-1) === 'id499', `Grenzen: Konto höchstens ${D.DNA_GRENZEN.konto}, die letzten ${D.DNA_GRENZEN.ids} Lauf-IDs`);
  const ids = new Set(Array.from({ length: 2000 }, () => D.neueLaufId(12345, () => 0.5)));
  ok(ids.size === 2000, 'Lauf-IDs: 2000 in derselben Millisekunde mit gleichem Zufall – alle verschieden');
}

// GM-Testlauf und Anbindung (game.ts kann ohne WebGL nicht laufen: die Haken im Quelltext)
{
  const g = read('src/game/game.ts');
  const ns = g.slice(g.indexOf('private newSim('), g.indexOf('private mitStufe('));
  ok(/this\.dnaLauf\?\.ende\(this\.sim\);[\s\S]*this\.dnaLauf = null;[\s\S]*new Sim\(/.test(ns) && /if \(spielen && !this\.gmRun\) this\.dnaLauf = new DnaLauf\(planet\)/.test(ns),
    'game.ts newSim: erst den alten Lauf verbuchen (Abbruch, nur falls noch nicht), dann nur ein Spieler-Lauf bekommt eine Lauf-ID (GM-Testlauf: keine)');
  const st = g.slice(g.indexOf('  start(flight = true)'), g.indexOf('  start(flight = true)') + 600);
  ok(st.indexOf('this.gmRun = test') >= 0 && st.indexOf('this.gmRun = test') < st.indexOf('this.newSim('), 'game.ts start: der GM-Testlauf steht fest, bevor newSim die Lauf-ID vergibt');
  ok(/case 'lose': \{\s*this\.dnaLauf\?\.ende\(this\.sim\);/.test(g) && /this\.hud\.results\(this\.sim, win, this\.dnaLauf\?\.abrechnung \?\? null\)/.test(g) && /this\.dnaLauf\?\.frame\(sim\)/.test(g),
    'game.ts: Sieg/Niederlage verbuchen, das Ergebnis zeigt die Abrechnung, jedes Bild merkt den Zwischenstand');
  const tl = g.slice(g.indexOf('  toLobby('), g.indexOf('  toLobby(') + 300), rs = g.slice(g.indexOf('  restart(seed?: number) {'), g.indexOf('  restart(seed?: number) {') + 400);
  ok(tl.includes('this.newSim(') && rs.includes('this.newSim('), 'Zur Lobby / Beenden und Neustart / Held wechseln gehen durch newSim (verbuchen dort einmal)');
  // ein GM-Lauf: es gibt keinen DnaLauf, also bucht niemand – das Konto bleibt, auch wenn die Sim DNA sammelt
  const vor = D.dnaKonto(), sim = new Sim(4, { hero: 'pip' });
  spiele(sim);
  ok(sim.dnaGained > 0 && D.dnaKonto() === vor && !D.dnaStand().offen, `GM-Testlauf (ohne Lauf-ID): Sim sammelt ${sim.dnaGained} DNA, Konto bleibt ${vor}`);
}

// ================================================================ 4. Ergebnisblatt
console.log('\n— Ergebnisblatt');
{
  const host = new FakeEl('div'); dom.body.appendChild(host);
  const hudRoot = new FakeEl('div'); host.appendChild(hudRoot);
  const art = { hero: 'h.png', heroWith: () => 'h2.png', part: new Proxy({}, { get: (_t, k) => `part-${String(k)}.png` }), species: {} };
  const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
  Object.assign(hud as unknown as Record<string, unknown>, {
    root: hudRoot, fx: new Proxy({}, { get: () => () => {} }), audio: { play() {} }, art, h: new Proxy({}, { get: () => () => true }), overlay: null, unmount: null,
    refs: {}, buildKey: '', cache: new Map(), herald: { clear() {}, say() {}, step() {} }, nums: { clear() {} },
  });
  const live = () => host.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
  const text = (e: FakeEl | null | undefined) => (e?.textContent ?? '').replace(/&nbsp;/g, ' ').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const close = () => { (hud as unknown as { close(r: boolean): void }).close(false); dom.clock.tick(400); };
  const blatt = (sim: Sim, win: boolean, a: Abr | null, name: string) => {
    hud.results(sim, win, a);
    const card = live()[0]?.querySelector('.card');
    const kids = card?.querySelector('.r-inhalt')?.children ?? [];
    const at = (f: (e: FakeEl) => boolean) => kids.findIndex(f);
    const beute = at((e) => e.classList.contains('r-beute')), dnaH = at((e) => e.tag.toLowerCase() === 'h4' && text(e) === 'DNA-Abrechnung');
    const block = at((e) => e.classList.contains('r-dna')), schaden = at((e) => e.tag.toLowerCase() === 'h4' && text(e) === 'Schaden je Körperteil');
    const r = card?.querySelector('.r-dna');
    const tile = card?.querySelector('.r-beute > div b');
    if (!a) {
      ok(!r && dnaH < 0 && tile?.dataset.n === String(sim.beute.dna), `${name}: ohne Abrechnung (GM-Testlauf) kein Block, Beute zeigt die Kill-DNA ${sim.beute.dna}`);
      close();
      return;
    }
    ok(beute >= 0 && dnaH === beute + 1 && block === dnaH + 1 && block < schaden, `${name}: „DNA-Abrechnung“ gleich unter „Beute des Laufs“, vor „Schaden je Körperteil“ (${beute}/${dnaH}/${block}/${schaden})`);
    const zeilen = r?.querySelectorAll('.r-dna-posten li') ?? [];
    const soll = D.DNA_QUELLEN.filter((q) => a.posten[q]);
    ok(zeilen.length === soll.length && zeilen.every((li, i) => li.dataset.q === soll[i] && text(li.querySelector('b')) === `+${a.posten[soll[i]]!.dna.toLocaleString('de-DE')}`),
      `${name}: aufgeschlüsselt – ${zeilen.map((li) => text(li)).join(' · ')}`);
    const k = (id: string) => r?.querySelector(`[data-k="${id}"]`);
    const teil = (id: string, t: string) => `${text(k(id)?.querySelector('small'))}|${text(k(id)?.querySelector(t))}`;
    ok(teil('vorher', 'b') === `Vorher|${a.vorher.toLocaleString('de-DE')}` && k('verdient')?.querySelector('[data-n]')?.dataset.n === String(a.verdient)
      && text(k('verdient')?.querySelector('small')) === 'Verdient' && teil('neu', 'b') === `Neuer Stand|${a.neu.toLocaleString('de-DE')}` && !!k('neu')?.querySelector('svg'),
      `${name}: ${teil('vorher', 'b')} · Verdient +${a.verdient} (zählt hoch) · ${teil('neu', 'b')}`);
    ok(tile?.dataset.n === String(a.verdient), `${name}: Beute-Kachel DNA = verdient (${a.verdient})`);
    close();
  };
  const s = laeufe.uma ?? laeufe.pip!;
  const sieg: Abr = { id: 'x1', planet: ABLAUF.planet, ende: 'sieg', posten: { ...D.dnaPosten(s), planetensieg: { n: 1, dna: 100 } }, verdient: D.dnaImLauf(s) + 100, vorher: 1234, neu: 1234 + D.dnaImLauf(s) + 100, ersterSieg: true };
  blatt(s, true, sieg, 'Sieg');
  hud.results(s, true, sieg);
  const ps = live()[0]?.querySelector('.r-dna-planetensieg');
  live()[0].querySelector('[data-restart]')!.click();
  host.querySelector('[data-restart-no]')!.click();
  ok(live().length === 1 && live()[0].querySelector('.r-dna-planetensieg') === ps, 'Abbrechen zeigt dieselbe Abrechnung wieder');
  ok(text(ps?.querySelector('span')) === 'Erster Sieg auf dem Planeten' && text(ps?.querySelector('b')) === '+100', 'Sieg: „Erster Sieg auf dem Planeten +100“ eigene Zeile');
  close();
  const tot = new Sim(10, { hero: 'uma', ablauf: true }); tot.over = 'lose';
  (tot as { dnaQuellen: Posten }).dnaQuellen = { gegner: { n: 6, dna: 6 } };
  const nl: Abr = { id: 'x2', planet: ABLAUF.planet, ende: 'niederlage', posten: D.dnaPosten(tot), verdient: 6, vorher: 40, neu: 46, ersterSieg: false };
  blatt(tot, false, nl, 'Niederlage');
  const leer: Abr = { id: 'x3', planet: ABLAUF.planet, ende: 'niederlage', posten: {}, verdient: 0, vorher: 46, neu: 46, ersterSieg: false };
  hud.results(tot, false, leer);
  ok(text(live()[0]?.querySelector('.r-dna-leer')).startsWith('Diesmal keine DNA') && text(live()[0]?.querySelector('[data-k="neu"] b')) === '46', 'Niederlage ohne DNA: „Diesmal keine DNA“, Stand bleibt 46');
  close();
  blatt(s, true, null, 'GM-Testlauf');
  ok(/@import|\.r-dna-konto \{[^}]*repeat\(3, minmax\(0, 1fr\)\)/.test(read('src/ui/dna.css')), 'Handy: Vorher · Verdient · Neu in drei schrumpfbaren Spalten');
}

console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
