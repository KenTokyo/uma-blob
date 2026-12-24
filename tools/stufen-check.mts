/** Auftrag 002 (Gespräch 9): sieben Stufen pro Planet – das Gerüst ohne Bild geprüft (src/game/stufen.ts, Zähler in src/game/sim.ts).
 *  1. der Plan (`stufenPlan`, rein, ohne Würfel): Werk Moosmond = Landung · Begegnung · Pilzfeld · Begegnung · Herz des Feldes · Schlussschwarm ·
 *     Endboss (1–7); Begegnung aus / Pool leer / Boss aus → kürzer; 8 Karten-Stufen → trotzdem höchstens 7, lückenlos, Boss 7, Schwarm 6;
 *     viele Größen und Höchstzahlen: nie über der Höchstzahl, beginnt bei 1, steigt nie um mehr als 1;
 *  2. ganze Läufe kopflos (wie tools/sim-check.mts, mit Hilfs-Spielweise): Start auf 1, Stufen lückenlos 1 → Gesamtzahl, nie > 7, Boss erst auf
 *     der letzten Stufe, Sieg erst danach; Werk, Begegnung aus, 8 Stufen, Boss aus, die anderen Planeten; eine Begegnung, die zur Laufzeit
 *     ausfällt, wird übersprungen (Zähler springt, nie darüber); GM ruft den Boss sofort; jede neue Sim beginnt wieder bei 1;
 *  3. Seed-Gleichheit: gleicher Seed → derselbe Lauf wie vor Auftrag 002 (Fingerabdruck aller Ereignisse ohne 'stufe', Zeit, Besiegte, Level,
 *     DNA, Ausgang). Abweichung = Warnung (Balance kann sich später gewollt ändern); mit `--streng` ein Fehler.
 *  4. Text: die F2-Chat-Ortszeile und das HUD zeigen „Planet n · Stufe x/N“, die 7 steht nur in src/game/stufen.ts. */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { FACTORY, type EncounterSet } from '../src/game/encounters.ts';
import { Sim, type Ev } from '../src/game/sim.ts';
import { helpBlob } from '../src/game/blobprofile.ts';
/** Gespräch 10: „mit Hilfe“ = Heilen und Teilen über das GM-Blobprofil (im Werk aus) und die Spezialfähigkeit des Helden, sobald bereit */
const hilfe = <T extends object>(o?: T) => ({ ...o, blob: helpBlob() });
import { STUFEN_PRO_PLANET, stufenPlan, type Abschnitt } from '../src/game/stufen.ts';
import { factoryProfile, PLANET_IDS } from '../src/game/planetprofile.ts';

let bad = 0, good = 0, warn = 0;
const ok = (cond: boolean, text: string) => { if (cond) { good++; console.log(`✓ ${text}`); } else { bad++; console.log(`✗ ${text}`); } return cond; };
const streng = process.argv.includes('--streng');
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const names = (a: Abschnitt[]) => a.map((x) => `${x.nr}:${x.name}`).join(' · ');
/** 1 … n in Folge, jede Nummer wenigstens einmal, nie ein Sprung um mehr als 1 */
const gapless = (nrs: number[], n: number) => nrs[0] === 1 && nrs.every((v, i) => i === 0 || v === nrs[i - 1] || v === nrs[i - 1] + 1) && nrs[nrs.length - 1] === n;

// ---------------------------------------------------------------- the GM's sets (the same as the fingerprint of before)
const noEnc = copy(FACTORY) as EncounterSet; for (const s of noEnc.maps.moosmond.stages) s.after.on = false;
const eight = copy(FACTORY) as EncounterSet;
{ const st = eight.maps.moosmond.stages; eight.maps.moosmond.stages = Array.from({ length: 8 }, (_, i) => ({ ...copy(st[i % 3]), id: `s${i}`, name: `Stufe ${i + 1}`, guardians: i < 3 ? copy(st[i].guardians) : [], after: { on: true, pool: [] } })); }
const allOff = copy(FACTORY) as EncounterSet; for (const e of allOff.encounters) e.on = false;
const zeroPool = copy(FACTORY) as EncounterSet; { const e = zeroPool.encounters[0]; e.weight = 0; for (const s of zeroPool.maps.moosmond.stages) s.after.pool = [e.id]; }

// ---------------------------------------------------------------- 1. the plan
console.log('— Stufenplan');
const werk = new Sim(7);
ok(STUFEN_PRO_PLANET === 7, `STUFEN_PRO_PLANET = ${STUFEN_PRO_PLANET}`);
ok(names(werk.stufen.abschnitte) === '1:Landung · 2:Begegnung · 3:Pilzfeld · 4:Begegnung · 5:Herz des Feldes · 6:Schlussschwarm · 7:Endboss' && werk.stufen.gesamt === 7 && werk.stufen.planet === 1,
  `Werk Moosmond: ${names(werk.stufen.abschnitte)} (Planet ${werk.stufen.planet}, ${werk.stufen.gesamt} Stufen)`);
ok(werk.stufe === 1, 'eine neue Sim steht auf Stufe 1');
const p2 = stufenPlan(werk.mapDef, werk.planet, true, werk.set.encounters);
ok(JSON.stringify(p2) === JSON.stringify(werk.stufen), 'der Plan ist rein: zweimal gebaut = gleich (er nimmt keine Zufallsquelle)');
const planOf = (set: EncounterSet, boss = true) => new Sim(1, { set: copy(set), boss: boss ? undefined : false }).stufen;
{
  const a = planOf(noEnc); ok(a.gesamt === 5 && names(a.abschnitte) === '1:Landung · 2:Pilzfeld · 3:Herz des Feldes · 4:Schlussschwarm · 5:Endboss', `Begegnungen aus: ${names(a.abschnitte)} → „Stufe x/5“`);
  const b = planOf(allOff); ok(b.gesamt === 5 && !b.abschnitte.some((x) => x.art === 'begegnung'), `alle Begegnungen abgeschaltet: keine Begegnungs-Stufe (${b.gesamt} Stufen)`);
  const c = planOf(zeroPool); ok(c.gesamt === 5, `Pool nur mit Gewicht 0: nicht ziehbar, ${c.gesamt} Stufen`);
  const d = planOf(FACTORY as EncounterSet, false); ok(d.gesamt === 6 && d.abschnitte[d.abschnitte.length - 1].art === 'schwarm', `Boss aus: ${names(d.abschnitte)}`);
  const e = planOf(eight); const nrs = e.abschnitte.map((x) => x.nr);
  ok(e.abschnitte.length === 18 && e.gesamt === 7 && gapless(nrs, 7) && e.abschnitte.at(-1)!.art === 'boss' && e.abschnitte.at(-1)!.nr === 7 && e.abschnitte.at(-2)!.nr === 6,
    `8 Karten-Stufen (18 Abschnitte) → ${e.gesamt} Stufen, Nummern ${nrs.join(',')}`);
  // a planet whose profile switches off every kind an encounter brings: no encounter stage there
  const prof = factoryProfile('moosmond');
  for (const sp of Object.keys(prof.gegner) as (keyof typeof prof.gegner)[]) prof.gegner[sp].an = false;
  const f = stufenPlan(werk.mapDef, prof, true, werk.set.encounters);
  ok(!f.abschnitte.some((x) => x.art === 'begegnung'), `Planet schaltet alle Arten ab: keine Begegnungs-Stufe (${names(f.abschnitte)})`);
}
{ // many sizes and limits: never above the limit, from 1, gapless, the boss last on its own number
  let n = 0, fails: string[] = [];
  const base = new Sim(1, { set: copy(eight) });
  for (let st = 1; st <= 8; st++) for (const on of [false, true]) for (const swarm of [false, true]) for (const boss of [false, true]) for (let max = 1; max <= 10; max++) {
    const m = copy(base.mapDef); m.stages = m.stages.slice(0, st); for (const s of m.stages) s.after.on = on; if (!swarm) m.finale.swarm = [];
    const p = stufenPlan(m, base.planet, boss, base.set.encounters, max), nrs = p.abschnitte.map((x) => x.nr);
    n++;
    const want = Math.min(max, p.abschnitte.length);
    if (!(p.gesamt === want && gapless(nrs, want) && (!boss || max < 2 || nrs.at(-1)! > nrs.at(-2)!))) fails.push(`${st} Stufen ${on ? '+Begegnung' : ''} ${swarm ? '+Schwarm' : ''} ${boss ? '+Boss' : ''} max ${max}: ${nrs.join(',')}`);
  }
  ok(!fails.length, `${n} Pläne (1–8 Stufen, mit/ohne Begegnung, Schwarm, Boss, Höchstzahl 1–10): nie darüber, lückenlos ab 1, Boss mit eigener Nummer${fails.length ? '\n   ' + fails.slice(0, 5).join('\n   ') : ''}`);
}

// ---------------------------------------------------------------- 2. whole runs
console.log('— Läufe');
/** plays a run to the end (sim-check's way: always the first card; `helps`: heals below half, splits when three hunt it) and watches the stage */
function play(sim: Sim, helps: boolean, gm?: (sim: Sim, t: number) => void) {
  const dt = 1 / 60; let t = 0; const h = createHash('sha1');
  const seen: number[] = [sim.stufe], why: string[] = [];
  let max = sim.stufe, bossAt = 0, winAt = 0, lastNr = sim.stufe;
  if (sim.stufe !== 1) why.push(`Start auf ${sim.stufe}`);
  while (!sim.over && t < 600) {
    gm?.(sim, t);
    sim.step(dt); t += dt;
    for (const ev of sim.events.splice(0) as Ev[]) {
      if (ev.e === 'stufe') {
        if (ev.von !== lastNr) why.push(`stufe von ${ev.von}, war ${lastNr}`);
        if (ev.nr <= ev.von) why.push(`stufe sinkt ${ev.von}→${ev.nr}`);
        if (ev.gesamt !== sim.stufen.gesamt) why.push('gesamt falsch');
        lastNr = ev.nr; seen.push(ev.nr);
        continue;
      }
      h.update(JSON.stringify(ev));
      if (ev.e === 'bossIntro') bossAt = sim.stufe;
      if (ev.e === 'win') winAt = sim.stufe;
    }
    max = Math.max(max, sim.stufe);
    if (sim.stufe > sim.stufen.gesamt || sim.stufe > STUFEN_PRO_PLANET) why.push(`Stufe ${sim.stufe} > ${sim.stufen.gesamt}`);
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    const b = sim.main;
    if (helps && b.hp / b.max < 0.5) sim.heal();
    if (helps && sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (helps && sim.specialReady) sim.useSpecial();
  }
  const fp = `${sim.over} t=${sim.time.toFixed(3)} kills=${sim.kills} level=${sim.level} dna=${sim.dna} ${h.digest('hex').slice(0, 16)}`;
  return { sim, seen, max, bossAt, winAt, why, fp };
}
type Run = ReturnType<typeof play>;
const line = (r: Run) => `${r.sim.over ?? 'HÄNGT'} nach ${r.sim.time.toFixed(0)} s · Stufen ${r.seen.join('→')}/${r.sim.stufen.gesamt}${r.bossAt ? ` · Boss auf ${r.bossAt}` : ''}${r.winAt ? ` · Sieg auf ${r.winAt}` : ''}${r.why.length ? ` · ${[...new Set(r.why)].slice(0, 3).join('; ')}` : ''}`;
/** a run that has every stage in turn: 1 → gesamt without a gap, never above, boss on the last stage, won on the last one */
function whole(r: Run, label: string, mustWin = true) {
  const n = r.sim.stufen.gesamt, hasBoss = r.sim.stufen.abschnitte.some((a) => a.art === 'boss');
  const clean = !r.why.length && r.max <= Math.min(n, STUFEN_PRO_PLANET) && r.seen.every((v, i) => i === 0 || v === r.seen[i - 1] + 1);
  const ends = r.sim.over === 'win' ? r.winAt === n && r.seen.at(-1) === n : !mustWin && r.sim.over === 'lose';
  const boss = !hasBoss || r.sim.over !== 'win' || r.bossAt === n;
  ok(clean && ends && boss && (r.sim.over === 'win' || !mustWin), `${label}: ${line(r)}`);
}

const BEFORE: Record<string, string> = {
  'moos-7': 'win t=198.000 kills=38 level=8 dna=73 18fd4f1145ec1a61',
  'moos-11': 'win t=230.633 kills=38 level=8 dna=73 5624edf95d95799a',
  'moos-3': 'win t=154.933 kills=38 level=8 dna=73 f047dffd93f4f5bb',
  'moos-21': 'win t=152.567 kills=37 level=8 dna=71 5060fece4338d4cf',
  'moos-42': 'win t=144.233 kills=39 level=8 dna=75 d8cfa7ae4e196380',
  zuckerfrost: 'win t=228.683 kills=44 level=8 dna=79 250991bd4a74b53e',
  glutklumpen: 'win t=226.650 kills=44 level=8 dna=84 1e0062d442b6e016',
  kristallgarten: 'win t=200.483 kills=48 level=8 dna=88 b28e70c5099fd17c',
  sturmriese: 'lose t=257.700 kills=58 level=8 dna=99 7e918e4dce8d4223',
  // Gespräch 12: Vergleich ab Einführung der Planeten 6–15 (Seed 5, mit Hilfe).
  ewigschein: 'lose t=174.000 kills=48 level=8 dna=138 250995c2c232c43b',
  eisvii: 'lose t=245.367 kills=45 level=8 dna=135 ff17576ecc98a616',
  quasarnarbe: 'lose t=190.650 kills=47 level=8 dna=137 c7f5db9be6dd7a84',
  pulsartakt: 'lose t=52.383 kills=7 level=3 dna=31 cae206b26d9a85fc',
  eisenregen: 'lose t=239.917 kills=49 level=8 dna=139 786def59553b3373',
  glaswind: 'lose t=206.383 kills=57 level=8 dna=147 92be86c56629c149',
  methanmond: 'lose t=245.683 kills=50 level=8 dna=131 5ebf51fff44d1772',
  diamantschauer: 'lose t=71.350 kills=13 level=4 dna=37 73010c906576ad2b',
  eisfontaenen: 'lose t=295.617 kills=60 level=8 dna=141 78a51b14c569071f',
  sturmzonen: 'lose t=234.883 kills=65 level=8 dna=155 7157818f98dfe076',
  'begegnung-aus': 'win t=185.783 kills=30 level=8 dna=57 0678fc503f3089b0',
  'acht-stufen': 'win t=252.400 kills=93 level=8 dna=167 6e54e4ac30515a9e',
  'boss-aus': 'win t=117.083 kills=37 level=8 dna=60 03c8f47e63dcd6ab',
};
const fps: Record<string, string> = {};

for (const [seed, helps] of [[7, false], [11, false], [3, true], [21, true], [42, true]] as const) {
  const r = play(new Sim(seed, helps ? hilfe() : undefined), helps); fps[`moos-${seed}`] = r.fp;
  // Gespräch 10: alone (UMA, 120 life, no heal) a run may also end lost – then still with clean stages; with help it must be won
  whole(r, `Werk Moosmond, Seed ${seed}${helps ? ' mit Hilfe' : ''}`, helps);
  if (seed === 7 || seed === 3) {
    // "Nochmal" / "Zur Lobby → Starten" / GM-Testlauf: game.ts builds a new Sim every time (src/game/game.ts newSim)
    const again = new Sim(seed), other = new Sim(seed + 1, { planet: 'moosmond', map: 'moosmond' });
    ok((seed === 3 ? r.sim.over === 'win' && r.sim.stufe === 7 : !!r.sim.over) && again.stufe === 1 && other.stufe === 1 && again.events.every((e) => e.e !== 'stufe'), `nach ${r.sim.over} auf Stufe ${r.sim.stufe}: neue Sim (gleicher / anderer Seed) wieder auf Stufe 1, ohne Ereignis`);
  }
}
const planeten = [
  'moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese',
  'ewigschein', 'eisvii', 'quasarnarbe', 'pulsartakt', 'eisenregen',
  'glaswind', 'methanmond', 'diamantschauer', 'eisfontaenen', 'sturmzonen',
];
ok(PLANET_IDS.join() === planeten.join(), 'Planeten 1–15 in der erwarteten Reihenfolge');
for (const [i, p] of planeten.entries()) {
  // Auch wenn die Hilfs-Spielweise früh verliert, muss die ganze Kette spielbar sein.
  const sim = new Sim(5, { planet: p, map: p });
  const { planet, gesamt, abschnitte } = sim.stufen;
  ok(sim.planet.id === p && planet === i + 1 && gesamt === 7 && abschnitte.every((a, j) => a.nr === j + 1)
    && abschnitte.map((a) => a.art).join() === 'stufe,begegnung,stufe,begegnung,stufe,schwarm,boss',
    `Planet ${i + 1} ${p}: ${names(abschnitte)}`);
  sim.live = { god: true, rate: 1 };
  whole(play(sim, false), `${p} unverwundbar`);
  if (i === 0) continue; // Moosmond mit Hilfe ist oben bereits über drei Seeds geprüft.
  const r = play(new Sim(5, hilfe({ planet: p, map: p })), true); fps[p] = r.fp;
  whole(r, `Planet ${r.sim.stufen.planet} ${p} (${names(r.sim.stufen.abschnitte)})`, false);
}
{ const r = play(new Sim(3, hilfe({ set: copy(noEnc) })), true); fps['begegnung-aus'] = r.fp; whole(r, 'GM: Begegnungen aus'); ok(r.sim.stufen.gesamt === 5, `  … zeigt „Stufe x/${r.sim.stufen.gesamt}“`); }
{ const r = play(new Sim(3, hilfe({ set: copy(eight) })), true); fps['acht-stufen'] = r.fp; whole(r, 'GM: 8 Karten-Stufen'); ok(r.max <= 7 && r.sim.stufen.gesamt === 7, `  … höchste Stufe ${r.max}, nie 8`); }
{ const r = play(new Sim(21, hilfe({ boss: false })), true); fps['boss-aus'] = r.fp; whole(r, 'GM: Boss aus'); ok(r.sim.stufen.gesamt === 6 && r.bossAt === 0, '  … 6 Stufen, kein Boss'); }
{ // an encounter that falls away at run time (startBetween finds nobody): skipped, the count jumps, never above
  class OhneBegegnung extends Sim { protected override startBetween(): boolean { return false; } }
  const r = play(new OhneBegegnung(3, hilfe()), true);
  ok(!r.why.length && r.seen.join() === '1,3,5,6,7' && r.sim.over === 'win' && r.winAt === 7 && r.bossAt === 7, `Begegnung fällt zur Laufzeit aus: ${line(r)}`);
}
{ // the GM calls the boss at once (GM live bar): straight to the last stage, the run still ends there
  let done = false;
  const r = play(new Sim(21, hilfe()), true, (sim, t) => { if (!done && t > 1) { done = sim.startBossPhase(); } });
  ok(done && !r.why.length && r.seen.join() === '1,7' && r.bossAt === 7 && r.max === 7, `GM ruft den Boss sofort: ${line(r)}`);
}
{ // the GM's "Welle jetzt" / "Stufe überspringen" / "Begegnung jetzt" mixed in: never down, never above
  const r = play(new Sim(42, hilfe()), true, (sim, t) => { const k = Math.floor(t * 60); if (k % 900 === 300) sim.gmWaveNow(); if (k % 900 === 600) sim.gmEncounter(); if (k % 1500 === 1400) sim.gmSkip(); });
  ok(!r.why.length && r.max <= r.sim.stufen.gesamt && r.seen.every((v, i) => i === 0 || v > r.seen[i - 1]), `GM drückt „Welle jetzt“, „Begegnung“, „Überspringen“: ${line(r)}`);
}

// ---------------------------------------------------------------- 3. the same seed, the same run as before Auftrag 002
console.log('— Seed-Gleichheit');
const diff = Object.keys(BEFORE).filter((k) => fps[k] !== BEFORE[k]);
if (!diff.length) ok(true, `alle ${Object.keys(BEFORE).length} Läufe gleich wie im jeweiligen Vergleichslauf (Zeit, Besiegte, Level, DNA, Ausgang, Fingerabdruck aller Ereignisse)`);
else if (streng) ok(false, `anders als im Vergleichslauf: ${diff.map((k) => `${k} ${fps[k]} (vorher ${BEFORE[k]})`).join('; ')}`);
else { warn++; console.log(`! anders als im Vergleichslauf (Spielwerte geändert? mit --streng ein Fehler): ${diff.join(', ')}`); }

// ---------------------------------------------------------------- 4. text
console.log('— Anzeige');
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const chat = read('src/ui/chat.ts'), hud = read('src/ui/hud.ts'), game = read('src/game/game.ts');
ok(chat.includes('`Planet ${sim.stufen.planet} · Stufe ${sim.stufe}/${sim.stufen.gesamt} · Level ${sim.level}') && !chat.includes('Gebiet 1 ·'), 'F2-Chat-Ortszeile: „Planet n · Stufe x/N · Level …“');
ok(hud.includes('data-r="areaStufe"') && hud.includes('stufeText(sim.stufe, sim.stufen.gesamt)') && hud.includes('stufeGeschafft(') && hud.includes("'bis '"), 'HUD: Planet/Stufe in der Gebietsanzeige, „geschafft“-Moment, Ergebnisbild „Stufe x/N“ bzw. „bis Stufe x/N“');
ok((game.match(/this\.mitStufe\(/g) ?? []).length >= 5 && game.includes("case 'stufe':"), 'Banner von Stufe, Begegnung, Schwarm (beide), Boss tragen die Stufennummer');
const seven = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter((f) => String(f).endsWith('.ts')).filter((f) => /STUFEN_PRO_PLANET\s*=/.test(read(`src/${f}`)));
ok(seven.length === 1 && String(seven[0]).endsWith('stufen.ts'), `die Höchstzahl steht nur in src/game/stufen.ts`);

console.log(bad ? `\n✗ Stufen pro Planet: ${bad} Fehler, ${good} in Ordnung` : `\n✓ Stufen pro Planet: alle ${good} Prüfungen in Ordnung${warn ? ` (${warn} Warnung)` : ''}`);
process.exit(bad ? 1 : 0);
