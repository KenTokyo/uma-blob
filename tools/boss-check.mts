/** Der Boss (Gespräch 1, Schritt 9; src/game/boss.ts, Sim.boss in src/game/sim.ts) – er muss halten, was der GM auch speichert:
 * (a) das Werk übersteht das Bereinigen unverändert; (b) 500 kaputte Eingaben: Bereinigen wirft nie und gibt immer ein gültiges Set;
 * (c) Speicher (laden, ändern, zurücksetzen, Export/Import); (d) kopflose Läufe auf allen Planeten mit Werk- und Zufalls-Bossdaten: jeder Lauf endet,
 *     keine NaN, Sieg erst nach dem Boss, jede Phase wird erreicht; (e) Boss an/aus wirkt; (f) gleicher Seed ⇒ gleicher Bosskampf;
 * (g) „Bossphase auslösen“ (startBossPhase) mitten im Lauf; (h) die Kampfanalyse sieht Boss-Schaden und Phasendauer; (i) die Haken in den Dateien. */
import { readFileSync } from 'node:fs';
import { rng } from '../src/core/math.ts';
import { BASE_SPECIES, type Species } from '../src/game/data.ts';
import {
  BOSS_KEY, BOSSE_KEY, BOSS_LIMITS, BOSS_TIMES, FACTORY_BOSS, FACTORY_BOSSE, FAEHIGKEITEN, FAEHIGKEIT_IDS, bosseFuerPlanet, bossFor, currentBoss,
  currentBosse, exportBoss, exportBosse, factoryBoss, factoryBosse, importBoss, importBosse, isFactoryBoss, isFactoryBosse, loadBoss, loadBosse, onBoss,
  onBosse, resetBoss, resetBosse, sanitizeBoss, sanitizeBosse, saveBosse, updateBoss, updateBosse, type BossSet,
} from '../src/game/boss.ts';
import { ERW_PLANET_IDS } from '../src/game/erweiterungDaten.ts';
import { MODS, type ModId } from '../src/game/aliens.ts';
import { BossView } from '../src/creatures/boss.ts';
import { HERO_IDS, type HeroId } from '../src/game/helden.ts';
import { PLANET_IDS } from '../src/game/planetprofile.ts';
import { MOD_NUMBERS, Sim, type Ev } from '../src/game/sim.ts';
import { helpBlob } from '../src/game/blobprofile.ts';
import { Sammler, cleanLauf } from '../src/game/kampfanalyse.ts';

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const L = BOSS_LIMITS;

// ---------------------------------------------------------------- the validator (written apart from sanitize on purpose)
const SPECIES_IDS = Object.keys(BASE_SPECIES);
const BAD_TEXT = /[\u0000-\u001f\u007f<>&"`]/;
const isInt = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;
const isNum = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
const isText = (s: unknown, max: number, empty = false) => typeof s === 'string' && s.length <= max && (empty || s.length > 0) && !BAD_TEXT.test(s);
function invalid(b: BossSet): string {
  if (!b || b.version !== 1) return 'version';
  if (!isText(b.name, L.name) || !isText(b.text, L.text, true)) return 'name/text';
  if (!isInt(b.leben, L.leben[0], L.leben[1]) || !isNum(b.schaden, L.schaden[0], L.schaden[1]) || !isNum(b.tempo, L.tempo[0], L.tempo[1])
    || !isNum(b.groesse, L.groesse[0], L.groesse[1]) || !isInt(b.erfahrung, L.erfahrung[0], L.erfahrung[1])) return 'Grundwerte';
  if (!Array.isArray(b.phasen) || b.phasen.length < L.phasen[0] || b.phasen.length > L.phasen[1]) return `Phasen ${b.phasen?.length}`;
  for (const [i, p] of b.phasen.entries()) {
    if (!isText(p.name, L.name)) return `Phase ${i} Name`;
    const a = p.ausloeser;
    const lim = a?.art === 'leben' ? L.leben_pct : a?.art === 'zeit' ? L.zeit : a?.art === 'brut' ? L.brut_s : null;
    if (!lim || !isNum(a.wert, lim[0], lim[1])) return `Phase ${i} Auslöser`;
    if (!isNum(p.tempo, L.phaseTempo[0], L.phaseTempo[1]) || !isNum(p.schaden, L.phaseSchaden[0], L.phaseSchaden[1])) return `Phase ${i} Faktoren`;
    const ids = new Set<string>();
    for (const f of p.faehigkeiten) {
      const d = FAEHIGKEITEN[f.id];
      if (!d || ids.has(f.id)) return `Phase ${i} Fähigkeit ${f.id}`;
      ids.add(f.id);
      if (d.schaden ? !isNum(f.schaden, d.schaden[0], d.schaden[1]) : f.schaden !== 0) return `Phase ${i} ${f.id} Schaden`;
      if (!isNum(f.pause, d.pause[0], d.pause[1]) || !isNum(f.wert, d.wert.min, d.wert.max) || (d.wert.step >= 1 && !Number.isInteger(f.wert))) return `Phase ${i} ${f.id} Werte`;
    }
    const br = p.brut;
    if (typeof br.an !== 'boolean' || !SPECIES_IDS.includes(br.sp) || !isInt(br.level, 1, 3) || !isInt(br.anzahl, L.anzahl[0], L.anzahl[1])
      || !isNum(br.abstand, L.abstand[0], L.abstand[1]) || !isInt(br.max, L.max[0], L.max[1])) return `Phase ${i} Brut`;
    const h = p.heilung;
    if (typeof h.an !== 'boolean' || !['immer', 'unter', 'brut'].includes(h.bedingung) || !isNum(h.menge, L.menge[0], L.menge[1]) || !isNum(h.wert, L.unter[0], L.unter[1])) return `Phase ${i} Heilung`;
  }
  for (const id of PLANET_IDS) { const p = b.planeten?.[id]; if (!p || typeof p.an !== 'boolean' || !isNum(p.staerke, L.staerke[0], L.staerke[1])) return `Planet ${id}`; }
  if (Object.keys(b.planeten).some((k) => !PLANET_IDS.includes(k))) return 'fremder Planet';
  return '';
}

// ---------------------------------------------------------------- (a) the factory
console.log('— Werk');
const F = factoryBoss();
ok(invalid(F) === '' && JSON.stringify(sanitizeBoss(F)) === JSON.stringify(F), `Werk gültig und übersteht das Bereinigen unverändert (${invalid(F) || 'ok'})`);
const ALTE_PLANETEN = ['moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten', 'sturmriese'];
ok(F.phasen.length >= 2 && F.phasen.length <= 5 && ALTE_PLANETEN.every((id) => F.planeten[id]?.an === true)
  && PLANET_IDS.filter((id) => !ALTE_PLANETEN.includes(id)).every((id) => bosseFuerPlanet(id, FACTORY_BOSSE).some((b) => b.set.name !== F.name)),
  `Werk: ${F.name}, ${F.phasen.length} Phasen, auf den 5 alten Planeten an; die 10 neuen Planeten haben eigene Bosse`);
ok(F.phasen.slice(1).every((p) => p.ausloeser.art === 'leben') && F.phasen.every((p) => p.brut.an && p.faehigkeiten.length > 0), 'Werk: jede Phase mit Fähigkeiten und Brut, Wechsel nach Lebens-Schwellen');
ok(F.phasen.some((p) => p.heilung.an), 'Werk: Heilung in einer Phase an');
ok(Object.isFrozen(FACTORY_BOSS) && Object.isFrozen(FACTORY_BOSS.phasen[0]), 'FACTORY_BOSS ist eingefroren');

// ---------------------------------------------------------------- (b) 500 broken inputs
console.log('— 500 kaputte Eingaben');
const r = rng(4242);
const junk = (d = 0): unknown => {
  const k = Math.floor(r() * 14);
  switch (k) {
    case 0: return null;
    case 1: return undefined;
    case 2: return r() * 1e9 - 5e8;
    case 3: return [NaN, Infinity, -Infinity, -0, 1e308][Math.floor(r() * 5)];
    case 4: return ['', '  ', 'abc', '<script>x</script>', '"&`', '12', '-3', 'NaN', '\u0000\u0007', 'x'.repeat(400)][Math.floor(r() * 10)];
    case 5: return r() < 0.5;
    case 6: return d > 3 ? {} : Array.from({ length: Math.floor(r() * 7) }, () => junk(d + 1));
    case 7: return d > 3 ? [] : Object.fromEntries(Array.from({ length: Math.floor(r() * 6) }, (_, i) => [['phasen', 'leben', 'name', 'planeten', 'brut', 'heilung', 'faehigkeiten', 'ausloeser', 'id', '__proto__', 'constructor'][Math.floor(r() * 11)] + (i > 3 ? i : ''), junk(d + 1)]));
    case 8: return FAEHIGKEIT_IDS[Math.floor(r() * FAEHIGKEIT_IDS.length)];
    case 9: return SPECIES_IDS[Math.floor(r() * SPECIES_IDS.length)];
    case 10: return Math.floor(r() * 200) - 50;
    default: return mutate(factoryBoss(), d);
  }
};
/** the factory with a few holes, wrong types and wild numbers */
function mutate(b: BossSet, d: number): unknown {
  const o = JSON.parse(JSON.stringify(b)) as Record<string, unknown> & BossSet;
  const n = 1 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) try {
    const k = Math.floor(r() * 10);
    const ph = (Array.isArray(o.phasen) ? o.phasen[Math.floor(r() * o.phasen.length)] : null) as unknown as Record<string, unknown> | null;
    if (ph && typeof ph !== 'object') continue;
    if (k === 0) (o as Record<string, unknown>)[['leben', 'schaden', 'tempo', 'groesse', 'erfahrung', 'name', 'text'][Math.floor(r() * 7)]] = d < 3 ? junk(d + 1) : 1e12;
    else if (k === 1 && ph) ph[['tempo', 'schaden', 'name', 'ausloeser', 'brut', 'heilung', 'faehigkeiten'][Math.floor(r() * 7)]] = d < 3 ? junk(d + 1) : -1;
    else if (k === 2 && ph) (ph.faehigkeiten as unknown[]).push({ id: FAEHIGKEIT_IDS[Math.floor(r() * 5)], schaden: r() * 1e4 - 50, pause: -r() * 9, wert: r() * 999 });
    else if (k === 3) o.phasen = Array.from({ length: Math.floor(r() * 9) }, () => (r() < 0.5 ? JSON.parse(JSON.stringify(o.phasen[0] ?? {})) : d < 3 ? junk(d + 1) : 0)) as never;
    else if (k === 4 && ph) ph.ausloeser = { art: ['leben', 'zeit', 'brut', 'nie', 3][Math.floor(r() * 5)], wert: r() * 2000 - 500 };
    else if (k === 5 && ph) ph.brut = { an: r() < 0.5 ? 'ja' : true, sp: ['zwick', 'drache', 7, 'nippel'][Math.floor(r() * 4)], level: r() * 9, anzahl: r() * 99, abstand: -4, max: 1e9 };
    else if (k === 6 && ph) ph.heilung = { an: true, menge: r() * 500, bedingung: ['immer', 'unter', 'brut', 'nie'][Math.floor(r() * 4)], wert: r() * 300 - 100 };
    else if (k === 7) (o.planeten as Record<string, unknown>)[[...PLANET_IDS, 'mars'][Math.floor(r() * (PLANET_IDS.length + 1))]] = d < 3 ? junk(d + 1) : { an: 1, staerke: 99 };
    else if (k === 8) o.planeten = (r() < 0.5 ? [] : 'x') as never;
    else (o as Record<string, unknown>).phasen = 'kaputt';
  } catch { /* an earlier hole made this one impossible: fine */ }
  return r() < 0.15 ? JSON.stringify(o) : r() < 0.05 ? JSON.stringify(o).slice(0, 40) : o;
}
let threw = 0, wrong = 0, unstable = 0;
const firstWrong: string[] = [];
const broken: BossSet[] = [];
for (let i = 0; i < 500; i++) {
  const input = i % 3 === 0 ? mutate(factoryBoss(), 0) : junk();
  let out: BossSet | null = null;
  try { out = sanitizeBoss(input); } catch { threw++; continue; }
  const why = invalid(out);
  if (why) { wrong++; if (firstWrong.length < 3) firstWrong.push(why); }
  if (JSON.stringify(sanitizeBoss(out)) !== JSON.stringify(out)) unstable++;
  broken.push(out);
}
ok(threw === 0, `Bereinigen wirft nie (${threw}/500)`);
ok(wrong === 0, `immer ein gültiges Set (${wrong}/500 ungültig${firstWrong.length ? ': ' + firstWrong.join(', ') : ''})`);
ok(unstable === 0, `zweimal bereinigen ändert nichts mehr (${unstable}/500)`);
// every cleaned broken set plays a few seconds of boss fight without NaN or a throw
let simThrew = 0, simNan = 0;
for (const [i, b] of broken.entries()) {
  try {
    const sim = new Sim(100 + i, { boss: b, planet: PLANET_IDS[i % PLANET_IDS.length] });
    sim.live = { god: true, rate: 1 };
    if (sim.boss) sim.startBossPhase();
    for (let k = 0; k < 60 * 8; k++) { sim.step(1 / 60); sim.events.length = 0; if (sim.pending) { sim.choose(sim.offers()[0]); sim.pending = 0; sim.encore = null; } }
    if (!finite(sim)) simNan++;
  } catch (err) { simThrew++; if (simThrew === 1) console.log('   ', err); }
}
ok(simThrew === 0 && simNan === 0, `alle 500 bereinigten Sets spielen 8 s Bosskampf ohne Absturz (${simThrew}) und ohne NaN (${simNan})`);

// ---------------------------------------------------------------- (c) storage
console.log('— Speicher');
{
  const s = mem();
  loadBoss(s);
  ok(isFactoryBoss() && !s.m.has(BOSS_KEY), 'leerer Speicher → Werk, nichts gespeichert');
  let calls = 0;
  const off = onBoss(() => { calls++; });
  updateBoss((d) => { d.name = 'Testmutter'; d.phasen[1].ausloeser = { art: 'zeit', wert: 20 }; d.planeten.moosmond.an = false; });
  ok(currentBoss().name === 'Testmutter' && s.m.has(BOSS_KEY) && calls === 1 && !isFactoryBoss(), 'ändern speichert, Zuhörer gerufen');
  loadBoss(s);
  ok(currentBoss().name === 'Testmutter' && currentBoss().phasen[1].ausloeser.art === 'zeit' && bossFor(currentBoss(), 'moosmond').an === false, 'neu laden: die Änderung ist noch da');
  const text = exportBoss();
  resetBoss();
  ok(isFactoryBoss() && !s.m.has(BOSS_KEY) && calls === 2, 'Zurücksetzen: Werk, Schlüssel weg');
  importBoss(text);
  ok(currentBoss().name === 'Testmutter', 'Import des Exports bringt es zurück');
  importBoss('{kaputt');
  ok(isFactoryBoss(), 'kaputter Import → Werk');
  s.m.set(BOSS_KEY, '[1,2,3]'); loadBoss(s);
  ok(isFactoryBoss(), 'Unsinn im Speicher → Werk');
  updateBoss(() => { throw new Error('x'); });
  ok(isFactoryBoss(), 'ein Fehler beim Ändern lässt alles, wie es war');
  off(); resetBoss(); loadBoss(null);
  ok(bossFor(F, 'unbekannt').an === true && bossFor(F, 'unbekannt').staerke === F.planeten.moosmond.staerke, 'unbekannter Planet: wie Moosmond');
}

// ---------------------------------------------------------------- helpers for runs
function finite(sim: Sim): boolean {
  const n = (v: number) => Number.isFinite(v);
  for (const b of sim.blobs) if (![b.x, b.z, b.hp, b.max, b.kx, b.kz, b.vx, b.vz].every(n)) return false;
  for (const e of sim.enemies) if (![e.x, e.z, e.hp, e.max, e.kx, e.kz, e.yaw, e.r].every(n)) return false;
  for (const s of sim.shots) if (![s.x, s.z, s.vx, s.vz, s.dmg].every(n)) return false;
  const B = sim.boss;
  if (B && ![B.x, B.z, B.t, B.phaseT, B.wandel, B.shield, B.block, B.broodT, B.healT, B.stats.taken, B.stats.dealt, ...B.cds].every(n)) return false;
  return n(sim.time) && n(sim.xp);
}
/** every move seen in any run of this check */
const movesSeen = new Set<string>();
interface Run { sim: Sim; over: string; time: number; nan: boolean; log: string[]; phases: number[]; winAfterBoss: boolean; down: boolean; intro: number; hash: string }
/** plays a run to its end (or `max` s): the first card at each level-up, `helps`: heal and split like a player (Gespräch 10: switched on through
 * the GM blob profile – the factory has them off) and the hero's special whenever it is ready; `god`: the GM's unverwundbar */
function play(seed: number, o: { planet?: string; hero?: HeroId; boss?: BossSet | false; helps?: boolean; god?: boolean; max?: number; strong?: boolean; call?: number } = {}): Run {
  const sim = new Sim(seed, { hero: o.hero, planet: o.planet, map: o.planet, boss: o.boss, blob: o.helps ? helpBlob() : undefined });
  if (o.god) sim.live = { god: true, rate: 1 };
  if (o.strong) { while (sim.gmLevelUp()); }
  const log: string[] = [], phases: number[] = [];
  let nan = false, down = false, winAfterBoss = true, intro = -1, called = false;
  const dt = 1 / 60;
  while (!sim.over && sim.time < (o.max ?? 900)) {
    sim.step(dt);
    if (o.call !== undefined && !called && sim.time >= o.call) { called = sim.startBossPhase(); }
    for (const ev of sim.events.splice(0) as Ev[]) {
      if (ev.e === 'bossIntro') { intro = sim.time; log.push(`intro@${sim.time.toFixed(1)}`); }
      if (ev.e === 'bossArrive') log.push(`da@${sim.time.toFixed(1)}`);
      if (ev.e === 'bossPhase') { phases.push(ev.index); log.push(`P${ev.index + 1}@${sim.time.toFixed(1)}`); }
      if (ev.e === 'bossDown') { down = true; log.push(`tot@${sim.time.toFixed(1)}`); }
      if (ev.e === 'bossAct' || ev.e === 'bossBrood' || ev.e === 'bossHeal') { const k = ev.e === 'bossAct' ? ev.kind : ev.e; movesSeen.add(k); log.push(`${k}@${sim.time.toFixed(2)}`); }
      if (ev.e === 'win' && sim.boss && !down) winAfterBoss = false;
    }
    if (sim.pending > 0 && !sim.encore) { const c = sim.offers()[0]; sim.choose(c); sim.startEncore(c.kind === 'wert' ? 'tackle' : c.part); }
    const b = sim.main;
    if (o.helps && b.hp / b.max < 0.5) sim.heal();
    // Aggro gilt jetzt auf der ganzen Karte. Erst teilen, wenn drei Angreifer im bisherigen Nahbereich sind.
    if (o.helps && sim.enemies.filter(e => e.alive && e.aggro && Math.hypot(e.x - b.x, e.z - b.z) < 5.4).length >= 3) sim.split();
    if (o.helps && sim.specialReady) sim.useSpecial();
    if (Math.round(sim.time * 60) % 30 === 0 && !finite(sim)) nan = true;
  }
  if (!finite(sim)) nan = true;
  const hash = `${sim.over}|${sim.time.toFixed(4)}|${sim.kills}|${sim.level}|${sim.main.hp}|${log.join(',')}|${sim.boss?.stats.taken}|${sim.boss?.stats.dealt}`;
  return { sim, over: sim.over ?? 'HÄNGT', time: sim.time, nan, log, phases, winAfterBoss, down, intro, hash };
}

// ---------------------------------------------------------------- (d) runs with the factory on every planet
console.log('— Läufe mit dem Werk auf allen Planeten');
// Die bisherigen UMA-Siege bleiben einzeln Pflicht. Die Quote misst alle drei Helden mit denselben Seeds.
const bisher: Record<string, number[]> = {
  moosmond: [3, 21, 42], zuckerfrost: [3, 21, 42], glutklumpen: [21, 42], kristallgarten: [21, 42], sturmriese: [],
};
const seeds = [3, 21, 42];
const siege = new Set<string>();
const siegeJeSeed = new Map(seeds.map((s) => [s, 0]));
let werkRuns = 0, werkWins = 0, neuRuns = 0, neuWins = 0, aloneRuns = 0, aloneWins = 0;
const fightTimes: number[] = [];
for (const planet of PLANET_IDS) {
  const alt = Object.hasOwn(bisher, planet);
  for (const hero of HERO_IDS) for (const seed of hero === 'uma' ? [7, ...seeds] : seeds) {
    const helps = seed !== 7;
    const q = play(seed, { planet, hero, helps });
    const win = q.over === 'win';
    if (!helps) { aloneRuns++; if (win) aloneWins++; }
    else if (alt) {
      werkRuns++;
      if (win) { werkWins++; siegeJeSeed.set(seed, siegeJeSeed.get(seed)! + 1); }
      if (hero === 'uma' && bisher[planet].includes(seed)) ok(win, `Bisheriger UMA-Sieg: ${planet} Seed ${seed}`);
    } else {
      neuRuns++;
      if (win) { neuWins++; siege.add(planet); }
    }
    const of = q.sim.boss?.of ?? 0;
    const mussZumBoss = helps && (alt || hero === 'uma');
    ok(q.sim.planet.id === planet && q.sim.hero.id === hero && !q.nan && (win || q.over === 'lose') && (!mussZumBoss || q.intro >= 0), `${planet} ${hero} Seed ${seed}${helps ? ' mit Hilfe' : ''}: ${q.over} nach ${q.time.toFixed(0)} s, keine NaN · ${q.log.filter((x) => /^(intro|da|P\d|tot)@/.test(x)).join(' ')}`);
    if (q.over === 'win') {
      const B = q.sim.boss!;
      fightTimes.push(B.stats.phases.reduce((n, p) => n + p.dauer, 0));
      ok(q.winAfterBoss && q.down && B.state === 'tot' && B.stats.phases.length === of && q.sim.kills - q.sim.poiKills === q.sim.total && q.sim.remaining === 0,
        `   Sieg erst nach dem Boss, alle ${of} Phasen erreicht (${B.stats.phases.map((p) => `${p.name} ${p.dauer.toFixed(0)} s`).join(', ')}), ${q.sim.kills - q.sim.poiKills}/${q.sim.total} Pflichtgegner besiegt`);
    }
  }
}
ok(werkRuns === 45 && werkWins >= werkRuns * 0.7, `Werk 1–5 mit Hilfe: ${werkWins}/${werkRuns} Siege`);
for (const [seed, wins] of siegeJeSeed) ok(wins >= 15 * 0.7, `Werk 1–5 mit Hilfe, Seed ${seed}: ${wins}/15 Siege`);
console.log(`Alle 15 Planeten: allein ${aloneWins}/${aloneRuns}; Bosskampf ${Math.min(...fightTimes).toFixed(0)}–${Math.max(...fightTimes).toFixed(0)} s`);
// Stärke 1,5–2 erhöht Leben und Schaden. Ohne Evolution verlangen wir Bosskontakt in jedem UMA-Hilfslauf
// und Siege auf mindestens der Hälfte der neuen Planeten. Alle Phasen folgen unten für jeden Planeten.
ok(neuRuns === 90 && siege.size >= 5, `Werk 6–15 mit Hilfe: ${neuWins}/${neuRuns} Siege auf ${siege.size}/10 Planeten (${[...siege].join(', ')})`);
// every phase is reached on every planet (unverwundbar, so the blob cannot lose first)
for (const planet of PLANET_IDS) {
  const q = play(5, { planet, god: true });
  ok(q.over === 'win' && !q.nan && q.down && q.winAfterBoss && q.sim.boss?.state === 'tot' && q.sim.boss.of === F.phasen.length && q.sim.boss.stats.phases.length === q.sim.boss.of && q.phases.join() === Array.from({ length: q.sim.boss!.of - 1 }, (_, i) => i + 1).join(),
    `${planet} unverwundbar: jede Phase der Reihe nach erreicht (${q.phases.map((i) => i + 1).join(' → ')}), Sieg nach ${q.time.toFixed(0)} s`);
}

// ---------------------------------------------------------------- random boss data
console.log('— Läufe mit Zufalls-Bossdaten');
const rr = rng(777);
const pickR = <T,>(l: readonly T[]) => l[Math.floor(rr() * l.length)];
function randomBoss(): BossSet {
  const n = 2 + Math.floor(rr() * 4);
  const phasen = Array.from({ length: n }, (_, i) => ({
    name: `Phase ${i + 1}`,
    ausloeser: pickR([{ art: 'leben', wert: Math.round(95 - (i * 85) / n - rr() * 10) }, { art: 'zeit', wert: 4 + rr() * 50 }, { art: 'brut', wert: rr() * 20 }]),
    tempo: 0.5 + rr() * 2, schaden: 0.3 + rr() * 2.5,
    faehigkeiten: FAEHIGKEIT_IDS.filter(() => rr() < 0.55).map((id) => { const d = FAEHIGKEITEN[id]; return { id, schaden: d.schaden ? d.schaden[0] + rr() * 30 : 0, pause: d.pause[0] + rr() * 10, wert: d.wert.min + rr() * (d.wert.max - d.wert.min) }; }),
    brut: { an: rr() < 0.7, sp: pickR(SPECIES_IDS) as Species, level: 1 + Math.floor(rr() * 3), anzahl: 1 + Math.floor(rr() * 5), abstand: 2 + rr() * 20, max: 1 + Math.floor(rr() * 10) },
    heilung: { an: rr() < 0.6, menge: 0.1 + rr() * 8, bedingung: pickR(['immer', 'unter', 'brut'] as const), wert: 5 + rr() * 90 },
  }));
  const planeten = Object.fromEntries(PLANET_IDS.map((id) => [id, { an: true, staerke: 0.25 + rr() * 1.75 }]));
  return sanitizeBoss({ version: 1, name: `Zufall ${Math.floor(rr() * 1000)}`, text: '', leben: 50 + Math.floor(rr() * 3500), schaden: rr() * 40, tempo: 0.3 + rr() * 3, groesse: 0.8 + rr() * 1.6, erfahrung: Math.floor(rr() * 500), phasen, planeten });
}
let randOk = 0, randPhases = 0;
const randBad: string[] = [];
for (let i = 0; i < 40; i++) {
  const b = randomBoss(), planet = PLANET_IDS[i % PLANET_IDS.length];
  // strong blob, boss at once, unverwundbar: every phase must come and the boss must fall (MUEDE ends any endless healing)
  const q = play(300 + i, { planet, boss: b, god: true, strong: true, call: 0.5, max: 1500 });
  const B = q.sim.boss!;
  const good = q.over === 'win' && !q.nan && q.down && B.stats.phases.length === b.phasen.length;
  if (good) randOk++; else if (randBad.length < 4) randBad.push(`#${i} ${planet}: ${q.over}, ${B.stats.phases.length}/${b.phasen.length} Phasen, ${q.time.toFixed(0)} s${q.nan ? ', NaN' : ''}${q.down ? '' : ', ohne bossDown'}`);
  randPhases += B.stats.phases.length;
}
ok(randOk === 40, `40 Zufalls-Bosse (2–5 Phasen, alle Auslöser, Brut, Heilung): ${randOk}/40 ohne NaN besiegt, jede Phase erreicht (${randPhases} Phasen)${randBad.length ? ' · ' + randBad.join(' · ') : ''}`);
// and a few random bosses in a whole normal run
let wholeOk = 0;
for (let i = 0; i < 10; i++) {
  const q = play(500 + i, { planet: PLANET_IDS[i % PLANET_IDS.length], boss: randomBoss(), helps: true, max: 1500 });
  if (!q.nan && (q.over === 'win' ? q.winAfterBoss && q.down : q.over === 'lose')) wholeOk++;
}
ok(wholeOk === 10, `10 ganze Läufe mit Zufalls-Boss enden richtig (Sieg nur nach dem Boss, sonst verloren), keine NaN: ${wholeOk}/10`);

// ---------------------------------------------------------------- (e) boss on / off
console.log('— Boss an/aus');
{
  const offSet = factoryBoss(); offSet.planeten.glutklumpen.an = false;
  const a = play(3, { planet: 'glutklumpen', boss: offSet, helps: true });
  const b = play(3, { planet: 'glutklumpen', boss: false, helps: true });
  const c = play(3, { planet: 'zuckerfrost', boss: offSet, helps: true });
  ok(a.sim.boss === null && a.intro < 0 && a.over === 'win' && !a.sim.bossReady && !a.sim.startBossPhase(), `aus auf Glutklumpen: kein Boss, Sieg nach dem Schwarm (${a.time.toFixed(0)} s), Knopf grau`);
  ok(a.hash === b.hash && a.sim.total === b.sim.total, '„aus“ spielt genau wie ganz ohne Boss (`boss: false`)');
  ok(!!c.sim.boss && c.intro > 0, 'auf Zuckerfrost bleibt er an');
  const one = new Sim(9, { boss: false }), two = new Sim(9, { boss: factoryBoss() });
  ok(two.total === one.total && two.remaining === one.remaining, `der Boss und seine Brut zählen für sich: „übrig“/„gesamt“ bleiben (${one.total})`);
  const strong = factoryBoss(); strong.planeten.moosmond.staerke = 2;
  const s1 = new Sim(4, { boss: strong }), s2 = new Sim(4, { boss: factoryBoss() });
  s1.live = s2.live = { god: true, rate: 1 };
  s1.startBossPhase(); s2.startBossPhase();
  for (let k = 0; k < 120; k++) { s1.step(1 / 60); s2.step(1 / 60); }
  const e1 = s1.enemies.find((e) => e.boss), e2 = s2.enemies.find((e) => e.boss);
  ok(!!e1 && !!e2 && e1.max === Math.round(F.leben * 2) && e2.max === F.leben && Math.abs(e1.def.dmg - F.schaden * 2) < 1e-9, `Stärke wirkt: Leben ${e2?.max} → ${e1?.max}, Hieb ${e2?.def.dmg} → ${e1?.def.dmg}`);
}

// ---------------------------------------------------------------- (f) same seed, same boss fight
console.log('— Gleicher Seed');
{
  let same = 0;
  for (const planet of PLANET_IDS) {
    const a = play(11, { planet, helps: true }), b = play(11, { planet, helps: true });
    // Ein früher Tod (Quasarnarbe auf Stufe 3) liefert zweimal dasselbe leere Bossprotokoll.
    // Den normalen Lauf immer vergleichen und bei kurzem Protokoll zusätzlich den ganzen Kampf wiederholen.
    const gleich = a.hash === b.hash && !a.nan && !b.nan && a.over !== 'HÄNGT';
    let kampf = a.log.length > 10;
    if (!kampf) {
      const x = play(11, { planet, helps: true, god: true }), y = play(11, { planet, helps: true, god: true });
      kampf = x.hash === y.hash && !x.nan && !y.nan && x.over === 'win' && x.down && x.log.length > 10;
      console.log(`  ${planet} Seed 11: ${a.over} auf Stufe ${a.sim.stufe}, ${a.log.length} Bosseinträge, unverwundbar ${x.log.length}`);
    }
    if (gleich && kampf) same++;
    else console.log(`  ${planet} Seed 11: Lauf gleich ${gleich}, Bosskampf bestätigt ${kampf}`);
  }
  const rb = randomBoss();
  const x = play(12, { boss: rb, god: true, strong: true, call: 1 }), y = play(12, { boss: rb, god: true, strong: true, call: 1 });
  ok(same === PLANET_IDS.length && x.hash === y.hash, `gleicher Seed ⇒ gleicher Bosskampf auf ${same}/${PLANET_IDS.length} Planeten und mit Zufalls-Boss (Züge, Brut, Heilung, Phasen gleich)`);
  const z = play(13, { planet: 'moosmond', helps: true });
  ok(z.hash !== play(11, { planet: 'moosmond', helps: true }).hash, 'ein anderer Seed gibt einen anderen Kampf');
}

// ---------------------------------------------------------------- (g) "Bossphase auslösen" in a run
console.log('— Bossphase auslösen');
{
  const sim = new Sim(8);
  sim.live = { god: true, rate: 1 };
  for (let k = 0; k < 300; k++) { sim.step(1 / 60); sim.events.length = 0; }
  ok(sim.bossReady && sim.boss?.state === 'warten', 'mitten in Stufe 1: der Boss ist bereit (Knopf aktiv)');
  ok(sim.startBossPhase() && sim.boss.state === 'auftritt' && sim.swarmed && sim.events.some((e) => e.e === 'bossIntro'), 'auslösen: er kommt sofort (Auftritt, Stufen und Schwarm entfallen)');
  ok(sim.startBossPhase() && sim.boss.t <= 0.05, 'noch einmal: er bricht gleich hervor');
  let arrived = false;
  for (let k = 0; k < 10 && !arrived; k++) { sim.step(1 / 60); arrived = sim.events.some((e) => e.e === 'bossArrive'); }
  ok(arrived && sim.boss.state === 'kampf' && sim.enemies.some((e) => e.boss && e.alive), 'er ist da');
  const seen: number[] = [];
  for (let i = 1; i < sim.boss.of; i++) {
    for (let k = 0; k < 60 * 2.2; k++) { sim.step(1 / 60); for (const ev of sim.events.splice(0)) if (ev.e === 'bossPhase') seen.push(ev.index); }
    ok(sim.bossReady && sim.startBossPhase() && sim.boss.phase === i && sim.boss.wandel > 0, `auslösen springt in Phase ${i + 1}`);
    ok(!sim.bossReady && !sim.startBossPhase(), '   während der Verwandlung geht es nicht noch einmal');
  }
  for (let k = 0; k < 60 * 2.2; k++) sim.step(1 / 60);
  ok(!sim.bossReady && !sim.startBossPhase() && sim.boss.phase === sim.boss.of - 1, 'in der letzten Phase: nichts mehr auszulösen (Knopf grau)');
  const bossE = sim.enemies.find((e) => e.boss)!;
  const hp0 = bossE.hp;
  let t = 0;
  while (!sim.over && t < 900) { sim.step(1 / 60); t += 1 / 60; if (sim.pending) { sim.choose(sim.offers()[0]); sim.encore = null; } }
  ok(sim.over === 'win' && finite(sim) && sim.boss.state === 'tot' && hp0 > 0, `danach zu Ende gespielt: ${sim.over} nach ${sim.time.toFixed(0)} s, keine NaN`);
  // taken off by the GM: the run still ends
  const g = new Sim(2); g.live = { god: true, rate: 1 };
  g.startBossPhase(); g.startBossPhase();
  for (let k = 0; k < 30; k++) g.step(1 / 60);
  const id = g.enemies.find((e) => e.boss)?.id ?? 0;
  ok(g.gmRemove(id) && g.boss?.state === 'tot', 'der GM nimmt den Boss vom Feld: er gilt als weg');
  g.gmRemoveAll();
  for (let k = 0; k < 150 && !g.over; k++) g.step(1 / 60);
  ok(g.over === 'win', `… und der Lauf endet (${g.over ?? 'HÄNGT'})`);
}

// ---------------------------------------------------------------- the boss's moves and the safety
console.log('— Züge, Brut, Heilung, Sicherheit');
{
  const b = factoryBoss();
  // the shield first: the list is the order of precedence, and the shield only comes when it is hurt
  b.phasen = [0, 1].map((i) => ({ ...b.phasen[i], faehigkeiten: [...FAEHIGKEIT_IDS].reverse().map((id) => ({ id, schaden: FAEHIGKEITEN[id].schaden ? 5 : 0, pause: 3, wert: FAEHIGKEITEN[id].wert.def })), heilung: { an: true, menge: 2, bedingung: 'immer' as const, wert: 50 } }));
  b.phasen[1].ausloeser = { art: 'zeit', wert: 40 };
  const q = play(6, { boss: b, god: true, strong: true, call: 0.5, max: 600 });
  const kinds = new Set(q.log.map((x) => x.split('@')[0]));
  ok(kinds.has('schild') && kinds.has('wirbel') && kinds.has('hieb'), `Vorrang: der Schild zuerst, dann der Wirbel aus der Nähe (${[...kinds].filter((k) => !/^(intro|da|tot|P\d)$/.test(k)).join(', ')})`);
  ok(FAEHIGKEIT_IDS.every((id) => movesSeen.has(id)) && movesSeen.has('hieb'), `in allen Läufen dieser Prüfung kommt jeder Zug vor: ${[...movesSeen].join(', ')}`);
  ok(kinds.has('bossBrood') && kinds.has('bossHeal'), 'Brut-Ausstoß und Heilung kommen vor');
  // a boss that heals faster than anything can hurt it: worn out after MUEDE s, then it falls
  const t = factoryBoss();
  t.leben = 20000; t.phasen = t.phasen.slice(0, 2).map((p) => ({ ...p, faehigkeiten: [{ id: 'schild' as const, schaden: 0, pause: 4, wert: 95 }], heilung: { an: true, menge: 20, bedingung: 'immer' as const, wert: 50 } }));
  t.planeten.moosmond.staerke = 4;
  const w = play(1, { boss: t, god: true, strong: true, call: 0.5, max: 4000 });
  ok(w.over === 'win' && !w.nan, `unbesiegbar gebauter Boss (80 000 Leben, Schild 95 %, Heilung 20 %): nach ${BOSS_TIMES.MUEDE} s erschöpft, fällt nach ${w.time.toFixed(0)} s`);
}

// ---------------------------------------------------------------- (h) the fight analysis
console.log('— Kampfanalyse');
{
  const S = new Sammler(false);
  const sim = new Sim(3, { blob: helpBlob() });
  let t = 0;
  while (!sim.over && t < 900) {
    sim.step(1 / 60); t += 1 / 60;
    S.feed(sim, sim.events); sim.events.length = 0;
    if (sim.pending > 0 && !sim.encore) { const c = sim.offers()[0]; sim.choose(c); sim.startEncore(c.kind === 'wert' ? 'tackle' : c.part); }
    if (sim.main.hp / sim.main.max < 0.5) sim.heal();
  }
  const l = S.letzteFertig!;
  const bs = l.abschnitte.filter((a) => a.art === 'boss');
  ok(!!l.boss && l.boss.name === F.name && l.boss.schaden > 0 && l.boss.erlitten >= 0 && l.boss.von === F.phasen.length, `Boss-Bilanz: ${l.boss?.name}, ${l.boss?.schaden} Schaden an ihm, ${l.boss?.erlitten} von ihm, Phase ${l.boss?.phasen}/${l.boss?.von}, ${l.boss?.besiegt ? 'besiegt' : 'nicht besiegt'} (${l.ende})`);
  ok(bs.length === l.boss!.phasen && bs.every((a) => a.dauer >= 0) && (l.ende !== 'sieg' || (l.boss!.besiegt && bs.length === F.phasen.length)), `Phasendauer als Abschnitte: ${bs.map((a) => `${a.name} ${a.dauer} s`).join(', ')}`);
  ok(l.erlitten.some((e) => e.name === F.name && e.sp === null), 'erlittener Schaden nennt den Boss beim Namen');
  const c = cleanLauf(JSON.parse(JSON.stringify(l)));
  ok(!!c && JSON.stringify(c.boss) === JSON.stringify(l.boss) && c.abschnitte.filter((a) => a.art === 'boss').length === bs.length, 'gespeichert und geladen: Boss-Bilanz und Boss-Abschnitte bleiben');
  ok(cleanLauf({ ...JSON.parse(JSON.stringify(l)), boss: { name: '<b>', schaden: -5, phasen: 99, von: 'x' } })?.boss?.schaden === 0, 'kaputte Boss-Bilanz wird bereinigt');
}

// ---------------------------------------------------------------- (j) Boss-Sammlung, Phänotyp, Adds
console.log('— Sammlung, Phänotyp, Adds');
{
  const validNew = (b: BossSet): string => {
    if (!Array.isArray(b.mods) || b.mods.some((m) => typeof m !== 'string')) return 'mods';
    const slots = b.mods.map((id) => MODS.find((m) => m.id === id)?.slot);
    if (slots.some((x) => !x) || new Set(slots).size !== slots.length) return 'mods doppelt/unbekannt';
    const a = b.adds;
    if (!a || typeof a.an !== 'boolean' || !SPECIES_IDS.includes(a.sp) || !isInt(a.level, 1, 3) || !isInt(a.anzahl, L.addsAnzahl[0], L.addsAnzahl[1])) return 'adds';
    for (const id of PLANET_IDS) if (!isInt(b.planeten[id]?.anzahl, L.ausgaben[0], L.ausgaben[1])) return `anzahl ${id}`;
    return '';
  };
  // Gespräch 2: Werk-Sammlung = Krustula (alte Planeten) + ein eigener Boss je neuem Planeten
  ok(Array.isArray(FACTORY_BOSSE) && FACTORY_BOSSE.length === 1 + ERW_PLANET_IDS.length && FACTORY_BOSSE[0].name === 'Krustula' && Object.isFrozen(FACTORY_BOSSE) && Object.isFrozen(FACTORY_BOSSE[0]), `Werk-Sammlung: Krustula und ${ERW_PLANET_IDS.length} eigene Bosse, eingefroren`);
  ok(F.mods.length === 0 && F.adds.an === false && PLANET_IDS.every((id) => F.planeten[id].anzahl === 1) && JSON.stringify(sanitizeBosse(factoryBosse())) === JSON.stringify(factoryBosse()),
    'Werk-Boss: kein Phänotyp, keine Adds, überall Anzahl 1; Bereinigen lässt die Sammlung unverändert');

  // Phänotyp: unbekanntes fällt weg, je Platz nur die erste Veränderung, Platz-Reihenfolge
  const ph = factoryBoss();
  ph.mods = ['wut', 'hoerner', 'unbekannt', 'augen', 'hoerner', 'platten'] as unknown as ModId[];
  const phc = sanitizeBoss(ph);
  ok(phc.mods.join() === 'hoerner,platten,wut', `Phänotyp bereinigt: je Platz eine, unbekanntes weg, Platz-Reihenfolge (${phc.mods.join(', ')})`);
  const aw = sanitizeBoss({ ...factoryBoss(), adds: { an: true, sp: 'gibtsnicht', level: 99, anzahl: 999 } });
  ok(aw.adds.an === true && aw.adds.sp === 'zwick' && aw.adds.level === 3 && aw.adds.anzahl === L.addsAnzahl[1] && validNew(aw) === '', `Adds in Grenzen bereinigt (${aw.adds.sp}, Stufe ${aw.adds.level}, ${aw.adds.anzahl})`);
  const pw = sanitizeBoss({ ...factoryBoss(), planeten: { ...factoryBoss().planeten, moosmond: { an: true, staerke: 9, anzahl: 99 } } });
  ok(bossFor(pw, 'moosmond').anzahl === L.ausgaben[1] && pw.planeten.moosmond.staerke === L.staerke[1] && bossFor(pw, 'unbekannt').anzahl === bossFor(pw, 'moosmond').anzahl,
    `Anzahl je Planet in Grenzen, unbekannter Planet wie Moosmond (${bossFor(pw, 'moosmond').anzahl})`);

  // Sammlung: 300 kaputte Eingaben werfen nie und geben 1–8 gültige Bosse
  let sthrew = 0, sbad = 0, sstab = 0;
  for (let i = 0; i < 300; i++) {
    const len = 1 + (i % 15);
    const input = i % 4 === 0 ? Array.from({ length: len }, (_, k) => broken[(i + k * 3) % broken.length])
      : i % 4 === 1 ? junk()
        : i % 4 === 2 ? JSON.stringify({ v: 1, bosse: Array.from({ length: len }, (_, k) => broken[(i * 3 + k) % broken.length]) })
          : { v: 1, bosse: junk() };
    try {
      const out = sanitizeBosse(input);
      if (!Array.isArray(out) || out.length < 1 || out.length > L.bosse[1] || out.some((b) => invalid(b) || validNew(b))) sbad++;
      else if (JSON.stringify(sanitizeBosse(out)) !== JSON.stringify(out)) sstab++;
    } catch { sthrew++; }
  }
  ok(sthrew === 0 && sbad === 0 && sstab === 0, `Sammlung: 300 kaputte Eingaben werfen nie, 1–8 gültige Bosse, zweimal bereinigen ändert nichts (${sthrew}/${sbad}/${sstab})`);
  const single = sanitizeBosse({ name: 'Alt', leben: 100, phasen: factoryBoss().phasen });
  ok(single.length === 1 && single[0].name === 'Alt' && validNew(single[0]) === '', 'ein einzelner alter Boss wird als Sammlung mit einem Boss gelesen');

  // Speicher: alter Einzel-Schlüssel wird übernommen; Sammlung speichern, laden, Export/Import, Zurücksetzen
  const mem2 = mem();
  loadBosse(mem2);
  const oldOne = factoryBoss(); oldOne.name = 'Alter Boss';
  mem2.m.set(BOSS_KEY, JSON.stringify(oldOne));
  loadBosse(mem2);
  ok(currentBosse().length === 1 && currentBoss().name === 'Alter Boss' && currentBoss().planeten.moosmond.anzahl === 1, 'alter Speicher ab.boss.v1 wird als Sammlung mit einem Boss übernommen');
  let scalls = 0;
  const stopB = onBosse(() => { scalls++; });
  const two = factoryBoss(); two.name = 'Zweite Brut';
  two.mods = ['hoerner', 'platten'] as ModId[];
  two.adds = { an: true, sp: 'falter', level: 2, anzahl: 3 };
  for (const id of PLANET_IDS) { two.planeten[id].an = id === 'moosmond'; two.planeten[id].anzahl = 1; }
  two.planeten.moosmond.anzahl = 2;
  updateBosse((list) => {
    for (const id of PLANET_IDS) list[0].planeten[id].an = id === 'moosmond';
    list[0].planeten.moosmond.anzahl = 2;
    list.push(two);
  });
  ok(currentBosse().length === 2 && currentBosse()[1].name === 'Zweite Brut' && currentBosse()[0].planeten.moosmond.anzahl === 2 && scalls === 1,
    `Sammlung ändern speichert, Zuhörer einmal gerufen (${currentBosse().length} Bosse, ${scalls})`);
  const keyRoster = mem2.m.get(BOSSE_KEY) ?? '', keyOld = mem2.m.get(BOSS_KEY) ?? '';
  ok(keyRoster.includes('Zweite Brut') && JSON.parse(keyOld).name === 'Alter Boss', 'neuer Sammlungsschlüssel und alter Einzel-Schlüssel (erster Boss) werden geschrieben');
  loadBosse(mem2);
  ok(currentBosse().length === 2 && currentBosse()[1].adds.anzahl === 3 && currentBosse()[1].mods.join() === 'hoerner,platten', 'neu laden: Sammlung mit Phänotyp und Adds ist noch da');
  const textB = exportBosse();
  resetBosse();
  ok(isFactoryBosse() && currentBosse().length === factoryBosse().length && !mem2.m.has(BOSSE_KEY) && !mem2.m.has(BOSS_KEY) && scalls === 2, 'Zurücksetzen: Werk, Schlüssel weg');
  importBosse(textB);
  ok(currentBosse().length === 2 && currentBosse()[1].name === 'Zweite Brut', 'Import des Sammlungs-Exports bringt beide Bosse zurück');
  importBosse('{kaputt');
  ok(isFactoryBosse(), 'kaputter Sammlungs-Import → Werk');
  updateBosse(() => { throw new Error('x'); });
  ok(isFactoryBosse(), 'ein Fehler beim Ändern der Sammlung lässt alles, wie es war');
  stopB(); resetBosse();

  // bosseFuerPlanet: Reihenfolge, an/aus, Anzahl
  const order = bosseFuerPlanet('moosmond', [two, factoryBoss()]);
  ok(order.length === 2 && order[0].set.name === 'Zweite Brut' && order[0].anzahl === 2 && order[1].set.name === 'Krustula' && bosseFuerPlanet('zuckerfrost', [two]).length === 0,
    `bosseFuerPlanet: nur zugeordnete Bosse in Sammlungs-Reihenfolge, mit Anzahl (${order.map((o) => `${o.set.name}×${o.anzahl}`).join(', ')})`);
}

// ---------------------------------------------------------------- (k) mehrere Bosse, Adds, Phänotyp im Lauf
console.log('— Mehrere Bosse, Adds, Phänotyp im Kampf');
{
  const onlyMoosmond = (b: BossSet): BossSet => {
    for (const id of PLANET_IDS) { b.planeten[id].an = id === 'moosmond'; b.planeten[id].staerke = 1; b.planeten[id].anzahl = 1; }
    return b;
  };
  const quick = (name: string, leben: number): BossSet => {
    const b = onlyMoosmond(factoryBoss());
    b.name = name; b.leben = leben; b.mods = []; b.adds = { an: false, sp: 'zwick', level: 1, anzahl: 1 };
    b.phasen = b.phasen.slice(0, 2).map((p, i) => ({
      ...p, ausloeser: i === 0 ? p.ausloeser : { art: 'leben' as const, wert: 50 },
      faehigkeiten: [], brut: { ...p.brut, an: false }, heilung: { ...p.heilung, an: false },
    }));
    return b;
  };
  const alpha = quick('Alpha', 80), beta = quick('Beta', 90);
  alpha.planeten.moosmond.anzahl = 2;
  beta.planeten.moosmond.anzahl = 1;
  saveBosse([alpha, beta]);
  const sim = new Sim(4321, { planet: 'moosmond' });
  sim.live = { god: true, rate: 1 };
  while (sim.gmLevelUp());
  const intro: string[] = [], down: string[] = [];
  let won = false;
  for (let k = 0; k < 60 * 500 && !sim.over; k++) {
    sim.step(1 / 60);
    if (k === 10) sim.startBossPhase();
    for (const ev of sim.events.splice(0) as Ev[]) {
      if (ev.e === 'bossIntro') intro.push(ev.name);
      if (ev.e === 'bossDown') down.push(ev.name);
      if (ev.e === 'win') won = true;
    }
    if (sim.pending) { sim.choose(sim.offers()[0]); sim.encore = null; }
  }
  ok(intro.join(',') === 'Alpha,Alpha,Beta' && down.join(',') === 'Alpha,Alpha,Beta' && sim.over === 'win' && won && finite(sim),
    `zwei Bosse mit Anzahl 2 + 1 kommen nacheinander (${intro.join(' → ')}), Sieg erst nach dem letzten (${sim.over ?? 'HÄNGT'}, ${sim.time.toFixed(0)} s)`);
  resetBosse();

  // Adds: erscheinen mit dem Boss, richtige Art/Stufe/Anzahl, zerfallen mit ihm
  const ab = quick('Adds-Boss', 500);
  ab.adds = { an: true, sp: 'zwick', level: 2, anzahl: 3 };
  const asim = new Sim(777, { planet: 'moosmond', boss: ab });
  asim.live = { god: true, rate: 1 };
  asim.startBossPhase(); asim.startBossPhase();
  let added = 0, addOk = false;
  for (let k = 0; k < 60 * 8; k++) {
    asim.step(1 / 60);
    const list = asim.enemies.filter((e) => e.add && e.alive);
    if (list.length > added) { added = list.length; addOk = list.every((e) => e.sp === 'zwick' && e.level === 2 && e.aggro); }
    asim.events.length = 0;
    if (added === 3) break;
  }
  ok(added === 3 && addOk, `Adds: 3 Zwickkäfer der Stufe 2 erscheinen mit dem Boss (${added})`);
  const bossFoe = asim.enemies.find((e) => e.boss && e.alive);
  const gone = asim.gmRemove(bossFoe?.id ?? 0);
  asim.events.length = 0;
  ok(gone && asim.boss?.state === 'tot' && asim.enemies.filter((e) => e.add && e.alive).length === 0, 'der GM nimmt den Boss weg: seine Adds zerfallen mit ihm');

  // Phänotyp: Leben, Schaden, Verteidigung wirken; 3D-Anbauteile kommen dazu
  const withMods = (mods: ModId[], name = 'Pheno') => { const b = quick(name, 1000); b.mods = mods; return b; };
  const spawnOf = (mods: ModId[]) => {
    const s = new Sim(31, { planet: 'moosmond', boss: withMods(mods) });
    s.live = { god: true, rate: 1 };
    s.startBossPhase(); s.startBossPhase(); s.step(1 / 60); s.step(1 / 60);
    return s.enemies.find((e) => e.boss) as NonNullable<ReturnType<Sim['enemies']['find']>>;
  };
  const baseE = spawnOf([]), tankE = spawnOf(['platten']), glassE = spawnOf(['glas']), giantE = spawnOf(['riese']);
  ok(baseE.max === 1000 && tankE.max === Math.round(1000 * MOD_NUMBERS.platten) && glassE.max === Math.round(1000 * MOD_NUMBERS.glass),
    `Phänotyp Leben: Panzerplatten → ${tankE.max}, Glaskörper → ${glassE.max}, schlicht → ${baseE.max}`);
  ok(Math.abs(glassE.def.dmg - F.schaden * MOD_NUMBERS.glassDmg) < 1e-9 && Math.abs(giantE.def.dmg - F.schaden * MOD_NUMBERS.giantDmg) < 1e-9 && glassE.def.mods?.includes('glas') === true,
    `Phänotyp Schaden: Glaskörper ×${MOD_NUMBERS.glassDmg} (${glassE.def.dmg}), Riesenwuchs ×${MOD_NUMBERS.giantDmg} (${giantE.def.dmg}), trägt die Plätze`);
  // Leuchtkörper: heilt sich im Kampf von selbst
  const ls = new Sim(32, { planet: 'moosmond', boss: withMods(['leucht']) });
  ls.live = { god: true, rate: 1 };
  ls.startBossPhase(); ls.startBossPhase(); ls.step(1 / 60); ls.step(1 / 60);
  const le = ls.enemies.find((e) => e.boss)!;
  le.hp = Math.floor(le.max * 0.5);
  const beforeHeal = le.hp;
  for (let k = 0; k < 60; k++) ls.step(1 / 60);
  ok(le.hp > beforeHeal, `Phänotyp Leuchtkörper: regeneriert im Kampf (${beforeHeal} → ${Math.round(le.hp)})`);
  // 3D-Anbauteile: gewählte Plätze bauen mehr Teile als der schlichte Boss
  const count = (o: BossView): number => { let n = 0; o.group.traverse(() => { n++; }); return n; };
  const plainV = new BossView({ r: 1.45 }), phenoV = new BossView({ r: 1.45, mods: ['hoerner', 'platten', 'scheren', 'stacheln', 'sprung', 'wut'] });
  ok(count(phenoV) > count(plainV) + 6, `3D-Phänotyp: sechs gewählte Plätze bauen Anbauteile an den Boss (${count(plainV)} → ${count(phenoV)} Knoten)`);
  plainV.dispose(); phenoV.dispose();

  // Haken in der Oberfläche: Sammlung, Phänotyp, Adds, Anzahl
  const ui = read('src/ui/gmboss.ts');
  ok(/select-boss/.test(ui) && /dup-boss/.test(ui) && /add-boss/.test(ui) && /del-boss/.test(ui), 'Bosseditor: Bosse auswählen, anlegen, kopieren, löschen');
  ok(/phenoHtml/.test(ui) && /SLOT_IDS\.map/.test(ui) && /MODS_BY_SLOT/.test(ui), 'Bosseditor: Phänotyp mit den sechs Plätzen aus der Alien-Werkstatt');
  ok(/adds-on/.test(ui) && /adds-sp/.test(ui) && /adds-lvl/.test(ui) && /ad\.anzahl/.test(ui) && /pl\.\$\{pd\.id\}\.anzahl/.test(ui), 'Bosseditor: Adds (Art, Stufe, Anzahl) und Anzahl je Planet');
  ok(new BossView({ r: 1.45, mods: ['hoerner'] }).group.children.length > 0, 'BossView nimmt den Phänotyp an');
}

// ---------------------------------------------------------------- (i) hooks in the files
console.log('— Haken');
{
  const pkg = read('package.json'), main = read('src/main.ts'), gm = read('src/ui/gm.ts'), sim = read('src/game/sim.ts'), game = read('src/game/game.ts');
  ok(/boss-check\.mts/.test(pkg), 'package.json: check ruft dieses Skript');
  ok(/loadBoss\(\);/.test(main), 'main.ts lädt den Boss beim Start');
  ok(/Bosseditor/.test(gm) && /gmboss/.test(gm), 'gm.ts: Kachel „Bosseditor“');
  ok(/get bossReady\(\): boolean/.test(sim) && /startBossPhase\(\): boolean/.test(sim), 'sim.ts: bossReady / startBossPhase');
  ok(/creatures\/boss\.ts/.test(game) && /bossIntro/.test(game) && /bossPhase/.test(game), 'game.ts zeigt den Boss (Kreatur, Auftritt, Phasen)');
}

console.log(`\n${bad ? '✗' : '✓'} boss-check: ${bad ? `${bad} schlecht` : 'alles gut'}`);
process.exit(bad ? 1 : 0);
