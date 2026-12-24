/** Gespräch 10, Runde 3 (UMA Blob v0.2), Schritt 1: die Grundfunktionen unter Last – viele ganze Läufe aller drei Helden durch den
 * Ablauf auf Planet 1, mit Messfühlern an den Stellen, an denen Schaden entsteht.
 *
 * 1. Ganze Läufe (3 Helden × viele Seeds; Spieler-Ersatz: Karten der Reihe nach, Spezial meist sobald bereit, wechselnde Zielwahl,
 *    Antippen): kein Absturz, jeder Lauf endet (Sieg/Niederlage), keine kaputten Zahlen (NaN), keine hängenden Geschosse.
 * 2. Schaden genau beim Treffer – Held: Nahkampf genau beim Aufprall (Ausholzeit), Geschoss genau beim Auftreffen (nah am Ziel), Body Slam
 *    genau beim Aufschlag; je Angriff jedes Ziel höchstens einmal; nie ein Ausholen auf ein totes Ziel.
 *    Gegner: Nahkampf genau im Schritt seines Schlags ('strike', Ausholen fertig), Fernkampf nur beim Auftreffen seines Geschosses.
 * 3. Niemand steckt fest: der Held läuft, wenn er sein Ziel nicht erreicht; wache Gegner, die hinwollen, kommen vom Fleck.
 * 4. Wahl und Level-up blockieren nie (immer Karten da), nach der Wahl geht es weiter; Neustart: ein neuer Lauf trägt nichts vom alten mit
 *    (gleicher Seed nach anderen Läufen = gleicher Lauf).
 * 5. Zielwahl: jeder der fünf Befehle wählt, was er sagt.
 * 6. INT wirkt (Spezialschaden / Schild und Mana pro Sekunde, Zahlen in src/game/helden.ts `INT_WIRKUNG`).
 * 7. Oberfläche: die Verbesserungskarte des Primärangriffs rechnet mit dem Helden (Schaden, Reichweite, Tempo); der Charaktereditor zählt
 *    die Schläge pro Sekunde mit dem Primärangriff des Helden.
 *
 * Aufruf: node tools/v02-check.mts   (optional: SEEDS=30 für mehr Läufe) */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
installDom({ fine: true, storage: true });

const { HEROES, HERO_IDS, COMBAT, PART_HERO, INT_WIRKUNG, keineBoni } = await import('../src/game/helden.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { heroValues, intFaktor } = await import('../src/game/heldenkampf.ts');
const { Sim } = await import('../src/game/sim.ts');
const { factoryBlob } = await import('../src/game/blobprofile.ts');
const { levelCard } = await import('../src/ui/hud.ts');
type Sim = InstanceType<typeof Sim>;
type Ev = Sim['events'][number];
type HeroId = typeof HERO_IDS[number];
type Enemy = Sim['enemies'][number];
type Fighter = Sim['blobs'][number];
type Action = NonNullable<Fighter['body']>;
type Shot = Sim['shots'][number];
// die inneren Wege der Sim, an denen die Messfühler hängen (zur Laufzeit gewöhnliche Methoden)
interface Inner { hurtEnemy(e: Enemy, dmg: number, crit: boolean, from: string, fx: number, fz: number, knock: number): void; hurtBlob(b: Fighter, raw: number, fx: number, fz: number, by?: number): void; emit(ev: Ev): void; spawn(sp: string, x: number, z: number, level: number, group: number, o?: object): Enemy }
const DT = 1 / 60, EPS = 1e-6;
const SEEDS = Math.max(3, Number(process.env.SEEDS) || 12);

// ================================================================ 1.–4. Ganze Läufe mit Messfühlern
interface Lauf {
  sim: Sim; t: number; crash: string; nan: number;
  /** Fehler der Messfühler, je Art die erste Stelle als Beispiel */
  fehler: Map<string, { n: number; bsp: string }>;
  hits: number; foeHits: number; aborts: number; fizzles: number; wahlen: number; levelups: number; heldStuck: number; feindStuck: number; maxShots: number;
}
const merke = (L: Lauf, art: string, bsp: string) => { const f = L.fehler.get(art); if (f) f.n++; else L.fehler.set(art, { n: 1, bsp }); };

function spiele(hero: HeroId, seed: number, opt: { special: boolean; ziel: 'fest' | 'wechsel' | 'tippen' }): Lauf {
  const sim = new Sim(seed, { hero, ablauf: true });
  const I = sim as unknown as Inner;
  const L: Lauf = { sim, t: 0, crash: '', nan: 0, fehler: new Map(), hits: 0, foeHits: 0, aborts: 0, fizzles: 0, wahlen: 0, levelups: 0, heldStuck: 0, feindStuck: 0, maxShots: 0 };
  const W = HEROES[hero].primary.windup;
  let inStep = false;
  /** je Nahkampf-Aktion / Body Slam / Geschoss: wen es schon traf */
  const gotroffen = new WeakMap<object, Set<number>>();
  const once = (key: object, id: number, was: string) => {
    let s = gotroffen.get(key);
    if (!s) gotroffen.set(key, (s = new Set()));
    if (s.has(id)) merke(L, 'doppelter Treffer', `${was} traf Gegner ${id} zweimal (t=${sim.time.toFixed(2)})`);
    s.add(id);
  };
  let slam: { t0: number; dur: number; key: object } | null = null;

  const hurtEnemy = I.hurtEnemy.bind(sim);
  I.hurtEnemy = (e, dmg, crit, from, fx, fz, knock) => {
    if (!e.dummy && inStep) {
      if (!e.alive) merke(L, 'Schaden an Totem versucht', `${from} auf ${e.sp} ${e.id}`);
      if (from === 'tackle') {
        // Nahkampf des Helden: genau im Schritt, in dem die Ausholzeit voll wird
        const a = sim.blobs.map((b) => b.body).find((x): x is Action => !!x && x.part === 'tackle' && x.done === 1 && x.t >= W - EPS && x.t < W + DT + EPS);
        if (!a) merke(L, 'Nahkampf-Schaden nicht beim Aufprall', `auf ${e.sp} t=${sim.time.toFixed(2)}`);
        else once(a, e.id, 'ein Tackle');
      } else if (from === 'bioshot' || from === 'barrage') {
        // several shots of a salvo can land in one step: take one that has not hit this enemy yet (only when none is left is it a double)
        const at = sim.shots.filter((s) => s.hero && s.life === 0 && s.target === e.id && Math.hypot(s.x - e.x, s.z - e.z) <= e.r + COMBAT.shotHit + EPS);
        const direct = at.find((s) => !gotroffen.get(s)?.has(e.id)) ?? at[0];
        const splash = sim.shots.find((s) => s.hero && s.life === 0 && s.splash && Math.hypot(s.x - e.x, s.z - e.z) <= PART_HERO.splashR + e.r + 2);
        if (direct) once(direct, e.id, 'ein Geschoss');
        else if (splash) once(splash, e.id, 'eine Geschoss-Welle');
        else merke(L, 'Geschoss-Schaden ohne Auftreffen', `${from} auf ${e.sp} t=${sim.time.toFixed(2)}`);
      } else if (from === 'slam') {
        if (!slam || Math.abs(sim.time - (slam.t0 + slam.dur)) > DT + EPS) merke(L, 'Body Slam nicht beim Aufschlag', `t=${sim.time.toFixed(2)} Sprung ab ${slam?.t0.toFixed(2)} + ${slam?.dur}`);
        else once(slam.key, e.id, 'ein Body Slam');
      }
      if (e.alive) L.hits++;
    }
    hurtEnemy(e, dmg, crit, from, fx, fz, knock);
  };
  const hurtBlob = I.hurtBlob.bind(sim);
  I.hurtBlob = (b, raw, fx, fz, by = 0) => {
    if (inStep && by > 0 && b.alive && !sim.over) {
      L.foeHits++;
      const e = sim.enemies.find((o) => o.id === by);
      const strike = sim.events.some((v) => v.e === 'strike' && v.id === by) && !!e && e.state === 'recover' && e.t === 0;
      const shot = sim.shots.some((s: Shot) => s.foe && s.by === by && s.life === 0 && Math.hypot(s.x - b.x, s.z - b.z) <= b.r + 0.18 + EPS);
      // Runde 3: die Landung eines angekündigten Sprungs ('sprung' landung) trifft genau dann
      const mod = sim.events.some((v) => (v.e === 'mod' && v.id === by) || (v.e === 'sprung' && v.phase === 'landung' && v.id === by));
      if (!strike && !shot && !mod) merke(L, 'Gegner-Schaden ohne Schlag/Auftreffen', `${e?.sp ?? '?'} ${by} (Zustand ${e?.state}, t=${e?.t.toFixed(2)}) bei ${sim.time.toFixed(2)} s`);
    }
    hurtBlob(b, raw, fx, fz, by);
  };
  const emit = I.emit.bind(sim);
  I.emit = (ev) => {
    if (ev.e === 'windup') {
      const alive = sim.enemies.some((e) => e.id === ev.target && e.alive) || sim.meteors.some((m) => m.id === ev.target && !m.burst);
      if (!alive) merke(L, 'Ausholen auf totes Ziel', `Ziel ${ev.target} t=${sim.time.toFixed(2)}`);
    }
    if (ev.e === 'special' && ev.kind === 'slam' && ev.phase === 'start') slam = { t0: sim.time, dur: ev.dur, key: {} };
    emit(ev);
  };

  // Spieler-Ersatz
  let k = seed, nextCmd = 7, nextTap = 5;
  const cmds = ['nah', 'schwach', 'fern', 'heiler'] as const;
  // Feststecken: alle 2 s nachsehen, wer sich trotz Wollen kaum bewegt hat
  let probeT = 2;
  const seenAt = new Map<number, [number, number, boolean]>();
  let heroAt: [number, number, boolean] | null = null, heroWeit = 0;
  try {
    while (!sim.over && L.t < 420) {
      const art = naechsteWahl(sim);
      if (art === 'level') {
        const o = sim.offers();
        if (o.length !== 3) merke(L, 'Level-up ohne drei Karten', `${o.length} Karten`);
        if (!o.length) { sim.pending = 0; continue; }
        sim.choose(o[k++ % o.length]); L.levelups++; continue;
      }
      if (art) {
        const o = sim.wahlOffers();
        L.wahlen++;
        if (!o.length) { merke(L, 'Wahl ohne Karten', art); sim.skipWahl(); continue; }
        const pick = o[k++ % o.length];
        sim.choose(pick);
        if (sim.wahl) merke(L, 'Wahl bleibt nach der Karte offen', art);
        sim.startEncore(pick.kind === 'neu' || pick.kind === 'stufe' ? pick.part : 'tackle');
        continue;
      }
      if (opt.special && !sim.encore && sim.specialReady) sim.useSpecial();
      if (!sim.encore && opt.ziel === 'wechsel' && L.t >= nextCmd) { nextCmd += 7; sim.setCommand(cmds[Math.floor(L.t / 7) % 4]); }
      if (!sim.encore && opt.ziel === 'tippen' && L.t >= nextTap) {
        nextTap += 5;
        const foes = sim.enemies.filter((e) => e.alive && !e.dummy);
        if (foes.length) sim.setFocus(foes[k++ % foes.length].id);
      }
      inStep = true;
      sim.step(DT);
      inStep = false;
      if (!sim.encore) L.t += DT;
      L.maxShots = Math.max(L.maxShots, sim.shots.length);
      for (const ev of sim.events.splice(0)) {
        if (ev.e === 'abort') L.aborts++;
        if (ev.e === 'fizzle') L.fizzles++;
      }
      const m = sim.main;
      if (![m.x, m.z, m.hp, m.max, sim.mana].every(Number.isFinite) || sim.enemies.some((e) => ![e.x, e.z, e.hp].every(Number.isFinite))) L.nan++;
      // Feststecken (Runde 3, Schritt 3: wie weit er sich im Fenster überhaupt vom Startpunkt entfernt hat – wer einem zurückweichenden
      // Schützen nachläuft und genau zurückkommt, steckt nicht fest)
      if (heroAt && !sim.encore) heroWeit = Math.max(heroWeit, Math.hypot(m.x - heroAt[0], m.z - heroAt[1]));
      if (!sim.encore && (probeT -= DT) <= 0) {
        probeT = 2;
        const goal = sim.enemies.find((e) => e.id === m.goalId && e.alive && !e.dummy);
        const reach = HEROES[hero].primary.range;
        const wants = !!goal && Math.hypot(goal.x - m.x, goal.z - m.z) - goal.r - m.r > reach + 1.2 && !m.body && !m.aim && !sim.held.airborne(m) && m.daze <= 0;
        if (heroAt && heroAt[2] && wants && heroWeit < 0.3) { L.heldStuck++; if (L.heldStuck === 1) merke(L, 'Held steckt fest', `Seed ${seed} bei (${m.x.toFixed(1)}, ${m.z.toFixed(1)}) t=${L.t.toFixed(1)}`); }
        heroAt = [m.x, m.z, wants]; heroWeit = 0;
        for (const e of sim.enemies) {
          if (!e.alive || e.dummy) continue;
          const gap = Math.hypot(m.x - e.x, m.z - e.z) - m.r - e.r;
          const reachE = sim.reachOf(e);
          const willHin = e.aggro && e.state === 'chase' && !e.stare && !e.flee && gap > reachE + 1.5;
          const was = seenAt.get(e.id);
          if (was && was[2] && willHin && Math.hypot(e.x - was[0], e.z - was[1]) < 0.3) { L.feindStuck++; if (L.feindStuck === 1) merke(L, 'Gegner steckt fest', `${e.sp} ${e.id} bei (${e.x.toFixed(1)}, ${e.z.toFixed(1)}) t=${L.t.toFixed(1)}`); }
          seenAt.set(e.id, [e.x, e.z, willHin]);
        }
      }
    }
  } catch (err) {
    L.crash = (err as Error).stack?.split('\n').slice(0, 3).join(' | ') ?? String(err);
  }
  return L;
}

console.log(`\n— Ganze Läufe: 3 Helden × ${SEEDS} Seeds (Ablauf Planet 1)`);
const fp = (s: Sim) => `${s.over}|${s.time.toFixed(3)}|${s.kills}|${s.level}|${s.main.hp.toFixed(2)}|${s.xp}|${[...s.parts].join(';')}`;
const ziele = ['fest', 'wechsel', 'tippen'] as const;
const erst: Record<string, string> = {};
for (const id of HERO_IDS) {
  const name = HEROES[id].name;
  const L: Lauf[] = [];
  for (let s = 1; s <= SEEDS; s++) L.push(spiele(id, 100 + s, { special: s % 4 !== 0, ziel: ziele[s % 3] }));
  erst[id] = fp(L[0].sim);
  const crash = L.filter((l) => l.crash);
  ok(!crash.length, `${name}: kein Absturz in ${L.length} Läufen${crash.length ? ` – ${crash[0].crash}` : ''}`);
  const offen = L.filter((l) => !l.sim.over);
  ok(!offen.length, `${name}: jeder Lauf endet (Sieg ${L.filter((l) => l.sim.over === 'win').length}, Niederlage ${L.filter((l) => l.sim.over === 'lose').length}, offen ${offen.length}); Dauer ${Math.min(...L.map((l) => l.t)).toFixed(0)}–${Math.max(...L.map((l) => l.t)).toFixed(0)} s`);
  ok(L.every((l) => l.nan === 0), `${name}: keine kaputten Zahlen (NaN) an Held, Gegnern, Mana`);
  ok(L.every((l) => l.maxShots < 60), `${name}: keine hängenden Geschosse (höchstens ${Math.max(...L.map((l) => l.maxShots))} zugleich in der Luft)`);
  const sum = new Map<string, { n: number; bsp: string }>();
  for (const l of L) for (const [art, f] of l.fehler) { const s = sum.get(art); if (s) s.n += f.n; else sum.set(art, { ...f }); }
  const zeig = (art: string) => { const f = sum.get(art); return f ? ` – ${f.n}× (z. B. ${f.bsp})` : ''; };
  const hits = L.reduce((n, l) => n + l.hits, 0), foe = L.reduce((n, l) => n + l.foeHits, 0);
  for (const art of ['Nahkampf-Schaden nicht beim Aufprall', 'Geschoss-Schaden ohne Auftreffen', 'Body Slam nicht beim Aufschlag'])
    if (sum.has(art) || (id === 'uma' && art.startsWith('Nahkampf')) || (id === 'pip' && art.startsWith('Geschoss')) || (id === 'uma' && art.startsWith('Body'))) ok(!sum.has(art), `${name}: ${art.replace('nicht beim', 'genau beim').replace('ohne', 'nur beim')}${zeig(art)}`);
  ok(!sum.has('doppelter Treffer'), `${name}: kein Angriff trifft ein Ziel zweimal (${hits} Treffer geprüft)${zeig('doppelter Treffer')}`);
  ok(!sum.has('Ausholen auf totes Ziel') && !sum.has('Schaden an Totem versucht'), `${name}: kein Ausholen und kein Schaden auf Tote${zeig('Ausholen auf totes Ziel')}${zeig('Schaden an Totem versucht')}`);
  ok(!sum.has('Gegner-Schaden ohne Schlag/Auftreffen'), `${name}: Gegner treffen genau beim Schlag bzw. Auftreffen (${foe} Gegner-Treffer geprüft)${zeig('Gegner-Schaden ohne Schlag/Auftreffen')}`);
  ok(!sum.has('Held steckt fest'), `${name}: der Held steckt nie fest (${L.reduce((n, l) => n + l.heldStuck, 0)}× ≥ 2 s)${zeig('Held steckt fest')}`);
  const fs = L.reduce((n, l) => n + l.feindStuck, 0);
  ok(fs <= L.length, `${name}: Gegner stecken nicht fest (${fs}× 2 s kaum bewegt trotz Wollen, erlaubt ≤ 1 je Lauf)${zeig('Gegner steckt fest')}`);
  ok(!sum.has('Level-up ohne drei Karten') && !sum.has('Wahl ohne Karten') && !sum.has('Wahl bleibt nach der Karte offen') && L.every((l) => l.sim.pending === 0 || l.sim.over === 'lose'),
    `${name}: Level-ups und Wahlen blockieren nie (${L.reduce((n, l) => n + l.levelups, 0)} Level-ups, ${L.reduce((n, l) => n + l.wahlen, 0)} Wahlen)${zeig('Level-up ohne drei Karten')}${zeig('Wahl ohne Karten')}`);
  console.log(`  ${name}: abgebrochene Angriffe ${L.reduce((n, l) => n + l.aborts, 0)}, verpuffte Geschosse ${L.reduce((n, l) => n + l.fizzles, 0)}`);
}
console.log('\n— Neustart');
for (const id of HERO_IDS) {
  const again = spiele(id, 101, { special: true, ziel: ziele[1] });
  ok(fp(again.sim) === erst[id], `${HEROES[id].name}: derselbe Seed nach vielen anderen Läufen spielt genau gleich – nichts bleibt vom alten Lauf übrig`);
}
{
  const g = read('src/game/game.ts');
  const reset = g.slice(g.indexOf('private reset()'), g.indexOf('restart(seed?: number)'));
  const need = ['this.hud.bind(this.sim)', 'this.paused = false', 'this.offer = null', 'this.resultShown = false', 'this.zeitlupe = false', 'this.tutAus()', 'this.kfx.reset()'];
  ok(need.every((n) => reset.includes(n)) && /restart\(seed\?: number\) \{[^}]*this\.newSim\([^}]*this\.reset\(\)/s.test(g),
    'game.ts: Neustart baut eine neue Sim und setzt HUD, Pause, Wahl, Ergebnis, Zeitlupe, Tutorial, Kampf-Optik zurück');
}

// ================================================================ 5. Zielwahl
console.log('\n— Zielwahl');
{
  const sim = new Sim(3, { hero: 'uma', ablauf: true });
  const I = sim as unknown as Inner, b = sim.main;
  const near = I.spawn('zwick', b.x + 2.2, b.z, 1, 900);
  const weak = I.spawn('zwick', b.x - 4.5, b.z, 1, 900); weak.hp = 2;
  const fern = I.spawn('spucker', b.x, b.z + 6, 1, 900);
  const heil = I.spawn('heiler', b.x, b.z - 7, 1, 900);
  const wahl = (c: 'nah' | 'schwach' | 'fern' | 'heiler') => { sim.setCommand(c); b.switchT = -9; return sim.held.pickTarget(b)?.id; };
  ok(wahl('nah') === near.id && wahl('schwach') === weak.id && wahl('fern') === fern.id && wahl('heiler') === heil.id,
    'Nächster / Wenig HP / Fernkämpfer / Heiler: jeder Befehl wählt seinen Gegner');
  sim.setFocus(heil.id);
  ok(sim.held.pickTarget(b)?.id === heil.id && sim.focus === heil.id, 'Fokus (antippen): das angetippte Ziel gilt sofort');
}

// ================================================================ 6. INT
console.log('\n— INT wirkt');
{
  const blob = factoryBlob();
  for (const id of HERO_IDS) {
    const h = HEROES[id];
    const base = { blob, perks: { leben: 0, kraft: 0, krit: 0, tempo: 0 }, level: 1, parts: new Map([['tackle', 1]]) as never, flying: false };
    const b0 = keineBoni(), b4 = keineBoni(); b4.int = 4;
    const v0 = heroValues(h, { ...base, boni: b0 }), v4 = heroValues(h, { ...base, boni: b4 }), v6 = heroValues(h, { ...base, level: 6 });
    const f0 = intFaktor(h, v0), f4 = intFaktor(h, v4), f6 = intFaktor(h, v6);
    ok(Math.abs(f0.spezial - 1) < EPS && Math.abs(f0.mana - 1) < EPS, `${h.name}: mit dem Grund-INT (${h.stats.int}) bleibt alles wie bisher (Spezial ×1, Mana +${COMBAT.manaRegen}/s)`);
    ok(f4.spezial > 1 && f4.mana > 1 && f6.spezial > f4.spezial,
      `${h.name}: mehr INT = stärkerer Spezialangriff ×${f4.spezial.toFixed(3)} und Mana ×${f4.mana.toFixed(3)} (4 INT-Karten); Level 6 (INT ${v6.int.toFixed(1)}) ×${f6.spezial.toFixed(2)} / ×${f6.mana.toFixed(2)}`);
  }
  // in der Sim: Mana pro Sekunde und der Spezialangriff selbst
  const regen = (int: number) => { const s = new Sim(4, { hero: 'pip', ablauf: true }); s.boni.int = int; s.held.mana = 0; for (let i = 0; i < 60; i++) s.step(DT); return s.held.mana; };
  ok(regen(6) > regen(0) * 1.05, `Sim: Mana nach 1 s mit 6 INT-Karten ${regen(6).toFixed(2)} statt ${regen(0).toFixed(2)}`);
  const shield = (int: number) => { const s = new Sim(4, { hero: 'bork', ablauf: true }); s.boni.int = int; s.useSpecial(); return s.held.shieldMax; };
  ok(shield(8) > shield(0), `Sim: BORKs Zellfestung mit 8 INT-Karten ${shield(8)} statt ${shield(0)} Schildpunkte`);
  const slam = (int: number) => {
    const s = new Sim(4, { hero: 'uma', ablauf: true }), I = s as unknown as Inner, b = s.main;
    s.boni.int = int; s.rnd = () => 0.99;
    const e = I.spawn('panzer', b.x + 1.5, b.z, 3, 900); e.hp = e.max = 9999;
    s.useSpecial();
    let got = 0;
    for (let i = 0; i < 60 && !got; i++) { s.step(DT); for (const v of s.events.splice(0)) if (v.e === 'hit' && v.hero === 'slam') got = v.amount; }
    return got;
  };
  ok(slam(8) > slam(0), `Sim: UMAs Body Slam mit 8 INT-Karten ${slam(8)} statt ${slam(0)} Schaden`);
  ok(INT_WIRKUNG.spezial > 0 && INT_WIRKUNG.mana > 0 && /INT_WIRKUNG/.test(read('src/game/helden.ts')), `Zahlen zentral in helden.ts: je INT über dem Grundwert Spezial +${INT_WIRKUNG.spezial * 100} %, Mana +${INT_WIRKUNG.mana * 100} %`);
}

// ================================================================ 7. Oberfläche
console.log('\n— Oberfläche rechnet mit dem Helden');
for (const id of HERO_IDS) {
  const h = HEROES[id], sim = new Sim(5, { hero: id, ablauf: true });
  const v = sim.held.values();
  const card = levelCard({ kind: 'stufe', part: 'tackle', to: 2 }, sim, () => 'x.png');
  const row = (k: string) => card.rows.find((r) => r.id === k);
  const dmg1 = String(Math.round(h.primary.power * v[h.primary.scale])), dmg2 = String(Math.round(h.primary.power * v[h.primary.scale] * (1 + PART_HERO.perLevel)));
  const reach = row('reach')?.now ?? '';
  ok(row('dmg')?.was === dmg1 && row('dmg')?.now === dmg2 && reach.replace(/\s/g, ' ').startsWith(String(h.primary.range).replace('.', ',')),
    `${h.name}: Verbesserungskarte ${h.primary.name} – Schaden ${row('dmg')?.was} › ${row('dmg')?.now} (soll ${dmg1} › ${dmg2}), Reichweite ${reach} (soll ${h.primary.range} m)`);
  ok(card.name === h.primary.name, `${h.name}: die Karte heißt wie der Primärangriff („${card.name}“)`);
}
ok(!/PARTS\.tackle\.cd/.test(read('src/ui/gmcharakter.ts')) && /cooldownOf\('tackle'\)/.test(read('src/ui/gmcharakter.ts')), 'Charaktereditor: „Schläge/s“ aus dem Primärangriff des Helden (sim.cooldownOf), nicht aus dem alten Tackle');

console.log(`\n${bad ? '✗' : '✓'} v02-check: ${good} gut, ${bad} schlecht`);
process.exit(bad ? 1 : 0);
