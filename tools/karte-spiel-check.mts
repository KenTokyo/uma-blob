/** Gespräch 8, Schritt 2: die eigene Karte wird im Spiel gespielt – ohne Browser geprüft.
 * - Werkskarte: identische Läufe (ohne `karte`, mit `karte: null`, und nach einem Lauf auf einer eigenen Karte wieder mit null) – gleiche
 *   Fingerabdrücke für die Seeds von tools/sim-check.mts; layout.ts nach dem Zurückwechseln exakt wie beim Laden.
 * - kleine Karte 12×14 und große 48×60 laufen durch (Sieg oder Niederlage, keine NaN, Gegner nie außerhalb, nie auf Wasser außer Fliegern).
 * - Moor bremst, Eis rutscht, Gift schadet (mit `by` = GROUND_BY, die Kampfanalyse nennt es), Spawnpunkte werden die Gruppen der Stufen,
 *   Karte ohne Spawns / ohne Landeplatz läuft trotzdem, Wasser ist kein freier Platz.
 * Aufruf: node tools/karte-spiel-check.mts */
import * as L from '../src/game/layout.ts';
import { GROUND_BY, Sim } from '../src/game/sim.ts';
import { freeSpot } from '../src/game/encounters.ts';
import { FANGPFLANZE, STRAHLSTEIN, leereKarte, malen, sanitizeKarte, setzeObjekt, werkskarte, neuesObjekt, ZELLE, halfOf, type Karte, type KartenObjekt } from '../src/game/karte.ts';
import { karteFuer, layoutAus, spieleKarte } from '../src/game/kartenspiel.ts';
import { WERK_STATIONEN } from '../src/game/stationen.ts';
import { Sammler } from '../src/game/kampfanalyse.ts';

let failed = 0, passed = 0;
const ok = (cond: unknown, msg: string) => { if (cond) passed++; else { failed++; console.log(`✗ ${msg}`); } };
const snap = () => JSON.stringify({ hx: L.HALF_X, hz: L.HALF_Z, land: L.LANDING, pond: L.POND, cat: L.CATERPILLAR, met: L.METEORS, pl: L.SPORE_PLANTS, st: L.STALKS, bo: L.BOULDERS, ob: L.OBSTACLES, stones: L.RADIANT_STONES, snares: L.SNARE_PLANTS, deko: L.DEKO, sec: L.SECRETS, sp: L.SPAWNS, grid: L.GRID, key: L.LAYOUT_KEY, pondOn: L.HAS_POND, catOn: L.HAS_CATERPILLAR });
const WERK = snap();

// ---------------------------------------------------------------- driving a run (like tools/sim-check.mts)
interface Lauf { sim: Sim; fp: string; bad: string[]; hurtGround: number; secs: number }
function lauf(sim: Sim, helps: boolean, max = 600, watch = false): Lauf {
  const dt = 1 / 60;
  let t = 0, hurtGround = 0;
  const bad: string[] = [];
  const log: string[] = [];
  while (!sim.over && t < max) {
    sim.step(dt); t += dt;
    for (const ev of sim.events.splice(0)) {
      if (ev.e === 'levelup' || ev.e === 'stage' || ev.e === 'meteor' || ev.e === 'swarm' || ev.e === 'kill') log.push(`${ev.e}@${sim.time.toFixed(2)}`);
      if (ev.e === 'hurt' && ev.by === GROUND_BY) hurtGround += ev.amount;
    }
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    const b = sim.main;
    if (helps && b.hp / b.max < 0.5) sim.heal();
    if (helps && sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (watch && bad.length < 6) {
      for (const u of [...sim.blobs, ...sim.enemies]) {
        if (!Number.isFinite(u.x) || !Number.isFinite(u.z)) bad.push(`NaN bei ${u.id} @${sim.time.toFixed(1)}`);
      }
      for (const e of sim.enemies) {
        if (!e.alive || e.dummy) continue;
        if (Math.abs(e.x) > L.HALF_X - 0.79 || Math.abs(e.z) > L.HALF_Z - 0.79) bad.push(`${e.sp} ${e.id} außerhalb (${e.x.toFixed(2)}, ${e.z.toFixed(2)}) @${sim.time.toFixed(1)}`);
        if (!e.def.flies && L.isWater(e.x, e.z)) bad.push(`${e.sp} ${e.id} steht im Wasser (${e.x.toFixed(2)}, ${e.z.toFixed(2)}) @${sim.time.toFixed(1)}`);
      }
      for (const u of sim.blobs) if (u.alive && !sim.flying && L.isWater(u.x, u.z)) bad.push(`Blob ${u.id} steht im Wasser @${sim.time.toFixed(1)}`);
    }
  }
  const fp = `${sim.over}|${sim.time.toFixed(4)}|L${sim.level}|k${sim.kills}|${JSON.stringify(sim.damage)}|${sim.blobs.map((b) => `${b.x.toFixed(5)},${b.z.toFixed(5)},${b.hp}`).join(';')}|${log.join(' ')}`;
  return { sim, fp, bad, hurtGround, secs: t };
}

// ---------------------------------------------------------------- maps for the checks
const put = (k: Karte, o: Partial<KartenObjekt> & { typ: KartenObjekt['typ']; cx: number; cz: number }) => { ok(setzeObjekt(k, { ...neuesObjekt(o.typ, o.cx, o.cz, k), ...o } as KartenObjekt), `Objekt ${o.typ} gesetzt (${o.cx},${o.cz})`); };
function rechteck(k: Karte, x0: number, z0: number, x1: number, z1: number, boden: Parameters<typeof malen>[3]) {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) malen(k, x, z, boden, 1);
}
function kleineKarte(): Karte {
  const k = leereKarte(12, 14);
  rechteck(k, 1, 2, 3, 5, 'wasser');
  rechteck(k, 8, 3, 10, 4, 'moor');
  rechteck(k, 4, 8, 5, 9, 'gift');
  rechteck(k, 7, 9, 9, 11, 'eis');
  put(k, { typ: 'spawn', cx: 6, cz: 3, arten: ['zwick', 'falter'], anzahl: 3, stufe: 1 });
  put(k, { typ: 'spawn', cx: 2, cz: 8, arten: ['spucker'], anzahl: 2, stufe: 2 });
  put(k, { typ: 'spawn', cx: 9, cz: 6, arten: ['panzer', 'heiler'], anzahl: 2, stufe: 3 });
  put(k, { typ: 'felsen', cx: 4, cz: 3, groesse: 'gross' });
  put(k, { typ: 'sporenpflanze', cx: 10, cz: 1 });
  put(k, { typ: 'meteor', cx: 1, cz: 11, artefakt: 'glut' });
  put(k, { typ: 'geheimnis', cx: 10, cz: 12, aussehen: 'truhe', sichtbarkeit: 'halb' });
  return k;
}
function grosseKarte(): Karte {
  const k = leereKarte(48, 60);
  // a lake in the middle, a river, swamps, ice, lava
  rechteck(k, 18, 22, 29, 33, 'wasser');
  rechteck(k, 2, 40, 40, 41, 'wasser');
  rechteck(k, 5, 5, 14, 12, 'moor');
  rechteck(k, 33, 6, 44, 14, 'eis');
  rechteck(k, 34, 46, 40, 52, 'gift');
  rechteck(k, 6, 48, 14, 54, 'sand');
  rechteck(k, 20, 4, 28, 10, 'fels');
  for (let i = 0; i < 12; i++) put(k, { typ: 'spawn', cx: 3 + ((i * 7) % 42), cz: 3 + ((i * 11) % 52), arten: (['zwick', 'falter', 'spucker', 'panzer', 'heiler', 'nippel'] as const).slice(i % 4, (i % 4) + 2), anzahl: 2 + (i % 4), stufe: ((i % 3) + 1) as 1 | 2 | 3 });
  put(k, { typ: 'spawn', cx: 23, cz: 27, arten: ['zwick'], anzahl: 3, stufe: 1 }); // in the lake: pulled onto the shore
  for (let i = 0; i < 20; i++) put(k, { typ: i % 3 ? 'felsen' : 'stengel', cx: 2 + ((i * 13) % 44), cz: 2 + ((i * 17) % 56), groesse: (['klein', 'mittel', 'gross'] as const)[i % 3] });
  for (let i = 0; i < 6; i++) put(k, { typ: 'sporenpflanze', cx: 4 + i * 7, cz: 18 });
  for (let i = 0; i < 10; i++) put(k, { typ: 'deko', cx: 3 + i * 4, cz: 36, art: i % 2 ? 'blume' : 'busch' });
  put(k, { typ: 'raupe', cx: 24, cz: 14 });
  for (const [cx, cz, a] of [[6, 30, 'sterne'], [42, 30, 'glut'], [24, 55, 'zeit'], [10, 20, 'sterne']] as const) put(k, { typ: 'meteor', cx, cz, artefakt: a });
  return k;
}

// ---------------------------------------------------------------- 1. the factory map: identical runs
const SEEDS = [[7, false], [11, false], [3, true], [21, true], [42, true]] as const;
const vorher = SEEDS.map(([s, h]) => lauf(new Sim(s), h).fp);
ok(snap() === WERK, 'Werkskarte: Läufe ohne Karte ändern layout.ts nicht');
const mitNull = SEEDS.map(([s, h]) => lauf(new Sim(s, { karte: null }), h).fp);
ok(vorher.every((f, i) => f === mitNull[i]), 'Werkskarte: karte null = ohne Karte (gleicher Fingerabdruck je Seed)');
// a run on an own map in between, then back
const klein = kleineKarte();
lauf(new Sim(5, { karte: klein }), true, 60);
ok(Math.abs(L.HALF_X - 6 * ZELLE) < 1e-9 && Math.abs(L.HALF_Z - 7 * ZELLE) < 1e-9 && L.LAYOUT_KEY.startsWith('karte:12x14'), `kleine Karte setzt das Feld (HALF ${L.HALF_X} × ${L.HALF_Z})`);
const danach = SEEDS.map(([s, h]) => lauf(new Sim(s, { karte: null }), h).fp);
ok(snap() === WERK, 'Wechsel Karte → Werkskarte setzt layout.ts exakt zurück');
ok(vorher.every((f, i) => f === danach[i]), 'Werkskarte nach einer eigenen Karte: gleiche Läufe wie vorher');
ok(L.HALF_X === L.weit(16.5) && L.HALF_Z === L.weit(20.5) && L.HALF_X === 21.45 && L.HALF_Z === 26.65 && L.GRID === null && L.HAS_POND && L.HAS_CATERPILLAR && !L.isWater(L.POND.x, L.POND.z) && L.LAYOUT_KEY === 'werk', 'Werkskarte: Grenzen 21,45 × 26,65 (Gespräch 7: 16,5 × 20,5 um 30 % weiter), kein Raster, Teich und Raupe da');
console.log(`✓ Werkskarte: ${SEEDS.length} Seeds gleich (${vorher.map((f) => f.split('|').slice(0, 3).join(' ')).join(' · ')})`);
// the editor's factory map plays too (its grid has the pond as water cells)
{
  const r = lauf(new Sim(7, { karte: werkskarte() }), true, 600, true);
  ok(r.sim.over, `Werkskarte als eigene Karte läuft durch (${r.sim.over ?? 'hängt'} nach ${r.secs.toFixed(0)} s)`);
  ok(!r.bad.length, `Werkskarte als eigene Karte: ${r.bad.join('; ')}`);
  console.log(`✓ Werkskarte im Raster: ${r.sim.over} nach ${r.secs.toFixed(0)} s, ${r.sim.kills} besiegt`);
}

// ---------------------------------------------------------------- 2. small and big map play through
for (const [name, karte, seeds] of [['klein 12×14', kleineKarte(), [5, 9]], ['groß 48×60', grosseKarte(), [7, 13]]] as const) {
  for (const seed of seeds) {
    for (const helps of [true, false]) {
      const sim = new Sim(seed, { karte });
      const { halfX, halfZ } = halfOf(karte);
      ok(L.HALF_X === halfX && L.HALF_Z === halfZ, `${name}: Feldgrenzen folgen der Karte`);
      const r = lauf(sim, helps, 900, true);
      ok(r.sim.over === 'win' || r.sim.over === 'lose', `${name} seed ${seed}: läuft durch (${r.sim.over ?? 'HÄNGT'} nach ${r.secs.toFixed(0)} s)`);
      ok(!r.bad.length, `${name} seed ${seed}: ${r.bad.join('; ')}`);
      console.log(`✓ ${name} seed ${seed} ${helps ? 'mit Hilfe' : 'allein   '}: ${r.sim.over} nach ${r.secs.toFixed(0)} s · Level ${r.sim.level} · ${r.sim.kills} besiegt · Giftboden ${r.hurtGround} LP`);
    }
  }
}

// ---------------------------------------------------------------- 3. spawn places make the stage groups
{
  const k = kleineKarte();
  const sim = new Sim(5, { karte: k });
  const g = sim.mapDef.stages.map((s) => s.groups.map((gr) => `${gr.list.join('+')}:L${gr.level}`));
  ok(g[0].join() === 'zwick+falter+zwick:L1' && g[1].join() === 'spucker+spucker:L2' && g[2].join() === 'panzer+heiler:L3', `Spawnpunkte → Gruppen der Stufen (${JSON.stringify(g)})`);
  const first = sim.enemies.filter((e) => e.alive && !e.unique && !e.dummy);
  ok(first.length === 3 && first.every((e) => e.level === 1), `Stufe 1 steht beim Start (${first.length} Gegner)`);
  // guardians stay, pulled onto the map
  const gds = sim.mapDef.stages.flatMap((s) => s.guardians);
  ok(gds.length > 0 && gds.every((gd) => Math.abs(gd.x) <= L.HALF_X && Math.abs(gd.z) <= L.HALF_Z && !L.isWater(gd.x, gd.z)), `Wächter bleiben und stehen auf der Karte (${gds.length})`);
  // a spawn in the lake is pulled onto the shore
  const big = grosseKarte();
  const s2 = new Sim(7, { karte: big });
  const all = s2.mapDef.stages.flatMap((s) => s.groups);
  const nSp = big.objekte.filter((o) => o.typ === 'spawn').length;
  ok(nSp >= 10 && all.length === nSp && all.every((gr) => !L.isWater(gr.x, gr.z)), `große Karte: ${nSp} Spawnpunkte → ${all.length} Gruppen, keine im Wasser`);
  ok(L.isWater(0.75, 3) && !L.isWater(freeSpot(0.75, 3).x, freeSpot(0.75, 3).z), 'freeSpot meidet Wasser-Kästchen');
  // the planet's profile still acts on the spawn groups: Glutklumpen (or any planet) is shaped by its own profile (factor 1 = same)
  const s3 = new Sim(5, { karte: k, planet: 'moosmond' });
  ok(JSON.stringify(s3.mapDef.stages[0].groups) === JSON.stringify(sim.mapDef.stages[0].groups), 'Moosmond-Profil ändert die Spawn-Gruppen nicht');
}

// ---------------------------------------------------------------- 4. map without spawns, without landing
{
  const ohne = leereKarte(14, 16);
  const s = new Sim(3, { karte: ohne });
  const n = s.mapDef.stages.reduce((a, st) => a + st.groups.length, 0);
  ok(n === 8 && s.mapDef.stages.flatMap((st) => st.groups).every((g) => Math.abs(g.x) <= L.HALF_X - 1.5 && Math.abs(g.z) <= L.HALF_Z - 1.5), `ohne Spawns: die 8 Gruppen der Werkskarte, auf die Karte gezogen (${n})`);
  const r = lauf(s, true, 900, true);
  ok(r.sim.over, `ohne Spawns läuft durch (${r.sim.over ?? 'HÄNGT'} nach ${r.secs.toFixed(0)} s)`);
  ok(!r.bad.length, `ohne Spawns: ${r.bad.join('; ')}`);
  // raw, unsanitized: no landing at all (landeplatzOf falls back), and a sanitized map without one gets one
  const roh: Karte = { an: true, breite: 12, hoehe: 14, boden: Array.from({ length: 14 }, () => 'g'.repeat(12)), objekte: [] };
  const r2 = lauf(new Sim(4, { karte: roh }), true, 900, true);
  ok(r2.sim.over && !r2.bad.length && Number.isFinite(L.LANDING.x), `ohne Landeplatz läuft durch (${r2.sim.over ?? 'HÄNGT'}, Landung bei ${L.LANDING.x}, ${L.LANDING.z})`);
  const san = sanitizeKarte({ breite: 12, hoehe: 14, objekte: [] })!;
  ok(san.objekte.some((o) => o.typ === 'landeplatz'), 'bereinigte Karte bekommt einen Landeplatz');
  console.log(`✓ ohne Spawns: ${r.sim.over} nach ${r.secs.toFixed(0)} s · ohne Landeplatz: ${r2.sim.over} nach ${r2.secs.toFixed(0)} s`);
}

// ---------------------------------------------------------------- 5. ground effects
/** a map of one ground everywhere (the landing cell stays walkable), one enemy far up the field */
function flaeche(boden: Parameters<typeof malen>[3]): Karte {
  const k = leereKarte(16, 30);
  rechteck(k, 0, 0, 15, 29, boden);
  put(k, { typ: 'spawn', cx: 8, cz: 2, arten: ['zwick'], anzahl: 1, stufe: 1 });
  return k;
}
/** how far the blob walks in `secs` from the landing towards the far enemy */
function weg(k: Karte, secs: number) {
  const sim = new Sim(1, { karte: k });
  const b = sim.main, x0 = b.x, z0 = b.z;
  for (let t = 0; t < secs; t += 1 / 60) sim.step(1 / 60);
  return { d: Math.hypot(b.x - x0, b.z - z0), sim };
}
{
  const gras = weg(flaeche('gras'), 2).d, moor = weg(flaeche('moor'), 2).d, sand = weg(flaeche('sand'), 2).d, eis = weg(flaeche('eis'), 0.4).d, gras04 = weg(flaeche('gras'), 0.4).d;
  ok(moor < gras * 0.7, `Moor bremst (${moor.toFixed(2)} m statt ${gras.toFixed(2)} m in 2 s)`);
  ok(sand < gras * 0.97 && sand > moor, `Sand bremst etwas (${sand.toFixed(2)} m)`);
  ok(eis < gras04 * 0.8, `Eis rutscht: der Blob kommt langsamer in Fahrt (${eis.toFixed(2)} m statt ${gras04.toFixed(2)} m in 0,4 s)`);
  console.log(`✓ Boden: 2 s Gras ${gras.toFixed(2)} m · Moor ${moor.toFixed(2)} m · Sand ${sand.toFixed(2)} m · 0,4 s Gras ${gras04.toFixed(2)} m · Eis ${eis.toFixed(2)} m`);
  // ice keeps an enemy sliding (it has a slide) only on ice
  const iceSim = weg(flaeche('eis'), 3).sim;
  ok((iceSim as unknown as { slide: Map<number, unknown> }).slide.size > 0, 'Eis: Gegner rutschen');
  // poison: the blob loses life with its own source, the fight analysis names it
  const gift = flaeche('gift');
  const sim = new Sim(2, { karte: gift });
  const sammler = new Sammler(false);
  let hurt = 0, by = 0;
  const hp0 = sim.main.hp, e0 = sim.enemies.find((e) => e.alive && !e.unique)!, ehp0 = e0.hp;
  for (let t = 0; t < 3; t += 1 / 60) {
    sim.step(1 / 60);
    for (const ev of sim.events) if (ev.e === 'hurt' && ev.by === GROUND_BY) { hurt += ev.amount; by = ev.by; }
    sammler.feed(sim, sim.events);
    sim.events.length = 0;
  }
  ok(hurt >= 15 && by === GROUND_BY && sim.main.hp < hp0, `Gift schadet dem Blob mit eigener Quelle (${hurt} LP in 3 s, by ${by})`);
  ok(e0.hp < ehp0, `Gift schadet auch Gegnern (${ehp0} → ${e0.hp})`);
  const l = sammler.jetzt();
  const boden = l?.erlitten.find((x) => x.name === 'Gift-/Lavaboden');
  ok(boden && boden.sum === hurt, `Kampfanalyse nennt den Giftboden (${boden?.sum ?? 0} LP)`);
  console.log(`✓ Gift: ${hurt} LP am Blob in 3 s (by ${by}), Gegner ${ehp0} → ${e0.hp}, Kampfanalyse „${boden?.name}“ ${boden?.sum}`);
  // water: walkers never on it, the blob's fliers may cross (checked in the runs above); the shore makes obstacles
  const lay = layoutAus(kleineKarte());
  ok(lay.extra.length > 0 && lay.extra.every((o) => o.low), `Wasserufer sind niedrige Hindernisse (${lay.extra.length})`);
  // secrets: the list for step 3
  const s2 = new Sim(5, { karte: kleineKarte() });
  ok(s2.secrets.length === 1 && s2.secrets[0].def.aussehen === 'truhe' && !s2.secrets[0].found && Math.abs(s2.secrets[0].x - (10.5 * ZELLE - 6 * ZELLE)) < 1e-9, `sim.secrets: ${JSON.stringify(s2.secrets.map((s) => [s.id, s.x, s.z]))}`);
}

// A pulse must hit both sides without counting as a player attack. The plant slows only a moving blob.
{
  const gras = weg(flaeche('gras'), 1), schnell = weg(flaeche('schnell'), 1), zaeh = weg(flaeche('zaeh'), 1), moor = weg(flaeche('moor'), 1);
  const tempo = (s: Sim) => s.enemies.find((e) => !e.unique && !e.dummy)!.speedNow;
  ok(schnell.d > gras.d * 1.35 && zaeh.d < moor.d * 0.8, 'Schnellboden beschleunigt den Blob, Zähboden bremst stärker als Moor');
  ok(tempo(schnell.sim) > tempo(gras.sim) * 1.35 && tempo(zaeh.sim) < tempo(moor.sim) * 0.8, 'Beide Tempofelder wirken auch auf laufende Gegner');
  const k = flaeche('gras');
  put(k, { typ: 'strahlstein', cx: 7, cz: 26 });
  put(k, { typ: 'strahlstein', cx: 9, cz: 26 });
  put(k, { typ: 'strahlstein', cx: 7, cz: 2 });
  put(k, { typ: 'fangpflanze', cx: 8, cz: 25 });
  const sim = new Sim(1, { karte: k }), b = sim.main, e = sim.enemies.find((v) => !v.unique && !v.dummy)!;
  const hp = b.hp, ehp = e.hp;
  const frames = (n: number) => { for (let i = 0; i < n; i++) sim.step(1 / 60); };
  frames(59);
  ok(sim.events.some((v) => v.e === 'stoneWarning') && b.hp === hp && e.hp === ehp, 'Strahlsteine warnen vor dem ersten Schaden');
  ok(sim.events.some((v) => v.e === 'snare') && Math.hypot(b.vx, b.vz) < gras.d / 2, 'Fangpflanze bremst den vorbeilaufenden Blob');
  frames(1);
  ok(b.hp === hp - 2 * STRAHLSTEIN.schaden && sim.events.some((v) => v.e === 'radiate' && v.stone), 'Zwei Steine im Radius verursachen doppelten Schaden');
  ok(e.hp === ehp - STRAHLSTEIN.schaden && !sim.topHit, 'Strahlung trifft Gegner unabhängig von den Angriffen des Spielers');
  const p = L.SNARE_PLANTS[0];
  sim.events.length = 0;
  frames(59);
  Object.assign(b, p);
  e.hp = 1; Object.assign(e, L.RADIANT_STONES[2]);
  frames(1);
  ok(!e.alive && sim.events.some((v) => v.e === 'kill' && v.id === e.id), 'Ein Stein kann einen Gegner besiegen');
  ok((b.snaredUntil ?? 0) < sim.time && Math.hypot(b.vx, b.vz) > gras.d, 'Das Festhalten endet wieder');
  const atPlant = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { Object.assign(b, p); frames(1); } };
  atPlant(FANGPFLANZE.pause - 2);
  ok(!sim.events.some((v) => v.e === 'snare'), 'Nach dem Loslassen ist die Pflanze noch in der Pause');
  atPlant(1);
  ok(sim.events.filter((v) => v.e === 'snare').length === 1, 'Erst nach der Pause greift dieselbe Pflanze erneut');
  const still = new Sim(1, { karte: k });
  still.live = { god: false, rate: 0 };
  still.gmRemoveAll();
  Object.assign(still.main, p);
  still.step(1 / 60);
  ok(!still.events.some((v) => v.e === 'snare'), 'Ein ruhender Blob löst die Fangpflanze nicht aus');
  still.main.x = 0; still.main.z = 0;
  for (let i = 0; i < 60; i++) still.step(1 / 60);
  ok(still.main.hp === still.main.max && !still.events.some((v) => v.e === 'radiate'), 'Außerhalb der Kreise bleibt der Blob unversehrt');
}

// The generated template and the one that enters the fight must keep a safe landing after cleaning.
{
  const valid = WERK_STATIONEN.every(({ planet, id }) => {
    const k = karteFuer(planet, id)!, l = layoutAus(k);
    return !!l.stones.length && !!l.snares.length && k.boden.some((r) => r.includes('t')) && k.boden.some((r) => r.includes('z'))
      && [...l.stones, ...l.snares].every((p) => Math.hypot(p.x - l.landing.x, p.z - l.landing.z) > STRAHLSTEIN.radius)
      && JSON.stringify(k) === JSON.stringify(sanitizeKarte(k));
  });
  ok(valid, `Interaktive Elemente und sichere Landung auf ${WERK_STATIONEN.length} Stationskarten`);
}

spieleKarte(null);
ok(snap() === WERK, 'am Ende wieder die Werkskarte');
console.log(failed ? `\n✗ ${failed} von ${passed + failed} Prüfungen fehlgeschlagen` : `\n✓ Karte im Spiel: alle ${passed} Prüfungen in Ordnung`);
process.exit(failed ? 1 : 0);
