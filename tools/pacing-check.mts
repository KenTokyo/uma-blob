/** Gespräch 10, Runde 3 (UMA Blob v0.2), Schritt 4: Pacing und Balance – gemessen an vielen ganzen Läufen aller drei Helden auf Planet 1.
 *
 * 1. Pacing: erster Gegnerkontakt nach der Landung, Lücken ohne Gegner im Feld (bewusste Pausen vor Wahl/Elite/Testwelle getrennt),
 *    Sekunden zwischen zwei Entscheidungen (Level-up/Wahl), Spezial regelmäßig, Tutorial bremst nicht (hält höchstens `ABLAUF.tutorial`).
 * 2. Steigerung in jeder Stufe: Gegner gleichzeitig im Feld und Ausholen je Sekunde (Druck) wachsen von Welle zu Welle.
 * 3. Balance: Siegquote je Held mit und ohne Spezial-Bot, zufällige Level-up-Wahl und „immer AGI“ (alle drei, wichtig für PIP),
 *    niedrigstes Leben, Dauer, Schaden je Sekunde; AGI-Deckel (helden.ts `AGI_WIRKUNG`): DPS-Kurve über AGI-Wahlen.
 * 4. Planet 2–15 (Spieler-Lauf ohne Ablauf, Abschlussprüfung): wie weit UMA/PIP/BORK kommen.
 *
 * Läufe auf Arbeiter verteilt (worker_threads), damit es schnell bleibt. Aufruf: node tools/pacing-check.mts
 *   SEEDS=n (Läufe je Held und Art, Standard 20) · MESS=1 druckt die Tabellen ausführlich · PLANETEN=n Seeds je Held und Wertesatz auf Planet 2–15 (Standard 4) */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});
installDom({ fine: true, storage: true });

const { HEROES, HERO_IDS, ABLAUF, AGI_WIRKUNG, COMBAT, attrFaktor, keineBoni } = await import('../src/game/helden.ts');
const { heroValues } = await import('../src/game/heldenkampf.ts');
const { factoryBlob } = await import('../src/game/blobprofile.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { Sim } = await import('../src/game/sim.ts');
type Sim = InstanceType<typeof Sim>;
type HeroId = typeof HERO_IDS[number];

const DT = 1 / 60;
const SEEDS = Math.max(4, Number(process.env.SEEDS) || 20);
const MESS = !!process.env.MESS;
/** Druck einer Welle: gemessen in ihren ersten `FENSTER` s (danach räumt der Held auf; bei der letzten Welle der Stufe kommt nichts mehr nach) */
const FENSTER = 8;

// ================================================================ ein Lauf (läuft im Arbeiter)
/** `alt`: mit den Heldenwerten vor Schritt 4 (`ALT`, nur zum Vergleich auf Planet 2–15) */
interface Auftrag { hero: HeroId; seed: number; special: boolean; wahl: 'zufall' | 'agi'; tutorial?: boolean; planet?: string; alt?: boolean }
/** die Heldenwerte vor Runde 3, Schritt 4 (zum Vergleich: der Test spielt Planet 2–15 mit alten und neuen Werten) */
const ALT = {
  uma: { hp: 120, str: 12 }, pip: { hp: 85, power: 0.8 }, bork: { hp: 175, speed: 85, power: 1.15, interval: 1.2, cooldown: 12 },
} as const;
function alteWerte() {
  const H = HEROES as unknown as Record<HeroId, { stats: { hp: number; str: number; speed: number }; primary: { power: number; interval: number }; special: { cooldown: number } }>;
  H.uma.stats.hp = ALT.uma.hp; H.uma.stats.str = ALT.uma.str;
  H.pip.stats.hp = ALT.pip.hp; H.pip.primary.power = ALT.pip.power;
  H.bork.stats.hp = ALT.bork.hp; H.bork.stats.speed = ALT.bork.speed; H.bork.primary.power = ALT.bork.power; H.bork.primary.interval = ALT.bork.interval; H.bork.special.cooldown = ALT.bork.cooldown;
}
/** je Welle des Ablaufs: wann sie kam, wie viele Gegner im Mittel/höchstens zugleich, Ausholen je Sekunde, Schaden am Helden je Sekunde (alles
 * in ihren ersten `FENSTER` s), wie lange bis zur nächsten */
interface WelleMess { stufe: number; nr: number; art: string; t0: number; dauer: number; mittel: number; max: number; aus: number; dps: number }
interface Ergebnis {
  a: Auftrag; over: string; t: number; minHp: number; kontakt: number; dps: number;
  /** Lücken ohne Gegner im Feld: Dauer und ob bewusst (vor Wahl/Elite/Testwelle, nach dem Ende) */
  luecken: { d: number; bewusst: boolean; at: number }[];
  /** Zeitpunkte der Entscheidungen (Level-up, Mutation, Verbesserung; gleiche Zeit = eine) */
  entsch: number[];
  spezial: number[]; wellen: WelleMess[]; level: number; agiWahl: number; stufe: number;
  /** bei Niederlage: in welcher Welle (z. B. „2.3“, „Elite“) */
  tod: string;
  /** bei Niederlage: wer dann noch im Feld stand */
  feld?: string;
}

function lauf(a: Auftrag): Ergebnis {
  const sim = new Sim(a.seed, a.planet ? { hero: a.hero, planet: a.planet } as never : { hero: a.hero, ablauf: true });
  if (a.planet && sim.planet.id !== a.planet) throw new Error(`Falscher Planet: ${sim.planet.id} statt ${a.planet}`);
  let s = (a.seed * 2654435761) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R: Ergebnis = { a, over: '', t: 0, minHp: 1, kontakt: -1, dps: 0, luecken: [], entsch: [], spezial: [], wellen: [], level: 1, agiWahl: 0, stufe: 0, tod: '' };
  let dmg = 0, kampfT = 0, leerSeit = -1, nachWahl = false, welle: (WelleMess & { n: number; sum: number; aus0: number; hurt0: number }) | null = null;
  let ausN = 0, hurtSum = 0;
  const fenster = () => { if (welle && R.t - welle.t0 <= FENSTER) { const d = Math.max(1, R.t - welle.t0); welle.aus = (ausN - welle.aus0) / d; welle.dps = (hurtSum - welle.hurt0) / d; } };
  const schliess = () => { if (welle) { fenster(); welle.dauer = R.t - welle.t0; welle.mittel = welle.n ? welle.sum / welle.n : 0; const { n: _n, sum: _s, aus0: _a, hurt0: _h, ...w } = welle; R.wellen.push(w); welle = null; } };
  const lebend = () => sim.enemies.filter((e) => e.alive && !e.dummy).length;
  while (!sim.over && R.t < 600) {
    const art = sim.ablauf ? naechsteWahl(sim) : sim.pending > 0 ? 'level' : null;
    if (art) {
      if (R.entsch[R.entsch.length - 1] !== R.t) R.entsch.push(R.t);
      if (art === 'level') {
        const o = sim.offers();
        if (!o.length) { sim.pending = 0; continue; }
        const agi = a.wahl === 'agi' ? o.find((x) => x.kind === 'attr' && x.attr === 'agi') : undefined;
        const pick = agi ?? o[Math.floor(rnd() * o.length)];
        if (pick.kind === 'attr' && pick.attr === 'agi') R.agiWahl++;
        sim.choose(pick);
        continue;
      }
      const o = sim.wahlOffers();
      if (!o.length) { sim.skipWahl(); continue; }
      const pick = o[Math.floor(rnd() * o.length)];
      sim.choose(pick);
      nachWahl = true;
      sim.startEncore(pick.kind === 'neu' || pick.kind === 'stufe' ? pick.part : 'tackle');
      continue;
    }
    if (a.special && !sim.encore && sim.specialReady && sim.useSpecial()) R.spezial.push(R.t);
    sim.step(DT);
    if (sim.encore) continue;
    R.t += DT;
    for (const ev of sim.events.splice(0)) {
      if (ev.e === 'hit' && !ev.dummy) { dmg += ev.amount; if (R.kontakt < 0) R.kontakt = R.t; }
      if (ev.e === 'hurt' && ev.who === sim.main.id) { hurtSum += ev.amount; if (R.kontakt < 0) R.kontakt = R.t; }
      if (ev.e === 'ausholen') ausN++;
      if (ev.e === 'welle') {
        schliess();
        welle = { stufe: ev.stufe, nr: ev.nr, art: ev.art, t0: R.t, dauer: 0, mittel: 0, max: 0, aus: 0, dps: 0, n: 0, sum: 0, aus0: ausN, hurt0: hurtSum };
        if (ev.art !== 'welle' || ev.nr === 1) nachWahl = true;
      }
      if (a.tutorial && ev.e === 'welle' && ev.stufe === 1 && ev.nr === 1 && ev.art === 'welle') sim.halt = true; // ein Spieler, der das Tutorial liegen lässt
    }
    const n = lebend();
    if (welle && R.t - welle.t0 <= FENSTER) { welle.n++; welle.sum += n; welle.max = Math.max(welle.max, n); fenster(); }
    if (n > 0) {
      kampfT += DT;
      if (leerSeit >= 0 && R.kontakt >= 0) R.luecken.push({ d: R.t - leerSeit, bewusst: nachWahl, at: leerSeit });
      leerSeit = -1; nachWahl = false;
    } else if (leerSeit < 0) leerSeit = R.t;
    R.minHp = Math.min(R.minHp, sim.main.hp / sim.main.max);
  }
  if (sim.over === 'lose' && welle) R.tod = welle.art === 'welle' ? `${welle.stufe}.${welle.nr}` : welle.art === 'elite' ? 'Elite' : 'Test';
  if (sim.over === 'lose') R.feld = sim.enemies.filter((e) => e.alive && !e.dummy).map((e) => e.tune?.typ ?? (e.herr ? 'helfer' : e.sp)).sort().join(' ');
  schliess();
  R.over = sim.over || 'offen'; R.dps = dmg / Math.max(1, kampfT); R.level = sim.level; R.stufe = sim.stufe;
  return R;
}

if (!isMainThread) {
  const auf = workerData as Auftrag[];
  if (auf.some((a) => a.alt)) alteWerte(); // ein Arbeiter spielt nur alte oder nur neue Werte (siehe `verteile`)
  const out = auf.map(lauf);
  parentPort!.postMessage(out);
} else await haupt();

// ================================================================ Hauptfaden: verteilen, auswerten, prüfen
async function haupt() {
  let bad = 0, good = 0;
  const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
  const t0 = performance.now();

  async function verteile(auftraege: Auftrag[]): Promise<Ergebnis[]> {
    const n = Math.max(1, Math.min(availableParallelism() - 1, 8, auftraege.length));
    const teile: Auftrag[][] = Array.from({ length: n }, () => []);
    const alt = auftraege.filter((a) => a.alt), neu = auftraege.filter((a) => !a.alt), na = alt.length ? Math.max(1, Math.round((n * alt.length) / auftraege.length)) : 0;
    neu.forEach((a, i) => teile[i % Math.max(1, n - na)].push(a));
    alt.forEach((a, i) => teile[n - na + (i % na)].push(a));
    const res = await Promise.all(teile.filter((t) => t.length).map((t) => new Promise<Ergebnis[]>((ja, nein) => {
      const w = new Worker(new URL(import.meta.url), { workerData: t });
      w.once('message', ja); w.once('error', nein);
    })));
    return res.flat();
  }

  const auftraege: Auftrag[] = [];
  for (const hero of HERO_IDS) for (let i = 1; i <= SEEDS; i++) for (const special of [true, false]) for (const wahl of ['zufall', 'agi'] as const)
    auftraege.push({ hero, seed: 300 + i, special, wahl });
  // ein Spieler, der das Tutorial nicht anrührt (hält die zweite Welle): bremst höchstens `ABLAUF.tutorial` s
  for (const hero of HERO_IDS) for (let i = 1; i <= 3; i++) auftraege.push({ hero, seed: 900 + i, special: true, wahl: 'zufall', tutorial: true });
  const alle = await verteile(auftraege);
  const L = alle.filter((r) => !r.a.tutorial), T = alle.filter((r) => r.a.tutorial);

  const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
  const mit = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
  const pz = (x: number) => `${Math.round(x * 100)} %`;

  // ---------------------------------------------------------------- 1. Pacing
  console.log(`\n— Pacing (Planet 1, ${L.length} Läufe)`);
  const kontakt = L.map((r) => r.kontakt).filter((k) => k >= 0);
  ok(kontakt.length === L.length && q(kontakt, 1) <= 4, `erster Gegnerkontakt ≤ 4 s nach der Landung (Mittel ${f1(mit(kontakt))} s, höchstens ${f1(q(kontakt, 1))} s)`);
  const luecken = L.flatMap((r) => r.luecken.filter((l) => !l.bewusst).map((l) => l.d)), bewusst = L.flatMap((r) => r.luecken.filter((l) => l.bewusst).map((l) => l.d));
  ok(q(luecken, 0.95) <= 2, `keine Leerlaufzeit innerhalb einer Stufe: Lücken ohne Gegner im Feld 95 % ≤ 2 s (Mittel ${f1(mit(luecken))} s, 95 % ${f1(q(luecken, 0.95))} s, höchstens ${f1(q(luecken, 1))} s; ${luecken.length} Lücken)`);
  ok(!bewusst.length || q(bewusst, 1) <= 3.5, `bewusste Pausen (vor Wahl, Elite, Testwelle) kurz: höchstens ${f1(q(bewusst, 1))} s (Mittel ${f1(mit(bewusst))} s)`);
  const abst = L.flatMap((r) => r.entsch.slice(1).map((t, i) => t - r.entsch[i])), erste = L.map((r) => r.entsch[0] ?? NaN).filter(Number.isFinite);
  ok(q(erste, 0.5) <= 25 && q(abst, 0.9) <= 30, `regelmäßig Entscheidungen: erste nach ${f1(q(erste, 0.5))} s (Median), Abstand Median ${f1(q(abst, 0.5))} s, 90 % ≤ ${f1(q(abst, 0.9))} s`);
  const spz = L.filter((r) => r.a.special && r.over === 'win');
  const spzMin = spz.map((r) => (r.spezial.length / r.t) * 60), spzAbst = spz.flatMap((r) => r.spezial.slice(1).map((t, i) => t - r.spezial[i]));
  ok(q(spzMin, 0.5) >= 3, `Spezial regelmäßig: ${f1(q(spzMin, 0.5))} Einsätze je Minute (Median), Abstand Median ${f1(q(spzAbst, 0.5))} s`);
  const tutL = T.flatMap((r) => r.luecken.filter((l) => !l.bewusst).map((l) => l.d));
  ok(T.every((r) => r.over !== 'offen') && q(tutL, 1) <= ABLAUF.tutorial + 2.5, `Tutorial liegen gelassen: die nächste Welle kommt trotzdem (längste Lücke ${f1(q(tutL, 1))} s, Halt höchstens ${ABLAUF.tutorial} s)`);

  // ---------------------------------------------------------------- 2. Steigerung
  console.log(`\n— Steigerung innerhalb jeder Stufe (je Welle ihre ersten ${FENSTER} s, Mittel über alle Läufe, die sie erreichten)`);
  for (let st = 1; st <= ABLAUF.stufen.length; st++) {
    const nrs = ABLAUF.stufen[st - 1].wellen.map((_, i) => i + 1);
    const je = nrs.map((nr) => { const w = L.flatMap((r) => r.wellen.filter((x) => x.stufe === st && x.nr === nr && x.art === 'welle')); return { nr, mittel: mit(w.map((x) => x.mittel)), max: mit(w.map((x) => x.max)), aus: mit(w.map((x) => x.aus)), dauer: mit(w.map((x) => x.dauer)) }; });
    console.log(`  Stufe ${st}: ${je.map((w) => `Welle ${w.nr}: ${f1(w.mittel)} zugleich (max ${f1(w.max)}), ${w.aus.toFixed(2)} Ausholen/s, ${f1(w.dauer)} s bis zur nächsten`).join(' · ')}`);
    const steigt = je.every((w, i) => i === 0 || (w.mittel > je[i - 1].mittel - 0.05 && w.aus > je[i - 1].aus - 0.02)) && je[je.length - 1].mittel > je[0].mittel * 1.25 && je[je.length - 1].aus > je[0].aus * 1.25;
    ok(steigt, `Stufe ${st}: Gegner zugleich und Ausholen je Sekunde steigen von Welle zu Welle (letzte Welle ≥ 1,25 × erste)`);
  }

  // ---------------------------------------------------------------- 3. Balance
  console.log(`\n— Balance (${SEEDS} Seeds je Held und Art)`);
  const zeile = (rs: Ergebnis[]) => {
    const w = rs.filter((r) => r.over === 'win');
    return { n: rs.length, sieg: w.length / Math.max(1, rs.length), minHp: q(rs.map((r) => Math.max(0, r.minHp)), 0.5), dauer: q(w.map((r) => r.t), 0.5), dauerMax: q(w.map((r) => r.t), 1), dps: mit(rs.map((r) => r.dps)), kontakt: mit(rs.map((r) => r.kontakt)), agi: mit(rs.map((r) => r.agiWahl)) };
  };
  const tab: Record<string, ReturnType<typeof zeile>> = {};
  console.log('  | Held | Spezial | Wahl | Siege | niedrigstes Leben (Median) | Dauer Median (max) | DPS | Kontakt | AGI-Wahlen |');
  for (const hero of HERO_IDS) for (const special of [true, false]) for (const wahl of ['zufall', 'agi'] as const) {
    const z = zeile(L.filter((r) => r.a.hero === hero && r.a.special === special && r.a.wahl === wahl));
    tab[`${hero}|${special}|${wahl}`] = z;
    console.log(`  | ${HEROES[hero].name} | ${special ? 'ja' : 'nein'} | ${wahl === 'agi' ? 'immer AGI' : 'zufällig'} | ${Math.round(z.sieg * z.n)}/${z.n} | ${pz(z.minHp)} | ${f1(z.dauer)} s (${f1(z.dauerMax)}) | ${f1(z.dps)} | ${f1(z.kontakt)} s | ${f1(z.agi)} |`);
  }
  for (const hero of HERO_IDS) {
    const mitS = zeile(L.filter((r) => r.a.hero === hero && r.a.special)), ohne = zeile(L.filter((r) => r.a.hero === hero && !r.a.special));
    ok(mitS.sieg >= 0.8, `${HEROES[hero].name}: mit Spezial meist Sieg (${pz(mitS.sieg)}, Band ≥ 80 %)`);
    ok(ohne.sieg >= 0.25 && ohne.sieg <= 0.97 && ohne.sieg < mitS.sieg, `${HEROES[hero].name}: ohne Spezial verliert er gelegentlich (${pz(ohne.sieg)}, Band 25–97 %, unter mit Spezial)`);
  }
  const sieg = HERO_IDS.map((h) => zeile(L.filter((r) => r.a.hero === h && r.a.special)).sieg);
  ok(Math.max(...sieg) - Math.min(...sieg) <= 0.2, `keiner deutlich stärker: Siegquoten mit Spezial ${sieg.map(pz).join(' / ')} (Spanne ≤ 20 Pkt.)`);
  const dauer = HERO_IDS.map((h) => zeile(L.filter((r) => r.a.hero === h && r.a.special)).dauer);
  ok(Math.max(...dauer) / Math.min(...dauer) <= 1.35, `Laufdauer ähnlich: ${dauer.map((d) => `${f1(d)} s`).join(' / ')} (längste ≤ 1,35 × kürzeste)`);
  const pipAgi = tab['pip|true|agi'], pipZ = tab['pip|true|zufall'];
  ok(pipAgi.sieg <= pipZ.sieg + 0.15 && pipAgi.dps <= pipZ.dps * 1.25, `PIP „immer AGI“ nicht übermächtig: Siege ${pz(pipAgi.sieg)} vs. zufällig ${pz(pipZ.sieg)}, DPS ${f1(pipAgi.dps)} vs. ${f1(pipZ.dps)} (≤ 1,25×)`);

  // ---------------------------------------------------------------- 4. AGI: Schaden und Tempo, gedeckelt
  console.log('\n— AGI-Kurve: DPS des Primärangriffs (Level 1, ohne Mutationen, mit Krit-Mittel) über n AGI-Wahlen, Faktor zu n = 0');
  const blob = factoryBlob();
  const dpsOf = (id: HeroId, n: number, art: 'vorher' | 'ungedeckelt' | 'jetzt') => {
    const h = HEROES[id], b = keineBoni(); b.agi = n;
    const v = heroValues(h, { blob, perks: { leben: 0, kraft: 0, krit: 0, tempo: 0 }, level: 1, parts: new Map([['tackle', 1]]) as never, flying: false, boni: b });
    const stat = h.primary.scale === 'agi' ? v.agi : v.str, krit = 1 + v.crit * (COMBAT.critMul - 1);
    const tempo = art === 'jetzt' ? v.atk : art === 'ungedeckelt' ? 1 + AGI_WIRKUNG.tempo * n : 1;
    return (h.primary.power * stat * krit) / (h.primary.interval / tempo);
  };
  const NS = [0, 2, 4, 6, 8, 10];
  const kurve: Record<string, number[]> = {};
  for (const id of HERO_IDS) for (const art of ['vorher', 'ungedeckelt', 'jetzt'] as const) {
    const d0 = dpsOf(id, 0, art), k = NS.map((n) => dpsOf(id, n, art) / d0);
    kurve[`${id}|${art}`] = k;
    console.log(`  ${HEROES[id].name.padEnd(4)} ${art.padEnd(11)} DPS ${d0.toFixed(1)}: ${k.map((x, i) => `${NS[i]}→×${x.toFixed(2)}`).join('  ')}`);
  }
  const strUma = (n: number) => attrFaktor('str', n);
  const pip10 = kurve['pip|jetzt'][NS.length - 1], pipUn = kurve['pip|ungedeckelt'][NS.length - 1];
  ok(pip10 < pipUn - 0.1 && pip10 <= strUma(10) * 1.02 + 0.01,
    `PIP: AGI-Tempo gedeckelt – 10 AGI-Wahlen ×${pip10.toFixed(2)} statt ungedeckelt ×${pipUn.toFixed(2)}; so viel wie UMAs 10 STR-Wahlen (×${strUma(10).toFixed(2)})`);
  const zuwachs = (k: number[], i: number) => k[i] - k[i - 1];
  ok(zuwachs(kurve['pip|jetzt'], NS.length - 1) <= zuwachs(kurve['pip|jetzt'], 1) - 0.02, `PIP: ab dem Deckel wächst nur noch der Schaden (letzte 2 Wahlen +${(zuwachs(kurve['pip|jetzt'], NS.length - 1) * 100).toFixed(0)} %, erste 2 +${(zuwachs(kurve['pip|jetzt'], 1) * 100).toFixed(0)} %)`);
  ok(['uma', 'bork'].every((id) => Math.abs(kurve[`${id}|jetzt`][NS.length - 1] - (1 + AGI_WIRKUNG.max)) < 0.005),
    `UMA/BORK: AGI gibt jetzt Angriffstempo, höchstens +${Math.round(AGI_WIRKUNG.max * 100)} % (vorher nichts)`);

  // ---------------------------------------------------------------- 5. Planet 2–15
  {
    const { PLANET_IDS } = await import('../src/game/planetprofile.ts');
    const P = PLANET_IDS.slice(1), n = Number(process.env.PLANETEN) > 1 ? Number(process.env.PLANETEN) : 4;
    const auf: Auftrag[] = [];
    for (const planet of P) for (const hero of HERO_IDS) for (let i = 1; i <= n; i++) for (const alt of [true, false]) auf.push({ hero, seed: 700 + i, special: true, wahl: 'zufall', planet, alt });
    const pr = await verteile(auf);
    const fehler = pr.filter((r) => (r.over !== 'win' && r.over !== 'lose') || r.kontakt < 0 || ![r.t, r.minHp, r.dps].every(Number.isFinite));
    ok(new Set(P).size === 14 && !P.includes('moosmond') && pr.length === auf.length && !fehler.length,
      `Planet 2–15: ${pr.length} Läufe mit Kontakt und regulärem Ende${fehler.map(({ a }) => ' ' + a.planet + '/' + a.hero + '/' + a.seed + (a.alt ? ' alt' : ' neu')).join('')}`);
    console.log(`\n— Planet 2–15 (Spieler-Lauf mit Spezial-Bot, ${n} Seeds; alte → neue Heldenwerte): Siege, erreichte Stufe (Median), Dauer`);
    for (const planet of P) console.log(`  ${planet}: ${HERO_IDS.map((h) => {
      const z = (alt: boolean) => { const r = pr.filter((x) => x.a.planet === planet && x.a.hero === h && !!x.a.alt === alt); return `${r.filter((x) => x.over === 'win').length}/${r.length} St. ${q(r.map((x) => x.stufe), 0.5)} ${f1(q(r.map((x) => x.t), 0.5))} s`; };
      return `${HEROES[h].name} ${z(true)} → ${z(false)}`;
    }).join(' · ')}`);
  }

  console.log(`\n${bad ? '✗' : '✓'} pacing-check: ${good} ok, ${bad} fehlgeschlagen (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  if (MESS) {
    console.log(JSON.stringify({ tab }, null, 0));
    const tode = new Map<string, number>();
    for (const r of L.filter((x) => x.over === 'lose')) { const k = `${HEROES[r.a.hero].name} ${r.tod}`; tode.set(k, (tode.get(k) ?? 0) + 1); }
    console.log(`  Niederlagen in Welle: ${[...tode].sort().map(([k, n]) => `${k} ×${n}`).join(', ')}`);
    if (process.env.FELD) for (const r of L.filter((x) => x.over === 'lose')) console.log(`  tot: ${r.a.hero} ${r.a.special ? 'S' : '-'} ${r.tod} nach ${f1(r.t)} s Level ${r.level}: ${r.feld}`);
    for (const r of L.filter((x) => x.t > 220 || x.over === 'offen')) console.log(`  lang: ${r.a.hero} Seed ${r.a.seed} Spezial ${r.a.special} ${r.a.wahl}: ${f1(r.t)} s ${r.over}, Stufe ${r.stufe}`);
  }
  process.exitCode = bad ? 1 : 0;
}
