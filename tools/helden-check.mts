/** Gespräch 10, Schritt 2: die drei Helden UMA, PIP und BORK kämpfen (src/game/helden.ts Werte, src/game/heldenkampf.ts Logik).
 *
 * 1. Werte: Leben, STR, AGI, Krit, Lauftempo, Mana aus helden.ts; das GM-Blobprofil als Zuschlag; Heilen / Teilen im Werk aus.
 * 2. Primärangriff in einer kleinen Arena (Live-Leiste: nichts kommt von selbst, unverwundbar): Schaden = Wert × Anteil (oder Krit), genau beim
 *    sichtbaren Treffer (Nahkampf `windup` s nach dem Ausholen, Geschoss beim Auftreffen), höchstens ein Treffer je Angriff, Intervall.
 * 3. Nie auf Tote: stirbt das Ziel beim Ausholen → 'abort' ohne Treffer; im Flug → das Geschoss verpufft ('fizzle').
 * 4. Spezial: Mana-Kosten, Abklingzeit, Mana +4/s; Body Slam trifft jeden im Radius genau einmal; Barrage 5 Geschosse; Cellular Fortress
 *    Schild 25 % max. Leben für 5 s; BORK nimmt 10 % weniger (auch 1-Punkt-Gift im Mittel).
 * 5. PIP hält Abstand, ohne endlos zurückzuweichen, und schießt dabei weiter.
 * 6. Ganze Läufe aller drei Helden (Werk Moosmond, Spezial sobald bereit): enden, ohne NaN, ruhige Zielwahl.
 *
 * Aufruf: node tools/helden-check.mts */
import { helpBlob, factoryBlob, type BlobProfile } from '../src/game/blobprofile.ts';
import { COMBAT, HEROES, HERO_IDS, KITE, type HeroId } from '../src/game/helden.ts';
import { HALF_X, HALF_Z } from '../src/game/layout.ts';
import { Sim, type Enemy, type Ev } from '../src/game/sim.ts';

let bad = 0, good = 0;
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const DT = 1 / 60;

/** eine leere Arena: nichts kommt von selbst, der Blob verliert kein Leben (die Ereignisse kommen trotzdem), keine Gegner, kein Boss */
function arena(hero: HeroId, o: { god?: boolean; blob?: BlobProfile } = {}) {
  const sim = new Sim(5, { hero, boss: false, blob: o.blob, ohnePois: true });
  sim.live = { god: o.god ?? true, rate: 0 };
  sim.gmRemoveAll();
  // no meteors: a shooter would take a near one first (the meteor rule of the targeting)
  for (const m of sim.meteors) m.burst = true;
  sim.step(DT); sim.events.length = 0;
  return sim;
}
/** setzt einen wachen Gegner `d` m vor den Blob (andere Richtungen, falls dort kein Platz ist) und wartet, bis er da ist */
function place(sim: Sim, d: number, ang = 0, sp: 'zwick' | 'panzer' = 'zwick'): Enemy {
  const b = sim.main, before = new Set(sim.enemies.map((e) => e.id));
  for (let k = 0; k < 16; k++) {
    const a = ang + k * 0.4;
    if (sim.gmPlace(sp, 1, { x: b.x + Math.sin(a) * d, z: b.z + Math.cos(a) * d, aggro: true, t: 0.02 })) break;
  }
  for (let i = 0; i < 30; i++) { sim.step(DT); const e = sim.enemies.find((q) => !before.has(q.id) && q.alive); if (e) return e; }
  throw new Error('kein Platz für den Gegner');
}
/** ein Gegner, der nicht stirbt und nicht wegläuft (für saubere Messungen) */
const tough = (e: Enemy) => { e.hp = e.max = 1e6; };
function run(sim: Sim, secs: number, each?: (evs: Ev[], t: number) => void) {
  for (let t = 0; t < secs; t += DT) { sim.step(DT); const evs = sim.events.splice(0); each?.(evs, sim.time); }
}

// ================================================================ 1. Werte
console.log('— Werte');
for (const id of HERO_IDS) {
  const H = HEROES[id], s = new Sim(1, { hero: id }).stats(), sim = new Sim(1, { hero: id });
  ok(s.leben === H.stats.hp && near(s.str, H.stats.str) && near(s.agi, H.stats.agi) && near(s.int, H.stats.int) && near(s.krit, H.stats.crit) && near(s.bew, COMBAT.speedBase * H.stats.speed / 100) && s.mana === H.stats.mana,
    `${H.name}: Leben ${s.leben}, STR ${s.str}, INT ${s.int}, AGI ${s.agi}, Krit ${(s.krit * 100).toFixed(0)} %, Tempo ${s.bew.toFixed(2)} m/s, Mana ${s.mana}`);
  ok(sim.main.hp === H.stats.hp && sim.mana === sim.manaMax && sim.manaMax === H.stats.mana && sim.specialReady, `${H.name}: startet mit vollem Leben und vollem Mana, Spezial bereit`);
  const hp0 = sim.main.hp = 30;
  ok(sim.heal() && sim.healCd === 30 && sim.main.hp === hp0 + 50 && !sim.split(), `${H.name}: Heilung gibt 50 Leben, wartet 30 s; Teilen ist im Werk aus`);
  const h = new Sim(1, { hero: id, blob: helpBlob() });
  ok(h.heal() && h.split(), `${H.name}: Heilung immer, Teilen über das GM-Profil an`);
}
ok(new Sim(1).hero.id === 'uma', 'ohne Angabe (Node, kein Speicher): UMA');
{
  const p = factoryBlob(); p.stats.hp = 340; p.stats.dmg = 4; p.stats.krit = 0.1; p.stats.move = 1.2; p.stats.atk = 1.5;
  const s = new Sim(1, { hero: 'pip', blob: p }).stats(), H = HEROES.pip.stats;
  ok(s.leben === H.hp * 2 && near(s.str, H.str + 4) && near(s.agi, H.agi + 4) && near(s.krit, H.crit + 0.1) && near(s.bew, COMBAT.speedBase * H.speed / 100 * 1.2) && near(s.tempo, 1.5),
    `GM-Profil als Zuschlag (PIP): Leben × 340/170 = ${s.leben}, Schaden-Bonus +4 STR/AGI, Krit +10, Lauftempo × 1,2, Angriffstempo × 1,5`);
}

// ================================================================ 2./3. Primärangriff
console.log('— Primärangriff');
for (const id of HERO_IDS) {
  const H = HEROES[id], P = H.primary, sim = arena(id), e = place(sim, P.kind === 'shot' ? 4.5 : 2.5);
  tough(e);
  const base = Math.max(1, Math.round(P.power * H.stats[P.scale])), crit = Math.max(1, Math.round(P.power * H.stats[P.scale] * COMBAT.critMul));
  const winds: number[] = [], hits: { t: number; amount: number; crit: boolean }[] = [], shots = new Map<number, { t: number; hits: number; fizzled: boolean }>();
  run(sim, 12, (evs, t) => {
    for (const ev of evs) {
      if (ev.e === 'windup' && ev.who === sim.main.id) winds.push(t);
      if (ev.e === 'shot' && ev.hero === 'primary') shots.set(ev.shot, { t, hits: 0, fizzled: false });
      if (ev.e === 'fizzle') { const s = shots.get(ev.shot); if (s) s.fizzled = true; }
      if (ev.e === 'hit' && ev.id === e.id) hits.push({ t, amount: ev.amount, crit: ev.crit });
    }
  });
  const amountsOk = hits.length > 0 && hits.every((h) => h.amount === (h.crit ? crit : base));
  ok(amountsOk, `${H.name} ${P.name}: ${hits.length} Treffer, Schaden ${base} (${(P.power * 100).toFixed(0)} % ${P.scale.toUpperCase()}) bzw. Krit ${crit}`);
  const gaps = winds.slice(1).map((t, i) => t - winds[i]);
  const minGap = Math.min(...gaps);
  ok(winds.length >= 6 && minGap >= P.interval - DT * 1.5, `${H.name}: ${winds.length}× ausgeholt in 12 s, kürzester Abstand ${minGap.toFixed(2)} s (Intervall ${P.interval} s)`);
  ok(hits.length <= winds.length, `${H.name}: nie mehr Treffer (${hits.length}) als Angriffe (${winds.length})`);
  if (P.kind === 'melee') {
    // every hit lands exactly `windup` after its wind-up
    const lag = hits.map((h) => h.t - Math.max(...winds.filter((w) => w <= h.t + 1e-9)));
    ok(lag.every((l) => Math.abs(l - P.windup) <= DT * 1.5), `${H.name}: Schaden genau beim Aufprall, ${P.windup} s nach dem Ausholen (gemessen ${[...new Set(lag.map((l) => l.toFixed(2)))].join(' / ')} s)`);
  } else {
    const flights = hits.length;
    ok(flights > 0 && shots.size >= hits.length && [...shots.values()].every((s) => !s.fizzled), `${H.name}: ${shots.size} sichtbare Geschosse, ${hits.length} Treffer beim Auftreffen, keines verpufft`);
    const firstShot = Math.min(...[...shots.values()].map((s) => s.t)), firstHit = hits[0]?.t ?? 0;
    ok(firstHit > firstShot + DT * 0.5, `${H.name}: der Schaden kommt erst beim Auftreffen (Schuss ${firstShot.toFixed(2)} s, Treffer ${firstHit.toFixed(2)} s)`);
  }

  // 3. the target dies during the wind-up / the flight: no hit, 'abort' / 'fizzle'
  const s2 = arena(id), t2 = place(s2, P.kind === 'shot' ? 4.5 : 2.5);
  tough(t2);
  let phase: 'wait' | 'gone' = 'wait', aborted = false, fizzled = false, ghostHits = 0, removedAt = 0;
  run(s2, 6, (evs, t) => {
    for (const ev of evs) {
      if (phase === 'gone' && ev.e === 'hit' && ev.id === t2.id) ghostHits++;
      if (ev.e === 'abort') aborted = true;
      if (ev.e === 'fizzle') fizzled = true;
      if (phase === 'wait' && P.kind === 'melee' && ev.e === 'windup') { s2.gmRemove(t2.id); phase = 'gone'; removedAt = t; }
      if (phase === 'wait' && P.kind === 'shot' && ev.e === 'shot' && ev.hero === 'primary') { s2.gmRemove(t2.id); phase = 'gone'; removedAt = t; }
    }
  });
  ok(phase === 'gone' && ghostHits === 0 && (P.kind === 'melee' ? aborted : fizzled), `${H.name}: Ziel weg ${P.kind === 'melee' ? 'beim Ausholen → abgebrochen' : 'im Flug → Geschoss verpufft'} (bei ${removedAt.toFixed(2)} s), kein Treffer auf Tote`);
}

// ================================================================ 4. Spezial
console.log('— Spezialfähigkeit');
{ // UMA Body Slam: every enemy in the radius exactly once
  const H = HEROES.uma, D = H.special, sim = arena('uma');
  const foes = [place(sim, 1.6, 0), place(sim, 1.8, 2.1), place(sim, 2, 4.2)];
  foes.forEach(tough);
  const far = place(sim, 9, 1); tough(far);
  for (const f of foes) { f.x = sim.main.x + (f.x - sim.main.x) * 0.6; f.z = sim.main.z + (f.z - sim.main.z) * 0.6; }
  const m0 = sim.mana;
  ok(sim.useSpecial(), 'UMA: Body Slam geht los');
  ok(near(sim.mana, m0 - D.mana) && !sim.specialReady && near(sim.specialCd, D.cooldown), `UMA: kostet ${D.mana} Mana, dann ${D.cooldown} s Abklingzeit`);
  ok(!sim.useSpecial(), 'UMA: ein zweites Mal sofort geht nicht');
  const slamHits = new Map<number, number>();
  let land: Ev | undefined;
  run(sim, 1, (evs) => { for (const ev of evs) { if (ev.e === 'hit' && ev.hero === 'slam') slamHits.set(ev.id, (slamHits.get(ev.id) ?? 0) + 1); if (ev.e === 'special' && ev.phase === 'land') land = ev; } });
  const base = Math.round(D.power! * H.stats.str);
  ok(!!land && [...slamHits.values()].every((n) => n === 1) && foes.every((f) => slamHits.has(f.id)) && !slamHits.has(far.id), `UMA: Aufschlag trifft ${slamHits.size} Gegner je genau einmal (Grundschaden ${base}), der ferne nicht`);
  const m1 = sim.mana; run(sim, 1);
  ok(near(sim.mana - m1, COMBAT.manaRegen, 0.1), `Mana +${COMBAT.manaRegen}/s (gemessen +${(sim.mana - m1).toFixed(2)})`);
}
{ // PIP Organic Barrage: five shots, each hits at most once
  const D = HEROES.pip.special, sim = arena('pip'), e = place(sim, 4); tough(e);
  run(sim, 0.5);
  ok(sim.useSpecial(), 'PIP: Organic Barrage geht los');
  let out = 0, hits = 0;
  run(sim, 2, (evs) => { for (const ev of evs) { if (ev.e === 'shot' && ev.hero === 'barrage') out++; if (ev.e === 'hit' && ev.hero === 'barrage') hits++; } });
  ok(out === D.shots && hits === D.shots, `PIP: ${out} Geschosse, ${hits} Treffer (je ${(D.power! * 100).toFixed(0)} % AGI)`);
  const empty = arena('pip');
  ok(!empty.useSpecial() && empty.mana === empty.manaMax, 'PIP: ohne Ziel kein Abschuss und kein Mana weg');
}
{ // BORK Cellular Fortress + 10 % less damage
  const H = HEROES.bork, D = H.special, sim = arena('bork', { god: false });
  ok(sim.useSpecial(), 'BORK: Cellular Fortress geht los');
  const want = Math.round(D.shieldShare! * sim.main.max);
  ok(sim.shield === want && sim.shieldMax === want, `BORK: Schild ${sim.shield} = ${D.shieldShare! * 100} % von ${sim.main.max} Leben`);
  const hp0 = sim.main.hp, r = sim.held.takeDamage(sim.main, 20);
  ok(r.shielded === 18 && r.lost === 0 && sim.shield === want - 18, `BORK: 20 Schaden → 10 % weniger (18), der Schild schluckt alles (Rest ${sim.shield})`);
  void hp0;
  let off = false;
  run(sim, D.duration! + 0.2, (evs) => { for (const ev of evs) if (ev.e === 'shield' && ev.state === 'aus') off = true; });
  ok(off && sim.shield === 0, `BORK: nach ${D.duration} s fällt der Schild`);
  let lost = 0;
  for (let i = 0; i < 100; i++) lost += sim.held.takeDamage(sim.main, 1).lost;
  ok(lost === 90, `BORK: 100 × 1 Punkt (Gift) → ${lost} Punkte (Bruchteile werden gesammelt)`);
  const u = arena('uma');
  let ul = 0; for (let i = 0; i < 100; i++) ul += u.held.takeDamage(u.main, 1).lost;
  ok(ul === 100, `UMA: ohne Verringerung (${ul})`);
}
{ // no special while the level-up choice is open
  const sim = arena('uma');
  sim.pending = 1;
  ok(!sim.specialReady && !sim.useSpecial(), 'Spezial geht nicht, solange die Level-up-Wahl offen ist');
}

// ================================================================ 5. PIP hält Abstand
console.log('— PIP hält Abstand');
{
  const K = HEROES.pip.keep!, sim = arena('pip'), e = place(sim, 2.5); tough(e);
  let shots = 0, inBand = 0, n = 0, maxBack = 0, back = 0, lastGap = 0, stuckFor = 0, longestStuck = 0, caught = 0;
  let px = sim.main.x, pz = sim.main.z, line = 0, lx = px, lz = pz, sx = px, sz = pz, far = 0;
  run(sim, 25, (evs) => {
    for (const ev of evs) if (ev.e === 'shot' && ev.hero === 'primary') shots++;
    const b = sim.main, gap = Math.hypot(e.x - b.x, e.z - b.z) - e.r - b.r;
    n++; if (gap >= K.dist - K.band - 1 && gap <= HEROES.pip.primary.range) inBand++;
    if (gap < 0.6) caught += DT;
    far = Math.max(far, Math.abs(b.x) - HALF_X, Math.abs(b.z) - HALF_Z);
    // metres backed off in a row: the distance grows while PIP moves away
    const moved = Math.hypot(b.x - px, b.z - pz);
    if (gap > lastGap + 1e-4 && moved > 1e-4) { back += moved; maxBack = Math.max(maxBack, back); } else back = 0;
    stuckFor = moved < 1e-3 ? stuckFor + DT : 0; longestStuck = Math.max(longestStuck, stuckFor);
    // the longest straight line (every 0.5 s: still within 15° of the way so far?)
    if (n % 30 === 0) { const run = Math.hypot(b.x - lx, b.z - lz); if (run > 0.3) { const pd = Math.atan2(b.x - px, b.z - pz), ld = Math.atan2(b.x - lx, b.z - lz); let dd = Math.abs(pd - ld); if (dd > Math.PI) dd = 2 * Math.PI - dd; if (dd < 0.26) line = Math.max(line, run); else { lx = px; lz = pz; } } }
    px = b.x; pz = b.z; lastGap = gap;
  });
  ok(shots >= 20, `PIP schießt beim Abstandhalten weiter (${shots} Schüsse in 25 s)`);
  ok(inBand / n > 0.6 && caught < 3, `PIP hält einen nachlaufenden Zwickkäfer meist auf Abstand (${((inBand / n) * 100).toFixed(0)} % der Zeit ab ${(K.dist - K.band - 1).toFixed(1)} m, ${caught.toFixed(1)} s in Schlagweite)`);
  ok(line <= K.maxBack + 1.5 && far <= 0, `PIP läuft nie endlos weg: längste gerade Strecke ${line.toFixed(1)} m (${K.maxBack} m zurück, dann im Bogen von ${(KITE.spiral * 180 / Math.PI).toFixed(0)}° um den Verfolger), bleibt im Feld`);
  void sx; void sz;
  ok(longestStuck < 1.5, `PIP steckt nie fest (längstens ${longestStuck.toFixed(2)} s ohne Bewegung)`);
  void maxBack; void back;
}

// ================================================================ 6. ganze Läufe
console.log('— Ganze Läufe (Werk Moosmond, Spezial sobald bereit)');
let wins = 0, runs = 0;
for (const id of HERO_IDS) {
  const res: string[] = [];
  let nan = false, hang = false, switchRate = 0, pingPong = 0;
  for (const seed of [7, 3, 21, 42]) {
    const sim = new Sim(seed, { hero: id });
    let specials = 0, last = 0, prev = 0, lastT = 0;
    while (!sim.over && sim.time < 600) {
      sim.step(DT);
      // back and forth: A → B → A within 2 s, while B still lives (B died → back to A is fine)
      const g = sim.main.goalId;
      const lives = (id: number) => sim.enemies.some((e) => e.id === id && e.alive) || sim.meteors.some((m) => m.id === id && !m.burst);
      if (g && g !== last) { if (g === prev && sim.time - lastT < 2 && lives(last)) pingPong++; if (last) { prev = last; lastT = sim.time; } last = g; }
      sim.events.length = 0;
      if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
      if (sim.specialReady && sim.useSpecial()) specials++;
      if (!Number.isFinite(sim.main.x + sim.main.z + sim.main.hp + sim.mana)) nan = true;
    }
    if (!sim.over) hang = true;
    runs++; if (sim.over === 'win') wins++;
    switchRate = Math.max(switchRate, sim.main.switches / Math.max(1, sim.time));
    res.push(`${seed}: ${sim.over ?? 'HÄNGT'} ${sim.time.toFixed(0)} s, ${specials}× Spezial`);
  }
  ok(!nan && !hang, `${HEROES[id].name}: ${res.join(' · ')}`);
  ok(pingPong <= 2, `${HEROES[id].name}: kein Hin und Her bei der Zielwahl (${pingPong}× A → B → A binnen 2 s in 4 Läufen; Wechsel, während das alte Ziel noch lebte: höchstens ${(switchRate * 60).toFixed(1)} je Minute)`);
}
// Messung beim Bau (Gespräch 10): UMA 3/4, PIP 4/4, BORK 4/4 – die Schwelle lässt einem Helden einen schlechten Seed
ok(wins >= runs - 2, `zusammen ${wins}/${runs} Siege`);

console.log(`\nhelden-check: ${good} gut, ${bad} schlecht`);
process.exit(bad ? 1 : 0);
