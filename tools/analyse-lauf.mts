/** Testdurchlauf mit Messungen (Auftrag 001, Gespräch 6) – kopflos, nur lesend, ändert nichts am Spiel.
 *
 * Aufruf:  node tools/analyse-lauf.mts            (Tabellen)
 *          node tools/analyse-lauf.mts --json     (zusätzlich alle Einzelwerte als JSON)
 *
 * Bewusst NICHT in `pnpm check`: das ist eine Messung, keine Prüfung.
 *
 * Was hier läuft: die echte Spiellogik `Sim` (src/game/sim.ts) – dazu eine Nachbildung der Bildschleife aus
 * src/game/game.ts (`update`, `onEvent`, `sights`), damit Zeitlupe nach dem Level-up, Trefferstopps, Kamerafahrten (Teich, Raupe,
 * Schwarm) und die Vorführung nach jeder Wahl (Encore, 3,4 s) mitgezählt werden. Die Nachbildung liest nur; Zahlen stammen aus
 * game.ts (Zeilen stehen dabei) – ändert sich game.ts, muss sie mitziehen.
 *
 * Annahmen „Spieler ohne Eingriff“:
 * - Level-up: das Spiel wählt NIE von selbst (src/ui/hud.ts levelUp wartet auf einen Tipp). Wir nehmen wie tools/sim-check.mts
 *   immer die erste Karte (`offers()[0]`), sofort sobald sie tippbar ist. Die Wahl selbst kostet am Bildschirm mindestens 1,18 s
 *   (Karten erst nach 750 ms tippbar + 430 ms Abflug, hud.ts levelUp) – die zählen wir getrennt, die Denkzeit des Spielers gar nicht.
 * - Kein Heilen, kein Teilen, kein Befehl (Befehl bleibt 'nah'), kein Antippen eines Ziels.
 * - Teich-Geschenk (game.ts sights: +40 LP nach 16 s oder wenn die Kamera nahe am Teich ist) wird nachgebildet; die Kamera kennen
 *   wir nicht, wir nehmen den Blob-Abstand < 8,5 als Ersatz.
 * - Fabrik-Begegnungen und Fabrik-Aliens (kein localStorage → keine Änderungen aus der Werkstatt des Game Masters).
 */
import { Sim, type Ev, type Offer } from '../src/game/sim.ts';
import { CATERPILLAR, POND } from '../src/game/layout.ts';

const STEP = 1 / 60;          // game.ts:30
const MAX_SIM = 600;          // Abbruch nach 10 Spielminuten
const INTRO_FIRST = 2.7 + 1.15 + 1.35; // game.ts:32 TOUR + intro FALL + 1,35 bis 'play' (game.ts intro) – erster Start mit Rundflug
const INTRO_AGAIN = 1.15 + 1.35;       // „Nochmal spielen“: restart() → start(false), ohne Rundflug
const PICK_MIN = 0.75 + 0.43;          // hud.ts levelUp: tippbar nach 750 ms, done() 430 ms nach dem Tipp
const BLOB_REACH = 0.8;                // sim.ts fighterStep: Blob läuft, solange gap > 0,8 (ohne Schere)

interface Opts { seed: number; game: boolean; speed?: number; frame?: number; simDt?: number; sim?: Sim; each?: (sim: Sim) => void }
interface Run {
  seed: number; over: string; sim: number; wall: number; picksWall: number; encoreWall: number; cineWall: number;
  level: number; kills: number; remaining: number; minHp: number;
  aggro: number; contact: number; attack: number; hit: number; hurt: number; levelup: number; mutation: number; mutationPart: string;
  wallContact: number; wallHit: number; wallLevelup: number; wallMutation: number;
  levelups: number[]; picks: string[]; stages: number[]; longestIdle: number; idleAt: number; steps: number; fp: string;
}

const NaN_ = Number.NaN;

/** one run. `game`: with the picture loop of game.ts (frames, speed, slow-motion, hit-stops, camera rides), else plain steps like sim-check */
function run(o: Opts): Run {
  const sim = o.sim ?? new Sim(o.seed);
  const speed = o.speed ?? 1, frame = o.frame ?? 1 / 60, dt = o.simDt ?? STEP;
  const r: Run = {
    seed: o.seed, over: '', sim: 0, wall: 0, picksWall: 0, encoreWall: 0, cineWall: 0, level: 1, kills: 0, remaining: 0, minHp: 1,
    aggro: NaN_, contact: NaN_, attack: NaN_, hit: NaN_, hurt: NaN_, levelup: NaN_, mutation: NaN_, mutationPart: '',
    wallContact: NaN_, wallHit: NaN_, wallLevelup: NaN_, wallMutation: NaN_,
    levelups: [], picks: [], stages: [], longestIdle: 0, idleAt: 0, steps: 0, fp: '',
  };
  let phase = 'play' as 'play' | 'encore'; // widened on purpose: the closures change it
  let wall = 0, acc = 0, slow = 0, hitStop = 0, lastAction = 0;
  let cine = null as { t: number; dur: number } | null;
  const seen = new Set<string>();
  const evCount: Record<string, number> = {};
  const set = (k: 'aggro' | 'contact' | 'attack' | 'hit' | 'hurt' | 'levelup', w?: 'wallContact' | 'wallHit' | 'wallLevelup') => {
    if (!Number.isNaN(r[k])) return;
    r[k] = sim.time;
    if (w) r[w] = wall;
  };

  const onEvent = (ev: Ev) => {
    evCount[ev.e] = (evCount[ev.e] ?? 0) + 1;
    if (sim.encore) { if (ev.e === 'hit' && o.game) hitStop = Math.max(hitStop, 0.055); return; }
    switch (ev.e) {
      case 'attack': set('attack'); break;
      case 'hit':
        if (!ev.dummy && ev.amount > 0) { set('hit', 'wallHit'); markAction(); }
        // game.ts onEvent 'hit': Tackle 0,055 · Flügel 0,03 · Krit 0,07 (Zeilen 368/378/380), Meteor ohne
        if (o.game && sim.enemies.some((e) => e.id === ev.id)) {
          if (ev.source === 'tackle') hitStop = Math.max(hitStop, 0.055);
          else if (ev.source === 'fluegel') hitStop = Math.max(hitStop, 0.03);
          if (ev.crit) hitStop = Math.max(hitStop, 0.07);
        }
        break;
      case 'hurt': set('hurt'); markAction(); break;
      case 'kill': if (o.game) hitStop = Math.max(hitStop, 0.05); break;   // game.ts:416
      case 'slam': if (o.game) hitStop = Math.max(hitStop, 0.08); break;   // game.ts:498
      case 'meteor': if (o.game) hitStop = 0.09; break;                    // game.ts:609
      case 'levelup': set('levelup', 'wallLevelup'); r.levelups.push(sim.time); if (o.game) slow = 0.7; break; // game.ts:688
      case 'stage': r.stages.push(sim.time); break;
      case 'swarm': if (o.game) { seen.add('worm'); cine = { t: 0, dur: 2.2 }; } break; // game.ts:679-681
    }
  };
  function markAction() {
    const gap = sim.time - lastAction;
    if (gap > r.longestIdle) { r.longestIdle = gap; r.idleAt = lastAction; }
    lastAction = sim.time;
  }
  const pick = () => {
    const offer: Offer = sim.offers()[0];
    r.picks.push(offer.kind === 'wert' ? `+${offer.perk}` : offer.kind === 'stufe' ? `${offer.part}${offer.to}` : offer.part);
    if (offer.kind === 'neu' && Number.isNaN(r.mutation)) { r.mutation = sim.time; r.wallMutation = wall + PICK_MIN; r.mutationPart = offer.part; }
    r.picksWall += PICK_MIN;
    sim.choose(offer);
    sim.startEncore(offer.kind === 'wert' ? 'tackle' : offer.part);
    phase = 'encore';
  };
  const watch = () => {
    r.steps++;
    o.each?.(sim);
    for (const ev of sim.events.splice(0)) onEvent(ev);
    if (sim.encore) return;
    for (const b of sim.blobs) {
      if (!b.alive) continue;
      for (const e of sim.enemies) {
        if (!e.alive || e.dummy) continue;
        if (e.aggro) set('aggro');
        const gap = Math.hypot(e.x - b.x, e.z - b.z) - b.r - e.r;
        if (gap <= BLOB_REACH || e.state === 'windup') set('contact', 'wallContact');
      }
    }
    r.minHp = Math.min(r.minHp, sim.main.hp / sim.main.max);
  };
  // game.ts sights(): pond gift and the caterpillar ride (camera approximated by the blob)
  const sights = () => {
    const m = sim.main;
    if (sim.time < 5 || sim.splitLeft > 0 || sim.pending > 0 || sim.over) return;
    if (!seen.has('pond') && (Math.hypot(m.x - POND.x, m.z - POND.z) < 8.5 || sim.time > 16)) { seen.add('pond'); sim.gift(40); cine = { t: 0, dur: 2.2 }; return; }
    if (!seen.has('worm') && Math.hypot(m.x - CATERPILLAR.x, m.z - CATERPILLAR.z) < 8.5) { seen.add('worm'); cine = { t: 0, dur: 2 }; }
  };

  if (!o.game) {
    // plain: like tools/sim-check.mts (pick at once, no picture loop)
    while (!sim.over && sim.time < MAX_SIM) {
      sim.step(dt); wall += dt;
      if (sim.encore) r.encoreWall += dt;
      watch();
      if (!sim.encore && phase === 'encore') phase = 'play';
      if (sim.pending > 0 && !sim.encore) pick();
    }
  } else {
    while (!sim.over && sim.time < MAX_SIM) {
      wall += frame;
      if (phase === 'encore' && !sim.encore) phase = 'play';
      if (phase === 'encore') r.encoreWall += frame;
      if (phase === 'play' && cine) {
        cine.t += frame; r.cineWall += frame;
        if (cine.t >= cine.dur) cine = null;
        continue;
      }
      let k = phase === 'encore' ? 1 : speed;
      if (slow > 0) { slow -= frame; k *= 0.22; }
      if (hitStop > 0) { hitStop -= frame; k *= 0.06; }
      acc = Math.min(acc + frame * k, STEP * 8);
      while (acc >= STEP && !(phase === 'play' && cine)) {
        acc -= STEP;
        sim.step(STEP);
        watch();
        if (phase === 'encore' && !sim.encore) phase = 'play';
      }
      if (phase === 'play' && sim.pending > 0 && slow <= 0 && !sim.over && sim.splitLeft <= 0) pick();
      if (phase === 'play' && !cine) sights();
    }
  }
  r.over = sim.over ?? 'Abbruch';
  r.sim = sim.time; r.wall = wall; r.level = sim.level; r.kills = sim.kills; r.remaining = sim.remaining;
  const m = sim.main;
  r.fp = `${r.over}|t=${sim.time.toFixed(4)}|L${sim.level}|k${sim.kills}|hp${m.hp.toFixed(2)}|x${m.x.toFixed(3)},${m.z.toFixed(3)}|xp${sim.xp}|dna${sim.dna}|${Object.entries(evCount).sort().map(([a, b]) => a + b).join(',')}`;
  return r;
}

// ---------------------------------------------------------------- helpers
const fin = (xs: number[]) => xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
const median = (xs: number[]) => { const s = fin(xs); if (!s.length) return NaN_; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const stat = (xs: number[]) => { const s = fin(xs); return s.length ? [s[0], median(s), s[s.length - 1]] : [NaN_, NaN_, NaN_]; };
const row = (name: string, xs: number[], note = '') => {
  const [a, b, c] = stat(xs);
  const miss = xs.length - fin(xs).length;
  return `| ${name} | ${f1(a)} | ${f1(b)} | ${f1(c)} | ${miss ? `${miss}× nie ` : ''}${note} |`;
};
const out: string[] = [];
const say = (s = '') => { out.push(s); console.log(s); };

// ---------------------------------------------------------------- 1) 12 seeds with the picture loop at 1×
const SEEDS = [1, 2, 3, 5, 7, 11, 13, 21, 42, 77, 101, 2026];
const runs = SEEDS.map((seed) => run({ seed, game: true }));

say(`# Analyse-Lauf: ${SEEDS.length} Seeds, Bildschleife wie game.ts, Tempo 1×, 60 Bilder/s, erste Karte, ohne Heilen/Teilen\n`);
say('Spielzeit = Sim-Zeit (sim.time, läuft nur im Kampf, nicht in Vorführung/Kamerafahrt/Wahl). Bildschirm = Zeit ab „Kampf beginnt“ inkl. Zeitlupe, Trefferstopps, Kamerafahrten, Vorführungen und Mindest-Wahlzeit, ohne Intro und Denkzeit.\n');
say('| Messgröße (s) | Min | Median | Max | Hinweis |');
say('|---|---|---|---|---|');
say(row('Erster Gegner wird wach (aggro) – Spielzeit', runs.map((r) => r.aggro)));
say(row('Erster Gegnerkontakt (Abstand ≤ 0,8 oder Gegner holt aus) – Spielzeit', runs.map((r) => r.contact)));
say(row('Erster Gegnerkontakt – Bildschirm', runs.map((r) => r.wallContact)));
say(row('Erste Angriffsbewegung des Blobs (Event attack) – Spielzeit', runs.map((r) => r.attack), 'auch auf Meteor'));
say(row('Erster Treffer mit Schaden durch den Blob – Spielzeit', runs.map((r) => r.hit)));
say(row('Erster Treffer – Bildschirm', runs.map((r) => r.wallHit)));
say(row('Erster Schaden am Blob – Spielzeit', runs.map((r) => r.hurt)));
say(row('Erste Spielerentscheidung (1. Level-up) – Spielzeit', runs.map((r) => r.levelup)));
say(row('Erste Spielerentscheidung – Bildschirm', runs.map((r) => r.wallLevelup), '+ Intro 5,2 s beim ersten Start'));
say(row('Erste sichtbare Mutation am Blob – Spielzeit', runs.map((r) => r.mutation)));
say(row('Erste sichtbare Mutation – Bildschirm', runs.map((r) => r.wallMutation), 'inkl. 1,18 s Mindest-Wahl'));
say(row('Abstand 1.→2. Level-up – Spielzeit', runs.map((r) => (r.levelups.length > 1 ? r.levelups[1] - r.levelups[0] : NaN_))));
say(row('Längster Abstand zwischen zwei Level-ups – Spielzeit', runs.map((r) => Math.max(...r.levelups.slice(1).map((t, i) => t - r.levelups[i])))));
say(row('Letztes Level-up bis Run-Ende – Spielzeit', runs.map((r) => r.sim - (r.levelups.at(-1) ?? 0))));
say(row('Längste Strecke ohne Treffer/Schaden – Spielzeit', runs.map((r) => r.longestIdle)));
say(row('Run-Dauer – Spielzeit', runs.map((r) => r.sim)));
say(row('Run-Dauer – Bildschirm (ohne Intro/Denkzeit)', runs.map((r) => r.wall)));
say(row('  davon Vorführungen (Encore)', runs.map((r) => r.encoreWall)));
say(row('  davon Kamerafahrten', runs.map((r) => r.cineWall)));
say(row('  davon Mindest-Wahlzeit', runs.map((r) => r.picksWall)));
say(row('Anzahl Level-ups', runs.map((r) => r.levelups.length)));
say(row('Niedrigste LP in % (Zahl, keine Sekunden)', runs.map((r) => r.minHp * 100)));
say(row('Stufe 2 beginnt – Spielzeit', runs.map((r) => r.stages[0] ?? NaN_)));
say(row('Stufe 3 beginnt – Spielzeit', runs.map((r) => r.stages[1] ?? NaN_)));
say();
say('| Seed | Ende | Spielzeit | Bildschirm | Level | besiegt | Rest | min LP | 1. Kontakt | 1. Treffer | 1. Level-up | 1. Mutation | Stufen ab | Level-ups bei | Wahl |');
say('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of runs) say(`| ${r.seed} | ${r.over} | ${f1(r.sim)} | ${f1(r.wall)} | ${r.level} | ${r.kills} | ${r.remaining} | ${(r.minHp * 100).toFixed(0)} % | ${f1(r.contact)} | ${f1(r.hit)} | ${f1(r.levelup)} | ${f1(r.mutation)} (${r.mutationPart}) | ${r.stages.map(f1).join(', ')} | ${r.levelups.map((t) => t.toFixed(0)).join(', ')} | ${r.picks.join(', ')} |`);
const wins = runs.filter((r) => r.over === 'win').length, loses = runs.filter((r) => r.over === 'lose').length;
say(`\nErgebnis: ${wins}× Sieg, ${loses}× Tod, ${runs.length - wins - loses}× Abbruch nach ${MAX_SIM} s Spielzeit.`);

// ---------------------------------------------------------------- 2) death and restart, two runs in one process
say('\n## Tod und Neustart\n');
const again = SEEDS.map((seed) => run({ seed, game: true }));
const same = again.filter((r, i) => r.fp === runs[i].fp).length;
say(`- Dieselben ${SEEDS.length} Seeds ein zweites Mal im selben Prozess (neue Sim-Instanz je Lauf, wie restart() in game.ts): ${same}/${SEEDS.length} Fingerabdrücke gleich${same === SEEDS.length ? ' → kein Zustand sickert von Lauf zu Lauf durch.' : ' ✗ ABWEICHUNG'}`);
const dead = runs.find((r) => r.over === 'lose');
{
  // a finished Sim stands still: step() returns at once (sim.ts step: `if (this.over) return`)
  const s = new Sim(dead?.seed ?? SEEDS[0]);
  const r = run({ seed: dead?.seed ?? SEEDS[0], game: true, sim: s });
  const t0 = s.time, n0 = s.events.length;
  for (let i = 0; i < 600; i++) s.step(STEP);
  say(`- Nach dem Ende (Seed ${dead?.seed ?? SEEDS[0]}, ${r.over}) 10 s weiter step(): Zeit ${t0.toFixed(2)} → ${s.time.toFixed(2)}, neue Ereignisse ${s.events.length - n0} → die Sim steht nach Sieg/Tod still.`);
}
if (dead) say(`- Tod gemessen: Seed ${dead.seed} nach ${f1(dead.sim)} s Spielzeit, Level ${dead.level}, ${dead.remaining} Gegner übrig. Neustart-Intro ohne Rundflug: ${INTRO_AGAIN.toFixed(2)} s (erster Start ${INTRO_FIRST.toFixed(2)} s).`);
else say(`- In diesen Seeds stirbt der Blob ohne Eingriff nie.`);
{
  // forced death (test only, from outside): the blob's life is held at most 3 LP (it would heal itself up again otherwise);
  // then the same seed again in a fresh Sim must be the normal run
  const s = new Sim(SEEDS[0]);
  const r = run({ seed: SEEDS[0], game: true, sim: s, each: (q) => { for (const b of q.blobs) if (b.alive) b.hp = Math.min(b.hp, 3); } });
  const fresh = run({ seed: SEEDS[0], game: true });
  say(`- Tod erzwungen (Seed ${SEEDS[0]}, LP des Blobs im Test auf höchstens 3 gehalten): Ende „${r.over}“ nach ${f1(r.sim)} s Spielzeit, over=${s.over}, ${s.blobs.filter((b) => b.alive).length} Blob lebt, ${s.enemies.filter((e) => e.alive).length} Gegner stehen noch.`);
  say(`- Danach neue Sim mit demselben Seed (wie „Nochmal spielen“): ${fresh.fp === runs[0].fp ? 'identisch mit dem normalen Lauf → Neustart sauber' : '✗ weicht vom normalen Lauf ab'} (Level ${fresh.level}, ${fresh.over} nach ${f1(fresh.sim)} s).`);
}

// ---------------------------------------------------------------- 3) pause and double speed
say('\n## Pause und doppelte Geschwindigkeit\n');
const v = (label: string, opts: Omit<Opts, 'seed'>) => {
  const rs = SEEDS.map((seed) => run({ seed, ...opts }));
  const sameFp = rs.filter((r, i) => r.fp === runs[i].fp).length;
  say(`| ${label} | ${sameFp}/${SEEDS.length} | ${f1(median(rs.map((r) => r.sim)))} | ${f1(median(rs.map((r) => r.wall)))} | ${rs.filter((r) => r.over === 'win').length}/${rs.filter((r) => r.over === 'lose').length} | ${f1(median(rs.map((r) => r.levelup)))} |`);
  return rs;
};
say('| Variante | gleich wie 1×/60 Bilder | Median Spielzeit | Median Bildschirm | Sieg/Tod | Median 1. Level-up |');
say('|---|---|---|---|---|---|');
v('Bildschleife 1×, 60 Bilder/s (Bezug)', { game: true });
v('Bildschleife 1×, 30 Bilder/s', { game: true, frame: 1 / 30 });
v('Bildschleife 1×, 20 Bilder/s (dt-Deckel 0,05)', { game: true, frame: 0.05 });
v('Bildschleife 2×, 60 Bilder/s', { game: true, speed: 2 });
v('Bildschleife 2×, 30 Bilder/s', { game: true, speed: 2, frame: 1 / 30 });
v('Bildschleife 1,5×, 60 Bilder/s', { game: true, speed: 1.5 });
v('ohne Bildschleife, Schritt 1/60 (wie sim-check)', { game: false });
v('ohne Bildschleife, Schritt 1/30 (2× so große Schritte)', { game: false, simDt: 1 / 30 });
v('ohne Bildschleife, Schritt 1/120', { game: false, simDt: 1 / 120 });
// determinism of 2×: the same 2× run twice
const twoA = SEEDS.map((seed) => run({ seed, game: true, speed: 2 }).fp), twoB = SEEDS.map((seed) => run({ seed, game: true, speed: 2 }).fp);
say(`\n- 2× zweimal hintereinander: ${twoA.filter((f, i) => f === twoB[i]).length}/${SEEDS.length} gleich (deterministisch bei gleichem Seed und Tempo).`);

if ((globalThis as unknown as { process: { argv: string[] } }).process.argv.includes('--json')) console.log(JSON.stringify(runs, null, 1));
