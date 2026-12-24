/** Gespräch 10, Phase 3 (Schritt 5): der ganze Ablauf ohne Browser – Lobby → Heldenwahl → Stufe 1 mit Tutorial → Wellen + Werte-Level-ups →
 * Wahl 1 aus 3 Mutationen → Stufe 2 → Elitegegner → Mutationsverbesserung → Testwelle → Ergebnis; Tod → Niederlage; Neustart / Heldenwechsel.
 *
 * 1. Zahlen (src/game/helden.ts): die sieben Werte-Level-ups, die Schritte, die Erfahrung je Stufe nachgerechnet (Stufe 1 = zwei Level-ups,
 *    Stufe 2 = zwei bis drei, die Testwelle bringt keins mehr).
 * 2. Werte-Level-ups: drei verschiedene je Angebot, jede der sieben wirkt wie beschrieben (heroValues und `sim.choose`).
 * 3. Ganze Läufe mit allen drei Helden (Spieler-Ersatz: Spezial sobald bereit, Karten der Reihe nach): Reihenfolge der Schritte, Level-ups
 *    je Stufe, Mutationswahl, Elitegegner, Verbesserung, Sieg; keine alten Abschnitte (Stufen, Schwarm, Boss).
 * 4. Eine offene Wahl und das Tutorial (`halt`) halten die nächste Welle zurück; Niederlage mit allen dreien.
 * 5. Oberfläche (tools/minidom.mts, die echte HUD): Werte-Karten, Mutations-Kopf, Ergebnis/Niederlage mit Held und Mutationen, „Held wechseln“ in der Pause
 *    (Heldenwahl → Los → Neustart mit dem neuen Helden; Zurück → Pause wieder da).
 * 6. Tutorial (src/ui/tutorial.ts): drei Schritte in Folge, nur echte Taten zählen, Überspringen, gemerkt.
 * 7. game.ts ist so angebunden, wie geprüft (Textprüfung).
 * 8. Runde 2: Zeitlupe bei offenem Werte-Feld – Faktor zentral (helden.ts), mal 1×/2×, wirkt auf die Spielzeit der Sim; Ende/Neustart = zu;
 *    die Tutorial-Blase steht über den Knöpfen unten in der Mitte (hochkant, quer, Rechner), ihr Pfeil über dem Knopf.
 *
 * Aufruf: node tools/ablauf-check.mts */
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
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;

const { ABLAUF, ATTR_IDS, ATTR_UP, ATTR_WAHL, HEROES, HERO_IDS, COMBAT, currentHero, setHero, keineBoni, attrFaktor, attrPlus, ZUFALL_PLUS } = await import('../src/game/helden.ts');
const { ablaufSchritte, ablaufPlan, attrAngebot, naechsteWahl, schrittGroesse, wahlKopf, zufallsChancen, zufallsWert } = await import('../src/game/ablauf.ts');
const { heroValues } = await import('../src/game/heldenkampf.ts');
const { SPECIES, XP_STEPS, PARTS } = await import('../src/game/data.ts');
const { Sim, VARIANT_NUMBERS } = await import('../src/game/sim.ts');
const { factoryBlob } = await import('../src/game/blobprofile.ts');
const { Hud, hudHtml } = await import('../src/ui/hud.ts');
const { TutorialLogik, tutSchritte, startTutorial, tutorialGesehen, TUT_KEY, blasenLage } = await import('../src/ui/tutorial.ts');
const { WERTE_ZEITLUPE, kampfTempo } = await import('../src/game/helden.ts');
const { frameSteps, SIM_STEP, stepCap } = await import('../src/game/gmlive.ts');
type Sim = InstanceType<typeof Sim>;
type Ev = Sim['events'][number];
type HeroId = typeof HERO_IDS[number];
const DT = 1 / 60;

// ================================================================ 1. Zahlen
console.log('\n— Zahlen (helden.ts)');
// Auftrag 003: alle halbiert, abgerundet auf ganze Prozent/Punkte (vorher 10/10/15/8/15/10/5)
const SOLL = { str: [0.05, 'mul'], int: [0.05, 'mul'], hp: [0.07, 'mul'], agi: [0.04, 'mul'], mana: [0.07, 'mul'], speed: [0.05, 'mul'], crit: [0.02, 'add'] } as const;
ok(ATTR_IDS.length === 7 && ATTR_IDS.every((id) => near(ATTR_UP[id].wert, SOLL[id][0]) && ATTR_UP[id].art === SOLL[id][1]),
  'sieben Werte-Level-ups (Auftrag 003, halbiert): STR +5 %, INT +5 %, HP +7 %, AGI +4 %, Mana +7 %, Tempo +5 %, Krit +2 Prozentpunkte');
ok(attrPlus('hp', ' ') === '+7 %' && attrPlus('crit', ' ') === '+2 %-Pkt.' && attrPlus('agi', ' ') === '+4 %', 'der Kartentext kommt aus den Zahlen (+7 %, +2 %-Pkt., +4 %)');
ok(ATTR_WAHL === 3, 'ein Level-up bietet drei zur Wahl');

const S = ablaufSchritte();
const folge = S.map((s) => (s.art === 'wahl' ? s.wahl : `${s.art}${s.stufe + 1}`)).join(' ');
const n1 = ABLAUF.stufen[0].wellen.length, n2 = ABLAUF.stufen[1].wellen.length;
ok(folge === [...Array(n1).fill('welle1'), 'mutation', ...Array(n2).fill('welle2'), 'elite2', 'verbesserung', 'test2'].join(' '), `Schritte: ${folge}`);
const plan = ablaufPlan('moosmond');
ok(plan.gesamt === 2 && plan.planet === 1 && plan.abschnitte.map((a) => a.nr).join() === '1,2', 'Stufenplan: Planet 1, zwei Stufen');

// Erfahrung nachrechnen, genau wie sim.ts `kill`
const xpOf = (sp: keyof typeof SPECIES, level: number, xpMul = 1, elite = false) =>
  Math.round(Math.max(1, Math.round(SPECIES[sp].xp * xpMul)) * (1 + 0.1 * (level - 1)) * (elite ? VARIANT_NUMBERS.eliteXp : 1));
// Runde 3, Schritt 3: die Wellen nennen Gegnertypen (Art + Erfahrungsfaktor, src/game/gegnertypen.ts)
const { GEGNER_TYPEN } = await import('../src/game/gegnertypen.ts');
const xpStep = (s: typeof S[number]) => s.art === 'wahl' ? 0
  : s.arten.reduce((n, id) => n + xpOf(GEGNER_TYPEN[id].sp, s.level, GEGNER_TYPEN[id].xpMul), 0) + (s.art === 'elite' ? xpOf(ABLAUF.elite.sp, ABLAUF.elite.level, ABLAUF.elite.xpMul, true) : 0);
const levelAt = (xp: number) => { let lv = 1, need = 0; for (const st of XP_STEPS) { if (xp >= need + st) { need += st; lv++; } else break; } return lv; };
const iWahl2 = S.findIndex((s) => s.art === 'wahl' && s.wahl === 'verbesserung');
const xp1 = S.filter((s) => s.art !== 'wahl' && s.stufe === 0).reduce((n, s) => n + xpStep(s), 0);
const xp2 = S.slice(0, iWahl2).filter((s) => s.art !== 'wahl' && s.stufe === 1).reduce((n, s) => n + xpStep(s), 0);
const xpT = S.filter((s) => s.art === 'test').reduce((n, s) => n + xpStep(s), 0);
const up1 = levelAt(xp1) - 1, up2 = levelAt(xp1 + xp2) - levelAt(xp1), upT = levelAt(xp1 + xp2 + xpT) - levelAt(xp1 + xp2);
// Runde 3, Schritt 4 (Pacing): Stufe 1 hat jetzt 12 Gegner (vorher 10) → drei Level-ups, Stufe 2 zwei bis drei – öfter etwas zu entscheiden
ok(up1 === 3, `Stufe 1: ${xp1} EP → drei Level-ups (${up1})`);
ok(up2 >= 2 && up2 <= 3, `Stufe 2 mit Elite: ${xp2} EP → zwei bis drei Level-ups (${up2})`);
ok(upT === 0, `Testwelle: ${xpT} EP → kein weiteres Level-up (${upT})`);

// ================================================================ 2. Werte-Level-ups
console.log('\n— Werte-Level-ups');
let r = 1;
const rnd = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646; };
const seen = new Set<string>();
let allThree = true;
for (let i = 0; i < 300; i++) { const a = attrAngebot(rnd); if (a.length !== 3 || new Set(a).size !== 3 || !a.every((x) => ATTR_IDS.includes(x))) allThree = false; a.forEach((x) => seen.add(x)); }
ok(allThree && seen.size === 7, 'jedes Angebot: drei verschiedene der sieben; über viele Angebote kommt jeder vor');

const blob = factoryBlob();
for (const id of HERO_IDS) {
  const h = HEROES[id];
  const base = { blob, perks: { leben: 0, kraft: 0, krit: 0, tempo: 0 }, level: 1, parts: new Map([['tackle', 1]]) as never, flying: false };
  const v0 = heroValues(h, base), b = keineBoni();
  b.str = 2; b.int = 1; b.hp = 1; b.agi = 3; b.mana = 1; b.speed = 1; b.crit = 2;
  const v = heroValues(h, { ...base, boni: b });
  ok(near(v.str, v0.str * 1.1) && near(v.int, v0.int * 1.05) && near(v.agi, v0.agi * 1.12) && near(v.mana, v0.mana * 1.07) && near(v.speed, v0.speed * 1.05)
    && near(v.crit, v0.crit + 0.04) && v.hp === Math.round(h.stats.hp * 1.07), `${h.name}: Boni wirken (STR ×1,1, INT ×1,05, AGI ×1,12, Mana/Leben ×1,07, Tempo ×1,05, Krit +4 Pkt.)`);
  ok(near(attrFaktor('str', 0), 1) && near(attrFaktor('crit', 0), 0), `${h.name}: ohne Wahl ändert sich nichts`);
}
{
  const sim = new Sim(3, { hero: 'uma', ablauf: true });
  sim.pending = 1;
  const offers = sim.offers();
  ok(offers.length === 3 && offers.every((o) => o.kind === 'attr') && new Set(offers.map((o) => (o as { attr: string }).attr)).size === 3, 'im Ablauf bietet ein Level-up drei verschiedene Werte (keine Körperteile)');
  // Auftrag 003: after every choice one random value comes on top – each check counts what really went in (`boni`), the card is in `gewaehlt`
  sim.main.hp = 60;
  const max0 = sim.main.max;
  sim.choose({ kind: 'attr', attr: 'hp' });
  ok(sim.pending === 0 && sim.gewaehlt.hp === 1 && sim.boni.hp >= 1 && sim.main.max === Math.round(HEROES.uma.stats.hp * attrFaktor('hp', sim.boni.hp)) && sim.main.hp >= 60 + (sim.main.max - max0),
    `Leben +7 % (je Stufe): der Höchstwert wächst (${max0} → ${sim.main.max}), das Plus kommt sofort dazu, das Level-up ist verbraucht`);
  const zuf1 = sim.zufaelle.length === 1 && ATTR_IDS.reduce((n, id) => n + sim.boni[id], 0) === 2 && ATTR_IDS.reduce((n, id) => n + sim.gewaehlt[id], 0) === 1;
  ok(zuf1, `nach der Wahl genau ein Zufallswert obendrauf (${sim.zufaelle.join()}), er zählt in den Boni, nicht als Wahl`);
  const m0 = sim.manaMax, bm0 = sim.boni.mana; sim.held.mana = 10; sim.pending = 1;
  sim.choose({ kind: 'attr', attr: 'mana' });
  ok(near(sim.manaMax, m0 * attrFaktor('mana', sim.boni.mana) / attrFaktor('mana', bm0)) && near(sim.held.mana, 10 + (sim.manaMax - m0)), `Mana +7 % je Stufe: mehr Mana (${m0.toFixed(1)} → ${sim.manaMax.toFixed(1)}), das Plus ist gleich da`);
  const c0 = sim.stats().krit, bc0 = sim.boni.crit; sim.pending = 1;
  sim.choose({ kind: 'attr', attr: 'crit' });
  ok(near(sim.stats().krit, c0 + 0.02 * (sim.boni.crit - bc0)) && sim.boni.crit - bc0 >= 1, 'Krit +2 Prozentpunkte je Stufe');
  ok(sim.zufaelle.length === 3 && sim.gewaehlt.hp === 1 && sim.gewaehlt.mana === 1 && sim.gewaehlt.crit === 1 && ATTR_IDS.reduce((n, id) => n + sim.boni[id], 0) === 6,
    'drei Wahlen → drei Zufallsgaben; gewählt zählt nur die Karten, die Boni alles');
}
{
  // Auftrag 003: the chances of the random value
  const sum = (p: Record<string, number>) => Object.values(p).reduce((a, b) => a + b, 0);
  const p0 = zufallsChancen(keineBoni());
  ok(ZUFALL_PLUS === 0.015 && near(sum(p0), 1) && ATTR_IDS.every((id) => near(p0[id], 1 / 7)), 'Zufall: ohne Wahl je Wert 1/7, zusammen 1; Schritt zentral 0,015');
  const g1 = keineBoni(); g1.str = 1;
  const p1 = zufallsChancen(g1);
  ok(near(sum(p1), 1) && near(p1.str - p0.str, 0.015) && ATTR_IDS.filter((id) => id !== 'str').every((id) => near(p1[id], 1 / 7 - 0.015 / 6)),
    `eine Wahl STR: STR ${(p1.str * 100).toFixed(2)} % (+1,5 Pkt.), die anderen je ${(p1.int * 100).toFixed(2)} % (geben gleich ab)`);
  const g2 = keineBoni(); g2.hp = 3; g2.agi = 1;
  const p2 = zufallsChancen(g2), g2b = { ...g2, hp: 4 }, p2b = zufallsChancen(g2b);
  ok(near(sum(p2), 1) && near(sum(p2b), 1) && near(p2b.hp - p2.hp, 0.015) && ATTR_IDS.filter((id) => id !== 'hp').every((id) => near(p2[id] - p2b[id], 0.015 / 6)),
    `jede weitere Wahl hebt ihren Wert um genau 1,5 Pkt. (HP ${(p2.hp * 100).toFixed(2)} → ${(p2b.hp * 100).toFixed(2)} %), die anderen geben je 0,25 Pkt. ab`);
  const g3 = keineBoni(); g3.crit = 200;
  const p3 = zufallsChancen(g3);
  ok(near(sum(p3), 1) && ATTR_IDS.every((id) => p3[id] >= 0) && near(p3.crit, 1), `nie negativ: nach 200 × Krit nur noch Krit (${(p3.crit * 100).toFixed(0)} %), die anderen 0 statt unter 0`);
  const g4 = keineBoni(); g4.speed = 20; g4.str = 1;
  const p4 = zufallsChancen(g4);
  ok(near(sum(p4), 1) && ATTR_IDS.every((id) => p4[id] >= 0), 'auch halb abgeschnitten: alle ≥ 0, Summe 1');
  // drawn often: about the chances (one draw from rnd each)
  let q = 7; const rq = () => { q = (q * 16807) % 2147483647; return (q - 1) / 2147483646; };
  const n: Record<string, number> = {}; let zuege = 0;
  const zaehl = () => { zuege++; return rq(); };
  for (let i = 0; i < 70000; i++) { const id = zufallsWert(zaehl, g2); n[id] = (n[id] ?? 0) + 1; }
  ok(zuege === 70000 && ATTR_IDS.every((id) => Math.abs(n[id] / 70000 - p2[id]) < 0.006), `gezogen wie die Chancen (70 000 Züge, je genau ein Zufall): HP ${(n.hp / 700).toFixed(1)} % ≈ ${(p2.hp * 100).toFixed(1)} %`);
  ok(zufallsWert(() => 0.999999, g3) === 'crit' && zufallsWert(() => 0, g3) === 'crit', 'ein Wert mit Chance 0 wird nie gezogen');
  // same seed, same gifts
  const gaben = (seed: number) => { const s = new Sim(seed, { hero: 'pip', ablauf: true }); for (let i = 0; i < 12; i++) { s.pending = 1; s.choose(s.offers()[i % 3]); } return s.zufaelle.join(); };
  ok(gaben(5) === gaben(5) && gaben(5) !== gaben(6), `gleicher Seed = gleiche Zufallsgaben (${gaben(5).split(',').slice(0, 5).join(', ')} …)`);
}
ok(naechsteWahl({ pending: 2, wahl: 'mutation', over: null }) === 'level' && naechsteWahl({ pending: 0, wahl: 'mutation', over: null }) === 'mutation'
  && naechsteWahl({ pending: 1, wahl: null, over: 'win' }) === null, 'erst jedes offene Level-up, dann die Wahl der Stufe; nach dem Ende nichts');

// ================================================================ 3. Ganze Läufe
console.log('\n— Ganze Läufe (alle drei Helden)');
interface Lauf { sim: Sim; log: string[]; evs: Ev[]; mutation: { offers: ReturnType<Sim['wahlOffers']>; owned: string[] } | null; verbesserung: ReturnType<Sim['wahlOffers']> | null; elite: Sim['enemies'][number] | null; nippel: Sim['enemies'][number] | null; attrOk: boolean }
/** spielt einen Lauf wie ein Spieler: Level-ups und Wahlen der Reihe nach (game.ts `wahlZeigen`), Spezial sobald bereit */
function spiele(hero: HeroId, seed: number, opts: { bis?: (sim: Sim) => boolean; special?: boolean } = {}): Lauf {
  const sim = new Sim(seed, { hero, ablauf: true });
  const L: Lauf = { sim, log: [], evs: [], mutation: null, verbesserung: null, elite: null, nippel: null, attrOk: true };
  let t = 0, k = 0;
  while (!sim.over && t < 900 && !opts.bis?.(sim)) {
    const art = naechsteWahl(sim);
    if (art === 'level') {
      const o = sim.offers();
      if (o.length !== 3 || !o.every((x) => x.kind === 'attr')) L.attrOk = false;
      sim.choose(o[k++ % 3]); continue;
    }
    if (art) {
      const o = sim.wahlOffers();
      if (art === 'mutation') L.mutation = { offers: o, owned: [...sim.parts.keys()] }; else L.verbesserung = o;
      L.log.push(art);
      sim.choose(o[0]);
      continue;
    }
    if (opts.special !== false && sim.specialReady) sim.useSpecial();
    sim.step(DT); t += DT;
    for (const e of sim.enemies) {
      if (e.unique?.elite) L.elite ??= e;
      else if (e.sp === 'nippel' && !e.dummy && !e.tune?.variant) L.nippel ??= e;
    }
    for (const ev of sim.events.splice(0)) {
      L.evs.push(ev);
      if (ev.e === 'welle') L.log.push(`${ev.art}${ev.stufe}.${ev.nr}`);
      if (ev.e === 'win' || ev.e === 'lose') L.log.push(ev.e);
    }
  }
  return L;
}

const wellenFolge = [...Array.from({ length: n1 }, (_, i) => `welle1.${i + 1}`), 'mutation', ...Array.from({ length: n2 }, (_, i) => `welle2.${i + 1}`), `elite2.${n2 + 1}`, 'verbesserung', 'test2.1', 'win'].join(' ');
const siege: Record<string, number> = {};
for (const id of HERO_IDS) {
  const name = HEROES[id].name;
  siege[id] = 0;
  // die Siege über drei Läufe, die genauen Prüfungen einmal je Held – am ersten gewonnenen (Runde 3, Schritt 4: nicht mehr jeder Lauf gewinnt)
  const laeufe = [1, 2, 3].map((seed) => spiele(id, seed));
  siege[id] = laeufe.filter((l) => l.sim.over === 'win').length;
  for (const L of [laeufe.find((l) => l.sim.over === 'win') ?? laeufe[0]]) {
    const sim = L.sim;
    ok(sim.over === 'win' && L.log.join(' ') === wellenFolge, `${name}: ${L.log.join(' ')}`);
    ok(sim.levelups[0] === 3 && sim.levelups[1] >= 2 && sim.levelups[1] <= 3 && sim.level === 1 + sim.levelups[0] + sim.levelups[1], `${name}: Level-ups je Stufe ${sim.levelups.join(' / ')} (Stufe 1 drei, Stufe 2 zwei bis drei), Level ${sim.level}`);
    ok(L.attrOk && sim.pending === 0, `${name}: jedes Level-up waren drei Werte, keins blieb offen`);
    const nWahl = ATTR_IDS.reduce((n, i) => n + sim.gewaehlt[i], 0), nBoni = ATTR_IDS.reduce((n, i) => n + sim.boni[i], 0);
    ok(nWahl === sim.level - 1 && sim.zufaelle.length === nWahl && nBoni === 2 * nWahl, `${name}: ${nWahl} Wahlen, ${sim.zufaelle.length} Zufallsgaben (${sim.zufaelle.join(', ')}) – je Wahl genau eine`);
    const M = L.mutation;
    ok(!!M && M.offers.length === 3 && M.offers.every((o) => o.kind === 'neu' && !M.owned.includes(o.part)) && new Set(M.offers.map((o) => (o as { part: string }).part)).size === 3,
      `${name}: nach Stufe 1 drei neue, verschiedene Mutationen zur Wahl`);
    const mut = M?.offers[0] as { part: keyof typeof PARTS } | undefined;
    const V = L.verbesserung;
    ok(!!V && !!mut && V[0].kind === 'stufe' && V[0].part === mut.part && V[0].to === 2 && V.some((o) => o.kind === 'stufe' && o.part === 'tackle'),
      `${name}: nach der Elite – die Mutation (${mut ? PARTS[mut.part].name : '?'}) zuerst verbessern, oder den Primärangriff`);
    ok(!!mut && sim.lvl(mut.part) === 2, `${name}: die gewählte Mutation ist jetzt Stufe 2`);
    const E = L.elite, N = L.nippel;
    ok(!!E && E.variant === 'elite' && E.unique?.name === ABLAUF.elite.name && !!N && E.r > N.r * 1.2 && E.max > N.max * 3,
      `${name}: Elitegegner klar erkennbar – Gold-Variante mit Namen, größer (${E?.r.toFixed(2)} m statt ${N?.r.toFixed(2)}), ${E?.max} statt ${N?.max} Leben`);
    ok(L.evs.some((e) => e.e === 'kill' && e.elite) && !L.evs.some((e) => e.e === 'stage' || e.e === 'swarm' || e.e === 'bossIntro' || e.e === 'encounter'),
      `${name}: Elite besiegt; keine alten Abschnitte (Stufen, Begegnung, Schwarm, Boss)`);
    ok(sim.kills - sim.poiKills === sim.total && sim.remaining === 0 && sim.stufe === sim.stufen.gesamt, `${name}: alle ${sim.total} Gegner besiegt, Anzeige Stufe ${sim.stufe}/${sim.stufen.gesamt}`);
    ok(L.evs.filter((e) => e.e === 'welle').every((e) => e.e === 'welle' && e.gesamt === 2 && (e.art !== 'welle' || e.n === schrittGroesse(S.find((s) => s.art === 'welle' && s.stufe + 1 === e.stufe && s.nr === e.nr)!))),
      `${name}: jede Welle meldet Stufe, Nummer und Anzahl`);
  }
}
// Runde 3, Schritt 4: bewusst schwerer – mit Spezial meist Sieg, nicht immer (Siegquoten über viele Läufe: tools/pacing-check.mts)
ok(HERO_IDS.every((id) => siege[id] >= 2), `Siege mit Spezial je Held von 3 Läufen (mind. 2): ${HERO_IDS.map((id) => `${HEROES[id].name} ${siege[id]}`).join(', ')}`);

// ================================================================ 4. Halten und Niederlage
console.log('\n— Wahl und Tutorial halten die nächste Welle; Niederlage');
{
  const L = spiele('pip', 4, { bis: (s) => s.wahl === 'mutation' });
  const sim = L.sim, wave = sim.wave;
  for (let i = 0; i < 60 * 20; i++) sim.step(DT);
  ok(sim.wahl === 'mutation' && sim.wave === wave && !sim.events.some((e) => e.e === 'welle') && sim.enemies.every((e) => !e.alive || e.dummy), 'offene Mutationswahl: 20 s lang kommt keine Welle');
  sim.events.length = 0;
  sim.choose(sim.wahlOffers()[0]);
  let t = 0; while (!sim.events.some((e) => e.e === 'welle') && t < 5) { sim.step(DT); t += DT; }
  ok(sim.wahl === null && t <= ABLAUF.pause + 0.1, `nach der Wahl kommt Stufe 2 nach ${t.toFixed(1)} s`);
}
{
  // Runde 3, Schritt 4: das Tutorial hält die nächste Welle höchstens `ABLAUF.tutorial` s (im ganzen Lauf) – es darf nicht ausbremsen
  const welle = (sim: Sim) => sim.events.some((e) => e.e === 'welle');
  const sim = new Sim(5, { hero: 'uma', ablauf: true });
  sim.halt = true;
  let t = 0; while (!welle(sim) && t < 5) { sim.step(DT); t += DT; }
  ok(t >= ABLAUF.start - 0.05 && t <= ABLAUF.start + 0.1, `die erste Welle kommt auch beim Tutorial pünktlich nach ${t.toFixed(1)} s (es erklärt an ihr)`);
  sim.events.length = 0;
  let t0 = -1; t = 0;
  for (let i = 0; i < 60 * 60 && !sim.over && !welle(sim); i++) {
    if (sim.specialReady) sim.useSpecial();
    sim.step(DT); t += DT;
    if (t0 < 0 && sim.ablauf!.haltT > 0) t0 = t;
    if (sim.pending) sim.choose(sim.offers()[0]);
  }
  ok(t0 > 0 && welle(sim) && Math.abs(t - t0 - ABLAUF.tutorial) < 0.1, `Tutorial läuft (halt): die zweite Welle wartet ${(t - t0).toFixed(1)} s (höchstens ${ABLAUF.tutorial} s), dann geht der Kampf weiter`);
  const sim2 = new Sim(5, { hero: 'uma', ablauf: true });
  sim2.halt = true;
  for (let i = 0; i < 60 * 60 && !sim2.over && sim2.ablauf!.haltT < 1; i++) { if (sim2.specialReady) sim2.useSpecial(); sim2.step(DT); if (sim2.pending) sim2.choose(sim2.offers()[0]); }
  sim2.halt = false; sim2.events.length = 0;
  t = 0; while (!welle(sim2) && t < 5) { sim2.step(DT); t += DT; }
  ok(t <= 2 * DT + 1e-9, 'Tutorial fertig: die zweite Welle kommt sofort');
}
for (const id of HERO_IDS) {
  const sim = new Sim(6, { hero: id, ablauf: true });
  let t = 0;
  while (!sim.enemies.some((e) => e.alive) && t < 10) { sim.step(DT); t += DT; }
  const evs: Ev[] = [];
  while (!sim.over && t < 120) { sim.main.max = 1; sim.main.hp = Math.min(sim.main.hp, 1); sim.step(DT); t += DT; evs.push(...sim.events.splice(0)); }
  for (let i = 0; i < 120; i++) sim.step(DT);
  ok(sim.over === 'lose' && evs.some((e) => e.e === 'lose') && !evs.some((e) => e.e === 'win') && sim.stufe === 1 && sim.events.length === 0,
    `${HEROES[id].name}: Tod → Niederlage (Stufe 1, danach geschieht nichts mehr)`);
}
{
  const alt = new Sim(7, { hero: 'uma' });
  ok(!alt.ablauf && alt.enemies.length > 0 && alt.stufen.gesamt > 2 && !!alt.bossSet, 'ohne Ablauf (GM-Testlauf, andere Planeten): der Planet wie bisher – Stufen, Boss');
}

// ================================================================ 5. Oberfläche
console.log('\n— Oberfläche: Karten, Ergebnis, Heldenwechsel');
const played: string[] = [];
const audio = { sfxOn: true, musicOn: false, volume: 0.8, context: null, play(n: string) { played.push(n); }, setSfx() {}, setMusic() {}, setVolume() {}, unlock() {}, suspend() {}, resume() {} };
const fx = new Proxy({}, { get: () => () => {} });
const art = {
  hero: 'h.png', heroWith: () => 'h2.png', speciesWith: () => 's.png', part: new Proxy({}, { get: () => 'p.png' }),
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const host = new FakeEl('div'); dom.body.appendChild(host);
const hudRoot = new FakeEl('div'); host.appendChild(hudRoot);
const calls: string[] = [];
const handlers = {
  start() {}, heal() {}, split() {}, command() {}, speed() {}, quality() {}, special: () => true,
  pause: (on: boolean) => calls.push(`pause:${on}`), restart: () => calls.push(`restart:${currentHero()}`), lobby: () => calls.push('lobby'),
};
const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
Object.assign(hud as unknown as Record<string, unknown>, {
  root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, refs: {}, buildKey: '', cache: new Map(),
  herald: { clear() {}, say() {}, step() {} }, nums: { clear() {} },
});
const live = () => host.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
/** der Text, wie ihn der Browser zeigt (die Ersatz-DOM lässt &nbsp; stehen) */
const text = (e: FakeEl | null | undefined) => (e?.textContent ?? '').replace(/&nbsp;/g, ' ').replace(/\u00a0/g, ' ');

{
  const sim = new Sim(8, { hero: 'bork', ablauf: true });
  sim.pending = 1;
  let chosen: unknown = null;
  const offers = sim.offers();
  hud.levelUp(offers, 2, sim, (o) => { chosen = o; }, { ...wahlKopf('level', 2, 1), art: 'werte' });
  const o = live()[0];
  const cards = o?.querySelectorAll('.pick') ?? [];
  ok(!!o && o.classList.contains('levelup') && o.classList.contains('wahl-werte') && text(o.querySelector('h1')) === 'Level up!' && text(o.querySelector('small')) === 'Level 2', 'Werte-Level-up: Blatt „Level up!“, Level 2');
  ok(cards.length === 3 && cards.every((c, i) => c.dataset.kind === 'attr' && text(c.querySelector('b')) === ATTR_UP[(offers[i] as { attr: keyof typeof ATTR_UP }).attr].name),
    `drei Karten: ${cards.map((c) => text(c.querySelector('b'))).join(', ')}`);
  ok(cards.every((c) => /^\+\d+ %(-Pkt\.)?$/.test(text(c.querySelector('.plus')).replace(/\s/g, ' ')) && !!c.querySelector('.val.up s') && !!c.querySelector('.val.up u')), 'jede Karte zeigt das Plus groß und den Wert vorher › nachher');
  ok(cards.every((c, i) => text(c.querySelector('.plus')).replace(/\s/g, ' ') === attrPlus((offers[i] as { attr: keyof typeof ATTR_UP }).attr, ' ')), `das Plus der Karten aus den Zahlen: ${cards.map((c) => text(c.querySelector('.plus')).replace(/\s/g, ' ')).join(', ')}`);
  ok(/Zufallswert obendrauf/.test(text(o!.querySelector('.lvlhead p'))) && cards.every((c) => /^Zufall 16 %$/.test(text(c.querySelector('.xtra')).replace(/\s/g, ' '))),
    `Auftrag 003: der Kopf sagt „+ ein Zufallswert obendrauf“, jede Karte ihre Zufallschance (${text(cards[0].querySelector('.xtra'))})`);
  cards[1].click();
  ok(chosen === null, 'die Karten sind erst nach kurzer Zeit tippbar (kein Versehen)');
  clock.tick(800); cards[1].click(); clock.tick(500);
  ok(chosen === offers[1] && live().length === 0, 'Tipp auf eine Karte wählt genau sie, das Blatt geht');

  sim.wahl = 'mutation';
  sim.killedKinds.add('zwick'); sim.killedKinds.add('spucker');
  const mo = sim.wahlOffers();
  hud.levelUp(mo, sim.level, sim, () => {}, { ...wahlKopf('mutation', sim.level, 1), art: 'mutation' });
  const w = live()[0];
  ok(!!w && w.classList.contains('wahl-mutation') && text(w.querySelector('h1')) === 'Mutation!' && text(w.querySelector('small')) === 'Stufe 1 geschafft'
    && w.querySelectorAll('.pick').length === 3 && w.querySelectorAll('.pick').every((c) => c.dataset.kind === 'neu'), 'Mutationswahl: „Stufe 1 geschafft – Mutation!“, drei neue Körperteile');
  (hud as unknown as { close(r: boolean): void }).close(false); clock.tick(400);
}
{
  const L = spiele('pip', 1);
  calls.length = 0;
  hud.results(L.sim, true);
  const o = live()[0];
  const muts = [...L.sim.parts].filter(([p]) => p !== 'tackle');
  const facts = o?.querySelectorAll('.facts span').map((s) => text(s)).join(',');
  ok(!!o && text(o.querySelector('h1')) === 'Geschafft!' && facts === 'Zeit,Kills,Level,Mutationen', `Ergebnis: „Geschafft!“ mit ${facts}`);
  ok(text(o?.querySelector('[data-held-name] b')) === 'PIP' && o!.querySelectorAll('.r-mut').length === muts.length && text(o?.querySelector('.r-mut')).includes(PARTS[muts[0][0]].name),
    `Ergebnis zeigt den Helden (PIP) und die Mutationen (${muts.map(([p, l]) => `${PARTS[p].name} ${l}`).join(', ')})`);
  ok(text(o.querySelector('[data-restart]')) === 'Nochmal spielen' && !o.querySelector('[data-held]') && !!o.querySelector('[data-lobby]') && !!o.querySelector('[data-weiter]'), 'Ergebnis mit Weiter, Nochmal spielen, Zurück zur Lobby ohne Blobwechsel');
  o.querySelector('[data-weiter]')!.click();
  ok(calls.join() === 'lobby' && !live().length, 'Weiter ohne Folgeziel öffnet die Lobby');
  // Held wechseln → Zurück → die Pause ist wieder da
  (hud as unknown as { sim: Sim }).sim = L.sim;
  (hud as unknown as { pauseScreen(): void }).pauseScreen();
  const warn = console.warn; console.warn = () => {};
  live()[0].querySelector('[data-x="held"]')!.click();
  console.warn = warn;
  let hw = live()[0];
  ok(!!hw && hw.classList.contains('held-wechsel') && !!hw.querySelector('.hw-sheet') && hw.querySelectorAll('[data-hero]').length === 3 && calls.includes('pause:true'), '„Held wechseln“ öffnet die Heldenwahl (drei Helden), das Spiel steht');
  hw.querySelector('[data-hw-back]')!.click(); clock.tick(400);
  ok(live().length === 1 && text(live()[0].querySelector('h2')) === 'Pause', 'Zurück: die Pause ist wieder da');
  // Held wechseln → BORK → Los → neuer Lauf mit BORK
  console.warn = () => {};
  live()[0].querySelector('[data-x="held"]')!.click();
  console.warn = warn;
  hw = live()[0];
  hw.querySelector('[data-hero="bork"]')!.click();
  hw.querySelector('[data-hw-go]')!.click(); clock.tick(400);
  ok(currentHero() === 'bork' && calls.at(-1) === 'restart:bork' && calls.includes('pause:false') && live().length === 0, '„Los“ merkt BORK und beginnt den Lauf neu (Spiel läuft weiter)');
  const neu = new Sim(9, { hero: currentHero(), ablauf: true });
  ok(neu.hero.id === 'bork' && neu.main.max === HEROES.bork.stats.hp && neu.level === 1 && neu.parts.size === 1, 'der neue Lauf: BORK, Level 1, ohne Mutationen');
}
{
  const sim = new Sim(10, { hero: 'uma', ablauf: true });
  sim.over = 'lose';
  calls.length = 0;
  hud.results(sim, false);
  const o = live()[0];
  ok(!!o && o.querySelector('.result')!.classList.contains('lose') && text(o.querySelector('h1')) === 'Zerplatzt!' && text(o.querySelector('[data-restart]')) === 'Neuer Versuch'
    && text(o.querySelector('.r-mut')).includes('noch keine') && !o.querySelector('[data-held]') && !!o.querySelector('[data-weiter]'), 'Niederlage: „Zerplatzt!“, Weiter, Neuer Versuch, keine Mutationen');
  o.querySelector('[data-restart]')!.click();
  ok(!calls.length && !!host.querySelector('[data-restart-ask]'), 'Neuer Versuch fragt zuerst nach');
  host.querySelector('[data-restart-yes]')!.click(); clock.tick(400);
  ok(calls.join() === 'restart:bork', 'Neuer Versuch: derselbe Planet, derselbe Held');
  (hud as unknown as { sim: Sim }).sim = sim;
  (hud as unknown as { pauseScreen(): void }).pauseScreen();
  ok(!!live()[0]?.querySelector('[data-x="held"]') && !!live()[0]?.querySelector('[data-x="again"]'), 'Pause: „Neu beginnen“ und „Held wechseln“ – ein neuer Versuch geht jederzeit');
  (hud as unknown as { close(): void }).close(); clock.tick(400);
}
setHero('uma');

// ================================================================ 6. Tutorial
console.log('\n— Tutorial');
{
  const ende: boolean[] = [], zeig: number[] = [];
  const T = new TutorialLogik(tutSchritte(HEROES.uma), { zeige: (i) => zeig.push(i), ende: (s) => ende.push(s) });
  ok(T.schritte.map((s) => s.id).join() === 'spezial,ziel,tempo' && T.schritte[0].titel.includes('Body Slam'), 'drei Schritte: Spezial (mit dem Namen des Helden), Zielwahl, Tempo');
  ok(!T.tat('ziel') && !T.tat('tempo') && T.i === 0, 'nur die passende Tat zählt (Zielwahl vor dem Spezial: nichts)');
  ok(T.tat('spezial') && T.tat('ziel') && T.tat('pause') && T.state === 'fertig' && ende.join() === 'false' && zeig.join() === '1,2', 'Spezial → Zielwahl → Tempo/Pause, dann fertig (einmal)');
  ok(!T.tat('spezial') && !T.skip(), 'danach tut es nichts mehr');
}
{
  dom.store.delete(TUT_KEY);
  const root = new FakeEl('div'); dom.body.appendChild(root);
  root.innerHTML = hudHtml(art as never);
  const ende: boolean[] = [];
  const tut = startTutorial(root, { hero: HEROES.pip, audio, ende: (s) => ende.push(s) });
  const blase = () => root.querySelector('.tut');
  ok(!!blase() && text(blase()!.querySelector('small')) === 'Tutorial 1/3' && text(blase()).includes('Organic Barrage') && root.querySelector('[data-a="spezial"]')!.classList.contains('tut-hl') && !!blase()!.querySelector('[data-tut="skip"]'),
    'Blase 1/3 zeigt auf den Spezialknopf (er leuchtet), mit „Überspringen“');
  tut.tat('tempo'); tut.frame(1);
  ok(text(blase()!.querySelector('small')) === 'Tutorial 1/3', 'falsche Tat: die Blase bleibt');
  tut.tat('spezial'); tut.frame(0.2);
  ok(blase()!.classList.contains('wechsel'), 'nach der Tat ein kurzer Wechsel');
  tut.frame(0.5);
  ok(text(blase()!.querySelector('small')) === 'Tutorial 2/3' && root.querySelector('[data-a="ziel"]')!.classList.contains('tut-hl') && !root.querySelector('[data-a="spezial"]')!.classList.contains('tut-hl'), 'Blase 2/3 an der Zielwahl');
  tut.tat('ziel'); tut.frame(0.6);
  ok(text(blase()!.querySelector('small')) === 'Tutorial 3/3' && root.querySelector('[data-r="tempoRegler"]')!.classList.contains('tut-hl') && text(blase()).includes('Regler rechts unten'), 'Blase 3/3 am Tempo-Schieber rechts unten (Gespräch 5)');
  tut.tat('tempo');
  ok(ende.join() === 'false' && text(blase()).includes('Super') && tutorialGesehen(), 'fertig: „Super!“, die Welle darf kommen, gemerkt');
  ok(tut.frame(1) && !tut.frame(3) && !root.querySelector('.tut') && !root.querySelector('.tut-hl'), 'kurz darauf ist die Blase weg');
}
{
  dom.store.delete(TUT_KEY);
  const root = new FakeEl('div'); dom.body.appendChild(root);
  root.innerHTML = hudHtml(art as never);
  const ende: boolean[] = [];
  startTutorial(root, { hero: HEROES.bork, audio, ende: (s) => ende.push(s) });
  root.querySelector('[data-tut="skip"]')!.click();
  ok(ende.join() === 'true' && !root.querySelector('.tut') && !root.querySelector('.tut-hl') && tutorialGesehen(), 'Überspringen: sofort weg, gemerkt (kommt nicht wieder)');
}

// ================================================================ 7. game.ts
console.log('\n— Anbindung (game.ts, hud.ts)');
const game = read('src/game/game.ts'), hudSrc = read('src/ui/hud.ts');
ok(/const ablauf = spielen && !this\.gmRun && planet === ABLAUF\.planet;/.test(game) && /ablauf \}\);/.test(game), 'nur Spieler-Läufe auf Planet 1 spielen den Ablauf (GM-Testläufe wie bisher)');
ok(/if \(this\.phase === 'levelup'\) world = 0;/.test(game), 'Level-up und Wahlen: das Spiel steht ganz still');
ok(/this\.sim\.zufaelle\[this\.sim\.zufaelle\.length - 1\]/.test(game) && /`Zufall: \$\{attrPlus\(zid\)\} \$\{z\.name\}`, 'wort zufall', z\.colour/.test(game), 'Auftrag 003: nach der Wahl steht der Zufallswert über dem Blob („Zufall: +7 % Leben“) in seiner Farbe');
ok(/naechsteWahl\(sim\)/.test(game) && /sim\.wahlOffers\(\)/.test(game) && /wahlKopf\(/.test(game), 'Reihenfolge Level-up vor Wahl aus ablauf.ts (wie hier geprüft)');
ok(/this\.hud\.tat = \(t\) => this\.tut\?\.tat\(t\)/.test(game) && /tutorialGesehen\(\)/.test(game) && /this\.sim\.halt = true/.test(game) && /this\.tut\?\.tat\('ziel'\)/.test(game), 'Tutorial: hört auf die Knöpfe und das Antippen, hält die nächste Welle, nur beim ersten Mal');
ok(["this.tat?.('spezial')", "this.tat?.('ziel')", "this.tat?.('tempo')", "this.tat?.('pause')"].every((s) => hudSrc.includes(s)), 'die HUD meldet Spezial, Zielwahl, Tempo und Pause');
ok(COMBAT.manaStart === 1, 'Mana ist beim Start voll (das Tutorial kann den Spezial sofort zeigen)');
ok(/let k = kampfTempo\(this\.speed, this\.zeitlupe\);/.test(game) && /zeitlupe: \(on\) => \{ this\.zeitlupe = on; \}/.test(game),
  'Runde 2: das offene Werte-Feld bremst nur den laufenden Kampf (kampfTempo); Level-up/Wahl (Welt 0), Pause (kein Bild), Ergebnis bleiben stehen');
ok(/private reset\(\) \{[\s\S]*?this\.zeitlupe = false;[\s\S]*?this\.hud\.bind\(this\.sim\);/.test(game), 'Runde 2: jeder neue Lauf, Neustart und die Lobby (reset) schalten die Zeitlupe aus');
ok(/this\.hud\.zeitlupeZeigen\(this\.zeitlupe && this\.phase === 'play' && !this\.cine && !sim\.over\)/.test(game), 'Runde 2: „Zeitlupe“ steht nur da, solange sie wirkt');

// ================================================================ 8. Runde 2: Zeitlupe, Knöpfe mittig
console.log('\n— Zeitlupe (Runde 2)');
ok(WERTE_ZEITLUPE === 0.5, `der Faktor steht zentral in helden.ts: WERTE_ZEITLUPE = ${WERTE_ZEITLUPE} (halbes Tempo)`);
ok(kampfTempo(1, false) === 1 && kampfTempo(2, false) === 2 && kampfTempo(1, true) === WERTE_ZEITLUPE && kampfTempo(2, true) === 2 * WERTE_ZEITLUPE && kampfTempo(2, true) === 1,
  'mal dem Tempo-Knopf: 1× offen = ½×, 2× offen = 1×, zu = wie gewählt');
{
  // a real run, frame by frame as game.ts does it (frameSteps = the same account of fixed 1/60 steps): one real second each
  const sim = new Sim(21, { hero: 'uma', ablauf: true });
  let acc = 0;
  const sekunde = (speed: number, offen: boolean) => {
    const t0 = sim.time;
    for (let i = 0; i < 60; i++) { const r = frameSteps(acc, 1 / 60, kampfTempo(speed, offen)); acc = r.acc; for (let s = 0; s < r.steps; s++) { sim.step(SIM_STEP); sim.events.length = 0; } }
    return sim.time - t0;
  };
  const a = sekunde(1, false), b = sekunde(1, true), c = sekunde(2, true), d = sekunde(2, false), e = sekunde(1, false);
  ok(near(a, 1, 0.02) && near(b, 0.5, 0.02) && near(c, 1, 0.02) && near(d, 2, 0.02) && near(e, 1, 0.02),
    `Spielzeit je echter Sekunde: 1× ${a.toFixed(2)} s, 1× offen ${b.toFixed(2)} s, 2× offen ${c.toFixed(2)} s, 2× ${d.toFixed(2)} s, zu wieder ${e.toFixed(2)} s`);
  // Gespräch 5: the slider's ends (0,5× and 3×), also with the slow motion
  const f = sekunde(0.5, false), g = sekunde(0.5, true), h = sekunde(3, false), i = sekunde(3, true), j = sekunde(1.25, false);
  ok(near(f, 0.5, 0.02) && near(g, 0.25, 0.02) && near(h, 3, 0.02) && near(i, 1.5, 0.02) && near(j, 1.25, 0.02),
    `Schieber-Enden: 0,5× ${f.toFixed(2)} s, 0,5× offen ${g.toFixed(2)} s, 3× ${h.toFixed(2)} s, 3× offen ${i.toFixed(2)} s, 1,25× ${j.toFixed(2)} s je echter Sekunde`);
}
{
  // Gespräch 5: whole runs of all three at 0,5× and at 3× (frame by frame like game.ts, a stuttering frame now and then): the same fixed
  // steps, so the same fight – and nothing runs away (no NaN, nobody outside the field, the run ends)
  const lauf = (hero: HeroId, speed: number) => {
    const sim = new Sim(31, { hero, ablauf: true });
    let acc = 0, maxSteps = 0, bilder = 0, kaputt = false, k = 0;
    while (!sim.over && bilder < 400000) {
      // level-ups and choices as in spiele() (the game stands still meanwhile)
      const art = naechsteWahl(sim);
      if (art === 'level') { sim.choose(sim.offers()[k++ % 3]); continue; }
      if (art) { sim.choose(sim.wahlOffers()[0]); continue; }
      const dt = bilder % 97 === 0 ? 0.25 : 1 / 60;
      const r = frameSteps(acc, dt, speed); acc = r.acc; maxSteps = Math.max(maxSteps, r.steps); bilder++;
      for (let i = 0; i < r.steps && !naechsteWahl(sim); i++) {
        if (sim.specialReady) sim.useSpecial();
        sim.step(SIM_STEP); sim.events.length = 0;
      }
      if (!sim.blobs.every((v) => Number.isFinite(v.x) && Number.isFinite(v.z) && Number.isFinite(v.hp)) || !sim.enemies.every((e) => Number.isFinite(e.x) && Number.isFinite(e.z) && Math.hypot(e.x, e.z) < 200)) { kaputt = true; break; }
    }
    return { sim, maxSteps, kaputt };
  };
  for (const hero of ['uma', 'pip', 'bork'] as const) {
    const lang = lauf(hero, 0.5), schnell = lauf(hero, 3);
    ok(!lang.kaputt && !schnell.kaputt && !!lang.sim.over && !!schnell.sim.over && schnell.maxSteps <= stepCap(3) && lang.maxSteps <= stepCap(0.5),
      `${HEROES[hero].name}: ganzer Lauf bei 0,5× (${lang.sim.over}, ${lang.sim.time.toFixed(0)} s Spielzeit) und bei 3× (${schnell.sim.over}, ${schnell.sim.time.toFixed(0)} s) stabil – höchstens ${schnell.maxSteps} Schritte je Bild`);
  }
}
{
  // the end and a new run shut the values (the real HUD frame, like section 5)
  const host2 = new FakeEl('div'); dom.body.appendChild(host2);
  host2.innerHTML = hudHtml(art as never);
  const root2 = host2.querySelector('#hud')!;
  const refs2: Record<string, FakeEl> = {};
  for (const e of root2.querySelectorAll('[data-r]')) refs2[e.dataset.r!] = e;
  const lupe: boolean[] = [];
  const hud2 = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
  Object.assign(hud2 as unknown as Record<string, unknown>, {
    root: root2, fx, audio, art, h: { ...handlers, zeitlupe: (on: boolean) => lupe.push(on) }, overlay: null, unmount: null, refs: refs2, buildKey: '', cache: new Map(),
    herald: { clear() {}, say() {}, step() {} }, nums: { clear() {} }, labels: new Map(), labelPool: [], damageRows: new Map(), zielT: 0,
  });
  const auf = () => refs2.wertePfeil.click();
  (hud2 as unknown as { wireFight(): void }).wireFight();
  ok(refs2.werte.classList.contains('zu') && lupe.length === 0, 'HUD neu: das Werte-Feld ist zu');
  auf();
  ok(!refs2.werte.classList.contains('zu') && lupe.join() === 'true', 'Pfeil: auf, Zeitlupe an');
  const L = spiele('bork', 2);
  hud2.results(L.sim, true);
  ok(refs2.werte.classList.contains('zu') && lupe.join() === 'true,false', 'Ergebnis: das Feld klappt zu, Zeitlupe aus');
  (hud2 as unknown as { close(r: boolean): void }).close(false); clock.tick(400);
  auf();
  const sim = new Sim(22, { hero: 'uma', ablauf: true });
  sim.over = 'lose';
  hud2.results(sim, false);
  ok(refs2.werte.classList.contains('zu') && lupe.at(-1) === false, 'Niederlage: ebenso');
  (hud2 as unknown as { close(r: boolean): void }).close(false); clock.tick(400);
  host2.remove();
}

console.log('\n— Tutorial-Blase an den Knöpfen unten in der Mitte (Runde 2)');
{
  // the buttons as style.css puts them (Gespräch 5: one row Zielwahl · Spezial · Pause in the middle, the tempo slider in the bottom right
  // corner – standing on a phone upright, above the chat button on a desk), the bubble 270 px wide
  for (const [vw, vh, z, name, c, gx, unten, regler] of [[360, 640, 1, 'hochkant 360 × 640', [58, 88, 48], 14, 24, [10, 16, 48, 218]], [844, 390, 1, 'quer 844 × 390', [52, 74, 44], 12, 20, [10, 16, 148, 72]],
    [2515, 1283, 1.35, 'Rechner 2515 × 1283', [58, 88, 48], 14, 24, [18, 82, 176, 58]]] as const) {
    const w = (c[0] + c[1] + c[2] + 2 * gx) * z, l0 = (vw - w) / 2, kb = vh - unten * z, kt = kb - c[1] * z, mitte = kb - c[1] * z / 2;
    const [rr, rb, rw, rh] = regler;
    const knopf = {
      spezial: { left: l0 + (c[0] + gx) * z, width: c[1] * z, top: kt, block: kt },
      ziel: { left: l0, width: c[0] * z, top: mitte - c[0] * z / 2, block: kt },
      tempo: { left: vw - rr - rw, width: rw, top: vh - rb - rh, block: vh - rb - rh },
    };
    const B = 270 * z;
    const gut = (Object.entries(knopf) as [string, { left: number; width: number; top: number; block: number }][]).every(([, r]) => {
      const p = blasenLage({ left: r.left, width: r.width, top: Math.min(r.top, r.block) }, B, vw, vh);
      return p.left >= 8 && p.left + B <= vw - 8 + 0.5 /* (blasenLage rounds to whole px) */ && Math.abs(p.left + p.pfeil - (r.left + r.width / 2)) <= 1 && vh - p.bottom <= r.block - 13;
    });
    ok(gut, `${name}: über Spezial, Zielwahl und dem Tempo-Schieber bleibt die Blase ganz zu sehen, über ihrem Ziel (deckt es nicht zu), ihr Pfeil genau darüber`);
  }
  const ganzLinks = blasenLage({ left: 2, width: 40, top: 500 }, 270, 360, 640);
  ok(ganzLinks.left === 8 && ganzLinks.pfeil === 20, 'am Rand: die Blase bleibt 8 px vom Rand, der Pfeil nicht in der runden Ecke');
  dom.store.delete(TUT_KEY);
  const root = new FakeEl('div'); dom.body.appendChild(root);
  root.innerHTML = hudHtml(art as never);
  const tut = startTutorial(root, { hero: HEROES.uma, audio, ende: () => {} });
  const b = root.querySelector('.tut')!;
  ok(b.style.getPropertyValue('left') !== '' && b.style.getPropertyValue('right') === '' && b.style.getPropertyValue('--pfeil') !== '' && b.style.getPropertyValue('bottom') !== '',
    'die Blase steht nach links/unten gerechnet (wandert mit den Knöpfen), der Pfeil mit --pfeil');
  tut.stop();
  const ab = read('src/ui/ablauf.css');
  ok(/#hud \.tut::after \{[^}]*left: calc\(var\(--pfeil, 40px\) - 9px\)/.test(ab) && /#hud\.ziel-offen \.tut \{ opacity: 0; pointer-events: none; \}/.test(ab),
    'der Pfeil der Blase sitzt an --pfeil; solange die Zielliste nach oben offen ist, tritt die Blase zur Seite');
  ok(tutSchritte(HEROES.uma)[2].text.includes('Regler rechts unten') && tutSchritte(HEROES.uma)[2].ziel === '[data-r="tempoRegler"]' && hudSrc.includes('unten in der Mitte') && hudSrc.includes('Der Regler rechts unten'),
    'Texte passen zur neuen Lage (Gespräch 5: Tempo-Schieber rechts unten, Spezial unten in der Mitte)');
}

console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
