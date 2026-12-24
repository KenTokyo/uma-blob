/** The GM test bar in a run (Gespräch 6, step 1) without a browser: the logic on real Sims (src/game/gmtest.ts) and the bar on the small stand-in for the
 * browser (tools/minidom.mts) with a stand-in game.
 *  - unverwundbar: the blob loses no life though it is hit often (blows, poison, bleeding come as events), nobody dies; off = exactly as before
 *  - Mutation sofort: through `sim.choose`, level by level up to the top, no level-up eaten, no life handed out
 *  - the same seed gives the same run, another seed another one; a typed seed is checked
 *  - without the GM: no button, nothing on the Sim; logged out in a run: the bar and its effect go
 *  - the bar builds itself, its buttons do their thing (tempo, switch, parts, seed), keys stay in it, nothing listens or runs after it is taken down
 *  - gmtest.css: braces, classes, the seed field's 16 px, loops only over transform/opacity; the hooks in game.ts / main.ts / sim.ts are there.
 * Step 2 (Gegner antippen, Boss-Phase, Angriff auslösen):
 *  - an enemy's values change only on that one enemy (never on the species table or its kin), inside their limits, and act at once; changes
 *    on and off (one per place, life and size follow, the 3D parts are rebuilt); the GM's values survive a workshop change of the species
 *  - phases by life thirds: phase 3 puts life below ⅓ and Wut comes, phase 2 lets Ruft Hilfe call, phase 1 ends the rage
 *  - "Angriff jetzt" and every move of a change bring the events of the fight (strike, hurt, shot, mend, stare/hypno, mod, spawn, kill, burst);
 *    the blob attacks with each part it has (attack + hit / slam / dive / shot / zap), pause or not
 *  - the bar: the list of the living, choosing by list and by a tap on the world (a tap beside one chooses nothing), the window and its
 *    buttons, the ring follows the chosen one and goes when it dies, closed / another run / logged out = nothing chosen, no tap taken
 * Step 5 (Testprofile): an enemy's changes for its whole kind (only plain ones, the workshop untouched, newcomers after their step); a profile
 *    saved and read again gives event for event the same run with the same seed (parts, kinds, boss phase); sanitize: limits, unknowns out,
 *    names, at most 30, one "Beim Start", stable twice and on 400 pieces of garbage; the store: rename, overwrite, delete, text out and in
 *    (garbage changes nothing), full, broken / refused / newer storage; the bar's section with its buttons and questions, "Für alle
 *    übernehmen", Laden with its seed, "Beim Start" once per new GM run – and nothing of it on a player's device.
 * Step 3 (Messung): the counters on real runs against the sums of the events, the Messung tab in the bar.
 * Step 4 (the real boss of the planet, src/game/boss.ts): "Boss jetzt rufen" → 'bossIntro', the entrance as long as in the run, the boss lives;
 *    "Phase 3" → 'bossPhase' index 2, life on the phase's mark, the phase's moves / pace / brood, the phase list one entry per phase, only
 *    forward; a phase by time keeps the life; every move of the phase (and the blow) set off despite its cool-down → 'bossTell' and 'bossAct',
 *    damage as in the fight; the Messung's own row for the boss against what really hit (blow vs. abilities, per move, per phase, its brood
 *    as its helpers, without brood = `stats.dealt`), kills = `sim.kills`; a player's run with a boss is the same with and without the counters;
 *    in the bar the section, the call, the phases, the moves, the boss's window with its real phases (a guardian keeps its thirds), the level-up
 *    choice and a planet without a boss; without the GM / logged out no boss button.
 * Step 6 (Gespräch 6 „Game Master hat alle Rechte“): an artefact given works as a found one (the set, one 'artefact' event, the Zeitperle's
 *    waits, the Sternenkranz's cuts counted by the Messung and the fight analysis as an artefact source, the Glutkern's bang) and is gone
 *    again when taken, one on its way comes neither twice nor back; "Alle geben"; jump to stage N lands exactly there for every later stage
 *    and the stage never sinks afterwards, only forward, the boss stage brings the boss; skip section by section (the swarm wave by wave),
 *    never the boss; level-up, life full; win: one 'win', the analysis ends as "Sieg" (a boss that never came not beaten), nothing after it;
 *    the same in a run of the script (src/game/ablauf.ts); a player's run is event for event the same; the profile keeps the artefacts (old
 *    profiles and stores load as ever, garbage cleaned and stable, the same run with the same seed); the bar's sections and buttons. */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: false, storage: true });
const { clock, store } = dom;
// the bar tells the HUD's slider with an input event: here the stand-in's event (Node's own cannot be given a target)
(globalThis as Record<string, unknown>).Event = FakeEvent;

const { Sim } = await import('../src/game/sim.ts');
const { SPECIES, PARTS, SOURCE_NAMES } = await import('../src/game/data.ts');
const { FIELDS, SHOOTER_MIN_RANGE } = await import('../src/game/aliens.ts');
const { MOD_NUMBERS } = await import('../src/game/sim.ts');
const T = await import('../src/game/gmtest.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const gm = await import('../src/ui/gm.ts');
const { mountGmTest } = await import('../src/ui/gmtest.ts');
type SimT = InstanceType<typeof Sim>;

/** a whole run without a picture, the way tools/sim-check.mts plays it (the first offer is taken); `each` looks at every step */
function play(sim: SimT, seconds = 600, each?: (s: SimT) => void) {
  const out: string[] = [];
  for (let t = 0; !sim.over && t < seconds; t += 1 / 60) {
    sim.step(1 / 60);
    for (const ev of sim.events.splice(0)) out.push(JSON.stringify(ev));
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    each?.(sim);
  }
  return out;
}
const count = (evs: string[], e: string) => evs.filter((s) => s.startsWith(`{"e":"${e}"`)).length;

// ---------------------------------------------------------------- unverwundbar
{
  const sim = new Sim(7);
  ok(sim.gm === undefined && sim.seed === 7, 'ein neuer Lauf: kein GM-Feld, der Seed ist gemerkt');
  const st = T.createGmTest();
  st.god = true;
  T.applyGmTest(sim, st, true);
  ok(T.isGod(sim), 'Schalter an: der Lauf ist unverwundbar');
  let drops = 0;
  const last = new Map<number, [number, number]>();
  const evs = play(sim, 600, (s) => {
    for (const b of s.blobs) {
      const was = last.get(b.id);
      if (b.alive && was && was[1] === b.max && b.hp < was[0] - 1e-9) drops++;
      last.set(b.id, [b.hp, b.max]);
    }
  });
  const hurt = count(evs, 'hurt');
  ok(hurt >= 30 && drops === 0, `UMA verliert trotz ${hurt} Treffern kein Leben (${drops}× gesunken)`);
  ok(count(evs, 'die') === 0 && sim.over !== 'lose', `niemand stirbt, der Lauf endet mit „${sim.over ?? 'läuft'}“`);
}
{
  // poison and bleeding: the Zwickkäfer with a Giftstachel, the Falterkäfer with Blutzwicker (live table, put back afterwards)
  const keep = { zwick: SPECIES.zwick.mods, falter: SPECIES.falter.mods };
  SPECIES.zwick.mods = ['gift']; SPECIES.falter.mods = ['blutzwicker'];
  const god = new Sim(11);
  god.gm = { god: true };
  let drops = 0, lastHp = god.main.hp, lastMax = god.main.max;
  const evs = play(god, 300, (s) => { const b = s.main; if (b.max === lastMax && b.hp < lastHp - 1e-9) drops++; lastHp = b.hp; lastMax = b.max; });
  const poison = count(evs, 'poison'), bleed = count(evs, 'bleed');
  ok(poison > 0 && bleed > 0 && drops === 0, `Gift (${poison}×) und Blutung (${bleed}×) kommen als Ereignisse, das Leben sinkt nicht`);
  const plain = new Sim(11);
  const pe = play(plain, 300);
  ok(count(pe, 'poison') > 0 && pe.some((s) => s.startsWith('{"e":"hurt"')), 'ohne Schalter tun Gift und Treffer weh wie immer (Gegenprobe)');
  SPECIES.zwick.mods = keep.zwick; SPECIES.falter.mods = keep.falter;
  if (keep.zwick === undefined) delete SPECIES.zwick.mods;
  if (keep.falter === undefined) delete SPECIES.falter.mods;
}
{
  // off is as before: a run with the field switched off and one that never had it are the same, step for step
  const a = new Sim(21), b = new Sim(21);
  b.gm = { god: false };
  const ea = play(a), eb = play(b);
  ok(ea.length > 100 && ea.join('\n') === eb.join('\n') && a.over === b.over && a.time === b.time, `aus = wie vorher: ${ea.length} Ereignisse gleich, beide „${a.over}“ nach ${a.time.toFixed(1)} s`);
  const c = new Sim(21);
  c.gm = { god: true };
  T.applyGmTest(c, T.createGmTest(), true);
  ok(c.gm === undefined, 'Schalter wieder aus: das Feld ist ganz fort');
  const d = new Sim(21);
  d.gm = { god: true };
  T.applyGmTest(d, { god: true }, false);
  ok(d.gm === undefined, 'abgemeldet: die Wirkung ist fort, auch wenn der Schalter noch an war');
}

// ---------------------------------------------------------------- Mutation sofort
{
  const sim = new Sim(5);
  let chosen = 0;
  const real = sim.choose.bind(sim);
  sim.choose = (o) => { chosen++; real(o); };
  sim.pending = 1;
  sim.main.hp = 50;
  const t0 = T.partLevel(sim, 'tackle');
  const o1 = T.grantPart(sim, 'tackle');
  ok(o1?.kind === 'stufe' && T.partLevel(sim, 'tackle') === t0 + 1 && chosen === 1, `Tackle: Stufe ${t0} → ${t0 + 1} über die echte Wahl (choose)`);
  ok(sim.pending === 1 && sim.main.hp === 50, 'dabei wird kein wartendes Level-up verbraucht und kein Leben geschenkt');
  while (T.grantPart(sim, 'tackle'));
  ok(T.partLevel(sim, 'tackle') === T.PART_MAX && T.grantPart(sim, 'tackle') === null && T.offerFor(sim, 'tackle') === null, `Grenze: Stufe ${T.PART_MAX} ist voll, mehr gibt es nicht`);
  const fresh = T.PART_IDS.find((p) => T.partLevel(sim, p) === 0)!;
  const o2 = T.grantPart(sim, fresh);
  ok(o2?.kind === 'neu' && T.partLevel(sim, fresh) === 1, `ein neues Teil (${fresh}) wächst mit Stufe 1`);
  T.grantPart(sim, fresh); T.grantPart(sim, fresh);
  ok(T.partLevel(sim, fresh) === 3 && T.grantPart(sim, fresh) === null, '… und steigt bis Stufe 3');
  const after = play(sim, 40);
  const uses = after.filter((s) => s.startsWith('{"e":"attack"') && s.includes(`"part":"${fresh}"`)).length;
  ok(uses > 0 && !sim.over, `der Lauf geht weiter, das neue Teil greift an (${uses}×)`);
}

// ---------------------------------------------------------------- the seed
{
  const a = play(new Sim(4242)), b = play(new Sim(4242)), c = play(new Sim(4243));
  ok(a.length > 100 && a.join('\n') === b.join('\n'), `gleicher Seed = gleicher Lauf (${a.length} Ereignisse gleich)`);
  ok(a.join('\n') !== c.join('\n'), 'ein anderer Seed gibt einen anderen Lauf');
  const seeds: [string, number | null][] = [['12345', 12345], [' 7 ', 7], ['0', null], ['-3', null], ['1.5', null], ['abc', null], ['', null], ['4294967295', 4294967295], ['4294967296', null], ['12345678901', null]];
  ok(seeds.every(([s, v]) => T.parseSeed(s) === v), 'Seed eintippen: nur Ziffern, 1 bis 4294967295');
}

// ---------------------------------------------------------------- step 2: an enemy's values (only that one)
type EvT = SimT['events'][number];
/** step a run for `sec` seconds and keep its events */
function run(sim: SimT, sec: number): EvT[] {
  const out: EvT[] = [];
  for (let t = 0; t < sec && !sim.over; t += 1 / 60) { sim.step(1 / 60); out.push(...sim.events.splice(0)); }
  return out;
}
const foe = (sim: SimT, id: number) => sim.enemies.find((e) => e.id === id)!;
/** put an enemy right next to the main blob (in reach of a blow) */
function beside(sim: SimT, e: SimT['enemies'][number], gap = 0.25) {
  const b = sim.main;
  e.x = b.x + b.r + e.r + gap; e.z = b.z; e.kx = e.kz = 0; e.hx = e.x; e.hz = e.z;
}
{
  const sim = new Sim(7);
  const [a, b] = sim.enemies.filter((e) => e.sp === 'zwick' && !e.tune);
  const table = { ...SPECIES.zwick };
  ok(a.def === SPECIES.zwick && b.def === SPECIES.zwick, 'zwei einfache Zwickkäfer lesen die gemeinsame Artentabelle');
  T.setStat(sim, a, 'dmg', 20); T.setStat(sim, a, 'speed', 4); T.setStat(sim, a, 'range', 1.2); T.setStat(sim, a, 'cd', 0.6);
  ok(a.def.dmg === 20 && a.def.speed === 4 && a.def.range === 1.2 && a.def.cd === 0.6, 'Schaden, Tempo, Reichweite, Angriffspause am einen Gegner geändert');
  ok(b.def === SPECIES.zwick && JSON.stringify(SPECIES.zwick) === JSON.stringify(table), 'der andere Zwickkäfer und die Artentabelle der Werkstatt bleiben, wie sie waren');
  ok(a.def.mods === SPECIES.zwick.mods && T.isEdited(a) && !T.isEdited(b), 'die Mutationsliste bleibt dieselbe (keine unnötig neu gebauten 3D-Teile)');
  ok(Math.abs(sim['speedOf'](a) / sim['speedOf'](b) - 4 / table.speed) < 1e-9, 'das neue Tempo gilt sofort im Kampf');
  // limits
  ok(T.setStat(sim, a, 'range', 999) === FIELDS.range.max && T.setStat(sim, a, 'range', -5) === FIELDS.range.min && T.setStat(sim, a, 'cd', 0.04) === FIELDS.cd.min, `Grenzen der Werkstatt: Reichweite ${FIELDS.range.min}–${FIELDS.range.max}, Pause ab ${FIELDS.cd.min}`);
  ok(T.setStat(sim, a, 'speed', 2.123) === 2.1 || T.setStat(sim, a, 'speed', 2.123) === 2.12, 'gerundet wie in der Werkstatt');
  ok(T.setStat(sim, a, 'dmg', NaN) === a.def.dmg && T.setStat(sim, a, 'dmg', Infinity) === a.def.dmg, 'keine Zahl ändert nichts');
  ok(T.setStat(sim, a, 'hp', 1e6) === a.max && T.setStat(sim, a, 'hp', 0) === 1 && T.setStat(sim, a, 'hp', -9) === 1, 'Leben: 1 bis zum Höchstwert');
  ok(T.setStat(sim, a, 'max', 1e9) === T.LIFE_MAX && T.setStat(sim, a, 'max', 0) === 1 && a.hp === 1, `Leben max: 1 bis ${T.LIFE_MAX}, sinkt es unter das Leben, sinkt das Leben mit`);
  T.setStat(sim, a, 'max', 200); T.setStat(sim, a, 'hp', 150);
  ok(a.max === 200 && a.hp === 150 && b.max === 45, 'Leben 150/200 am einen, der andere bleibt bei 45');
  ok(T.nudgeStat(sim, a, 'hp', 1) === 170 && T.nudgeStat(sim, a, 'hp', -1) === 150 && T.nudgeStat(sim, a, 'dmg', 1) === a.def.dmg, 'Plus/Minus: Leben in Zehnteln, Schaden in Schritten der Werkstatt');
  // the way of fighting
  T.setKind(sim, a, 'fern');
  ok(a.def.ranged === true && !a.def.healer && a.def.range >= SHOOTER_MIN_RANGE && T.kindOf(a) === 'fern' && !b.def.ranged, 'Kampfart Fernkampf: schießt, mit passender Reichweite, nur dieser');
  T.setKind(sim, a, 'nah');
  ok(!a.def.ranged && a.def.range < SHOOTER_MIN_RANGE && SPECIES.zwick.ranged === undefined, '… und zurück zum Nahkampf');
}
{
  // changes on and off
  const sim = new Sim(7);
  const [a, b] = sim.enemies.filter((e) => e.sp === 'zwick' && !e.tune);
  a.hp = 30; // of 45
  const ref = a.def.mods;
  ok(T.toggleMod(sim, a, 'platten') && T.foeMods(a).join() === 'platten' && a.def.mods !== ref, 'Panzerplatten an: nur an diesem, die Liste ist neu (die 3D-Teile ziehen nach)');
  ok(a.max === Math.round(45 * MOD_NUMBERS.platten) && Math.abs(a.hp / a.max - 30 / 45) < 0.02, `das Leben folgt wie bei der Werkstatt (${a.hp}/${a.max}, Anteil bleibt)`);
  ok(!b.def.mods && !SPECIES.zwick.mods, 'der andere und die Artentabelle tragen nichts');
  ok(T.toggleMod(sim, a, 'stacheln') && T.foeMods(a).join() === 'stacheln' && a.max === 45, 'Stacheln auf denselben Platz (Rücken) ersetzen die Platten, das Leben geht zurück');
  T.toggleMod(sim, a, 'riese');
  ok(Math.abs(a.r - b.r * MOD_NUMBERS.giant) < 1e-9, 'Riesenwuchs: er wird größer');
  ok(!T.toggleMod(sim, a, 'riese') && Math.abs(a.r - b.r) < 1e-9, '… aus: wieder so groß wie vorher');
  T.toggleMod(sim, a, 'wut'); T.setPhase(a, 3); run(sim, 0.1);
  ok(a.rage, 'mit Wut und wenig Leben glüht er');
  T.toggleMod(sim, a, 'wut');
  ok(!a.rage && !T.foeMods(a).includes('wut'), 'Wut aus: das Glühen endet sofort');
  T.toggleMod(sim, a, 'stacheln');
  ok(T.foeMods(a).length === 0 && a.def.mods === undefined, 'alle aus: keine Mutation mehr');
  ok(!T.toggleMod(sim, a, 'gibtsnicht' as never) && T.foeMods(a).length === 0, 'eine unbekannte Mutation tut nichts');
}
{
  // a workshop change of the species (refitEnemies) builds a guardian's values anew: the GM's go on again
  const sim = new Sim(7);
  const g = sim.enemies.find((e) => e.unique)!;
  T.setStat(sim, g, 'dmg', 33); T.toggleMod(sim, g, 'platten');
  const keep = SPECIES.zwick.speed;
  SPECIES.zwick.speed = keep + 0.5;
  sim.refitEnemies();
  const rebuilt = g.def.dmg !== 33;
  T.keepEdits(sim);
  ok(rebuilt && g.def.dmg === 33 && T.foeMods(g).includes('platten') && T.foeMods(g).includes('flink') && g.def.speed !== keep, 'Werkstatt ändert die Art mitten im Kampf: die GM-Werte des Wächters bleiben, das neue Tempo der Art gilt');
  SPECIES.zwick.speed = keep;
}

// ---------------------------------------------------------------- step 2: boss phase
{
  const sim = new Sim(7);
  const g = sim.enemies.find((e) => e.unique)!, z = sim.enemies.find((e) => e.sp === 'zwick' && !e.unique)!;
  ok(T.isBoss(g) && !T.isBoss(z) && T.phaseOf(g) === 1, `der Wächter „${g.unique!.name}“ gilt als Boss, ein einfacher Käfer nicht; voll = Phase 1`);
  const thirds = [[1, 1], [0.67, 1], [0.66, 2], [0.34, 2], [1 / 3, 2], [0.33, 3], [0.01, 3]] as const;
  ok(thirds.every(([k, p]) => { g.hp = g.max * k; return T.phaseOf(g) === p; }), 'Phasen nach Lebensdritteln: über ⅔ = 1, ⅓–⅔ = 2, unter ⅓ = 3');
  T.toggleMod(sim, g, 'wut');
  T.setPhase(g, 3);
  ok(T.phaseOf(g) === 3 && g.hp / g.max < 1 / 3 && g.hp / g.max < MOD_NUMBERS.rageBelow && g.hp >= 1, `Phase 3: Leben knapp unter ⅓ und unter Wuts 30 % (${g.hp}/${g.max})`);
  const ev = run(sim, 0.1);
  ok(ev.some((e) => e.e === 'mod' && e.mod === 'wut' && e.id === g.id) && g.rage, 'die Wut kommt wie im Kampf (Ereignis „mod: wut“)');
  T.setPhase(g, 1); run(sim, 0.1);
  ok(T.phaseOf(g) === 1 && !g.rage, 'Phase 1: Leben bei ⅚, die Wut endet');
  T.setPhase(g, 2);
  ok(T.phaseOf(g) === 2 && Math.abs(g.hp / g.max - 0.5) < 0.02 && g.aggro, 'Phase 2: Leben in der Mitte, er ist wach');
  // Ruft Hilfe hangs on 60 %: phase 2 lets it call
  T.toggleMod(sim, z, 'ruft');
  T.setPhase(z, 2);
  const before = sim.enemies.length, ev2 = run(sim, 0.1);
  const helper = sim.enemies.find((e) => e.mini && e.via === 'ruft');
  ok(ev2.some((e) => e.e === 'mod' && e.mod === 'ruft' && e.id === z.id) && !!helper && sim.enemies.length > before, 'Phase 2 beim Rufer: er ruft Hilfe, ein Helfer kommt');
  const one = new Sim(1);
  const tiny = one.enemies[0];
  tiny.max = 2; tiny.hp = 2;
  T.setPhase(tiny, 3);
  ok(tiny.hp === 1, 'ein Gegner mit 2 Leben: Phase 3 lässt ihm 1');
  T.fillLife(g);
  ok(g.hp === g.max, '„Leben voll“');
  T.killFoe(sim, g);
  const ke = sim.events.splice(0);
  ok(!g.alive && ke.some((e) => e.e === 'kill' && e.id === g.id && e.unique === g.unique!.name) && T.foeById(sim, g.id) === null, '„Töten“: der echte Tod (Ereignis mit Namen), danach ist er nicht mehr wählbar');
}

// ---------------------------------------------------------------- step 2: set off an attack
{
  const sim = new Sim(7);
  const z = sim.enemies.find((e) => e.sp === 'zwick' && !e.unique)!;
  ok(T.movesOf(z).join() === 'angriff', 'ein Käfer ohne Mutationen: nur „Angriff jetzt“');
  beside(sim, z); z.cd = 99;
  // Gespräch 10: UMAs Tackle landet jetzt schon nach 0,22 s und stößt den Käfer aus seiner Reichweite, bevor er zuschlägt – sie hält hier still
  sim.main.cds.tackle = 99;
  ok(T.triggerFoe(sim, z, 'angriff') === 'holt aus' && z.state === 'windup' && z.cd === 0 && z.aggro, 'Angriff jetzt: die Pause ist vorbei, er holt aus');
  const ev = run(sim, 0.7);
  ok(ev.some((e) => e.e === 'strike' && e.id === z.id) && ev.some((e) => e.e === 'hurt' && e.by === z.id), 'Schlag und Treffer kommen als Ereignisse (strike, hurt von ihm)');
  const sp = sim.enemies.find((e) => e.sp === 'spucker')!;
  sp.cd = 99;
  T.triggerFoe(sim, sp, 'angriff');
  const ev2 = run(sim, 0.7);
  ok(ev2.some((e) => e.e === 'strike' && e.id === sp.id) && ev2.some((e) => e.e === 'shot' && e.foe), 'ein Spucker schießt sofort (strike, shot)');
  // a healer heals a hurt ally
  const f = sim.enemies.find((e) => e.sp === 'falter')!;
  T.setKind(sim, z, 'heiler');
  f.x = z.x + 1; f.z = z.z; f.hp = 5;
  z.healCd = 99;
  T.triggerFoe(sim, z, 'angriff');
  const ev3 = run(sim, 0.1);
  ok(ev3.some((e) => e.e === 'mend' && e.from === z.id), 'als Heiler: „Angriff jetzt“ heilt sofort einen verletzten Verbündeten (mend)');
}
{
  const sim = new Sim(7);
  const [a, b, c] = sim.enemies.filter((e) => e.sp === 'zwick' && !e.unique);
  for (const m of ['hypnoblick', 'ruft', 'sprung', 'wut', 'explosion', 'teilen'] as const) T.toggleMod(sim, a, m);
  // one per place: Hypnoblick/Ruft/Wut/Explodiert/Teilen are all "Spezial" → only Teilen stays; Sprung is "Füße"
  ok(T.movesOf(a).join() === 'angriff,sprung,teilen', `Knöpfe nur für aktive Fähigkeiten, eine Mutation je Platz (${T.movesOf(a).join(', ')})`);
  T.toggleMod(sim, b, 'hypnoblick');
  beside(sim, b, 1);
  const st = T.triggerFoe(sim, b, 'hypnoblick');
  const e0 = sim.events.splice(0);
  ok(!!st && e0.some((e) => e.e === 'stare' && e.id === b.id) && b.stare > 0, 'Hypnoblick: er starrt sofort (Ereignis „stare“, Augen glühen)');
  const e1 = run(sim, 0.8);
  ok(e1.some((e) => e.e === 'hypno' && e.id === b.id && e.dazed) && sim.main.daze > 0, '… danach ist UMA geblendet (hypno), wie im Kampf');
  T.toggleMod(sim, c, 'ruft');
  c.called = true;
  T.triggerFoe(sim, c, 'ruft');
  const e2 = sim.events.splice(0);
  ok(e2.some((e) => e.e === 'mod' && e.mod === 'ruft' && e.id === c.id) && e2.some((e) => e.e === 'spawn') && sim.enemies.some((e) => e.mini && e.via === 'ruft'), 'Ruft Hilfe: Ruf und Helfer (auch wenn er schon gerufen hatte)');
  const d = sim.enemies.find((e) => e.sp === 'falter')!;
  T.toggleMod(sim, d, 'sprung');
  // Runde 3, Schritt 3: the leap is announced (mark where UMA stands), then it flies there (mod: sprung at the take-off)
  const d0 = Math.hypot(sim.main.x - d.x, sim.main.z - d.z);
  T.triggerFoe(sim, d, 'sprung');
  const e3 = sim.events.splice(0);
  const tell = e3.find((e) => e.e === 'sprung' && e.id === d.id && e.phase === 'ansage');
  let took = false;
  for (let i = 0; i < 70 && d.alive; i++) { sim.step(1 / 60); if (sim.events.splice(0).some((e) => e.e === 'mod' && e.mod === 'sprung' && e.id === d.id)) took = true; }
  const d1 = Math.hypot(sim.main.x - d.x, sim.main.z - d.z);
  ok(!!tell && tell.e === 'sprung' && Math.hypot(tell.tx - sim.main.x, tell.tz - sim.main.z) < 1.5 && took && (!d.alive || d1 < d0 - 1), `Sprung: Ansage mit Marke bei UMA, dann der Satz auf sie zu (mod: sprung; ${d0.toFixed(1)} → ${d1.toFixed(1)} m)`);
  const w = sim.enemies.find((e) => e.unique)!;
  T.toggleMod(sim, w, 'wut');
  T.triggerFoe(sim, w, 'wut');
  const e4 = run(sim, 0.1);
  ok(w.hp / w.max < MOD_NUMBERS.rageBelow && e4.some((e) => e.e === 'mod' && e.mod === 'wut' && e.id === w.id), 'Wut: Leben unter 30 %, die Wut kommt');
  T.toggleMod(sim, w, 'explosion');
  beside(sim, w, 0.2);
  const hpBefore = sim.main.hp;
  T.triggerFoe(sim, w, 'explosion');
  const e5 = sim.events.splice(0);
  ok(!w.alive && e5.some((e) => e.e === 'kill' && e.id === w.id) && e5.some((e) => e.e === 'mod' && e.mod === 'explosion') && e5.some((e) => e.e === 'burst' && e.foe) && e5.some((e) => e.e === 'hurt' && e.by === w.id) && sim.main.hp < hpBefore, 'Explodiert: er stirbt mit Knall, UMA in der Nähe nimmt Schaden');
  const ta = sim.enemies.find((e) => e.alive && e.sp === 'zwick' && !e.mini && e !== a && e !== b && e !== c) ?? a;
  if (!T.foeMods(ta).includes('teilen')) T.toggleMod(sim, ta, 'teilen');
  T.triggerFoe(sim, ta, 'teilen');
  const e6 = sim.events.splice(0);
  ok(!ta.alive && e6.some((e) => e.e === 'mod' && e.mod === 'teilen') && sim.enemies.filter((e) => e.alive && e.mini && e.via === 'teilen').length === 2, 'Teilt sich: er stirbt und zerfällt in zwei Mini-Käfer');
  const mini = sim.enemies.find((e) => e.alive && e.mini)!;
  T.toggleMod(sim, mini, 'explosion');
  ok(!T.movesOf(mini).includes('explosion'), 'ein Helfer stirbt ohne Knall: kein Knopf dafür');
  ok(T.triggerFoe(sim, ta, 'angriff') === null, 'ein toter Gegner tut nichts mehr');
  sim.over = 'lose';
  ok(T.triggerFoe(sim, mini, 'angriff') === null && T.triggerBlob(sim, 'tackle') === null, 'nach dem Ende des Laufs: nichts');
}
{
  // the blob: each part on the nearest target, its pause ignored
  const signs: Record<string, (e: EvT) => boolean> = {
    tackle: (e) => e.e === 'hit' && e.source === 'tackle', schere: (e) => e.e === 'hit' && e.source === 'schere', panzer: (e) => e.e === 'slam',
    sporen: (e) => e.e === 'shot' && !e.foe, fuehler: (e) => e.e === 'zap', rammfaust: (e) => e.e === 'hit' && e.source === 'rammfaust',
    stachelruecken: (e) => e.e === 'hit' && e.source === 'stachelruecken', sprungfuesse: (e) => e.e === 'dive', platzkapsel: (e) => e.e === 'hit' && e.source === 'platzkapsel',
  };
  // Auftrag 004: only the attacking parts have an attack button; the passive/utility mutations are granted but never attack
  const active = T.PART_IDS.filter((p) => p === 'tackle' || T.ACTION_DUR[p] > 0);
  const passive = T.PART_IDS.filter((p) => p !== 'tackle' && T.ACTION_DUR[p] === 0);
  const fine: string[] = [];
  for (const part of active) {
    const sim = new Sim(7);
    while (T.grantPart(sim, part));
    const z = sim.enemies.find((e) => e.sp === 'zwick' && !e.unique)!;
    beside(sim, z, part === 'sprungfuesse' || part === 'sporen' || part === 'fuehler' || part === 'stachelruecken' || part === 'platzkapsel' ? 1.5 : 0.2);
    z.max = z.hp = 999;
    sim.main.cds[part] = 99;
    const t = T.triggerBlob(sim, part);
    const e0 = sim.events.splice(0), ev = [...e0, ...run(sim, 1)];
    if (t === z && e0.some((e) => e.e === 'attack' && e.part === part && e.who === sim.main.id) && ev.some(signs[part])) fine.push(part);
  }
  ok(fine.length === active.length, `UMA greift mit jedem Angriffs-Teil sofort an, Pause hin oder her (${fine.join(', ')})`);
  const quietPassive: string[] = [];
  for (const part of passive) {
    const s = new Sim(7), before = T.partLevel(s, part);
    T.grantPart(s, part);
    const z = s.enemies.find((e) => e.sp === 'zwick' && !e.unique)!;
    beside(s, z, 0.2);
    if (T.partLevel(s, part) === before + 1 && T.triggerBlob(s, part) === null && !T.blobMoves(s).includes(part)) quietPassive.push(part);
  }
  ok(quietPassive.length === passive.length, `Passiv-/Nutzen-Mutationen (${quietPassive.join(', ')}) lassen sich geben, stehen aber nicht als Angriff in der Leiste`);
  const sim = new Sim(7);
  ok(T.blobMoves(sim).join() === [...sim.parts.keys()].join() && T.triggerBlob(sim, 'sporen') === null, 'nur Teile, die UMA hat');
  const g = sim.enemies.find((e) => e.unique)!;
  ok(T.blobTarget(sim, g.id) === g && T.blobTarget(sim) !== g, 'Ziel: der gewählte Gegner, sonst der nächste');
}
{
  // without the bar nothing of this happens: a run that never saw it plays as always (step for step, the same as one with a GM field off)
  const a = play(new Sim(33)), b = new Sim(33);
  T.keepEdits(b);
  ok(a.join('\n') === play(b).join('\n'), 'ein Lauf ohne GM-Änderungen bleibt Ereignis für Ereignis gleich');
  const src = read('src/game/sim.ts');
  const active = T.PART_IDS.filter((p) => p === 'tackle' || T.ACTION_DUR[p] > 0);
  const passive = T.PART_IDS.filter((p) => p !== 'tackle' && T.ACTION_DUR[p] === 0);
  const durs = Object.fromEntries([...src.matchAll(/startAction\(b, '(\w+)', target, ([\d.]+)\)/g)].map((m) => [m[1], Number(m[2])]));
  // Gespräch 10: der Tackle ist der Primärangriff des Helden (HeroFight.startMelee) – er dauert Ausholen + Nachfedern, je Held; der
  // erzwungene Tackle der Leiste muss genauso lange dauern wie der im Kampf
  const { HEROES, HERO_IDS, COMBAT } = await import('../src/game/helden.ts');
  const tackleDur = HERO_IDS.map((hero) => {
    const s = new Sim(7, { hero }), z = s.enemies.find((e) => e.sp === 'zwick' && !e.unique)!;
    beside(s, z, 0.2);
    s.events.length = 0;
    T.triggerBlob(s, 'tackle', z.id);
    const a = s.events.find((e) => e.e === 'attack' && e.part === 'tackle') as { dur: number } | undefined;
    return [hero, a?.dur, HEROES[hero].primary.windup + COMBAT.recover] as const;
  });
  ok(active.every((p) => p === 'tackle' || durs[p] === T.ACTION_DUR[p]) && passive.every((p) => durs[p] === undefined && T.ACTION_DUR[p] === 0) && tackleDur.every(([, got, want]) => got !== undefined && Math.abs(got - want) < 1e-9),
    `die Dauer jeder Angriffs-Attacke stimmt mit sim.ts überein, Passiv-Mutationen haben 0 s (Tackle je Held = Ausholen + Nachfedern: ${tackleDur.map(([h, got]) => `${h} ${got?.toFixed(2)} s`).join(', ')})`);
}

// ---------------------------------------------------------------- step 3: Schaden und Heilung live (the counters on real runs)
/** a run with the counters fed after every step (as game.ts does); `frame` steps per picture (1 = 1×, 2 = 2×); `each` after every step */
function measured(sim: SimT, seconds: number, meter: InstanceType<typeof T.GmMeter>, o: { frame?: number; noChoice?: boolean; each?: (s: SimT, evs: EvT[]) => void } = {}) {
  const all: EvT[] = [];
  const frame = o.frame ?? 1;
  // whole steps (a sum of 1/60 drifts): `seconds` of Sim time, in pictures of `frame` steps
  const steps = Math.round(seconds * 60);
  for (let n = 0; !sim.over && n < steps; n += frame) {
    for (let k = 0; k < frame && !sim.over; k++) {
      sim.step(1 / 60);
      meter.feed(sim, sim.events);
      const evs = sim.events.splice(0);
      all.push(...evs);
      o.each?.(sim, evs);
    }
    if (!o.noChoice && sim.pending > 0 && !sim.encore) { const off = sim.offers()[0]; sim.choose(off); sim.startEncore(off.kind === 'wert' ? 'tackle' : off.part); }
  }
  return all;
}
/** the sums straight from the events (what the counters must say) */
function sums(evs: EvT[]) {
  const by: Record<string, number> = {};
  let dealt = 0, crit = 0, hits = 0, taken = 0, heal = 0, kills = 0, helpers = 0, poison = 0, bleed = 0, mend = 0;
  for (const ev of evs) {
    if (ev.e === 'hit' && !ev.dummy) { dealt += ev.amount; hits++; by[ev.source] = (by[ev.source] ?? 0) + ev.amount; if (ev.crit) crit += ev.amount; }
    else if (ev.e === 'hurt' || ev.e === 'radiate') taken += ev.amount;
    else if (ev.e === 'poison') { taken += ev.amount; poison += ev.amount; }
    else if (ev.e === 'bleed') { taken += ev.amount; bleed += ev.amount; }
    else if (ev.e === 'heal') heal += ev.amount;
    else if (ev.e === 'mend') mend += ev.amount;
    else if (ev.e === 'kill') { if (ev.boss || ev.brood) continue; if (ev.xp > 0 || ev.dna > 0) kills++; else helpers++; }
  }
  return { by, dealt, crit, hits, taken, heal, kills, helpers, poison, bleed, mend };
}
const PARTS_NAME = (q: string) => (SOURCE_NAMES as Record<string, string>)[q] + (q === 'sterne' || q === 'glut' ? ' · Artefakt' : '');
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
{
  // a real run with poison, bleeding, spikes and the Heilen button: every counter against the sums of the events, per source
  const keep = { zwick: SPECIES.zwick.mods, falter: SPECIES.falter.mods, panzer: SPECIES.panzer.mods };
  SPECIES.zwick.mods = ['gift']; SPECIES.falter.mods = ['blutzwicker']; SPECIES.panzer.mods = ['stacheln', 'blutzwicker'];
  // Gespräch 10: ein Lauf „mit Hilfe“ – Heilen über helpBlob() (im Werk aus), die Spezialfähigkeit, sobald sie bereit ist
  const sim = new Sim(7, { blob: helpBlob() }), m = new T.GmMeter();
  let healed = 0, specials = 0;
  const evs = measured(sim, 240, m, { each: (s) => { if (s.specialReady && s.useSpecial()) specials++; if (s.time > 20 && s.main.hp < s.main.max * 0.7 && s.heal()) healed++; } });
  const x = sums(evs);
  const srcOk = T.SOURCE_IDS.every((q) => near(m.dealt[q]?.sum ?? 0, x.by[q] ?? 0));
  const specialHits = evs.filter((e) => e.e === 'hit' && 'hero' in e && e.hero).length;
  ok(x.dealt > 500 && near(m.dealtSum, x.dealt) && m.dealtN === x.hits && srcOk && specials > 0 && specialHits > 0,
    `ausgeteilt: ${T.num(m.dealtSum)} in ${m.dealtN} Treffern = Summe der 'hit'-Ereignisse, je Quelle gleich, Spezial ${specials}× mit ${specialHits} Treffern mitgezählt (${m.dealtRows().map(([q, r]) => `${q} ${T.num(r.sum)}`).join(', ')})`);
  ok(near(m.critSum, x.crit) && T.SOURCE_IDS.every((q) => (m.dealt[q]?.critSum ?? 0) <= (m.dealt[q]?.sum ?? 0)), `Krits: ${T.num(m.critSum)} = Summe der Krit-Treffer`);
  const eff = Object.values(sim.damage).reduce((n, v) => n + (v ?? 0), 0);
  ok(near(m.effSum, eff) && m.effSum <= m.dealtSum, `was das Leben der Gegner nahm (${T.num(m.effSum)}) = sim.damage, Überschuss ${T.num(m.dealtSum - m.effSum)}`);
  ok(x.taken > 50 && near(m.takenSum, x.taken) && near(m.takenKinds.gift ?? 0, x.poison) && near(m.takenKinds.blut ?? 0, x.bleed) && x.poison > 0 && x.bleed > 0,
    `erlitten: ${T.num(m.takenSum)} = 'hurt' + Gift (${x.poison}) + Blutung (${x.bleed}); Gift und Blutung getrennt gezählt`);
  const rows = m.takenRows();
  ok(near(rows.reduce((n, r) => n + r.sum, 0), m.takenSum) && rows.every((r) => near(T.SHARES.reduce((n, s) => n + r.share[s], 0) + (r.kinds.strahlung ?? 0) + (r.kinds.boden ?? 0) + (r.kinds.unbekannt ?? 0), r.sum)),
    `je Gegnerart: ${rows.map((r) => `${r.name} ${T.num(r.sum)}`).join(', ')} – zusammen alles, Anteile vollständig`);
  ok((m.takenKinds.stacheln ?? 0) > 0 && (m.takenKinds.unbekannt ?? 0) === 0, `Stacheln erkannt (${T.num(m.takenKinds.stacheln ?? 0)}), nichts „unbekannt“`);
  ok(healed > 0 && near(m.heal.heilen, x.heal) && x.heal > 0, `Heilung: „Heilen“ ${healed}× = ${T.num(m.heal.heilen)} wie die 'heal'-Ereignisse`);
  ok(m.kills === x.kills && m.helpers === x.helpers && m.kills === sim.kills, `besiegt: ${m.kills} (+${m.helpers} Helfer) wie die 'kill'-Ereignisse und sim.kills`);
  ok(near(m.time, sim.time) && near(m.rate(m.dealtSum), m.dealtSum / sim.time), `Kampfzeit ${T.num(m.time, 1)} s = Sim-Zeit (Vorführungen zählen nicht), Schaden/s ${T.num(m.rate(m.dealtSum), 1)}`);
  ok(near(m.buckets.reduce((n, v) => n + v, 0), m.dealtSum), 'die Schaden-je-Sekunde-Kurve summiert sich zum ganzen Schaden');
  const killed = [...m.foes.values()].filter((f) => f.died !== null && !f.mini);
  ok(killed.length >= m.kills && killed.every((f) => m.lifeOf(f).life >= 0 && (m.lifeOf(f).fight ?? 0) <= m.lifeOf(f).life + 1e-9), `je Gegner: Lebenszeit und Zeit vom ersten Treffer bis zum Tod (${killed.length} Tote)`);
  const sumFoeTaken = [...m.foes.values()].reduce((n, f) => n + f.taken, 0);
  ok(near(sumFoeTaken, m.dealtSum), 'was jeder Gegner bekam, ergibt zusammen den ausgeteilten Schaden');
  const text = m.summary();
  ok(text.includes('Kampfzeit') && text.includes('Ausgeteilt') && text.includes('Erlitten') && text.includes('Heilung') && text.includes('Gift') && !/NaN|undefined/.test(text), `Text-Zusammenfassung (${text.split('\n').length} Zeilen, ohne NaN)`);
  // reset: everything 0, then only what comes afterwards
  m.reset();
  ok(m.dealtSum === 0 && m.takenSum === 0 && m.healSum === 0 && m.kills === 0 && m.time === 0 && m.buckets.length === 0 && m.takenRows().length === 0, 'Zurücksetzen: alle Zähler auf 0, Kampfzeit 0');
  SPECIES.zwick.mods = keep.zwick; SPECIES.falter.mods = keep.falter; SPECIES.panzer.mods = keep.panzer;
  for (const k of ['zwick', 'falter', 'panzer'] as const) if (keep[k] === undefined) delete SPECIES[k].mods;
}
{
  // after a reset only what comes later counts; a new Sim (a new run, the same seed again) starts at 0 by itself
  const sim = new Sim(12), m = new T.GmMeter();
  measured(sim, 40, m);
  m.reset();
  const t0 = sim.time;
  const later = measured(sim, 40, m), x = sums(later);
  ok(x.dealt > 0 && near(m.dealtSum, x.dealt) && near(m.takenSum, x.taken) && near(m.time, sim.time - t0), `nach dem Zurücksetzen: nur was danach kam (${T.num(m.dealtSum)} ausgeteilt, ${T.num(m.takenSum)} erlitten in ${T.num(m.time, 1)} s Kampfzeit)`);
  const again = new Sim(12);
  m.feed(again, []);
  ok(m.sim === again && m.dealtSum === 0 && m.time === 0, 'gleicher Seed neu gestartet (neue Sim): die Zähler beginnen bei 0');
}
{
  // unverwundbar: the incoming damage is counted in full (the unprotected amount) and as "abgewehrt"
  const a = new Sim(11), b = new Sim(11);
  b.gm = { god: true };
  const ma = new T.GmMeter(), mb = new T.GmMeter();
  let firstA = 0, firstB = 0;
  const ea = measured(a, 60, ma, { each: (_s, evs) => { if (!firstA) firstA = (evs.find((e) => e.e === 'hurt') as { amount?: number } | undefined)?.amount ?? 0; } });
  const eb = measured(b, 240, mb, { each: (_s, evs) => { if (!firstB) firstB = (evs.find((e) => e.e === 'hurt') as { amount?: number } | undefined)?.amount ?? 0; } });
  const xb = sums(eb);
  ok(firstA > 0 && firstA === firstB, `der erste Treffer zählt mit und ohne Schalter gleich viel (${firstA}): der ungeschützte Betrag`);
  ok(xb.taken > 100 && near(mb.takenSum, xb.taken) && near(mb.blocked, mb.takenSum) && b.main.hp === b.main.max, `unverwundbar: ${T.num(mb.takenSum)} eingehender Schaden gezählt, ebenso viel „abgewehrt“, das Leben ist voll`);
  ok(ma.blocked === 0 && sums(ea).taken > 0, 'ohne Schalter: nichts „abgewehrt“');
  ok(mb.heal.sonst === 0 && mb.heal.regen === 0, 'unverwundbar: die Treffer erscheinen nicht als Heilung im LP-Verlauf');
}
{
  // the rate is per second of fight: 2× (two steps per picture, half the real time) gives the same numbers as 1×; a pause (no step) changes nothing.
  // (No level-up choice here: this loop would take it a step later at 2× and so play another run.)
  const one = new Sim(31), two = new Sim(31), m1 = new T.GmMeter(), m2 = new T.GmMeter();
  measured(one, 60, m1, { frame: 1, noChoice: true });
  // the same 60 s of fight: at 2× they pass in 30 s of real time (half as many pictures)
  measured(two, 60, m2, { frame: 2, noChoice: true });
  const real1 = 60, real2 = 30;
  ok(near(m1.dealtSum / real1 * 2, m2.dealtSum / real2) && near(m1.time, m2.time) && near(m1.dealtSum, m2.dealtSum) && near(m1.rate(m1.dealtSum), m2.rate(m2.dealtSum)) && near(m1.dpsNow(), m2.dpsNow()) && m1.rate(m1.dealtSum) > 0,
    `1× und 2× gleich: ${T.num(m1.time, 1)} s, ${T.num(m1.rate(m1.dealtSum), 2)}/s (jetzt ${T.num(m1.dpsNow(), 1)}/s)`);
  const t = m2.time, r = m2.rate(m2.dealtSum);
  for (let i = 0; i < 30; i++) m2.feed(two, []);
  ok(m2.time === t && m2.rate(m2.dealtSum) === r, 'Pause: keine Sim-Zeit, keine Änderung der Raten');
  const last = m1.buckets.slice(-METER_NOW_SEC());
  ok(m1.dpsNow() >= 0 && m1.dpsNow() <= Math.max(...m1.buckets) + 1e-9 && last.length > 0, 'Schaden/s der letzten Sekunden liegt im Rahmen der Kurve');
}
function METER_NOW_SEC() { return T.METER_NOW; }
{
  // the ways of an enemy: spikes, its bang, a helper it called (its damage counts for the caller), healing without an event
  const sim = new Sim(7), m = new T.GmMeter();
  m.feed(sim, []);
  const e = sim.enemies.find((v) => v.sp === 'zwick' && !v.unique)!;
  e.def = { ...e.def, mods: ['stacheln', 'explosion', 'ruft'] };
  e.max = e.hp = 400;
  beside(sim, e, 0.1);
  m.watch(e.id);
  T.triggerBlob(sim, 'tackle', e.id);
  measured(sim, 0.8, m);
  const f = m.foe(e.id)!;
  ok(f.taken > 0 && (f.kinds.stacheln ?? 0) > 0 && f.share.faehig > 0 && (f.uses['Stacheln'] ?? 0) > 0, `Stacheln: der Blob trifft (${T.num(f.taken)}), bekommt ${T.num(f.kinds.stacheln ?? 0)} zurück – als Fähigkeit gezählt`);
  T.triggerFoe(sim, e, 'ruft');
  const helper = sim.enemies.find((v) => v.mini && v.via === 'ruft')!;
  m.feed(sim, sim.events); sim.events.length = 0;
  ok(!!helper && m.foe(helper.id)?.parent === e.id, '„Ruft Hilfe“: der Helfer gehört zu dem, der ihn rief');
  const before = f.share.faehig;
  // the helper's blow: it stands right by the blob and winds up now
  beside(sim, helper, 0.05);
  // Gespräch 10: UMAs Tackle (12 Schaden, Aufprall nach 0,22 s) würde den Helfer (12 Leben) erlegen, bevor er zuschlägt – sie hält still
  sim.main.cds.tackle = 99;
  T.triggerFoe(sim, helper, 'angriff');
  const hb = sim.blobs[0].hp;
  measured(sim, 0.7, m);
  ok((f.kinds.helfer ?? 0) > 0 && f.share.faehig > before, `sein Helfer trifft: ${T.num(f.kinds.helfer ?? 0)} zählt beim Rufer als Fähigkeit (Leben ${T.num(hb)} → ${T.num(sim.blobs[0].hp)})`);
  beside(sim, e, 0.1);
  const takenBefore = m.takenSum;
  T.killFoe(sim, e);
  m.feed(sim, sim.events); sim.events.length = 0;
  ok((f.kinds.explosion ?? 0) > 0 && m.takenSum > takenBefore && f.died !== null && m.watched.includes(e.id), `Explosion beim Tod: ${T.num(f.kinds.explosion ?? 0)} als Fähigkeit, Tod gemerkt (${T.foeVerdict(f)})`);
  // healing without an event: a present of the world (sim.gift) shows in the life
  const b = sim.main;
  b.hp = Math.max(1, b.hp - 40);
  m.feed(sim, []);
  const sonst = m.heal.sonst, got = sim.gift(25);
  m.feed(sim, []);
  ok(got > 0 && near(m.heal.sonst - sonst, got, 1e-6), `Heilung ohne Ereignis (Geschenk ${got}) erscheint als „Sonstiges (aus LP-Verlauf)“`);
  // the poison / lava ground of a map: its own row, nobody's ability
  const { GROUND_BY } = await import('../src/game/sim.ts');
  const before2 = m.takenSum;
  m.feed(sim, [{ e: 'hurt', who: b.id, amount: 3, x: b.x, z: b.z, dx: 0, dz: 0, by: GROUND_BY }]);
  ok(m.takenKinds.boden === 3 && m.takenBy.get('boden')?.sum === 3 && m.takenSum === before2 + 3 && !m.takenKinds.unbekannt, 'Gift-/Lava-Boden einer Karte: eigene Zeile „Boden“, nicht „unbekannt“');
}

// ---------------------------------------------------------------- step 4: the real boss of the planet (src/game/boss.ts, played by sim.ts)
const { BOSS_TIMES } = await import('../src/game/boss.ts');
const { BOSS_MOVES } = await import('../src/game/sim.ts');
{
  const sim = new Sim(31);
  sim.gm = { god: true };
  ok(!!sim.boss && sim.boss.state === 'warten' && !!sim.bossSet && T.canCallBoss(sim) && T.bossFoe(sim) === null, `ein Lauf mit Boss (${sim.boss?.name}): er wartet, „Boss jetzt rufen“ geht`);
  ok(T.bossPhaseTo(sim, 2) === null && T.triggerBossMove(sim, 0) === null && T.bossPhaseBlock(sim, 2) === 'der Boss ist noch nicht da', 'vor seinem Auftritt: keine Phase, kein Angriff');
  run(sim, 2);
  ok(T.callBoss(sim) && sim.boss!.state === 'auftritt' && sim.swarmed && sim.events.some((v) => v.e === 'bossIntro'), 'gerufen: bossIntro, er tritt auf (der Rest der Stufen fällt weg, wie beim Ruf der Live-Leiste)');
  ok(Math.abs(sim.boss!.t - BOSS_TIMES.AUFTRITT) < 1e-9 && !T.canCallBoss(sim) && !T.callBoss(sim), `der Auftritt dauert wie im Lauf (${BOSS_TIMES.AUFTRITT} s); schon unterwegs: kein zweiter Ruf`);
  sim.events.length = 0;
  const arr = run(sim, BOSS_TIMES.AUFTRITT + 0.1);
  const e = T.bossFoe(sim)!;
  ok(!!e && e.alive && e.boss === true && arr.some((v) => v.e === 'bossArrive' && v.id === e.id) && sim.boss!.phase === 0 && T.isPlanetBoss(e) && !T.isBoss(e), 'er bricht hervor (bossArrive), lebt, Phase 1; er ist der Planeten-Boss, kein Wächter');
  ok(T.livingFoes(sim)[0] === e, 'in der Liste der Lebenden steht er ganz oben');
  // Phase 3: the Sim's own change of phase
  const S = sim.bossSet!, P = S.phasen[2], before = sim.boss!.stats.phases.length;
  ok(T.bossPhaseBlock(sim, 0) === 'er ist schon in dieser Phase', 'Phase 1 ist die laufende (Knopf aus)');
  const hp = T.bossPhaseTo(sim, 2);
  const pe = sim.events.filter((v) => v.e === 'bossPhase');
  ok(hp !== null && pe.length === 1 && pe[0].e === 'bossPhase' && pe[0].index === 2 && pe[0].of === sim.boss!.of && pe[0].name === P.name && sim.boss!.phase === 2 && sim.boss!.wandel === BOSS_TIMES.WANDEL,
    `„Phase 3“: ein bossPhase mit index 2 („${P.name}“), die Verwandlung beginnt`);
  ok(P.ausloeser.art === 'leben' && e.hp === Math.floor(e.max * P.ausloeser.wert / 100), `Leben auf die Marke der Phase (${P.ausloeser.wert} % → ${e.hp}/${e.max})`);
  const ph = sim.boss!.stats.phases;
  ok(before === 1 && ph.length === 3 && ph[1].name === S.phasen[1].name && ph[1].dauer === 0 && ph[2].name === P.name && ph[0].dauer >= 0,
    'die Phasen-Liste bleibt eine Zeile je Phase (die übersprungene mit 0 s)');
  ok(sim.boss!.cds.length === P.faehigkeiten.length && sim.boss!.act === null, `die Fähigkeiten der Phase 3 (${P.faehigkeiten.map((f) => f.id).join(', ')}) mit frischen Abklingzeiten`);
  ok(T.bossPhaseTo(sim, 1) === null && T.bossPhaseBlock(sim, 1) === 'nur vorwärts' && T.bossPhaseTo(sim, 5) === null, 'zurück geht nicht (nur vorwärts), eine Phase, die es nicht gibt, auch nicht');
  ok(T.triggerBossMove(sim, 0) === null, 'während der Verwandlung kein Angriff (die Sim spielt dann keinen)');
  sim.events.length = 0;
  // the phase's values: pace and brood after the transformation, blow and ability strength
  let paced = 0, other = 0;
  const after: EvT[] = [];
  // Runde 3, Schritt 3: UMA steht 4 m weg (sonst hängt es am Zufall, ob sie gerade mitten im eigenen Tackle am Boss klebt und er gar nicht läuft)
  { const b = sim.main, d = Math.hypot(b.x - e.x, b.z - e.z) || 1; b.body = null; b.kx = b.kz = 0; b.x = e.x + ((b.x - e.x) / d) * (e.r + b.r + 4); b.z = e.z + ((b.z - e.z) / d) * (e.r + b.r + 4); }
  for (let t = 0; t < BOSS_TIMES.WANDEL + 4; t += 1 / 60) {
    sim.step(1 / 60); after.push(...sim.events.splice(0));
    if (sim.boss!.act === null && e.speedNow > 0) { if (Math.abs(e.speedNow - e.def.speed * P.tempo) < 1e-9) paced++; else other++; }
  }
  ok(sim.boss!.wandel === 0 && paced > 0 && other === 0, `nach der Verwandlung läuft er im Tempo der Phase 3 (× ${P.tempo}, ${paced} Schritte)`);
  const brood = after.filter((v) => v.e === 'bossBrood');
  ok(!P.brut.an || (brood.length > 0 && brood.every((v) => v.e === 'bossBrood' && v.sp === P.brut.sp)), `Brut der Phase 3 (${P.brut.an ? P.brut.sp : 'aus'}) kommt`);
  e.hp = e.max; // keep it alive for the moves (its life is no part of them)
  // set off: the blow and every ability of the phase
  const prey = sim.main;
  e.x = prey.x + prey.r + e.r + 0.2; e.z = prey.z;
  ok(T.triggerBossMove(sim, -1) === 'hieb' && sim.boss!.act?.kind === 'hieb' && Math.abs(sim.boss!.act.dmg - e.def.dmg * P.schaden) < 1e-9 && sim.events.some((v) => v.e === 'bossTell' && v.kind === 'hieb'),
    `Hieb (Grundangriff): bossTell, Schaden × Phase (${T.num(e.def.dmg * P.schaden, 1)})`);
  const hb = run(sim, BOSS_MOVES.hieb + 0.1);
  ok(hb.some((v) => v.e === 'bossAct' && v.kind === 'hieb') && hb.some((v) => v.e === 'hurt' && v.by === e.id), 'der Hieb landet (bossAct) und trifft UMA (hurt vom Boss)');
  for (let j = 0; j < P.faehigkeiten.length; j++) {
    const f = P.faehigkeiten[j];
    e.hp = e.max;
    sim.boss!.cds[j] = 99;
    sim.events.length = 0;
    const k = T.triggerBossMove(sim, j);
    const tell = sim.events.find((v) => v.e === 'bossTell');
    ok(k === f.id && tell?.e === 'bossTell' && tell.kind === f.id && sim.boss!.cds[j] === f.pause && Math.abs(sim.boss!.act!.dmg - f.schaden * sim.boss!.strength * P.schaden) < 1e-9,
      `${T.bossMoveName(f.id)} trotz Abklingzeit: bossTell „${f.id}“, Abklingzeit neu (${f.pause} s), Schaden wie im Kampf`);
    const evs = run(sim, BOSS_MOVES[f.id] + 0.1);
    ok(evs.some((v) => v.e === 'bossAct' && v.kind === f.id), `   … und es geschieht (bossAct „${f.id}“)`);
    run(sim, 3);
  }
  ok(T.bossMoves(sim).length === P.faehigkeiten.length + 1 && T.bossMoves(sim)[0].kind === 'hieb', 'die Knöpfe: Hieb und je Fähigkeit der laufenden Phase einer');
  const last = sim.boss!.of - 1;
  ok(T.bossPhaseBlock(sim, last) === 'er ist schon in dieser Phase', 'in der letzten Phase: nichts mehr vorwärts');
  T.killFoe(sim, e);
  ok(sim.boss!.state === 'tot' && T.bossFoe(sim) === null && T.bossPhaseTo(sim, 2) === null && T.triggerBossMove(sim, -1) === null && !T.canCallBoss(sim), 'besiegt: kein Ruf, keine Phase, kein Angriff mehr');
}
{
  // a phase that comes by time leaves the life as it is; a boss switched off: nothing to call
  const set = (await import('../src/game/boss.ts')).factoryBoss();
  set.phasen[1].ausloeser = { art: 'zeit', wert: 30 };
  const sim = new Sim(31, { boss: set });
  sim.gm = { god: true };
  T.callBoss(sim); run(sim, BOSS_TIMES.AUFTRITT + 0.1);
  const e = T.bossFoe(sim)!;
  e.hp = Math.round(e.max * 0.8);
  const was = e.hp;
  ok(T.bossPhaseLife(sim.bossSet!, e, 1) === null && T.bossPhaseTo(sim, 1) === was && e.hp === was && sim.boss!.phase === 1, `Phase über Zeit: das Leben bleibt (${was}/${e.max})`);
  const off = new Sim(31, { boss: false });
  ok(off.boss === null && !T.canCallBoss(off) && !T.callBoss(off) && T.bossPhaseBlock(off, 1) === 'kein Boss auf diesem Planeten' && T.bossMoves(off).length === 0, 'ohne Boss: nichts zu rufen, keine Phase, keine Züge');
}
{
  // Messung: the boss its own row – blow vs. abilities, per phase and per move, its brood as its helpers – against what really happened
  const sim = new Sim(31), m = new T.GmMeter();
  sim.gm = { god: true };
  // what really hit UMA: the move on its way (its effect step) or a shot of the boss, and the phase then (read from inside the Sim)
  let ctx = '';
  const truth: Record<string, number> = {}, perPhase: number[] = [];
  const s = sim as unknown as Record<string, (...a: unknown[]) => unknown>;
  const actStep = s.bossActStep.bind(sim), shotStep = s.shotStep.bind(sim), hurtBlob = s.hurtBlob.bind(sim);
  s.bossActStep = (e, A, ...r) => { ctx = (A as { kind: string }).kind; try { return actStep(e, A, ...r); } finally { ctx = ''; } };
  s.shotStep = (sh, ...r) => { const by = (sh as { by?: number }).by; ctx = by && by === sim.boss?.id ? 'salve' : ''; try { return shotStep(sh, ...r); } finally { ctx = ''; } };
  s.hurtBlob = (b, raw, x, z, by = 0, ...r) => {
    const B = sim.boss;
    const hp0 = sim.events.length;
    const out = hurtBlob(b, raw, x, z, by, ...r);
    const ev = sim.events.slice(hp0).find((v) => v.e === 'hurt');
    if (B && ev?.e === 'hurt' && by) {
      const f = sim.enemies.find((v) => v.id === by);
      const key = by === B.id ? (ctx || '?') : f?.brood ? 'brut' : '';
      if (key) { truth[key] = (truth[key] ?? 0) + ev.amount; perPhase[B.phase] = (perPhase[B.phase] ?? 0) + ev.amount; }
    }
    return out;
  };
  measured(sim, 3, m);
  T.callBoss(sim);
  measured(sim, 400, m);
  const row = m.takenRows().find((r) => r.key === 'boss');
  const B = sim.boss!;
  const name = (k: string) => (k === 'brut' ? 'Brut' : T.bossMoveName(k as never));
  const want = Object.fromEntries(Object.entries(truth).filter(([, v]) => v > 0).map(([k, v]) => [name(k), v]));
  ok(sim.over === 'win' && B.state === 'tot' && m.bossKills === 1, `der Boss ist besiegt, der Lauf gewonnen (${T.num(sim.time, 0)} s), die Messung weiß es`);
  ok(!!row && row.planetBoss === true && row.boss && row.name.includes(B.name) && row.name.includes('Planeten-Boss'), `eigene Zeile: „${row?.name}“`);
  const blow = want.Hieb ?? 0, all = Object.values(want).reduce((n, v) => n + v, 0);
  ok(!!row && near(row.sum, all) && near(row.share.grund, blow) && near(row.share.faehig, all - blow) && row.share.verstaerkt === 0 && !truth['?'],
    `Grundangriff ${T.num(blow)} vs. Fähigkeit ${T.num(all - blow)} wie in der Sim (Brut als Helfer eingerechnet)`);
  ok(!!row && Object.keys(want).length >= 3 && Object.entries(want).every(([k, v]) => near(row.moves?.[k] ?? 0, v)) && Object.keys(row.moves ?? {}).length === Object.keys(want).length,
    `je Zug: ${T.bossRowDetail(row!)}`);
  ok(!!row && perPhase.length === B.of && perPhase.every((v, i) => near(row.phases?.[i] ?? 0, v ?? 0)), `je Phase: ${perPhase.map((v, i) => `P${i + 1} ${T.num(v ?? 0)}`).join(' · ')}`);
  ok(!!row && near(row.sum - (row.moves?.Brut ?? 0), B.stats.dealt), `ohne Brut = was die Sim dem Boss zuschreibt (stats.dealt ${T.num(B.stats.dealt)})`);
  ok(!m.takenRows().some((r) => r.key.endsWith(':brut')) && (row?.kinds.helfer ?? 0) > 0, 'die Brut hat keine eigene Zeile, sie zählt beim Boss als Helfer');
  const brood = m.broodKills;
  ok(m.kills === sim.kills && brood > 0, `besiegt: ${m.kills} = sim.kills (Boss und ${brood} Brut zählen extra, wie in der Sim)`);
  ok(m.summary().includes('Planeten-Boss') && m.summary().includes('je Phase:') && m.summary().includes('Boss besiegt'), 'die Zusammenfassung nennt ihn');
}
{
  // the counters only read: a player's run with a boss is the same with and without them, event for event
  const a = new Sim(31), b = new Sim(31), mm = new T.GmMeter();
  const ea = play(a, 400), eb: string[] = [];
  for (let t = 0; !b.over && t < 400; t += 1 / 60) {
    b.step(1 / 60); mm.feed(b, b.events);
    for (const ev of b.events.splice(0)) eb.push(JSON.stringify(ev));
    if (b.pending > 0 && !b.encore) { const o = b.offers()[0]; b.choose(o); b.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
  }
  ok(ea.length > 100 && ea.join('\n') === eb.join('\n') && a.over === b.over, `Spieler-Lauf mit Boss: mit und ohne Messung gleich (${ea.length} Ereignisse, „${a.over}“, Boss ${a.boss?.state})`);
}

// ---------------------------------------------------------------- step 5: Art-Änderungen and test profiles (logic, on real Sims)
const P = await import('../src/game/gmtestprofile.ts');
const { BASE_SPECIES } = await import('../src/game/data.ts');
const { MODS } = await import('../src/game/aliens.ts');
type ProfileT = ReturnType<typeof P.sanitizeProfile> & object;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** a little storage that can refuse (getItem / setItem throw) */
function fakeStorage(o: { get?: boolean; set?: boolean } = {}) {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => { if (o.get) throw new Error('denied'); return m.get(k) ?? null; }, setItem: (k: string, v: string) => { if (o.set) throw new Error('quota'); m.set(k, String(v)); } };
}
/** a whole run with a profile on it: the hook after every step as the bar's `gmFeed` does it (rules on the newcomers, the start phase) */
function runProfile(p: ProfileT | null, seed: number, sec: number, each?: (s: SimT, st: ReturnType<typeof T.createGmTest>) => void) {
  const st = T.createGmTest();
  const sim = new Sim(seed);
  let pend: number | null = null;
  if (p) pend = P.applyProfile(sim, st, p).phase;
  const out: string[] = [];
  for (let t = 0; !sim.over && t < sec; t += 1 / 60) {
    sim.step(1 / 60);
    T.applySpeciesRules(sim, st.species);
    if (pend !== null && P.bossStartPhase(sim, pend)) pend = null;
    for (const ev of sim.events.splice(0)) out.push(JSON.stringify(ev));
    if (sim.pending > 0 && !sim.encore) sim.choose(sim.offers()[0]);
    each?.(sim, st);
  }
  return { sim, out, st };
}
{
  // one enemy's changes → a rule for its kind
  const table = JSON.stringify(SPECIES);
  const sim = new Sim(5);
  const kinds = Object.keys(BASE_SPECIES) as (keyof typeof BASE_SPECIES)[];
  const twin = () => kinds.find((k) => sim.enemies.filter((e) => T.ruledFoe(e) && e.sp === k).length >= 2);
  for (let t = 0; t < 240 && !twin() && !sim.over; t++) { run(sim, 1); if (sim.pending > 0) sim.choose(sim.offers()[0]); }
  const plain = sim.enemies.filter(T.ruledFoe);
  const sp = twin();
  ok(!!sp, `ein Lauf mit zwei einfachen Gegnern derselben Art (${sp})`);
  if (sp) {
    const [a, b] = plain.filter((e) => e.sp === sp);
    const st = T.createGmTest();
    ok(T.takeForKind(sim, st, a) === null && !st.species?.[sp], 'nichts geändert: „Für alle übernehmen“ macht keine Art-Änderung');
    T.setStat(sim, a, 'dmg', 33); T.setStat(sim, a, 'speed', 2.5);
    const natA = sim['maxOf'](a);
    T.setStat(sim, a, 'max', natA * 2);
    const mod = MODS.find((m) => !T.foeMods(a).includes(m.id) && m.id !== 'explosion' && m.id !== 'teilen')!;
    T.toggleMod(sim, a, mod.id);
    const maxA = a.max;
    const r = T.takeForKind(sim, st, a)!;
    ok(!!r && r.dmg === 33 && r.speed === 2.5 && r.life === 2 && r.mods?.[mod.id] === true, `die Art-Änderung: ${T.ruleText(r)}`);
    ok(a.max === maxA && a.def.dmg === 33, 'der Gegner, von dem sie kommt, bleibt genau so (Leben nicht neu gerundet)');
    ok(b.def.dmg === 33 && b.def.speed === 2.5 && T.foeMods(b).includes(mod.id) && b.max === Math.min(T.LIFE_MAX, Math.round(sim['maxOf'](b) * 2)), 'ein anderer einfacher Gegner der Art bekommt sie sofort (Schaden, Tempo, Mutation, Leben ×2 auf sein eigenes)');
    ok(JSON.stringify(SPECIES) === table, 'die Werte der Alien-Werkstatt bleiben unberührt');
    const others = sim.enemies.filter((e) => e.alive && e.sp !== sp && !e.dummy);
    ok(others.every((e) => e.def === SPECIES[e.sp] || e.def.dmg !== 33 || e.unique), 'andere Arten bleiben, wie sie sind');
    const n0 = T.applySpeciesRules(sim, st.species);
    ok(n0 === 0, 'noch einmal anwenden ändert nichts (jeder trägt seine Regel schon)');
    const lifeB = b.max;
    T.applyRule(sim, b, r);
    ok(b.max === lifeB && b.def.dmg === 33, 'die Regel zweimal auf denselben: dasselbe Ergebnis');
    // newcomers
    let wrong = 0, seen = 0;
    const ids = new Set(sim.enemies.map((e) => e.id));
    sim.gm = { god: true }; // UMA lives, so more come
    for (let t = 0; t < 240 * 60 && !sim.over && seen < 3; t++) {
      sim.step(1 / 60); T.applySpeciesRules(sim, st.species); sim.events.splice(0);
      if (sim.pending > 0) sim.choose(sim.offers()[0]);
      for (const e of sim.enemies) if (!ids.has(e.id) && T.ruledFoe(e) && e.sp === sp) { ids.add(e.id); seen++; if (e.def.dmg !== 33 || !T.foeMods(e).includes(mod.id)) wrong++; }
    }
    ok(wrong === 0 && seen > 0, `Neuankömmlinge der Art bekommen die Regel gleich nach ihrem Schritt (${seen} gesehen)`);
    ok(JSON.stringify(SPECIES) === table, '… und die Werkstatt bleibt auch dann unberührt');
    const own = sim.enemies.filter((e) => e.unique || e.mini || e.boss || e.brood);
    ok(own.every((e) => !T.isEdited(e)), `Wächter, Helfer, Boss und Brut behalten ihre eigenen Werte (${own.length})`);
    ok(T.mergeRule({ dmg: 1, mods: { riese: true } as never }, { speed: 2, mods: { flink: true } as never }).mods && T.mergeRule({ dmg: 1 }, { dmg: 2 }).dmg === 2, 'Regeln zusammenlegen: Neues gilt, Mutationen addieren sich');
  }
  ok(new Sim(5).gm === undefined, 'ein Spieler-Lauf danach hat nichts davon');
}
{
  // a profile saved and loaded gives the same run
  const raw = { name: 'Zwick-Test', seed: 4711, god: true, tempo: 2, parts: { schere: 2, fluegel: 1 }, species: { zwick: { dmg: 30, speed: 3, life: 2, mods: { hypnoblick: true } }, spucker: { cd: 0.6 } }, boss: { call: true, phase: 2 }, tab: 'messung' };
  const p0 = P.sanitizeProfile(raw)!;
  const fs1 = fakeStorage();
  const S1 = new P.GmProfiles(fs1);
  const added = S1.add(p0)!;
  const S2 = new P.GmProfiles(fs1);
  const p1 = S2.byId(added.id)!;
  ok(!!p1 && same({ ...p1, id: '' }, { ...p0, id: '' }), 'gespeichert und neu gelesen: dasselbe Profil');
  ok(JSON.parse(fs1.m.get(P.GMTEST_KEY)!).v === 1, `gespeichert unter ${P.GMTEST_KEY}, mit Version`);
  const table = JSON.stringify(SPECIES);
  let wrong = 0, zwicks = 0;
  const check = (s: SimT) => { for (const e of s.enemies) if (T.ruledFoe(e) && e.sp === 'zwick') { zwicks++; if (e.def.dmg !== 30 || e.def.speed !== 3 || !T.foeMods(e).includes('hypnoblick' as never)) wrong++; } };
  const A = runProfile(p0, 4711, 120, check), B = runProfile(p1, 4711, 120);
  ok(A.out.length > 500 && same(A.out, B.out), `gleicher Seed + geladenes Profil = Ereignis für Ereignis derselbe Lauf (${A.out.length} Ereignisse)`);
  const plainRun = runProfile(null, 4711, 120);
  ok(!same(A.out, plainRun.out), '… und ein anderer als ohne Profil');
  ok(wrong === 0 && zwicks > 0, `jeder einfache Zwicker trägt die Art-Werte (${zwicks} Blicke)`);
  ok(T.partLevel(new Sim(4711), 'schere') === 0 && A.sim.parts.get('schere')! >= 2 && A.sim.parts.get('fluegel')! >= 1, 'Teile mit ihren Stufen sind da');
  ok(T.isGod(A.sim) && A.st.god, 'unverwundbar ist an');
  ok((A.sim.boss?.stats.phases.length ?? 0) >= 2, `der Boss wurde gerufen und sprang in Phase 2 (${A.sim.boss?.state}, Phase ${(A.sim.boss?.phase ?? 0) + 1})`);
  ok(JSON.stringify(SPECIES) === table, 'die Werkstatt bleibt unberührt');
  A.st.species!.zwick!.dmg = 1;
  ok(p0.species.zwick!.dmg === 30, 'die Regeln des Laufs sind eine Kopie (das Profil ändert sich nicht mit)');
}
{
  // sanitize
  const messy = {
    v: 1, profiles: [
      { id: 'BAD ID', name: '  A\u0000b\u2028c   d  ' + 'x'.repeat(80), god: 'ja', tempo: 3, seed: '00123', parts: { schere: 7, tackle: 0, flossen: 2, sporen: 1.6 }, species: { zwick: { dmg: 1000, speed: -1, life: 100, cd: 'x', kind: 'zauber', mods: { hypnoblick: true, unbekannt: true, riese: 'ja' } }, drache: { dmg: 5 }, falter: {} }, boss: { call: 1, phase: 9 }, tab: 'x', auto: true },
      { id: 'p1', name: 'Gleich', seed: 0, auto: true },
      { id: 'p1', name: 'gleich', seed: 2 ** 33, auto: true },
      null, 5, 'x', [], { unbekannt: 1 },
      ...Array.from({ length: 40 }, (_, i) => ({ name: `N${i}` })),
    ],
  };
  const s1 = P.sanitizeGmTest(messy);
  const [a, b, c] = s1.profiles;
  ok(s1.profiles.length === P.PROFILE_MAX, `höchstens ${P.PROFILE_MAX} Profile, Müll fällt weg`);
  ok(a.name.length <= P.NAME_MAX && a.name.startsWith('A b c d') && !/[\u0000\u2028]/.test(a.name), `Name bereinigt („${a.name}“)`);
  ok(a.god === false && a.tempo === 1 && a.seed === 123 && a.tab === 'steuern' && a.boss.call === false && a.boss.phase === P.BOSS_PHASE_MAX, 'Schalter, Tempo, Seed, Reiter, Boss-Phase in ihren Grenzen');
  ok(same(a.parts, { schere: T.PART_MAX, sporen: 2 }), `Teile: Stufen 1–${T.PART_MAX}, unbekannte fallen weg (${JSON.stringify(a.parts)})`);
  ok(same(a.species, { zwick: { life: 20, dmg: 99, speed: FIELDS.speed.min, mods: { hypnoblick: true } } }), `Art-Werte in den Grenzen des Gegner-Fensters, unbekannte Arten/Mutationen fallen weg (${JSON.stringify(a.species)})`);
  ok(b.seed === null && c.seed === null, 'Seed 0 und zu große Seeds = zufällig');
  ok(b.name === 'Gleich' && c.name === 'gleich (2)' && new Set(s1.profiles.map((p) => p.id)).size === s1.profiles.length && b.id === 'p1' && c.id !== 'p1' && /^[a-z0-9]+$/.test(a.id), 'Namen und Kennungen nie doppelt');
  ok(s1.profiles.filter((p) => p.auto).length === 1 && a.auto, 'höchstens ein Profil „Beim Start“');
  ok(same(P.sanitizeGmTest(s1), s1), 'sanitize(sanitize(x)) = sanitize(x)');
  ok(same(P.sanitizeProfile({ species: { zwick: { mods: { riese: true, flink: true, hypnoblick: true } } } })!.species.zwick!.mods, P.cleanRule({ mods: { riese: true, flink: true, hypnoblick: true } })!.mods), 'Mutationen: je Platz höchstens eine an');
  // random garbage never throws and is stable
  let r = 12345;
  const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const pick = <X,>(xs: X[]) => xs[Math.floor(rnd() * xs.length)];
  const junk = (d: number): unknown => {
    const k = rnd();
    if (d <= 0 || k < 0.3) return pick<unknown>([null, undefined, NaN, Infinity, -5, 0, 1, 2, 3.7, 1e12, '', 'pause', 'messung', 'zwick', 'schere', true, false, '\u0000', 'x'.repeat(300)]);
    if (k < 0.5) return Array.from({ length: Math.floor(rnd() * 5) }, () => junk(d - 1));
    const o: Record<string, unknown> = {};
    for (let i = 0; i < 1 + rnd() * 6; i++) o[pick(['name', 'god', 'tempo', 'seed', 'parts', 'species', 'boss', 'tab', 'auto', 'id', 'v', 'profiles', 'zwick', 'falter', 'schere', 'dmg', 'life', 'mods', 'kind', 'call', 'phase', 'hypnoblick', '__proto__'])] = junk(d - 1);
    return o;
  };
  let threw = 0, unstable = 0;
  for (let i = 0; i < 400; i++) {
    const x = junk(5);
    try { const once = P.sanitizeGmTest(x); if (!same(P.sanitizeGmTest(once), once) || !same(P.sanitizeGmTest(JSON.parse(JSON.stringify(once))), once)) unstable++; } catch { threw++; }
  }
  ok(threw === 0 && unstable === 0, `400 Müll-Eingaben: nie ein Fehler, immer stabil (${threw} Fehler, ${unstable} instabil)`);
}
{
  // the store: rename, overwrite, delete, Beim Start, text, broken storage
  const fs1 = fakeStorage();
  const S = new P.GmProfiles(fs1);
  ok(S.profiles.length === 0 && S.note === '' && !S.memory, 'leerer Speicher: keine Profile, kein Hinweis');
  const x = S.add(P.sanitizeProfile({ name: 'Eins', seed: 9 })!)!, y = S.add(P.sanitizeProfile({ name: 'eins', god: true })!)!;
  ok(x.name === 'Eins' && y.name === 'eins (2)', 'Speichern unter einem Namen, der schon da ist: „(2)“');
  ok(S.rename(y.id, 'Zwei')!.name === 'Zwei' && S.rename(y.id, '  ') === null && S.byId(y.id)!.name === 'Zwei', 'Umbenennen (leer geht nicht)');
  ok(S.rename(y.id, 'EINS')!.name === 'EINS (2)', 'Umbenennen auf einen vergebenen Namen: „(2)“');
  S.overwrite(x.id, P.sanitizeProfile({ name: 'egal', seed: 77, god: true })!);
  const x2 = S.byId(x.id)!;
  ok(x2.name === 'Eins' && x2.seed === 77 && x2.god, 'Überschreiben: neuer Inhalt, Name und Kennung bleiben');
  ok(S.setAuto(x.id)!.auto && S.auto?.id === x.id && S.setAuto(y.id) && S.auto?.id === y.id && S.profiles.filter((p) => p.auto).length === 1, '„Beim Start“: immer nur eins');
  ok(S.setAuto(y.id) === null && S.auto === null, '„Beim Start“ noch einmal: keins mehr');
  S.setAuto(x.id);
  ok(S.overwrite(x.id, P.sanitizeProfile({ name: 'z' })!)!.auto, 'Überschreiben behält „Beim Start“');
  const text = S.exportText(x.id)!;
  ok(!/"id"|"auto"/.test(text) && JSON.parse(text).profiles[0].name === 'Eins', 'als Text: JSON ohne Kennung und „Beim Start“');
  const before = fs1.m.get(P.GMTEST_KEY), n = S.profiles.length;
  for (const g of ['', 'Quatsch {', '42', '"Text"', '[1,2,3]', '{"foo":1}', 'null', '{"profiles":"x"}']) {
    const r = S.importText(g);
    if (!r.error || S.profiles.length !== n || fs1.m.get(P.GMTEST_KEY) !== before) { ok(false, `Müll „${g}“ ändert nichts und meldet es`); }
  }
  ok(S.profiles.length === n && fs1.m.get(P.GMTEST_KEY) === before, 'Text übernehmen: Müll ändert nichts und meldet es (8 Arten Müll)');
  const imp = S.importText(text);
  const back = imp.added[0];
  ok(imp.added.length === 1 && /^Eins \(\d\)$/.test(back.name) && !back.auto && same({ ...back, id: '', name: '', auto: false }, { ...S.byId(x.id)!, id: '', name: '', auto: false }), 'Text übernehmen: dasselbe Profil kommt neu dazu (eigener Name, nicht „Beim Start“)');
  ok(S.importText(JSON.stringify([{ name: 'L1' }, { name: 'L2', parts: { schere: 9 } }])).added.length === 2 && S.byId(S.profiles[S.profiles.length - 1].id)!.parts.schere === T.PART_MAX, 'eine Liste als Text: bereinigt übernommen');
  ok(S.remove(y.id) && !S.byId(y.id) && !S.remove(y.id), 'Löschen (ein zweites Mal: nichts mehr da)');
  ok(same(new P.GmProfiles(fs1).profiles, S.profiles), 'neu gelesen: alles wie zuletzt gespeichert');
  while (!S.full) S.add(P.sanitizeProfile({ name: 'voll' })!);
  ok(S.add(P.sanitizeProfile({ name: 'zu viel' })!) === null && S.importText(text).error !== undefined && S.profiles.length === P.PROFILE_MAX, `voll (${P.PROFILE_MAX}): Speichern und Übernehmen sagen es, nichts geht verloren`);
  // broken storage
  const bad = fakeStorage(); bad.m.set(P.GMTEST_KEY, '{kaputt');
  const B = new P.GmProfiles(bad);
  ok(B.profiles.length === 0 && /unlesbar/.test(B.note), `kaputter Speicher: leer, mit Hinweis („${B.note}“)`);
  B.add(P.sanitizeProfile({ name: 'neu' })!);
  ok(P.sanitizeGmTest(JSON.parse(bad.m.get(P.GMTEST_KEY)!)).profiles[0].name === 'neu' && B.note === '', '… beim nächsten Speichern ersetzt, der Hinweis geht');
  const half = fakeStorage(); half.m.set(P.GMTEST_KEY, JSON.stringify({ v: 1, profiles: [{ name: 'gut', seed: 5 }, 'müll', { name: 'auch', parts: { x: 1 } }] }));
  ok(new P.GmProfiles(half).profiles.map((p) => p.name).join() === 'gut,auch', 'halb kaputter Speicher: was taugt, bleibt (bereinigt)');
  const denied = fakeStorage({ get: true, set: true });
  const D = new P.GmProfiles(denied);
  ok(D.memory && /nur in diesem Tab/.test(D.note) && D.add(P.sanitizeProfile({ name: 'im Tab' })!)?.name === 'im Tab' && D.profiles.length === 1, 'verweigerter Speicher: weiter im Speicher des Tabs, mit Hinweis');
  const full = fakeStorage({ set: true });
  const F = new P.GmProfiles(full);
  F.add(P.sanitizeProfile({ name: 'q' })!);
  ok(F.memory && /Speichern ging nicht/.test(F.note) && F.profiles.length === 1, 'Schreiben verweigert: weiter im Tab, mit Hinweis');
  const none = new P.GmProfiles(null);
  ok(none.memory && none.add(P.sanitizeProfile({ name: 'n' })!) !== null, 'gar kein Speicher: geht im Tab');
  const newer = fakeStorage(); newer.m.set(P.GMTEST_KEY, JSON.stringify({ v: 2, profiles: [{ name: 'Zukunft' }] }));
  const Nw = new P.GmProfiles(newer);
  Nw.add(P.sanitizeProfile({ name: 'hier' })!);
  ok(Nw.profiles[0].name === 'Zukunft' && JSON.parse(newer.m.get(P.GMTEST_KEY)!).v === 2 && Nw.memory, 'eine neuere Version wird gelesen, nie überschrieben');
}

// ---------------------------------------------------------------- step 6: Artefakte und Lauf (Gespräch 6 „Game Master hat alle Rechte“; logic on real Sims)
const { ARTEFACTS } = await import('../src/game/data.ts');
const { Sammler } = await import('../src/game/kampfanalyse.ts');
type ArtT = keyof typeof ARTEFACTS;
/** steps with the counters and the fight analysis fed (as game.ts does), a waiting level-up chosen; returns the events */
function fed(sim: SimT, sec: number, meter?: InstanceType<typeof T.GmMeter>, sam?: InstanceType<typeof Sammler>): EvT[] {
  const out: EvT[] = [];
  for (let t = 0; t < sec && !sim.over; t += 1 / 60) {
    sim.step(1 / 60);
    sam?.feed(sim, sim.events); meter?.feed(sim, sim.events);
    out.push(...sim.events.splice(0));
    if (sim.pending > 0 && !sim.encore) sim.choose(sim.offers()[0]);
  }
  // what the bar emitted while no step ran comes with the next step's events (game.ts) – here: hand them over now
  if (sim.over && sim.events.length) { sam?.feed(sim, sim.events); meter?.feed(sim, sim.events); out.push(...sim.events.splice(0)); }
  return out;
}
const godSim = (seed: number, o?: ConstructorParameters<typeof Sim>[1]) => { const s = new Sim(seed, o); T.applyGmTest(s, { god: true }, true); return s; };
const playerBefore = play(new Sim(333));
{
  ok(same(T.ARTEFACT_IDS, Object.keys(ARTEFACTS)), `Artefakte: alle aus der Datentabelle (${T.ARTEFACT_IDS.join(', ')})`);
  const sim = godSim(808);
  const cd0 = sim.cooldownOf('tackle');
  ok(T.giveArtefact(sim, 'zeit') && sim.artefacts.has('zeit') && sim.events.filter((e) => e.e === 'artefact' && e.artefact === 'zeit').length === 1, 'Zeitperle geben: im Satz der Sim, mit dem Ereignis eines gefundenen (Glanz, Klang, Anzeige)');
  ok(sim.zeitK < 1 && Math.abs(sim.cooldownOf('tackle') - cd0 * sim.zeitK) < 1e-9, `… und sie wirkt: Wartezeit ×${sim.zeitK}`);
  ok(!T.giveArtefact(sim, 'zeit') && sim.events.filter((e) => e.e === 'artefact').length === 1, 'zweimal geben: nichts Neues');
  ok(T.takeArtefact(sim, 'zeit') && !sim.artefacts.has('zeit') && sim.zeitK === 1 && sim.cooldownOf('tackle') === cd0, 'Zeitperle nehmen: fort, die Wartezeit wie vorher');
  ok(!T.takeArtefact(sim, 'zeit'), 'nehmen, was nicht da ist: nichts');
  sim.events.splice(0);
  const meter = new T.GmMeter();
  meter.reset(sim);
  T.giveArtefact(sim, 'sterne');
  let evs = fed(sim, 40, meter);
  const cuts = evs.filter((e) => e.e === 'hit' && e.source === 'sterne').length;
  ok(cuts > 0 && (meter.dealt.sterne?.sum ?? 0) > 0 && T.ARTEFACT_SOURCES.includes('sterne'), `Sternenkranz gegeben: die Splitter schneiden (${cuts}×), die Messung zählt „Sterne“ als Artefakt-Quelle`);
  ok(/Sterne \(Artefakt\)/.test(meter.summary()), 'die Messung als Text nennt es Artefakt');
  T.takeArtefact(sim, 'sterne');
  evs = fed(sim, 20, meter);
  // Gespräch 7: on the wider field the blob may burst the star meteor in these 20 s and find the wreath again – only until then nothing cuts
  const back = evs.findIndex((e) => e.e === 'artefact' && e.artefact === 'sterne');
  ok(!(back < 0 ? evs : evs.slice(0, back)).some((e) => e.e === 'hit' && e.source === 'sterne') && (back >= 0 || sim['starCd'].size === 0), `genommen: kein Splitter schneidet mehr${back >= 0 ? ' (bis der Sternenmeteor ihn wiederbringt)' : ''}`);
  T.giveArtefact(sim, 'glut');
  const e = sim.enemies.find((x) => x.alive && !x.dummy && !x.mini);
  if (e) {
    sim.events.splice(0);
    T.killFoe(sim, e);
    ok(sim.events.some((v) => v.e === 'burst' && !v.foe && v.r === 2.2), 'Glutkern gegeben: ein besiegter Gegner explodiert');
    T.takeArtefact(sim, 'glut');
    const e2 = sim.enemies.find((x) => x.alive && !x.dummy && !x.mini && x !== e);
    if (e2) { sim.events.splice(0); T.killFoe(sim, e2); ok(!sim.events.some((v) => v.e === 'burst' && !v.foe && v.r === 2.2), '… genommen: kein Knall mehr'); }
  } else ok(false, 'ein Gegner für den Glutkern-Test');
  // one on its way (a meteor, a secret) does not come a second time / does not come back
  sim.events.splice(0);
  sim['pendingArtefact'].length = 0; // only this rock is on its way for the check (the run may have another one pending)
  sim['pendingArtefact'].push({ a: 'zeit', t: 0.5 });
  T.giveArtefact(sim, 'zeit');
  evs = [...sim.events.splice(0), ...fed(sim, 1)];
  ok(evs.filter((v) => v.e === 'artefact' && v.artefact === 'zeit').length === 1 && evs.filter((v) => v.e === 'artefact').length === 1, 'eins unterwegs und gegeben: es kommt nur einmal');
  T.takeArtefact(sim, 'zeit');
  sim['pendingArtefact'].push({ a: 'sterne', t: 0.5 });
  ok(T.takeArtefact(sim, 'sterne') && fed(sim, 1).every((v) => v.e !== 'artefact') && !sim.artefacts.has('sterne'), 'eins unterwegs und genommen: es kommt nicht mehr');
  const all = godSim(809);
  const given = T.giveAllArtefacts(all);
  ok(same(given, T.ARTEFACT_IDS) && T.ARTEFACT_IDS.every((a) => all.artefacts.has(a)) && all.events.filter((v) => v.e === 'artefact').length === 3, '„Alle geben“: alle drei, jedes mit seinem Ereignis');
  ok(T.giveAllArtefacts(all).length === 0, '… noch einmal: nichts mehr zu geben');
  ok(T.toggleArtefact(all, 'glut') === false && T.toggleArtefact(all, 'glut') === true, 'Umschalten: nehmen, geben');
}
{
  // the fight analysis with a GM artefact and a GM win: it ends as "Sieg", the artefact's damage under its source
  const sim = godSim(810);
  let saved: ReturnType<InstanceType<typeof Sammler>['jetzt']> = null;
  const sam = new Sammler(false);
  sam.onSave = (l) => { saved = l; };
  fed(sim, 3, undefined, sam);
  T.giveArtefact(sim, 'sterne');
  fed(sim, 30, undefined, sam);
  ok(T.winNow(sim), 'Lauf gewinnen');
  fed(sim, 1, undefined, sam);
  const l = saved as ReturnType<InstanceType<typeof Sammler>['jetzt']>;
  ok(!!l && l.ende === 'sieg' && (l.schaden.sterne?.sum ?? 0) > 0, `die Kampfanalyse: Lauf als „${l?.ende}“ beendet, Sterne als Quelle (${JSON.stringify(l?.schaden.sterne ?? null)})`);
  ok(l !== null && l.boss === null, 'ein Boss, der nie kam, gilt dort nicht als besiegt');
}
{
  // jump to stage N: from a fresh run each later stage, exactly there, and it never sinks afterwards
  const G = new Sim(4321).stufen.gesamt;
  const plan = new Sim(4321).stufen.abschnitte;
  ok(G >= 4, `der Planet hat ${G} Stufen (${plan.map((a) => `${a.nr} ${a.name}`).join(' · ')})`);
  let exact = 0, sank = 0, broke = 0;
  const landed: string[] = [];
  for (let n = 2; n <= G; n++) {
    const s = godSim(4321);
    const meter = new T.GmMeter();
    fed(s, 2, meter);
    const kills = s.kills;
    const r = T.jumpToStufe(s, n);
    if (r === n && s.stufe === n) exact++;
    landed.push(`${n}→${s.stufe} ${T.laufStand(s).text}`);
    let last = s.stufe;
    try {
      for (let t = 0; t < 25 * 60 && !s.over; t++) { s.step(1 / 60); meter.feed(s, s.events); s.events.splice(0); if (s.pending > 0 && !s.encore) s.choose(s.offers()[0]); if (s.stufe < last) sank++; last = s.stufe; }
    } catch { broke++; }
    if (meter.kills < 0 || s.kills < kills) broke++;
  }
  ok(exact === G - 1, `zur Stufe N springen landet genau dort (${exact}/${G - 1}: ${landed.join(' · ')})`);
  ok(sank === 0 && broke === 0, 'danach läuft der Lauf weiter, die Stufe sinkt nie, die Messung bleibt heil');
  const bossNr = plan.find((a) => a.art === 'boss')?.nr;
  if (bossNr) { const s = godSim(4321); T.jumpToStufe(s, bossNr); ok(s.boss?.state === 'auftritt' && s.stufe === bossNr, `Sprung auf die Boss-Stufe ${bossNr}: der Endboss tritt auf`); }
  const s = godSim(4321);
  T.jumpToStufe(s, 3);
  ok(T.jumpToStufe(s, 2) === null && T.jumpBlock(s, 2) === 'nur vorwärts' && T.jumpToStufe(s, 3) === null && s.stufe === 3, 'nur vorwärts: zurück oder auf dieselbe Stufe geht nicht');
  ok(!!T.jumpBlock(s, 0) && !!T.jumpBlock(s, G + 1) && !!T.jumpBlock(s, 2.5), 'eine Stufe, die es nicht gibt: geht nicht');
  // skip: section by section, in order, up to the boss
  const k = godSim(4321);
  const seen = [k.stufe], what: string[] = [];
  for (let i = 0; i < 40; i++) {
    const r = T.skipSection(k);
    if (!r) break;
    what.push(r); seen.push(k.stufe);
    fed(k, 0.5);
  }
  ok(seen.every((v, i) => i === 0 || v >= seen[i - 1]) && seen.at(-1) === (bossNr ?? G), `überspringen: Abschnitt für Abschnitt, die Stufe steigt nur (${seen.join('→')}; ${what.join(', ')})`);
  ok(!bossNr || (k.boss?.state !== 'warten' && T.skipBlock(k) !== null && T.skipSection(k) === null), 'den Endboss überspringt es nicht (dafür „Lauf gewinnen“)');
  // a swarm of three waves (the planet profile's `wellen`): wave by wave, then the boss; the jump takes the whole swarm
  const schwarmNr = plan.find((a) => a.art === 'schwarm')?.nr;
  if (schwarmNr) {
    const f = godSim(4321);
    f.swarmWaves = 3;
    T.jumpToStufe(f, schwarmNr);
    const ws: string[] = [];
    for (let i = 0; i < 4; i++) { ws.push(`${T.skipWhat(f)}:${T.skipSection(f)}`); fed(f, 0.3); }
    ok(same(ws.slice(0, 3), ['welle:welle', 'welle:welle', 'abschnitt:boss']) && f.stufe === bossNr, `im Schlussschwarm Welle für Welle, nach der letzten der Boss (${ws.join(', ')})`);
    const g = godSim(4321);
    g.swarmWaves = 3;
    T.jumpToStufe(g, schwarmNr);
    ok(!!bossNr && T.jumpToStufe(g, bossNr) === bossNr && g.swarmLeft === 0 && g.boss?.state === 'auftritt', 'der Sprung zum Boss nimmt den ganzen Schwarm');
  }
  // level-up, life
  const u = godSim(4322);
  const lv = u.level, pend = u.pending;
  ok(T.levelUpNow(u) && u.level === lv + 1 && u.pending === pend + 1 && u.events.some((v) => v.e === 'levelup'), `Level-up jetzt: Level ${lv} → ${u.level}, die Wahl wartet (pending ${u.pending})`);
  u.main.hp = 5;
  ok(T.healNow(u)! > 0 && u.main.hp === u.main.max, 'Leben voll');
  // win
  const w = godSim(4323);
  fed(w, 3);
  w.events.splice(0);
  ok(T.winNow(w) && w.over === 'win' && w.stufe === w.stufen.gesamt && w.events.filter((v) => v.e === 'win').length === 1, `Lauf gewinnen: „win“ einmal, Stufe ${w.stufe}/${w.stufen.gesamt}`);
  ok(w.enemies.every((v) => v.poi ? v.alive : !v.alive) && !T.winNow(w) && T.skipSection(w) === null && T.jumpToStufe(w, 2) === null && !T.levelUpNow(w) && !T.giveArtefact(w, 'zeit'), 'danach ist der Lauf vorbei: nichts geht mehr');
  w.step(1 / 60);
  ok(w.events.filter((v) => v.e === 'win').length === 1, 'kein zweiter Sieg');
  // win in the boss fight
  const bw = godSim(4324);
  T.callBoss(bw);
  for (let t = 0; t < 600 && bw.boss?.state !== 'kampf'; t++) { bw.step(1 / 60); bw.events.splice(0); }
  ok(bw.boss?.state === 'kampf' && T.winNow(bw) && bw.boss.state === 'tot' && bw.over === 'win', 'im Bosskampf gewinnen: der Boss geht, Sieg');
}
{
  // a run of the script (src/game/ablauf.ts, Phase 3)
  const a = godSim(77, { ablauf: true });
  const A = a.ablauf!;
  ok(T.skipWhat(a) === 'welle' && T.skipSection(a) === 'welle' && A.i === 0, 'Ablauf: „Welle überspringen“ startet die erste Welle sofort');
  fed(a, 1);
  const i = A.i;
  ok(T.skipSection(a) !== null && A.i === i + 1, 'Ablauf: die nächste kommt sofort');
  const G = a.stufen.gesamt;
  ok(G >= 2 && T.jumpToStufe(a, 2) === 2 && a.stufe === 2 && a.wahl === null && A.schritte[A.i].stufe === 1, `Ablauf: Sprung auf Stufe 2/${G} (die erste Welle dort läuft)`);
  fed(a, 1);
  ok(T.jumpToStufe(a, 1) === null && a.stufe === 2, 'Ablauf: nur vorwärts');
  a.wahl = 'verbesserung';
  ok(T.skipBlock(a) === 'erst die Wahl treffen', 'Ablauf: eine offene Wahl wird nicht übersprungen');
  ok(T.winNow(a) && a.over === 'win' && a.events.filter((v) => v.e === 'win').length === 1, 'Ablauf: Lauf gewinnen');
}
ok(same(play(new Sim(333)), playerBefore), 'ein Spieler-Lauf ist nach alldem Ereignis für Ereignis derselbe');
{
  // the profile keeps the artefacts; old profiles load as ever
  ok(same(P.cleanArtefacts(['zeit', 'sterne', 'x', 'zeit', 5, null]), ['sterne', 'zeit']) && same(P.cleanArtefacts('sterne'), []) && same(P.cleanArtefacts(undefined), []), 'Profil: Artefakte bereinigt (bekannte, je einmal, in Tabellen-Reihenfolge)');
  const old = P.sanitizeProfile({ name: 'Alt', seed: 5, god: true, parts: { schere: 1 } })!;
  ok(same(old.artefacts, []), 'ein altes Profil ohne Artefakte: keine');
  const oldStore = fakeStorage(); oldStore.m.set(P.GMTEST_KEY, JSON.stringify({ v: 1, profiles: [{ id: 'p1', name: 'Alt', seed: 5, god: true, tempo: 1, parts: { schere: 1 }, species: {}, boss: { call: false, phase: 1 }, tab: 'steuern', auto: false }] }));
  const OS = new P.GmProfiles(oldStore);
  ok(OS.profiles.length === 1 && OS.profiles[0].name === 'Alt' && same(OS.profiles[0].artefacts, []) && OS.note === '', 'ein alter Speicher lädt weiter (ohne Hinweis)');
  const os = new Sim(5);
  const oa = P.applyProfile(os, T.createGmTest(), OS.profiles[0]);
  ok(oa.arts.length === 0 && os.artefacts.size === 0 && T.partLevel(os, 'schere') >= 1, '… und wirkt wie vorher (keine Artefakte, die Teile)');
  const src = godSim(4711);
  T.giveArtefact(src, 'zeit'); T.giveArtefact(src, 'glut');
  const cap = P.captureProfile('Mit Artefakten', { sim: src, state: T.createGmTest(), paused: false, speed: 1, tab: 'steuern', keepSeed: true, boss: { call: false, phase: 1 } });
  ok(same(cap.artefacts, ['glut', 'zeit']), `gespeichert wird, was der Lauf hat (${cap.artefacts.join(', ')})`);
  const fs = fakeStorage();
  const S1 = new P.GmProfiles(fs);
  const id = S1.add(cap)!.id;
  const back = new P.GmProfiles(fs).byId(id)!;
  ok(same(back.artefacts, ['glut', 'zeit']) && /Artefakte: Glutkern, Zeitperle/.test(P.profileText(back)), 'hin und zurück: dieselben Artefakte, in der Zeile genannt');
  const t = new Sim(4711);
  const ap = P.applyProfile(t, T.createGmTest(), back);
  ok(same(ap.arts, ['glut', 'zeit']) && t.artefacts.has('glut') && t.artefacts.has('zeit') && !t.artefacts.has('sterne') && t.events.filter((v) => v.e === 'artefact').length === 2, 'geladen: gegeben wie gefunden (je ein Ereignis)');
  const imp = S1.importText(S1.exportText(id)!);
  ok(same(imp.added[0]?.artefacts, ['glut', 'zeit']), 'als Text und zurück: die Artefakte bleiben');
  const A = runProfile(back, 4711, 60), B = runProfile(back, 4711, 60);
  ok(A.out.length > 100 && same(A.out, B.out) && A.out.some((v) => v.includes('"source":"glut"') || v.includes('"e":"burst"')), `gleiches Profil mit Artefakten + gleicher Seed = derselbe Lauf (${A.out.length} Ereignisse)`);
  const messy = { profiles: [{ name: 'x', artefacts: ['zeit', 'zeit', 'drache', 7] }, { name: 'y', artefacts: 'sterne' }, { name: 'z', artefacts: { sterne: true } }] };
  const s1 = P.sanitizeGmTest(messy);
  ok(same(s1.profiles.map((p) => p.artefacts), [['zeit'], [], []]) && same(P.sanitizeGmTest(s1), s1) && same(P.sanitizeGmTest(JSON.parse(JSON.stringify(s1))), s1), 'Müll in den Artefakten: bereinigt und stabil');
}

// ---------------------------------------------------------------- the bar on the stand-in
class FakeGame {
  sim: SimT = new Sim(777);
  phase = 'play';
  paused = false;
  speed = 1;
  restarts: number[] = [];
  grown: string[] = [];
  taps = 0;
  hud = { blocked: false, closed: 0, close() { this.blocked = false; this.closed++; } };
  audio = { play: () => { this.taps++; } };
  gmTap: ((x: number, y: number) => boolean) | null = null;
  gmPick = 0;
  gmFeed: ((sim: SimT, events: readonly EvT[]) => void) | null = null;
  /** what game.ts `enemyAt` would find under the finger (the test says) */
  under = 0;
  enemyAt() { return this.under; }
  setPaused(on: boolean) { this.paused = on; }
  restart(seed = 1) { this.restarts.push(seed); this.sim = new Sim(seed); this.phase = 'intro'; }
  partsGrown(c: string) { this.grown.push(c); }
}
const host = new FakeEl('div');
host.setAttribute('id', 'app');
// the HUD's tempo slider (src/ui/hud.ts): its own input handler sets the game's speed
const hudEl = new FakeEl('div'); hudEl.setAttribute('id', 'hud');
const slider = new FakeEl('input'); slider.setAttribute('data-r', 'speed'); slider.value = '1';
hudEl.appendChild(slider); host.appendChild(hudEl);
const game = new FakeGame();
let slid = 0;
slider.addEventListener('input', () => { slid++; game.speed = Number(slider.value); });
let leaked = 0;
host.addEventListener('keydown', () => { leaked++; });
const asHtml = (e: FakeEl) => e as unknown as HTMLElement;
const timersBefore = clock.pending;

store.clear();
ok(!gm.gmUnlocked(), 'ein Spieler-Gerät: nicht entsperrt');
const st = T.createGmTest();
st.god = true; // even a switch left on does nothing for a player
const down = mountGmTest(game as never, asHtml(host), st);
clock.tick(1000);
ok(!host.querySelector('.gmt') && !host.querySelector('.gmt-fab'), 'ohne GM: kein Knopf, nichts gebaut');
ok(game.sim.gm === undefined, 'ohne GM: nichts am Lauf');
ok(!host.querySelector('[data-bosssec]') && !host.querySelector('[data-gmt="bcall"]') && game.sim.boss?.state === 'warten', 'ohne GM: kein Boss-Abschnitt, kein „Boss jetzt rufen“, der Boss wartet wie immer');
ok(game.gmTap === null && game.gmPick === 0, 'ohne GM: kein Tipp auf die Welt wird abgefangen, kein Ring');
ok(game.gmFeed === null, 'ohne GM: niemand liest die Ereignisse mit (kein gmFeed)');

store.set(gm.GM_KEY, JSON.stringify({ v: 1, open: true }));
game.phase = 'title';
clock.tick(300);
ok(!host.querySelector('.gmt') || (host.querySelector('.gmt') as unknown as { hidden: boolean }).hidden, 'GM in der Lobby: kein Knopf (nur im Lauf)');
game.phase = 'play';
clock.tick(300);
const root = host.querySelector('.gmt')!;
const fab = root.querySelector('.gmt-fab')!;
const panel = root.querySelector('.gmt-panel')!;
const hidden = (e: FakeEl | null) => !!(e as unknown as { hidden?: boolean })?.hidden;
ok(!!root && !hidden(root) && !hidden(fab) && fab.textContent === 'GM', 'GM im Lauf: der kleine Knopf „GM“ steht da');
ok(hidden(panel) && fab.getAttribute('aria-expanded') === 'false', 'die Leiste ist zu');
ok(T.isGod(game.sim), 'der Schalter vom Anfang gilt jetzt (entsperrt)');
st.god = false; T.applyGmTest(game.sim, st, true);
fab.click();
ok(!hidden(panel) && hidden(fab) && fab.getAttribute('aria-expanded') === 'true', '„GM“ öffnet die Leiste');
ok(root.querySelectorAll('[data-gmt="speed"]').length === 2 && !!root.querySelector('[data-gmt="pause"]') && !!root.querySelector('[data-gmt="god"]'), 'Tempo (Pause, 1×, 2×) und der Schalter sind da');
ok(root.querySelectorAll('[data-gmt="part"]').length === T.PART_IDS.length, `alle ${T.PART_IDS.length} Teile stehen in der Liste`);
ok(root.querySelector('[data-seed]')!.textContent === '777', 'der Seed des Laufs steht da (777)');
const btn = (sel: string) => root.querySelector(sel)!;
const pressed = (sel: string) => btn(sel).getAttribute('aria-pressed') === 'true';

// tempo
ok(pressed('[data-v="1"]') && !pressed('[data-gmt="pause"]'), 'Tempo: 1× ist an');
btn('[data-gmt="pause"]').click();
ok(game.paused && pressed('[data-gmt="pause"]') && !pressed('[data-v="1"]'), 'Pause hält das Spiel an und zeigt es');
btn('[data-v="2"]').click();
ok(!game.paused && game.speed === 2 && pressed('[data-v="2"]') && slider.value === '2' && slid === 1, '2× läuft doppelt so schnell, die Pause endet, der Regler im HUD zieht mit');
btn('[data-v="1"]').click();
ok(game.speed === 1 && slider.value === '1', '1× wieder normal');
game.hud.blocked = true; game.paused = true; // the pause menu is open
clock.tick(300);
btn('[data-gmt="pause"]').click(); btn('[data-v="1"]').click();
ok(game.paused && (btn('[data-gmt="pause"]') as unknown as { disabled: boolean }).disabled, 'Pause-Menü offen: die Leiste nimmt ihm die Pause nicht weg');
game.hud.blocked = false; game.paused = false;

// unverwundbar
const sw = btn('[data-gmt="god"]');
sw.click();
ok(st.god && T.isGod(game.sim) && sw.getAttribute('aria-checked') === 'true', 'Schalter „UMA unverwundbar“ an: der Lauf nimmt keinen Schaden');
sw.click();
ok(!st.god && game.sim.gm === undefined && sw.getAttribute('aria-checked') === 'false', '… und wieder aus');
sw.click();

// Mutation sofort
const tackle = btn('[data-part="tackle"]');
const lv0 = T.partLevel(game.sim, 'tackle');
tackle.click();
ok(T.partLevel(game.sim, 'tackle') === lv0 + 1 && game.grown.length === 1 && tackle.getAttribute('data-lv') === String(lv0 + 1), `Tackle antippen: Stufe ${lv0} → ${lv0 + 1}, der Körper zieht mit (partsGrown)`);
while (T.partLevel(game.sim, 'tackle') < T.PART_MAX) tackle.click();
ok((tackle as unknown as { disabled: boolean }).disabled && tackle.querySelector('[data-lv]')!.textContent!.includes('voll'), 'auf der höchsten Stufe ist der Knopf aus');
const sch = btn('[data-part="schere"]');
const sl = T.partLevel(game.sim, 'schere');
game.phase = 'levelup'; clock.tick(300);
sch.click();
ok(T.partLevel(game.sim, 'schere') === sl && !hidden(root.querySelector('[data-partnote]')), 'während der Level-up-Wahl gibt die Leiste nichts (die Wahl käme sonst durcheinander)');
game.phase = 'play'; clock.tick(300);
sch.click();
ok(T.partLevel(game.sim, 'schere') === sl + 1, 'danach wieder');

// seed: the same fight again, a typed one
const seedNow = game.sim.seed;
btn('[data-gmt="again"]').click();
ok(game.restarts.at(-1) === seedNow && game.sim.seed === seedNow && T.isGod(game.sim), `„Gleicher Kampf nochmal“: Neustart mit Seed ${seedNow}, unverwundbar bleibt an`);
clock.tick(300);
ok(hidden(root), 'während der Landung (intro) steht die Leiste nicht da');
game.phase = 'play'; clock.tick(300);
ok(!hidden(root) && !hidden(panel), '… danach ist sie wieder da, so offen wie vorher');
const input = btn('[data-seedin]');
input.value = 'abc';
btn('[data-gmt="seed"]').click();
ok(game.restarts.length === 1 && root.querySelector('[data-msg]')!.getAttribute('data-tone') === 'bad', 'ein falscher Seed startet nichts, die Leiste sagt es');
input.value = '31337';
input.dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
ok(game.restarts.at(-1) === 31337 && game.sim.seed === 31337 && T.isGod(game.sim), 'Seed eintippen + Enter: Neustart mit 31337, unverwundbar bleibt');
game.phase = 'play'; clock.tick(300);
input.value = '9001';
btn('[data-gmt="seed"]').click();
ok(game.restarts.at(-1) === 9001 && root.querySelector('[data-seed]')!.textContent === '9001', '„Mit diesem Seed starten“: 9001, die Anzeige folgt');
game.hud.blocked = true;
game.phase = 'play'; clock.tick(300);
btn('[data-gmt="again"]').click();
ok(game.hud.closed === 1 && !game.hud.blocked, 'ein offenes Blatt (Pause, Level-up) wird beim Neustart geschlossen');
game.phase = 'play'; clock.tick(300);
// the HUD's own "Nochmal spielen": a new Sim; the switch goes onto it
game.sim = new Sim(55);
clock.tick(300);
ok(T.isGod(game.sim), 'auch nach einem Neustart über das Spiel gilt unverwundbar weiter');

// keys stay in the bar
leaked = 0;
input.dispatchEvent(new FakeEvent('keydown', { key: 'p' }));
input.dispatchEvent(new FakeEvent('keydown', { key: ' ' }));
btn('[data-v="1"]').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
ok(leaked === 0, 'Tasten in der Leiste erreichen das Spiel nicht');
ok(hidden(panel) && !hidden(fab), 'Esc klappt die Leiste zu');
input.dispatchEvent(new FakeEvent('keydown', { key: 'F2' }));
ok(leaked === 1, 'F2 (KI-Chat) geht trotzdem durch');
fab.click();
btn('[data-gmt="close"]').click();
ok(hidden(panel), '„×“ klappt sie zu');

// ---------------------------------------------------------------- step 2 on the bar: choose, change, phase, attack
{
  game.sim = new Sim(7); game.phase = 'play'; game.paused = false;
  clock.tick(300);
  ok(game.gmTap !== null && game.gmTap(50, 50) === false && game.gmPick === 0, 'Leiste zu: ein Tipp auf die Welt gehört dem Spiel');
  fab.click();
  const list = root.querySelector('[data-foelist]')!;
  const living = T.livingFoes(game.sim);
  const rowsNow = () => list.querySelectorAll('[data-gmt="pick"]');
  ok(rowsNow().length === living.length && living.length === 7 && living.filter(e => e.poi).length === 1, `die Liste zeigt die ${living.length} lebenden Gegner`);
  const g = living[0];
  ok(!!g.unique && rowsNow()[0].textContent!.includes(g.unique.name) && rowsNow()[0].textContent!.includes(`Lv ${g.level}`) && rowsNow()[0].textContent!.includes(`/${g.max}`), 'der Wächter steht oben, mit Name, Level und Leben');
  const win = root.querySelector('[data-foe]')!;
  ok(hidden(win), 'noch keiner gewählt: kein Gegner-Fenster');
  // choose by the list
  const z = living.find((e) => e.sp === 'zwick' && !e.unique)!, other = living.find((e) => e.sp === 'zwick' && !e.unique && e !== z)!;
  list.querySelector(`[data-id="${z.id}"]`)!.click();
  ok(!hidden(win) && game.gmPick === z.id && list.querySelector(`[data-id="${z.id}"]`)!.getAttribute('aria-pressed') === 'true', 'Auswahl per Liste: Fenster offen, Ring im Spiel, die Zeile leuchtet');
  const f = (k: string) => win.querySelector(`[data-f="${k}"]`)!.textContent!;
  const input = (id: string) => win.querySelector(`[data-statin="${id}"]`)!;
  ok(f('name') === 'Kebo' && f('sub').includes('Level 1') && f('phase').includes('Leben 100 %') && input('hp').value === '45' && input('max').value === '45' && input('dmg').value === String(z.def.dmg) && input('range').value === z.def.range.toFixed(2).replace('.', ','), 'das Fenster zeigt Art, Level, Leben, Schaden, Reichweite …');
  ok(win.querySelector('[data-kind="nah"]')!.getAttribute('aria-pressed') === 'true' && win.querySelector('[data-gmt="phase"]')!.textContent === 'Leben ⅚', 'Kampfart Nahkampf; ein einfacher Gegner hat „Leben auf …“ statt Phasen');
  // choose by a tap on the world
  game.under = g.id;
  ok(game.gmTap!(120, 300) === true && game.gmPick === g.id && f('name') === g.unique!.name && f('sub').includes('Wächter'), 'Tipp auf den Wächter im Spiel: er ist gewählt (Name, „Wächter“)');
  ok(f('phase').startsWith('Boss · Phase 1') && win.querySelector('[data-gmt="phase"]')!.textContent === 'Phase 1', 'ein Boss zeigt seine Phase und hat „Phase 1/2/3“');
  game.under = 0;
  ok(game.gmTap!(5, 5) === true && game.gmPick === g.id, 'Tipp ins Leere: der Tipp ist genommen, die Auswahl bleibt');
  // phase 3 via the button, then the fight brings Wut
  T.toggleMod(game.sim, g, 'wut');
  win.querySelector('[data-p="3"]')!.click();
  ok(T.phaseOf(g) === 3 && win.querySelector('[data-p="3"]')!.getAttribute('aria-pressed') === 'true' && f('phase').includes('Phase 3'), '„Phase 3“: Leben unter ⅓, Knopf und Anzeige folgen');
  const ev = run(game.sim, 0.1);
  ok(ev.some((e) => e.e === 'mod' && e.mod === 'wut' && e.id === g.id), '… und die Wut kommt im Kampf');
  clock.tick(300);
  ok(f('phase').includes('Wut'), 'die Anzeige sagt „Wut“');
  // values by plus/minus and the field
  list.querySelector(`[data-id="${z.id}"]`)!.click();
  const dmg0 = z.def.dmg;
  win.querySelector('[data-gmt="nudge"][data-stat="dmg"][data-dir="1"]')!.click();
  ok(z.def.dmg === dmg0 + FIELDS.dmg.step && other.def.dmg === dmg0 && SPECIES.zwick.dmg === dmg0 && input('dmg').value === String(dmg0 + 1), 'Plus beim Schaden: nur dieser Gegner, das Feld zeigt es');
  input('speed').value = '3,5';
  input('speed').dispatchEvent(new FakeEvent('change'));
  ok(z.def.speed === 3.5 && other.def.speed === SPECIES.zwick.speed, 'Tempo eintippen (mit Komma): 3,5 – nur dieser');
  input('cd').value = '0';
  input('cd').dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
  ok(z.def.cd === FIELDS.cd.min && input('cd').value === String(FIELDS.cd.min).replace('.', ','), 'Angriffspause 0 + Enter: die Grenze gilt');
  input('hp').value = 'viel';
  input('hp').dispatchEvent(new FakeEvent('change'));
  ok(z.hp === 45 && input('hp').value === '45' && root.querySelector('[data-fmsg]')!.getAttribute('data-tone') === 'bad', 'Unsinn im Feld: nichts ändert sich, die Leiste sagt es');
  input('hp').value = '20';
  input('hp').dispatchEvent(new FakeEvent('change'));
  ok(z.hp === 20 && (win.querySelector('[data-gmt="full"]') as unknown as { disabled: boolean }).disabled === false, 'Leben 20 eingetippt');
  win.querySelector('[data-gmt="full"]')!.click();
  ok(z.hp === z.max, '„Leben voll“');
  win.querySelector('[data-kind="fern"]')!.click();
  ok(z.def.ranged === true && !other.def.ranged && win.querySelector('[data-kind="fern"]')!.getAttribute('aria-pressed') === 'true', 'Kampfart Fernkampf am einen Gegner');
  win.querySelector('[data-kind="nah"]')!.click();
  // changes
  const fold = win.querySelector('[data-gmt="modsopen"]')!;
  ok(hidden(win.querySelector('[data-mods]')) && f('mods').startsWith('Mutationen (0)'), 'die Mutationen sind eingeklappt (0)');
  fold.click();
  const chip = win.querySelector('[data-mod="ruft"]')!;
  ok(!hidden(win.querySelector('[data-mods]')) && win.querySelectorAll('[data-gmt="mod"]').length === MODS.length, `aufgeklappt: alle ${MODS.length} Mutationen nach Plätzen`);
  chip.click();
  ok(T.foeMods(z).join() === 'ruft' && chip.getAttribute('aria-pressed') === 'true' && f('mods').startsWith('Mutationen (1)') && !other.def.mods, 'Ruft Hilfe an: nur an diesem, der Chip leuchtet');
  const moveBtns = () => win.querySelectorAll('[data-gmt="move"]').map((b) => b.getAttribute('data-move')).join();
  ok(moveBtns() === 'angriff,ruft', 'die Angriffs-Knöpfe: Angriff jetzt, Ruft Hilfe');
  win.querySelector('[data-move="ruft"]')!.click();
  const called = game.sim.events.splice(0);
  ok(called.some((e) => e.e === 'mod' && e.mod === 'ruft' && e.id === z.id) && game.sim.enemies.some((e) => e.mini && e.via === 'ruft'), '„Ruft Hilfe“ gedrückt: der Ruf, ein Helfer kommt');
  clock.tick(300);
  ok(rowsNow().length === living.length + 1, 'der Helfer steht gleich in der Liste');
  chip.click();
  ok(T.foeMods(z).length === 0 && moveBtns() === 'angriff', 'Ruft Hilfe wieder aus: der Knopf ist fort');
  beside(game.sim, z);
  win.querySelector('[data-move="angriff"]')!.click();
  const hit = run(game.sim, 0.7);
  ok(hit.some((e) => e.e === 'strike' && e.id === z.id), '„Angriff jetzt“: er schlägt zu');
  // the blob's parts
  const blobBtns = root.querySelectorAll('[data-gmt="blob"]');
  ok(blobBtns.length === game.sim.parts.size && blobBtns[0].textContent === `Angriff: ${PARTS.tackle.name}`, `UMA greift an: ${blobBtns.length} Knopf/Knöpfe für die Teile, die UMA hat`);
  root.querySelector('[data-part="schere"][data-gmt="part"]')!.click();
  ok(root.querySelectorAll('[data-gmt="blob"]').length === game.sim.parts.size && !!root.querySelector('[data-gmt="blob"][data-part="schere"]'), 'ein neues Teil bekommt gleich seinen Angriffs-Knopf');
  game.sim.main.cds.tackle = 50;
  root.querySelector('[data-gmt="blob"][data-part="tackle"]')!.click();
  const atk = game.sim.events.splice(0);
  ok(atk.some((e) => e.e === 'attack' && e.part === 'tackle') && game.sim.main.body?.part === 'tackle' && game.sim.main.body.target === z.id, '„Angriff: Tackle“ trotz Pause, auf den gewählten Gegner');
  // in the level-up choice: no kill, no attack
  game.phase = 'levelup'; clock.tick(300);
  const dis = (sel: string) => (win.querySelector(sel) as unknown as { disabled: boolean }).disabled;
  win.querySelector('[data-gmt="kill"]')!.click();
  ok(z.alive && dis('[data-gmt="kill"]') && dis('[data-move="angriff"]') && (root.querySelector('[data-gmt="blob"]') as unknown as { disabled: boolean }).disabled, 'während der Level-up-Wahl: Töten und Angriffe sind aus');
  game.phase = 'play'; clock.tick(300);
  // closing the bar takes the ring away, opening brings it back
  btn('[data-gmt="close"]').click();
  ok(game.gmPick === 0 && game.gmTap!(1, 1) === false, 'Leiste zu: kein Ring, Tipps gehören wieder dem Spiel');
  fab.click();
  ok(game.gmPick === z.id, 'wieder auf: derselbe Gegner ist gewählt');
  // death: the ring goes
  win.querySelector('[data-gmt="kill"]')!.click();
  ok(!z.alive && game.sim.events.some((e) => e.e === 'kill' && e.id === z.id), '„Töten“: der echte Tod');
  clock.tick(300);
  ok(game.gmPick === 0 && hidden(win) && !list.querySelector(`[data-id="${z.id}"]`) && root.querySelector('[data-fmsg]')!.textContent!.includes('fort'), 'tot: Ring fort, Fenster zu, aus der Liste, die Leiste sagt es');
  // another run: nothing stays chosen
  list.querySelector(`[data-id="${other.id}"]`)!.click();
  ok(game.gmPick === other.id, 'ein anderer gewählt');
  win.querySelector('[data-gmt="unpick"]')!.click();
  ok(game.gmPick === 0 && hidden(win), '„×“ im Fenster hebt die Auswahl auf');
  list.querySelector(`[data-id="${other.id}"]`)!.click();
  game.sim = new Sim(8);
  clock.tick(300);
  ok(game.gmPick === 0 && hidden(win), 'ein neuer Lauf: nichts gewählt (die Nummern gehören jetzt anderen)');
  // many enemies: the list keeps its size
  for (let i = 0; i < 40; i++) game.sim['spawn']('falter', 0, 0, 1, 99);
  clock.tick(300);
  ok(rowsNow().length === 24 && !hidden(root.querySelector('[data-foemore]')), `viele Gegner: höchstens 24 Zeilen und „… weitere“`);
  btn('[data-gmt="close"]').click();
}

// ---------------------------------------------------------------- step 3: the Messung in the bar
{
  game.sim = new Sim(7); game.phase = 'play'; game.paused = false; game.speed = 1;
  clock.tick(300);
  ok(typeof game.gmFeed === 'function', 'entsperrt: die Leiste liest die Ereignisse jedes Schritts mit (gmFeed)');
  fab.click();
  const tabM = btn('[data-tab="messung"]'), tabS = btn('[data-tab="steuern"]'), sec = btn('[data-meter]');
  const paints = () => Number(sec.getAttribute('data-paints'));
  const mtext = (k: string) => root.querySelector(`[data-m="${k}"]`)!.textContent ?? '';
  /** steps of the game loop: the Sim, then the bar's feed, then the picture uses the events up (game.ts) */
  const step = (n: number) => { const out: EvT[] = []; for (let i = 0; i < n && !game.sim.over; i++) { game.sim.step(1 / 60); game.gmFeed?.(game.sim, game.sim.events); out.push(...game.sim.events.splice(0)); } return out; };
  ok(tabS.getAttribute('aria-selected') === 'true' && hidden(sec) && !hidden(root.querySelector('[data-pane="steuern"]')), 'Reiter „Steuern“ vorn, die Messung ist zu');
  // bis zu 25 s Kampf – aber es soll ein einfacher Gegner übrig bleiben, den wir unten wählen (Gespräch 10: der Held räumt schneller ab)
  const plain = () => T.livingFoes(game.sim).filter((v) => !v.unique).length;
  const evs: EvT[] = [];
  for (let n = 0; n < 50 && plain() > 1; n++) evs.push(...step(30));
  clock.tick(300);
  ok(paints() === 0, 'Messung nicht offen: es wird gezählt, aber nichts gezeichnet');
  tabM.click();
  const tempoSec = btn('[data-gmt="pause"]').closest('section')!;
  ok(tabM.getAttribute('aria-selected') === 'true' && !hidden(sec) && [...root.querySelectorAll('[data-pane="steuern"]')].every((s) => hidden(s)) && !hidden(tempoSec) && !hidden(btn('[data-gmt="god"]').closest('section')),
    'Reiter „Messung“: die Messung steht da, Steuern ist zu, Tempo und unverwundbar bleiben oben');
  const x = sums(evs);
  ok(paints() === 1 && mtext('dealt') === T.num(x.dealt) && mtext('taken') === T.num(x.taken) && mtext('time') === `${T.num(game.sim.time, 1)} s` && x.dealt > 0,
    `die großen Zahlen: Kampfzeit ${mtext('time')}, ausgeteilt ${mtext('dealt')} (${mtext('dealtrate')}), erlitten ${mtext('taken')}, Heilung ${mtext('heal')}`);
  const dealtRows = [...root.querySelectorAll('[data-mrows="dealt"] .gmt-mrow')];
  ok(dealtRows.length === Object.keys(x.by).length && dealtRows[0].querySelector('.gmt-ml')!.textContent === PARTS_NAME(Object.entries(x.by).sort((a, b) => b[1] - a[1])[0][0]),
    `je Quelle eine Zeile, die größte oben (${dealtRows.map((r) => `${r.querySelector('.gmt-ml')!.textContent} ${r.querySelector('.gmt-mv')!.textContent}`).join(', ')})`);
  ok(root.querySelectorAll('[data-mrows="taken"] .gmt-mrow').length >= 1 && root.querySelectorAll('[data-mrows="heal"] .gmt-mrow').length === 5 && root.querySelectorAll('[data-spark] i').length === 30,
    'erlitten je Gegner, fünf Heilungs-Zeilen, die Kurve mit 30 Balken');
  const firstRow = dealtRows[0];
  // throttled: clicks and steps draw nothing; the poll draws at most 4× a second
  const p0 = paints();
  for (let i = 0; i < 6; i++) btn('[data-v="1"]').click();
  step(60);
  ok(paints() === p0, 'Knöpfe und Schritte zeichnen die Messung nicht neu (kein Aufbau je Bild)');
  clock.tick(250);
  ok(paints() === p0 + 1, 'der Takt der Leiste zeichnet sie (250 ms)');
  clock.tick(1000);
  ok(paints() === p0 + 5 && root.querySelector('[data-mrows="dealt"]')!.contains(firstRow), `höchstens 4× je Sekunde (${paints() - p0 - 1} in 1 s), die Zeilen bleiben dieselben`);
  // pause: the clock stands, the text says so
  btn('[data-gmt="pause"]').click();
  const t1 = mtext('time');
  clock.tick(300);
  ok(mtext('time') === t1 && mtext('timerate') === 'angehalten', 'Pause: die Kampfzeit steht, „angehalten“');
  btn('[data-v="2"]').click(); clock.tick(300);
  ok(mtext('timerate') === 'Tempo 2×', '2×: die Raten bleiben je Kampfsekunde, die Anzeige sagt das Tempo');
  btn('[data-v="1"]').click();
  // the chosen enemy
  const e = T.livingFoes(game.sim).find((v) => !v.unique)!;
  root.querySelector(`[data-foelist] [data-id="${e.id}"]`)!.click();
  ok(mtext('foe').includes(e.def.name) && root.querySelectorAll('[data-mrows="foe"] .gmt-mrow').length >= 4 && mtext('verdict').length > 3,
    `gewählter Gegner: ${mtext('foe')} – ${[...root.querySelectorAll('[data-mrows="foe"] .gmt-ml')].map((n) => n.textContent).join(', ')} · „${mtext('verdict')}“`);
  T.killFoe(game.sim, e); game.gmFeed?.(game.sim, game.sim.events); game.sim.events.length = 0;
  clock.tick(300);
  const w = root.querySelector('[data-mrows="watched"] .gmt-mrow');
  ok(!!w && w.querySelector('.gmt-ml')!.textContent!.includes(e.def.name) && w.getAttribute('data-tone') === 'dead' && w.querySelector('.gmt-md')!.textContent!.includes('lebte'),
    `nach seinem Tod: „${w?.querySelector('.gmt-md')?.textContent}“`);
  // copy as text: without a clipboard the text to mark; with one, into it
  btn('[data-gmt="mcopy"]').click();
  const ta = btn('[data-mtext]') as unknown as { hidden: boolean; value: string };
  ok(!ta.hidden && ta.value.includes('Kampfzeit') && ta.value.includes('Gewählt:') && root.querySelector('[data-mmsg]')!.getAttribute('data-tone') === 'bad', 'ohne Zwischenablage: der Text steht zum Markieren da');
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let copied = '';
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t: string) => { copied = t; } } }, configurable: true, writable: true });
  btn('[data-gmt="mcopy"]').click();
  await new Promise((r) => setImmediate(r));
  ok(copied.includes('Ausgeteilt') && ta.hidden && root.querySelector('[data-mmsg]')!.textContent === 'Als Text kopiert', '„Als Text kopieren“: in der Zwischenablage');
  if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete (globalThis as Record<string, unknown>).navigator;
  // reset, the same fight again
  btn('[data-gmt="mreset"]').click();
  ok(mtext('dealt') === '0' && mtext('time') === '0,0 s' && root.querySelectorAll('[data-mrows="dealt"] .gmt-mrow').length === 1, '„Zurücksetzen“: alles auf 0');
  step(120); clock.tick(300);
  ok(Number(mtext('dealt')) >= 0 && mtext('time') === '2,0 s', 'danach zählt es weiter ab 0');
  btn('[data-gmt="again"]').click();
  game.phase = 'play'; clock.tick(300);
  ok(mtext('dealt') === '0' && mtext('time') === '0,0 s' && game.restarts.at(-1) === 7, '„Gleicher Kampf nochmal“: die Zähler beginnen bei 0');
  tabS.click();
  ok(hidden(sec) && !hidden(root.querySelector('[data-pane="steuern"]')), 'zurück zu „Steuern“');
  btn('[data-gmt="close"]').click();
}

// ---------------------------------------------------------------- step 4: the boss in the bar
{
  game.sim = new Sim(31); game.phase = 'play'; game.paused = false; game.speed = 1;
  game.sim.gm = { god: true };
  clock.tick(300);
  fab.click();
  const step = (n: number) => { const out: EvT[] = []; for (let i = 0; i < n && !game.sim.over; i++) { game.sim.step(1 / 60); game.gmFeed?.(game.sim, game.sim.events); out.push(...game.sim.events.splice(0)); } return out; };
  const sec = btn('[data-bosssec]'), call = btn('[data-gmt="bcall"]') as unknown as { disabled: boolean; click(): void };
  const btext = (k: string) => sec.querySelector(`[data-b="${k}"]`)!.textContent ?? '';
  const phBtns = () => [...sec.querySelectorAll('[data-bphases="sec"] [data-gmt="bphase"]')] as unknown as (FakeEl & { disabled: boolean })[];
  ok(!hidden(sec) && btext('head') === 'Krustula wartet' && btext('info').includes('3 Phasen') && !call.disabled, `Abschnitt „Boss“: „${btext('head')}“ – ${btext('info')}; „Boss jetzt rufen“ an`);
  ok(phBtns().length === 3 && phBtns().every((b) => b.disabled) && sec.querySelectorAll('[data-gmt="bmove"]').length === 0 && btext('phnote').includes('Nur vorwärts'),
    `drei Phasen-Knöpfe (noch aus), keine Angriffe; „${btext('phnote')}“`);
  call.click();
  ok(game.sim.boss!.state === 'auftritt' && game.sim.events.some((v) => v.e === 'bossIntro') && call.disabled && btext('head') === 'Krustula tritt auf', '„Boss jetzt rufen“: bossIntro, er tritt auf, der Knopf ist aus');
  ok(root.querySelector('[data-bossmsg]')!.textContent!.includes('kommt'), `Meldung: „${root.querySelector('[data-bossmsg]')!.textContent}“`);
  step(Math.ceil((BOSS_TIMES.AUFTRITT + 0.1) * 60));
  clock.tick(300);
  const e = T.bossFoe(game.sim)!;
  ok(!!e && btext('head').startsWith('Krustula · Phase 1/3') && btext('info').includes('in der Phase') && !hidden(sec.querySelector('[data-b="life"]')) && call.disabled,
    `er ist da: „${btext('head')}“ – ${btext('info')}`);
  const mv = [...sec.querySelectorAll('[data-gmt="bmove"]')] as unknown as (FakeEl & { disabled: boolean })[];
  const P0 = game.sim.bossSet!.phasen[0];
  ok(mv.length === P0.faehigkeiten.length + 1 && mv[0].textContent === T.BOSS_BLOW_NAME && mv.every((b) => !b.disabled), `Angriffe: ${mv.map((b) => b.textContent).join(', ')}`);
  ok(phBtns()[0].getAttribute('aria-pressed') === 'true' && phBtns()[0].disabled && !phBtns()[1].disabled && !phBtns()[2].disabled, 'Phase 1 leuchtet, 2 und 3 gehen');
  game.sim.events.length = 0;
  mv[1].click();
  ok(game.sim.events.some((v) => v.e === 'bossTell' && v.kind === P0.faehigkeiten[0].id), `„${mv[1].textContent}“ löst die Fähigkeit aus (bossTell)`);
  phBtns()[2].click();
  const P2 = game.sim.bossSet!.phasen[2];
  ok(game.sim.boss!.phase === 2 && game.sim.events.some((v) => v.e === 'bossPhase' && v.index === 2) && e.hp === Math.floor(e.max * P2.ausloeser.wert / 100), '„Phase 3“: bossPhase index 2, Leben auf der Marke');
  ok(root.querySelector('[data-bossmsg]')!.textContent!.startsWith(`Krustula: Phase 3 „${P2.name}“ · Leben`), `Meldung: „${root.querySelector('[data-bossmsg]')!.textContent}“`);
  ok(phBtns()[2].getAttribute('aria-pressed') === 'true' && phBtns().every((b) => b.disabled) && btext('info').includes('Verwandlung läuft') && [...sec.querySelectorAll('[data-gmt="bmove"]')].every((b) => (b as unknown as { disabled: boolean }).disabled),
    'Phase 3 leuchtet, zurück geht nicht, während der Verwandlung sind die Angriffe aus');
  step(Math.ceil((BOSS_TIMES.WANDEL + 0.1) * 60)); clock.tick(300);
  const mv3 = [...sec.querySelectorAll('[data-gmt="bmove"]')] as unknown as (FakeEl & { disabled: boolean })[];
  ok(mv3.length === P2.faehigkeiten.length + 1 && mv3.every((b) => !b.disabled), `die Angriffe der Phase 3: ${mv3.map((b) => b.textContent).join(', ')}`);
  // the boss in the enemy window: its real phases and moves, no thirds, no way of fighting, no changes
  root.querySelector(`[data-foelist] [data-id="${e.id}"]`)!.click();
  const w = btn('[data-foe]');
  const wph = [...w.querySelectorAll('[data-bphases="foe"] [data-gmt="bphase"]')];
  ok(!hidden(w) && !hidden(w.querySelector('[data-bphases="foe"]')) && hidden(w.querySelector('[data-thirds]')) && hidden(w.querySelector('[data-kinds]')) && hidden(w.querySelector('[data-gmt="modsopen"]')) && wph.length === 3,
    `sein Fenster: drei echte Phasen statt Lebensdritteln (${w.querySelector('[data-f="phase"]')!.textContent})`);
  ok(w.querySelector('[data-f="sub"]')!.textContent!.startsWith('Planeten-Boss') && w.querySelectorAll('[data-moves] [data-gmt="bmove"]').length === P2.faehigkeiten.length + 1 && w.querySelectorAll('[data-moves] [data-gmt="move"]').length === 0,
    'dort auch seine Angriffe (Hieb und die Fähigkeiten der Phase)');
  game.sim.events.length = 0;
  (w.querySelector('[data-moves] [data-gmt="bmove"]') as FakeEl).click();
  ok(game.sim.events.some((v) => v.e === 'bossTell' && v.kind === 'hieb') && root.querySelector('[data-fmsg]')!.textContent === 'Krustula: Hieb', 'der Hieb aus dem Fenster, die Meldung steht im Fenster');
  // a guardian keeps its thirds
  const g = T.livingFoes(game.sim).find((v) => v.unique);
  if (g) {
    root.querySelector(`[data-foelist] [data-id="${g.id}"]`)!.click();
    ok(!hidden(w.querySelector('[data-thirds]')) && hidden(w.querySelector('[data-bphases="foe"]')) && w.querySelectorAll('[data-moves] [data-gmt="move"]').length >= 1 && w.querySelectorAll('[data-moves] [data-gmt="bmove"]').length === 0,
      `ein Wächter (${g.unique!.name}) behält die Lebensdrittel und seine eigenen Angriffe`);
  }
  // the Messung: the boss's row
  step(60 * 20);
  btn('[data-tab="messung"]').click();
  const rowB = [...root.querySelectorAll('[data-mrows="taken"] .gmt-mrow')].find((r) => r.querySelector('.gmt-ml')!.textContent!.includes('Planeten-Boss'));
  ok(!!rowB && rowB.getAttribute('data-tone') === 'boss' && rowB.querySelector('.gmt-md')!.textContent!.includes('je Phase:'), `Messung: „${rowB?.querySelector('.gmt-ml')?.textContent}“ – ${rowB?.querySelector('.gmt-md')?.textContent}`);
  btn('[data-tab="steuern"]').click();
  // the level-up choice: the buttons wait
  game.phase = 'levelup'; clock.tick(300);
  ok(call.disabled && phBtns().every((b) => b.disabled) && [...sec.querySelectorAll('[data-gmt="bmove"]')].every((b) => (b as unknown as { disabled: boolean }).disabled), 'während der Level-up-Wahl sind die Boss-Knöpfe aus');
  game.phase = 'play';
  // a planet without a boss
  game.sim = new Sim(31, { boss: false }); clock.tick(300);
  ok(btext('head') === 'Kein Boss auf diesem Planeten' && hidden(btn('[data-gmt="bcall"]')) && hidden(sec.querySelector('[data-bphases="sec"]')), 'ohne Boss: „Kein Boss auf diesem Planeten“, keine Knöpfe');
  btn('[data-gmt="close"]').click();
}

// ---------------------------------------------------------------- step 5 on the bar: Profile
{
  const P = await import('../src/game/gmtestprofile.ts');
  const key = P.GMTEST_KEY;
  const saved = () => JSON.parse(store.get(key) ?? '{"profiles":[]}').profiles as { id: string; name: string; seed: number | null; god: boolean; parts: Record<string, number>; species: Record<string, Record<string, unknown>>; auto: boolean; tab: string; tempo: unknown }[];
  /** the game's loop for a while: a step, the bar's feed (as game.ts does), the events used up */
  const advance = (sec: number) => { for (let t = 0; t < sec * 60 && !game.sim.over; t++) { game.sim.step(1 / 60); game.gmFeed?.(game.sim, game.sim.events); game.sim.events.splice(0); } };
  const pmsg = () => btn('[data-pmsg]').textContent ?? '';
  game.sim = new Sim(4040); game.phase = 'play'; clock.tick(300);
  ok(!host.querySelector('[data-gmt="pload"]') && store.get(key) === undefined, 'Profile: ohne Zutun nichts gelesen oder geschrieben');
  advance(20);
  fab.click(); clock.tick(300);
  ok(!!btn('[data-profsec]') && hidden(btn('[data-pbody]')), 'Abschnitt „Profile“ über beiden Reitern, zugeklappt');
  btn('[data-gmt="pfold"]').click();
  ok(!hidden(btn('[data-pbody]')) && /Noch kein Profil/.test(btn('[data-plist]').textContent ?? ''), 'aufgeklappt: noch kein Profil');
  // an Art-Änderung from the enemy window
  const e = game.sim.enemies.find(T.ruledFoe)!;
  ok(!!e, 'ein einfacher Gegner lebt');
  root.querySelector(`[data-gmt="pick"][data-id="${e.id}"]`)!.click();
  const rb = btn('[data-gmt="rule"]');
  ok(!hidden(rb) && (rb.textContent ?? '').startsWith('Für alle '), `im Gegner-Fenster: „${rb.textContent}“`);
  rb.click();
  ok(!st.species?.[e.sp] && /noch nichts geändert/.test(btn('[data-fmsg]').textContent ?? ''), 'nichts geändert: keine Art-Änderung, mit Meldung');
  btn('[data-gmt="nudge"][data-stat="dmg"][data-dir="1"]').click();
  btn('[data-gmt="nudge"][data-stat="dmg"][data-dir="1"]').click();
  const dmg = e.def.dmg;
  rb.click();
  ok(st.species?.[e.sp]?.dmg === dmg && game.sim.enemies.filter((x) => T.ruledFoe(x) && x.sp === e.sp).every((x) => x.def.dmg === dmg), `„Für alle übernehmen“: Schaden ${dmg} für alle einfachen dieser Art`);
  ok(/Schaden/.test(btn('[data-rules]').textContent ?? ''), 'die Art-Änderung steht im Abschnitt „Profile“');
  // save
  if (!st.god) btn('[data-gmt="god"]').click();
  if (T.partLevel(game.sim, 'schere') === 0) btn('[data-part="schere"]').click();
  const sch = T.partLevel(game.sim, 'schere');
  btn('[data-gmt="tab"][data-tab="messung"]').click();
  const nameIn = btn('[data-pname]');
  nameIn.value = '  Zwick\u0007 hart  ';
  btn('[data-gmt="psave"]').click();
  let L = saved();
  ok(L.length === 1 && L[0].name === 'Zwick hart' && L[0].seed === 4040 && L[0].god && L[0].parts.schere === sch && (L[0].species[e.sp] as { dmg?: number }).dmg === dmg && L[0].tab === 'messung' && L[0].tempo === 1,
    `gespeichert unter „Zwick hart“: Seed, unverwundbar, Teile, Art-Werte, Reiter (${JSON.stringify(L[0]).slice(0, 90)}…)`);
  ok(nameIn.value === '' && /gespeichert/.test(pmsg()) && /Zwick hart/.test(btn('[data-plist]').textContent ?? ''), 'die Liste zeigt es, das Feld ist leer');
  btn('[data-gmt="tab"][data-tab="steuern"]').click();
  btn('[data-gmt="pseed"][data-v="0"]').click();
  btn('[data-gmt="pcall"]').click(); btn('[data-gmt="pph"][data-dir="1"]').click(); btn('[data-gmt="pph"][data-dir="1"]').click();
  nameIn.value = 'Ohne Seed';
  const leak0 = leaked;
  nameIn.dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
  L = saved();
  ok(L.length === 2 && L[1].seed === null && (L[1] as unknown as { boss: { call: boolean; phase: number } }).boss.call && (L[1] as unknown as { boss: { phase: number } }).boss.phase === 3 && leaked === leak0, 'Enter speichert; „Zufällig“ = ohne Seed, Boss rufen ab Phase 3; die Taste bleibt in der Leiste');
  btn('[data-gmt="pseed"][data-v="1"]').click(); btn('[data-gmt="pcall"]').click();
  const [p1, p2] = L;
  // rename
  btn(`[data-gmt="prename"][data-id="${p2.id}"]`).click();
  const rn = btn(`[data-prename="${p2.id}"]`);
  ok(!!rn, 'Umbenennen: ein Feld erscheint');
  rn.value = '   ';
  btn(`[data-gmt="prenameok"][data-id="${p2.id}"]`).click();
  ok(saved()[1].name === 'Ohne Seed' && /nicht leer/.test(pmsg()), 'leerer Name geht nicht');
  btn(`[data-prename="${p2.id}"]`).value = 'zwick HART';
  btn(`[data-prename="${p2.id}"]`).dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
  ok(saved()[1].name === 'zwick HART (2)' && !host.querySelector('[data-prename]'), `umbenannt auf einen vergebenen Namen: „${saved()[1].name}“`);
  btn(`[data-gmt="prename"][data-id="${p2.id}"]`).click();
  btn(`[data-prename="${p2.id}"]`).dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
  ok(!host.querySelector('[data-prename]') && !hidden(panel), 'Esc bricht das Umbenennen ab (die Leiste bleibt offen)');
  // overwrite asks once more
  btn('[data-gmt="god"]').click();
  btn(`[data-gmt="pover"][data-id="${p1.id}"]`).click();
  ok(saved()[0].god === true && /Wirklich überschreiben/.test(btn(`[data-gmt="pover"][data-id="${p1.id}"]`).textContent ?? ''), 'Überschreiben fragt erst');
  btn(`[data-gmt="pover"][data-id="${p1.id}"]`).click();
  ok(saved()[0].god === false && saved()[0].name === 'Zwick hart' && saved()[0].id === p1.id, '… dann überschrieben, Name bleibt');
  btn('[data-gmt="god"]').click();
  btn(`[data-gmt="pover"][data-id="${p1.id}"]`).click(); btn(`[data-gmt="pover"][data-id="${p1.id}"]`).click();
  // delete asks once more; another tap ends the question
  btn(`[data-gmt="pdel"][data-id="${p2.id}"]`).click();
  ok(saved().length === 2 && /Wirklich löschen/.test(btn(`[data-gmt="pdel"][data-id="${p2.id}"]`).textContent ?? ''), 'Löschen fragt erst');
  btn('[data-gmt="pseed"][data-v="1"]').click();
  ok(!/Wirklich/.test(btn(`[data-gmt="pdel"][data-id="${p2.id}"]`).textContent ?? ''), 'ein anderer Tipp beendet die Frage');
  btn(`[data-gmt="pdel"][data-id="${p2.id}"]`).click(); btn(`[data-gmt="pdel"][data-id="${p2.id}"]`).click();
  ok(saved().length === 1 && saved()[0].id === p1.id && /gelöscht/.test(pmsg()), 'zweimal getippt: gelöscht');
  // as text, back from text, garbage
  btn(`[data-gmt="pcopy"][data-id="${p1.id}"]`).click();
  const ta = btn('[data-ptext]');
  ok(!hidden(ta) && JSON.parse(ta.value).profiles[0].name === 'Zwick hart', 'Als Text: das Profil als JSON (ohne Zwischenablage: im Feld markiert)');
  btn('[data-gmt="pimport"]').click();
  ok(saved().length === 2 && saved()[1].name === 'Zwick hart (2)' && same({ ...saved()[1], id: 0, name: 0 }, { ...saved()[0], id: 0, name: 0 }), 'Text übernehmen: dasselbe Profil kommt dazu');
  const before = store.get(key);
  btn('[data-gmt="ptextopen"]').click();
  btn('[data-ptext]').value = '{"kein": "Profil"';
  btn('[data-gmt="pimport"]').click();
  ok(store.get(key) === before && btn('[data-pmsg]').getAttribute('data-tone') === 'bad' && /nichts geändert/.test(pmsg()), `Müll ändert nichts und meldet es („${pmsg()}“)`);
  btn('[data-gmt="ptextopen"]').click();
  // load: the same seed again, then everything on
  const rules = JSON.stringify(st.species);
  btn(`[data-gmt="rmrule"][data-sp="${e.sp}"]`).click();
  ok(!st.species?.[e.sp], 'Art-Änderung entfernen');
  btn('[data-gmt="god"]').click();
  btn('[data-v="2"]').click();
  const nR = game.restarts.length;
  btn(`[data-gmt="pload"][data-id="${p1.id}"]`).click();
  ok(game.restarts.length === nR + 1 && game.restarts[nR] === 4040 && game.sim.seed === 4040, 'Laden: der Kampf startet mit dem Seed des Profils neu');
  ok(st.god && T.isGod(game.sim) && JSON.stringify(st.species) === rules && T.partLevel(game.sim, 'schere') === sch, 'danach: unverwundbar, Art-Änderungen, Teile mit Stufen');
  ok(game.speed === 1 && btn(`[data-gmt="tab"][data-tab="${saved()[0].tab}"]`).getAttribute('aria-selected') === 'true', `Tempo und Reiter wie gespeichert (1×, ${saved()[0].tab})`);
  ok(/geladen/.test(pmsg()), `Meldung: „${pmsg()}“`);
  game.phase = 'play'; clock.tick(300);
  advance(20);
  const kin = game.sim.enemies.filter((x) => T.ruledFoe(x) && x.sp === e.sp);
  ok(kin.every((x) => x.def.dmg === dmg), `im neuen Lauf tragen alle einfachen ${e.sp} die Art-Werte (${kin.length})`);
  btn('[data-gmt="tab"][data-tab="steuern"]').click();
  // Beim Start laden
  btn(`[data-gmt="pauto"][data-id="${p1.id}"]`).click();
  ok(saved()[0].auto && /Beim Start/.test(btn(`[data-pid="${p1.id}"]`).textContent ?? ''), '„Beim Start“ markiert');
  const nA = game.restarts.length;
  game.sim = new Sim(5151); game.phase = 'play';
  clock.tick(300);
  ok(game.restarts.length === nA + 1 && game.sim.seed === 4040 && T.partLevel(game.sim, 'schere') === sch && /beim Start/.test(btn('[data-msg]').textContent ?? ''), 'ein neuer GM-Lauf: das Profil kommt von selbst (Seed, Teile)');
  game.phase = 'play'; clock.tick(300); clock.tick(300);
  ok(game.restarts.length === nA + 1, '… genau einmal');
  btn('[data-gmt="again"]').click();
  game.phase = 'play'; clock.tick(300);
  ok(game.restarts.length === nA + 2, '„Gleicher Kampf nochmal“ lädt es nicht noch einmal');
  btn('[data-gmt="pfold"]').click();
  btn('[data-gmt="close"]').click();
}

// ---------------------------------------------------------------- step 6 on the bar: Lauf und Artefakte
{
  const off = (sel: string) => !!(btn(sel) as unknown as { disabled?: boolean }).disabled;
  const lmsg = () => btn('[data-lmsg]').textContent ?? '';
  const amsg = () => btn('[data-amsg]').textContent ?? '';
  game.sim = new Sim(4545); game.phase = 'play'; clock.tick(300);
  // a profile "Beim Start" from above may have started it again: then it lands first
  game.phase = 'play'; clock.tick(300);
  fab.click(); clock.tick(300);
  const sim = game.sim;
  const lsec = btn('[data-laufsec]'), asec = btn('[data-artsec]');
  ok(!!lsec && !!asec && !hidden(lsec) && !hidden(asec) && lsec.getAttribute('data-pane') === 'steuern' && asec.getAttribute('data-pane') === 'steuern', 'Reiter „Steuern“: die Abschnitte „Lauf“ und „Artefakte“');
  for (const a of T.ARTEFACT_IDS) T.takeArtefact(sim, a);
  clock.tick(300);
  const sw = (a: string) => btn(`[data-gmt="art"][data-art="${a}"]`);
  ok(asec.querySelectorAll('[data-gmt="art"]').length === T.ARTEFACT_IDS.length && T.ARTEFACT_IDS.every((a) => sw(a).getAttribute('aria-checked') === 'false' && sw(a).getAttribute('role') === 'switch'), `ein Schalter je Artefakt (${T.ARTEFACT_IDS.length}), alle aus`);
  sim.events.splice(0);
  sw('sterne').click();
  ok(sim.artefacts.has('sterne') && sw('sterne').getAttribute('aria-checked') === 'true' && sim.events.filter((v) => v.e === 'artefact').length === 1 && /Sternenkranz gegeben/.test(amsg()), `Sternenkranz antippen: gegeben, mit dem Ereignis eines gefundenen („${amsg()}“)`);
  sw('sterne').click();
  ok(!sim.artefacts.has('sterne') && sw('sterne').getAttribute('aria-checked') === 'false' && /genommen/.test(amsg()), 'noch einmal: genommen');
  btn('[data-gmt="artall"]').click();
  ok(T.ARTEFACT_IDS.every((a) => sim.artefacts.has(a) && sw(a).getAttribute('aria-checked') === 'true') && off('[data-gmt="artall"]') && /Gegeben: Sternenkranz, Glutkern, Zeitperle/.test(amsg()), '„Alle geben“: alle an, der Knopf ist danach aus');
  // Lauf
  const G = sim.stufen.gesamt, head = () => lsec.querySelector('[data-l="head"]')!.textContent ?? '';
  const jb = (n: number) => `[data-gmt="ljump"][data-n="${n}"]`;
  ok(lsec.querySelectorAll('[data-gmt="ljump"]').length === G && btn(jb(sim.stufe)).getAttribute('aria-pressed') === 'true' && off(jb(sim.stufe)) && !off(jb(sim.stufe + 1)), `je Stufe ein Knopf (${G}), die laufende leuchtet, nur spätere gehen („${head()}“)`);
  const to = Math.min(G - 1, sim.stufe + 2);
  btn(jb(to)).click();
  ok(sim.stufe === to && btn(jb(to)).getAttribute('aria-pressed') === 'true' && off(jb(to - 1)) && head().startsWith(`Stufe ${to}/${G}`) && new RegExp(`Stufe ${to}/${G}`).test(lmsg()), `Stufe ${to} antippen: der Lauf steht dort, frühere gehen nicht mehr („${lmsg()}“)`);
  btn('[data-gmt="lskip"]').click();
  ok(sim.stufe === to + 1 && /^Weiter: Stufe/.test(lmsg()), `„${btn('[data-gmt="lskip"]').textContent}“: eine Stufe weiter („${lmsg()}“)`);
  const pend = sim.pending, lv = sim.level;
  btn('[data-gmt="llevel"]').click();
  ok(sim.pending === pend + 1 && sim.level === lv + 1 && /die Wahl erscheint/.test(lmsg()), 'Level-up jetzt: ein Level mehr, die Wahl wartet');
  sim.main.hp = 3;
  btn('[data-gmt="lheal"]').click();
  ok(sim.main.hp === sim.main.max && /Leben voll/.test(lmsg()), 'UMA: Leben voll');
  btn('[data-gmt="lwin"]').click();
  ok(!sim.over && btn('[data-gmt="lwin"]').textContent === 'Wirklich gewinnen?' && /Noch einmal/.test(lmsg()), 'Lauf gewinnen fragt erst');
  btn('[data-gmt="lheal"]').click();
  ok(!sim.over && btn('[data-gmt="lwin"]').textContent === 'Lauf gewinnen', 'ein anderer Tipp beendet die Frage');
  game.phase = 'levelup'; clock.tick(300);
  ok(off('[data-gmt="lwin"]') && off('[data-gmt="lskip"]') && off('[data-gmt="llevel"]') && off(jb(G)), 'während der Level-up-Wahl: Springen, Überspringen, Level-up, Gewinnen aus');
  game.phase = 'play'; clock.tick(300);
  sim.events.splice(0);
  btn('[data-gmt="lwin"]').click(); btn('[data-gmt="lwin"]').click();
  ok(sim.over === 'win' && sim.events.filter((v) => v.e === 'win').length === 1 && /Gewonnen/.test(lmsg()), 'zweimal getippt: gewonnen (das Spiel zeigt den Sieg-Bildschirm)');
  game.phase = 'over'; clock.tick(300);
  ok(hidden(root) && hidden(panel), 'am Ende des Laufs ist die Leiste fort');
  game.sim = new Sim(4546); game.phase = 'play'; clock.tick(300);
  game.phase = 'play'; clock.tick(300);
  ok(!hidden(root) && hidden(panel) && lmsg() === '' && amsg() === '', 'ein neuer Lauf: die Leiste zu, keine alten Meldungen');
}

// logged out in a run
fab.click();
gm.gmLogout();
clock.tick(300);
ok(!host.querySelector('.gmt') && game.sim.gm === undefined, 'abgemeldet: Leiste fort, Wirkung fort');
ok(!host.querySelector('[data-bosssec]') && !host.querySelector('[data-gmt="bphase"]') && !host.querySelector('[data-gmt="bmove"]'), 'abgemeldet: keine Boss-Knöpfe mehr');
ok(game.gmTap === null && game.gmPick === 0, 'abgemeldet: kein Tipp wird mehr abgefangen, kein Ring');
ok(game.gmFeed === null, 'abgemeldet: die Zähler lesen nicht mehr mit');
ok(!host.querySelector('[data-laufsec]') && !host.querySelector('[data-artsec]') && !host.querySelector('[data-gmt="lwin"]'), 'abgemeldet: kein Lauf- und kein Artefakt-Knopf mehr');
const tapsBefore = game.taps;
clock.tick(1000);
ok(game.taps === tapsBefore && !host.querySelector('.gmt'), 'und sie kommt ohne GM nicht wieder');
store.set(gm.GM_KEY, JSON.stringify({ v: 1, open: true }));
clock.tick(300);
ok(!!host.querySelector('.gmt') && hidden(host.querySelector('.gmt-panel')), 'wieder entsperrt: der Knopf ist da, die Leiste zu');

// step 5: a player's device – the profile "Beim Start" does nothing
{
  gm.gmLogout();
  clock.tick(300);
  const nR = game.restarts.length;
  game.sim = new Sim(6262); game.phase = 'play';
  clock.tick(1000);
  ok(game.restarts.length === nR && game.sim.seed === 6262 && game.sim.gm === undefined && T.partLevel(game.sim, 'schere') === 0, 'ohne GM: „Beim Start“ wirkt nicht (kein Neustart, keine Teile, nichts am Lauf)');
  for (let t = 0; t < 20 * 60 && !game.sim.over; t++) { game.sim.step(1 / 60); game.gmFeed?.(game.sim, game.sim.events); game.sim.events.splice(0); }
  ok(game.sim.enemies.every((x) => x.dummy || x.def === SPECIES[x.sp] || !!x.tune || x.mini || !!x.boss || !!x.brood), 'ohne GM: keine Art-Änderung an den Gegnern');
}

// taken down
down();
ok(!host.querySelector('.gmt'), 'abgebaut: nichts mehr im Spiel');
ok(clock.pending === timersBefore, `nach dem Abbau läuft kein Takt mehr (${clock.pending - timersBefore} übrig)`);
ok(host.listenerCount('click') === 0 && host.listenerCount('keydown') === 1 && dom.windowListeners('keydown') === 0, 'nach dem Abbau lauscht nichts mehr (nur der eigene Prüf-Lauscher am Host)');
const s2 = new Sim(9);
clock.tick(2000);
ok(s2.gm === undefined, 'ein neuer Lauf danach ist ein Spieler-Lauf');

// ---------------------------------------------------------------- the look and the hooks
{
  const css = read('src/ui/gmtest.css');
  const open = (css.match(/\{/g) ?? []).length, close = (css.match(/\}/g) ?? []).length;
  ok(open === close, `gmtest.css: Klammern stimmen (${open})`);
  const ts = read('src/ui/gmtest.ts');
  const used = new Set([...ts.matchAll(/\bgmt-[\w-]+/g)].map((m) => m[0]));
  const styled = new Set([...css.matchAll(/\.(gmt-[\w-]+)/g)].map((m) => m[1]));
  const unstyled = [...used].filter((c) => !styled.has(c));
  const unused = [...styled].filter((c) => !used.has(c));
  ok(unstyled.length === 0 && unused.length === 0, `gmtest.css: jede Klasse gestaltet und benutzt${unstyled.length ? ` – ohne Stil: ${unstyled}` : ''}${unused.length ? ` – unbenutzt: ${unused}` : ''}`);
  ok(/\.gmt-input\s*\{[^}]*font-size:\s*16px/.test(css), 'das Seed-Feld hat 16 px Schrift (kein Zoom am Handy)');
  const frames = [...css.matchAll(/@keyframes [\w-]+\s*\{([\s\S]*?)\}\s*\}/g)].map((m) => m[1]);
  ok(frames.every((f) => [...f.matchAll(/([\w-]+)\s*:/g)].every((p) => p[1] === 'opacity' || p[1] === 'transform')), 'Animationen nur über transform/opacity');
  ok(!/infinite/.test(css), 'keine Dauerschleife');
  const mins = [...css.matchAll(/\.gmt-(fab|x|go|soft|input|part|switch|seg button|foerow|step|move|mod)[^{]*\{[^}]*?(?:min-height|height):\s*(\d+)px/g)].map((m) => Number(m[2]));
  ok(mins.length >= 10 && mins.every((n) => n >= 44), `Tippflächen ≥ 44 px (${mins.join(', ')})`);
  const g = read('src/game/game.ts'), m = read('src/main.ts'), s = read('src/game/sim.ts');
  ok(/restart\(seed(\?: number| = )/.test(g) && /partsGrown\(colour: string\)/.test(g), 'Haken in game.ts: restart(seed) und partsGrown');
  ok(/mountGmTest\(game, host\)/.test(m), 'main.ts hängt die Leiste ein');
  ok(/if \(this\.gmTap\?\.\(x, y\)\) return;/.test(g) && /enemyAt\(x: number, y: number/.test(g) && /new THREE\.Raycaster\(\)/.test(g) && /this\.gmMark\(\);/.test(g) && /gmPick = 0;/.test(g), 'Haken in game.ts (Schritt 2): Tipp abfangen, Gegner unter dem Finger (Strahl + Kreis), Ring');
  ok(/gmFeed: \(\(sim: Sim, events: readonly Ev\[\]\) => void\) \| null = null;/.test(g) && /kampf\.feed\(sim, sim\.events\);\s*this\.gmFeed\?\.\(sim, sim\.events\);[^\n]*\n\s*for \(const ev of sim\.events\.splice\(0\)\)/.test(g), 'Haken in game.ts (Schritt 3): gmFeed liest jeden Schritt, bevor das Bild die Ereignisse verbraucht');
  ok(/export const MOD_NUMBERS = MOD;/.test(s), 'Haken in sim.ts (Schritt 2): die Zahlen der Mutationen lesbar');
  // Gespräch 10: jeder Weg, der dem Blob Leben nimmt, geht durch EINE Stelle (`loseLife`), die gm.god (und live.god) prüft; sonst zieht nichts ab
  ok(/readonly seed: number/.test(s) && /gm\?: \{ god: boolean \}/.test(s) && /private loseLife\(b: Fighter, n: number\) \{ if \(!this\.gm\?\.god[^)]*\) b\.hp -= n; \}/.test(s)
    && (s.match(/\bb\.hp -= /g) ?? []).length === 1 && (s.match(/this\.loseLife\(/g) ?? []).length >= 3, 'Haken in sim.ts: Seed, gm.god an jedem Weg, der dem Blob Leben nimmt (alle über loseLife)');
  const gt = read('src/game/gmtest.ts');
  ok(/sim\.startBossPhase\(\)/.test(gt) && /sim\['bossEnterPhase'\]\(e, i, true\)/.test(gt) && /sim\['bossStart'\]\(/.test(gt) && !/updateBoss|saveBoss|resetBoss/.test(gt),
    'Schritt 4: der Boss nur über die Wege der Sim (startBossPhase, bossEnterPhase, bossStart), seine Daten bleiben unberührt');
  const raw = [...s.matchAll(/^\s*b\.hp -= /gm)].length;
  ok(raw === 0, `sim.ts: kein Weg nimmt dem Blob Leben am Schalter vorbei (${raw} ohne Haken)`);
}

console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : '\nGM-Test-Leiste: alles gut');
process.exit(bad ? 1 : 0);
