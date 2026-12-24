/** node tools/run-kern-check.mts */
import assert from 'node:assert/strict';
import { Sim } from '../src/game/sim.ts';
import { FACTORY_BLOB } from '../src/game/blobprofile.ts';
import { keineEvo } from '../src/game/skilltree/daten.ts';
import { leereRaenge } from '../src/game/sternshopWerte.ts';
import { gradFuer } from '../src/game/augment.ts';
import { ovWaehle } from '../src/game/overnightBegegnungen.ts';
import { RUN_KEY, autosaveRun, claimReward, clearRun, completeStation, continueRun, loadRun,
  newRunId, onRun, sanitizeRun, saveRun, type RunState } from '../src/game/run.ts';

const first = 'moosmond-1', second = 'moosmond-2';
const keep = { heilungZwischenStationen: 0, manaRegenZwischenStationen: 0, cooldownsBehalten: true, buffsUeberStationen: true };
function resume(run: RunState) {
  const s = new Sim(91, { run, ohnePois: true, startErfahrung: { level: 29, xp: 1 }, startArtefakte: ['glut'] });
  assert.deepEqual(s.runState(), run);
  assert.equal(s.enemies.length + s.shots.length + s.events.length, 0);
  assert.equal(s.main.poison, 0);
  assert.equal(s.main.hp, run.hp);
  assert.equal(s.main.max, run.max);
  assert.equal(s.held.mana, run.mana);
  assert.equal(s.held.manaMax, run.manaMax);
  return s;
}
function waitForChoice(s: Sim) {
  for (let n = 0; n < 300 && !s.wahl; n++) s.step(1 / 60);
  return s.wahl;
}
const blob = structuredClone(FACTORY_BLOB);
blob.perks.leben = 2;
blob.parts.sporen = 2;
blob.abilities.split = true;
const sim = new Sim(8, { station: first, ohnePois: true, hero: 'bork', blob, startErfahrung: { level: 2, xp: 35 },
  evo: { ...keineEvo(), leben: 0.1, mana: 0.2 }, shop: { ...leereRaenge(), mana: 2, maxHp: 1 },
  skills: { biomasse: 1, genmanipulation: 1, lazarus: 1, apex: 1, kampfrausch: 1, chimera: 1, overmind: 1, adrenalin: 1, mutationsfunke: 1 } });
assert.equal(waitForChoice(sim), 'mutation');
sim.choose({ kind: 'neu', part: 'schere' });
sim.artefacts.add('zeit');
sim.main.hp -= 42.375;
sim.held.mana -= 17.125;
const snap = sim.runState();
assert.deepEqual([snap.level, snap.xp, snap.xpNeed, snap.xpGained], [2, 35, sim.xpNeed, sim.erfahrungStand().gesamt]);
assert.deepEqual(snap.artefacts, ['zeit']);
assert.equal(new Map(snap.parts).get('schere'), 1);
const copy = resume(resume(snap).runState());
assert.equal(waitForChoice(copy), 'verbesserung');
assert.equal(waitForChoice(sim), 'verbesserung');
assert.ok(sim.neuWuerfeln());
sim.choose({ kind: 'stufe', part: 'schere', to: 2 });
const moved = completeStation(sim.runState(), snap.runId, first, keep)!;
assert.equal(moved.stationId, second);
const station2 = resume(moved);
assert.deepEqual([station2.level, station2.xp, station2.lvl('schere'), ...station2.artefacts], [2, 35, 2, 'zeit']);
assert.equal(waitForChoice(station2), 'mutation');
assert.deepEqual(snap, resume(snap).runState());

// Attributwahl, Zufallsgeschenk, weiterer offener Punkt, Set, Leihgaben und echte NPC-Optionen.
assert.ok(sim.gmLevelUp());
sim.choose({ kind: 'attr', attr: 'hp' });
assert.ok(sim.gmLevelUp());
sim.parts.set('set_faecherkiemen', 2);
sim.parts.set('set_sprungsehnen', 3);
sim.parts.set('rammfaust', 1);
sim.skill!.merkeZweitTeil('rammfaust');
for (const [id, option] of [['ov-boe', 'leihe'], ['ov-molli', 'neu'], ['ov-russbert', 'ofen'], ['ov-schatten', 'licht']]) {
  assert.ok(ovWaehle(id, option, { sim, visitKey: snap.runId + id }).ok);
}
assert.ok(sim.skill!.lazarus(sim.main));
sim.skill!.ueberschuss(sim.main, 12);
sim.skill!.spezialBoost(false);
sim.skill!.beiTod({ dummy: false, mini: false } as never);
sim.skill!.treffer({ alive: true } as never, 7, false, 'tackle');
sim.held.takeDamage(sim.main, 1.3);
sim.ovStartSchild(4, 60);
sim.time = 17.45;
sim.main.cds = { schere: 0.4, tackle: -1.5 };
sim.main.poison = 5;
sim.splitCd = 3; sim.healCd = 7; sim.held.specialCd = 4;
sim.held.mana = 11.25;
sim.held.tally.specials = 2;
sim.dna = sim.dnaGained = 12; sim.dnaQuellen = { gegner: { dna: 12, n: 12 } };
sim.secretCrystals = 5;
sim.kills = 12; sim.killedKinds.add('zwick'); sim.seenKinds.add('spucker');
sim.setCommand('fern');
sim.healCount = 3;
Object.assign(sim.zielDaten, { heilungen: 3, minStationHpPct: 25.3, eliteTag: 2, eliteNacht: 1, bossKampfzeit: 2.45, impulszyklen: 1 });
const rich = sim.runState();
assert.equal(rich.pending, 1);
assert.equal(rich.gewaehlt.hp, 1);
assert.equal(rich.zufaelle.length, 1);
assert.equal(rich.skill?.apexZaehler, 1);
assert.equal(rich.skill?.frauschStapel, 1);
assert.ok(rich.schild > 0);
assert.deepEqual(sanitizeRun(JSON.stringify(rich)), rich);
const restored = resume(resume(rich).runState());
assert.deepEqual(restored.held.values(), sim.held.values());
assert.equal(restored.passivSumme('ausweichen'), sim.passivSumme('ausweichen'));
assert.equal(restored.passivSumme('knock'), 0.2);
assert.deepEqual(gradFuer('schere', restored.lvl('schere')), gradFuer('schere', 2));
assert.equal(restored.skill!.ersteMutation, 'schere');
assert.ok(restored.skill!.istZweitTeil('rammfaust'));
assert.equal(restored.skill!.lazarus(restored.main), false);
assert.equal(restored.skill!.neuWuerfeln(), false);
assert.equal(restored.stationRun!.schritte.some(s => s.art === 'wahl'), false);
restored.boni.hp++; restored.ovLeih.clear(); restored.held.mana = 0;
assert.deepEqual(sim.runState(), rich);
assert.equal(rich.artefacts.length, 1);
sim.splitCd = 0;
assert.ok(sim.split());
sim.blobs[1].hp -= 2;
assert.equal(resume(sim.runState()).blobs.length, 3);

// Belege sind an Lauf, Station und Wahlplatz gebunden. Heilung erfolgt nur beim Übergang.
const id = rich.runId;
const rewarded = claimReward(rich, id, first, 'truhe')!;
assert.equal(claimReward(rewarded, id, first, 'truhe'), null);
assert.equal(claimReward(rich, newRunId(), first, 'truhe'), null);
assert.equal(claimReward(rich, id, first, 'mutation'), null);
assert.equal(completeStation(rich, newRunId(), first, keep), null);
assert.equal(completeStation(rich, id, second, keep), null);
const next = completeStation(rewarded, id, first, { ...keep, heilungZwischenStationen: 10, manaRegenZwischenStationen: 25 })!;
assert.equal(next.hp, Math.min(rich.max, rich.hp + rich.max * 10 / 100));
assert.equal(next.mana, rich.mana + rich.manaMax * 25 / 100);
assert.deepEqual(next.erledigt, [first]);
assert.equal(completeStation(next, id, first, keep), null);
assert.equal(claimReward(next, id, first, 'neu'), null);
assert.ok(claimReward(next, id, second, 'truhe'));
assert.deepEqual(next.ov, rich.ov);
assert.deepEqual(next.cds, rich.cds);
assert.equal(next.specialCd, 4);
assert.equal(next.shield, rich.shield);
assert.deepEqual(next.zielZaehler, rich.zielZaehler);
const reset = completeStation(rich, id, first, { heilungZwischenStationen: 120, manaRegenZwischenStationen: 100,
  cooldownsBehalten: false, buffsUeberStationen: false })!;
assert.deepEqual([reset.hp, reset.mana, reset.splitCd, reset.healCd, reset.specialCd, reset.shield, reset.schild],
  [reset.max, reset.manaMax, 0, 0, 0, 0, 0]);
assert.deepEqual(reset.ovLeih, []);
assert.deepEqual(reset.cds, {});
assert.deepEqual(reset.ov, { molliNeu: 1 });
assert.equal(reset.skill?.frauschStapel, 0);
assert.equal(reset.skill?.lazarusBenutzt, true);
assert.equal(reset.skill?.neuUebrig, 0);
assert.deepEqual(reset.parts, rich.parts);
resume(reset);

const data = new Map<string, string>();
const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) };
let notices = 0;
const off = onRun(() => notices++);
assert.equal(autosaveRun(rich, false, store), false);
assert.equal(loadRun(store), null);
assert.ok(saveRun(rich, store));
assert.ok(autosaveRun(next, true, store));
assert.equal(saveRun(rich, store), false);
assert.deepEqual(loadRun(store), next);
assert.deepEqual([...data.keys()], ['ab.run.v1']);
const loaded = continueRun(store)!;
assert.equal(claimReward(loaded, id, first, 'truhe'), null);
const continued = resume(loaded);
continued.step(0.125);
assert.equal(continued.runState().kampfzeit, rich.kampfzeit + 0.125);
assert.equal(notices, 2);
assert.ok(clearRun(store));
assert.equal(continueRun(store), null);
assert.equal(notices, 3);
off();
let end = next;
while (end.stationId) end = completeStation(end, id, end.stationId, keep)!;
assert.deepEqual(end.erledigt, end.route);
assert.ok(saveRun(end, store));
assert.equal(continueRun(store), null);
assert.equal(notices, 3);
const fail = (): never => { throw new Error('gesperrt'); };
const locked = { getItem: fail, setItem: fail, removeItem: fail };
assert.equal(loadRun(locked), null);
assert.equal(saveRun(next, locked), false);
assert.equal(clearRun(locked), false);
for (const raw of [null, [], 42, '{', {}, { version: 1 }, ...[
  { planet: 'fremd' }, { stationId: 'zuckerfrost-1' }, { stationId: 'fehlt' }, { erledigt: [second] },
  { level: 99 }, { hp: -3 }, { xp: NaN }, { mana: Infinity }, { hero: '__proto__' }, { parts: [['tackle', 1], ['constructor', 2]] },
  { parts: [['tackle', 4]] }, { artefacts: ['fehlt'] }, { ovLeih: [['fehlt', 1]] }, { skill: {} }, { blob: {} }, { boni: {} },
  { rewards: [{ stationId: 'fehlt', slot: 'mutation' }] },
].map(bad => ({ ...next, ...bad }))]) {
  assert.equal(sanitizeRun(raw), null);
  data.set(RUN_KEY, typeof raw === 'string' ? raw : JSON.stringify(raw));
  assert.equal(loadRun(store), null);
}
assert.deepEqual(sanitizeRun({ ...next, parts: next.parts.concat(next.parts), artefacts: ['zeit', 'zeit'], erledigt: [first, first],
  rewards: next.rewards.concat(next.rewards), enemies: [{}] }), next);

// Reguläres Stationsende mit echten Wellen. Kein dauerhafter Fortschritt im Node-Test.
const fight = new Sim(17, { ohnePois: true, startWahl: { modus: 'einzelmission', station: 1, planet: 'moosmond', grad: 'schwer' } });
fight.gm = { god: true };
for (let i = 0; i < 15000 && !fight.over; i++) {
  if (fight.wahl) fight.choose(fight.wahlOffers()[0]);
  if (fight.pending) fight.choose({ kind: 'attr', attr: 'str' });
  fight.step(1 / 30);
}
assert.equal(fight.over, 'win');
const win = fight.runState();
assert.ok(win.xpGained && win.kills && win.kampfzeit);
assert.equal(win.grad, 'schwer');
assert.notEqual(win.runId, id);
resume(completeStation(win, win.runId, first, keep)!);
console.log('Run-Kern OK – Charakter, Wahlbelege, Übergänge, Speicher und Stationssieg');
