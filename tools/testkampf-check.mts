/** Kopfloser Abgleich mit derselben Sim wie im Spiel. Keine Animation, keine Echtzeitmessung. */
import assert from 'node:assert/strict';
import { installDom } from './minidom.mts';
import type { TestkampfEintrag, TestkampfKonfig } from '../src/game/testkampf.ts';
import type { Ev, Sim as Simulation } from '../src/game/sim.ts';

const { store } = installDom({ storage: true });
const T = await import('../src/game/testkampf.ts');
const { Sim } = await import('../src/game/sim.ts');
const E = await import('../src/game/evolution.ts');
const { skillProfil } = await import('../src/game/skilltree/lauf.ts');
const { SHOP_MAX_RANG, SHOP_STATS } = await import('../src/game/sternshopWerte.ts');
const { ERFOLGE } = await import('../src/game/erfolge.ts');
const { SPECIES } = await import('../src/game/data.ts');
const { currentPlanets, PLANET_IDS } = await import('../src/game/planetprofile.ts');
const { stationenVon, stationLaufById, ladeStationenGm, stationenGm } = await import('../src/game/stationen.ts');
const { currentBlob, loadBlob } = await import('../src/game/blobprofile.ts');
const { HERO_IDS } = await import('../src/game/helden.ts');

for (const k of ['dna','evolution','sternshop','freischalt','erfolge']) store.set('ab.' + k + '.v1', '{"probe":1}');
const vorher = new Map(store), original = structuredClone([currentPlanets(), currentBlob(), stationenGm()]);
const fremd: string[] = [];
for (const fn of ['setItem','removeItem'] as const) {
  const write = localStorage[fn].bind(localStorage);
  localStorage[fn] = (k: string, v: string) => {
    if (k !== T.TESTKAMPF_KEY) fremd.push(k);
    write(k, v);
  };
}
const o = T.testkampfOptionen(), k = o.standard;
assert.equal(o.planeten.length, 15);
assert.deepEqual(o.planeten.map(p => p.id), PLANET_IDS);
assert.deepEqual(o.blobs, HERO_IDS);
assert.deepEqual(o.stationen.map(s => s.id), stationenVon('moosmond').filter(s => s.aktiv !== false).map(s => s.id));
assert.ok(k.seed >= 1 && k.seed <= 999999999 && Number.isInteger(k.seed));
assert.deepEqual(k, { planet: 'moosmond', station: o.stationen[0].id, schwierigkeit: 'leicht', blob: 'alle',
  profil: 'alle', seed: k.seed, anzahlSeeds: 10, automatik: true });
assert.equal(new T.TestkampfLauf(k).gesamt, HERO_IDS.length * 4 * 11);
const fehlt = new T.TestkampfLauf({ ...k, station: 'weg' });
assert.ok(fehlt.hinweis && fehlt.konfig.station === k.station);
const welt = stationenGm();
for (const s of o.stationen) welt.stationen[s.id].aktiv = false;
ladeStationenGm({ ...localStorage, getItem: () => JSON.stringify(welt) });
const ohne = T.testkampfOptionen();
assert.ok(ohne.hinweis && ohne.standard.station === null);
ladeStationenGm(localStorage);

const [a,b,c,d] = o.profile;
assert.deepEqual(o.profile.map(p => p.id), ['A','B','C','D']);
assert.equal(a.evo, null); assert.equal(a.skills, null); assert.equal(a.shopRaenge, null);
assert.equal(b.shopRaenge, null); assert.equal(c.evo, null); assert.equal(c.skills, null);
const stand = { version: 2 as const, punkte: b.punkte, verbraucht: b.raenge };
assert.equal(E.punkteVerbraucht(stand), 250);
assert.equal(b.punkte, 250);
for (const node of E.EVO_KNOTEN) if (b.raenge[node.id]) {
  assert.ok(node.implementiert && b.raenge[node.id] <= node.rang && E.vorausErfuellt(node, stand));
}
assert.deepEqual(b.evo, E.evoBoni(stand));
assert.deepEqual(b.skills, skillProfil(stand));
assert.deepEqual(d.raenge, b.raenge); assert.deepEqual(d.evo, b.evo); assert.deepEqual(d.skills, b.skills);
assert.equal(SHOP_MAX_RANG, 10);
for (const s of SHOP_STATS) assert.equal(c.shopRaenge![s.id], 10);
assert.deepEqual(c.shopRaenge, d.shopRaenge);
assert.ok(Object.isFrozen(c.shopRaenge) && Object.isFrozen(b.raenge));
const kosten = SHOP_STATS.flatMap(s => s.kosten.slice(0, SHOP_MAX_RANG)).reduce((n,v) => n + v, 0);
const sterne = ERFOLGE.reduce((n,e) => n + e.sterne, 0);
for (const p of [c,d]) {
  assert.equal(p.kosten, kosten);
  assert.equal(p.theoretisch, kosten > sterne);
}
for (const p of T.testprofile(kosten - 1).slice(2)) assert.ok(p.theoretisch && p.beschreibung.includes('Theoretischer Belastungstest'));
for (const p of o.profile) {
  const opt = T.testkampfSimOptionen(k,'uma',p);
  assert.deepEqual(opt.blob, currentBlob()); assert.notEqual(opt.blob, currentBlob());
  assert.deepEqual(opt.startArtefakte, []); assert.equal(opt.station, k.station);
}
const basis = stationLaufById(k.station!)!.schwierigkeit;
for (const f of o.schwierigkeiten) {
  const s = new Sim(42,T.testkampfSimOptionen({ ...k, schwierigkeit: f.id },'uma',a));
  for (const x of ['leben','schaden','tempo'] as const) {
    assert.equal(s.planet.schwierigkeit[x], basis[x] * f[x]);
    assert.equal(s.station!.schwierigkeit[x], s.planet.schwierigkeit[x]);
  }
}

function fertig(job: InstanceType<typeof T.TestkampfLauf>) {
  while (!job.schritt(50)) assert.ok(job.aktuell && job.fortschritt < 1);
  assert.equal(job.fortschritt, 1);
  for (const l of job.laeufe) assert.notEqual(l.status, 'fehler', l.fehler);
  return job.ergebnis();
}
const konfig: TestkampfKonfig = { ...k, blob: 'uma', profil: 'A', seed: 42 };
const job = new T.TestkampfLauf(konfig);
assert.equal(job.schritt(0), false);
assert.ok(job.aktuell!.kampfzeit > 0);
job.abbrechen();
assert.ok(job.fertig && job.abgebrochen && job.laeufe[0].status === 'abbruch');
const serie = fertig(job.wiederholen());
assert.equal(serie.laeufe.length, 11);
const [probe, eins] = serie.laeufe;
assert.deepEqual(serie.laeufe.map(l => l.seed), [42,42,43,44,45,46,47,48,49,50,51]);
assert.ok(probe.probelauf && serie.laeufe.slice(1).every(l => !l.probelauf && l.simuliert));
assert.deepEqual({ ...probe, probelauf: false }, eins);
assert.equal(T.fasseTestkampfZusammen(serie.laeufe)[0].versuche,10);
assert.equal(eins.status,'sieg');
assert.ok(eins.entscheidungen.some(e => e.art === 'wahl') && eins.entscheidungen.some(e => e.art === 'spezial'));
assert.ok(eins.stillstand.anzahl > 0 && eins.stillstand.sekunden >= 4);
assert.ok(T.speichereTestkampf(serie));
assert.deepEqual(T.ladeTestkampf(), serie);

// Beobachtung direkt am Ereignisausgang, einschließlich Ereignissen zwischen den Schritten.
const proto = Sim.prototype as unknown as { emit(this: Simulation, ev: Ev): void };
const emit = proto.emit;
let spur: unknown[] = [];
proto.emit = function(ev) { spur.push([this.time, structuredClone(ev)]); emit.call(this,ev); };
const einzel = fertig(T.gleicherKampf(T.ladeTestkampf()!.laeufe[1]));
assert.deepEqual(einzel.laeufe, [eins]);
const automatisch = spur;
spur = [];
const sim = new Sim(eins.seed,T.testkampfSimOptionen(konfig,eins.held,a));
const entscheidungen = [...eins.entscheidungen];
while (!sim.over && sim.time < 300) {
  sim.step(1/60);
  while (entscheidungen[0]?.zeit === sim.time) {
    const e = entscheidungen.shift()!;
    if (e.art === 'wahl') {
      const erste = (sim.pending ? sim.offers() : sim.wahlOffers())[0];
      assert.deepEqual(erste, JSON.parse(e.wert));
      sim.choose(erste);
    } else if (e.art === 'heilung') {
      assert.ok(sim.main.hp < sim.main.max * 0.4 && sim.heal());
    } else {
      assert.ok(sim.specialReady && sim.enemies.some(u => u.alive && !u.dummy && (!u.poi || u.aggro)) && sim.useSpecial());
    }
  }
  sim.events.length = 0;
}
proto.emit = emit;
assert.equal(entscheidungen.length,0);
assert.deepEqual(spur,automatisch);
assert.equal(sim.over,'win'); assert.equal(sim.time,eins.kampfzeit);
assert.equal(eins.restHpProzent,100 * sim.main.hp / sim.main.max);
assert.deepEqual(eins.schadenJeQuelle,sim.damage);
assert.equal(eins.wirksameHeilung,sim.bilanz.geheilt);
assert.equal(eins.besiegt,sim.kills); assert.equal(eins.level,sim.level);
assert.ok(T.speichereTestkampf(einzel));
assert.deepEqual(T.ladeTestkampf(),einzel);
const aus = fertig(new T.TestkampfLauf({ ...konfig, automatik:false, anzahlSeeds:1 }));
assert.ok(aus.laeufe.every(l => l.status === 'stillstand' && l.stillstand.anzahl && !l.entscheidungen.length));

// Gemischte Werkstatt-Varianten auch bei den häufigen Arten erzwingen (nur in diesem Prozess).
// Spawn-Ereignisse erfassen, bevor Tote das Feld verlassen. Optionaler Ort und Helfer zählen nicht zur Welle.
const arten = Object.values(SPECIES), alt = arten.map(x => x.variant);
const wellen = new Map<Simulation,unknown[]>();
try {
  for (const art of arten) art.variant = 'gemischt';
  proto.emit = function(ev) {
    if (ev.e === 'spawn') {
      const u = this.enemies.find(x => x.id === ev.id)!;
      if (!u.poi && !u.mini && !u.dummy && u.tune?.typ) {
        if (!wellen.has(this)) wellen.set(this,[]);
        wellen.get(this)!.push([u.wave,u.tune.typ,u.sp,u.level,u.variant,u.def.mods]);
      }
    }
    emit.call(this,ev);
  };
  const vier = fertig(new T.TestkampfLauf({ ...konfig, profil:'alle', anzahlSeeds:2 }));
  assert.equal(vier.laeufe.length,12);
  const muster = new Map<number,unknown[]>();
  for (const [s,w] of wellen) {
    if (!muster.has(s.seed)) muster.set(s.seed,w);
    assert.deepEqual(w,muster.get(s.seed));
  }
  assert.equal(wellen.size,12);
  assert.equal(muster.size,2);
  assert.notDeepEqual(muster.get(42),muster.get(43));
  assert.ok([...muster.values()].flat().some(w => w[4]));
  for (const p of o.profile) assert.deepEqual(vier.laeufe.filter(l => l.profil === p.id).map(l => [l.probelauf,l.seed]),[[true,42],[false,42],[false,43]]);
} finally {
  proto.emit = emit;
  arten.forEach((x,i) => { if (alt[i]) x.variant = alt[i]; else delete x.variant; });
}

// Kontrollierter Lebensverlust im echten Kampf: genau 40 % → keine Heilung, darunter
// einmal überheilen und danach Platz für den Leuchtfühler lassen.
const step = Sim.prototype.step;
const fixture = structuredClone(currentBlob());
fixture.parts.fuehler = 1;
fixture.abilities.healAmount = 500;
loadBlob({ ...localStorage, getItem: () => JSON.stringify(fixture) });
let schild = 0, heilwert = 0;
try {
  let tick = 0;
  Sim.prototype.step = function(dt) {
    step.call(this,dt);
    tick++;
    if (tick === 1) this.main.hp = 0.4 * this.main.max;
    if (tick === 2) { this.main.hp = Math.floor(0.35 * this.main.max); heilwert = this.main.max - this.main.hp; }
    if (tick === 130) this.main.hp -= 40;
    for (const ev of this.events) if (ev.e === 'shield' && ['treffer','zerbrochen'].includes(ev.state)) schild += ev.amount;
  };
  const l = fertig(T.gleicherKampf({ ...eins, held:'bork', konfig:{ ...konfig, blob:'bork' } })).laeufe[0];
  assert.equal(l.entscheidungen.find(e => e.art === 'heilung')?.zeit,2/60);
  assert.equal(l.heilknopf,heilwert);
  assert.ok(l.leuchtfuehler > 0 && l.wirksameHeilung >= l.heilknopf + l.leuchtfuehler);
  assert.ok(schild > 0); assert.equal(l.schildAbsorbiert,schild);
  Sim.prototype.step = function() { this.time = 300; };
  const limit = fertig(T.gleicherKampf(eins)).laeufe[0];
  assert.equal(limit.status,'zeitlimit');
  assert.deepEqual(limit.stillstand,{ anzahl:1, sekunden:300 });
  Sim.prototype.step = function() { throw new Error('Test, "A";\nFehler'); };
  const defekt = T.gleicherKampf(eins);
  assert.ok(defekt.schritt());
  assert.equal(defekt.laeufe[0].status,'fehler');
  const csv = T.testkampfCsv(defekt.ergebnis());
  assert.ok(csv.includes('"Test, ""A"";\nFehler"'));
} finally {
  Sim.prototype.step = step;
  loadBlob(localStorage);
}

const fall = (zeit: number, rest: number | null): TestkampfEintrag => ({
  ...eins, status: rest === null ? 'niederlage' : 'sieg', restHpProzent: rest, kampfzeit: zeit,
  wirksameHeilung: 4, schildAbsorbiert: 2, schadenJeQuelle:{ tackle:3 }, stillstand:{ anzahl:1, sekunden:4 },
});
const [g] = T.fasseTestkampfZusammen([probe, fall(35,50),fall(5,10),fall(12,null),fall(7,null),fall(10,null),
  ...(['abbruch','fehler','zeitlimit','stillstand'] as const).map(status => ({ ...eins,status,stillstand:{ anzahl:0, sekunden:0 } }))]);
assert.deepEqual([g.siege,g.versuche,g.restHpProzent,g.siegzeit,g.todeszeit],[2,5,30,20,10]);
assert.deepEqual([g.abbrueche,g.fehler,g.zeitlimits,g.blockiert],[1,1,1,1]);
assert.deepEqual([g.schadenJeQuelle.tackle,g.wirksameHeilung,g.schildAbsorbiert,g.stillstand.anzahl,g.stillstand.sekunden],[15,20,10,5,20]);
const csv = T.testkampfCsv(serie);
assert.equal(csv.split('\r\n').length,12);
for (const feld of ['Station','Automatik','Profil','Held','Seed','Probelauf','Simuliert','Status','Kampfzeit','Rest-HP %',
  'Schaden je Quelle','Wirksame Heilung','Leuchtfühler','Schild absorbiert','Stillstände','Entscheidungen','Fehler']) assert.ok(csv.includes('"' + feld + '"'));
assert.ok(csv.includes('""tackle""'));
for (const kaputt of ['{','null','{}',JSON.stringify({ ...einzel, laeufe:[{ ...eins,seed:-1 }] }),
  JSON.stringify({ ...einzel, laeufe:[{ ...eins,schadenJeQuelle:{ fremd:1 } }] }),
  JSON.stringify({ ...einzel, laeufe:[{ ...eins,entscheidungen:[{}] }] })]) {
  store.set(T.TESTKAMPF_KEY,kaputt);
  assert.equal(T.ladeTestkampf(),null);
}
store.set(T.TESTKAMPF_KEY,JSON.stringify({ ...einzel, extra:1, laeufe:[{ ...eins,extra:2 }] }));
assert.deepEqual(T.ladeTestkampf(),einzel);
store.delete(T.TESTKAMPF_KEY);
assert.deepEqual(fremd,[]);
assert.deepEqual(store,vorher);
assert.deepEqual([currentPlanets(),currentBlob(),stationenGm()],original);
console.log('Testkampf grün – Profile, Sim-Abgleich, Wellen, Serie, Messwerte, CSV und Speicher. Sterne',sterne,'/ Kosten',kosten);
