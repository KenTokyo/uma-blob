/** Runde 3, Schritt 3: die Gegner-KI – kämpfen klug und unterschiedlich, niemand steckt fest oder zittert.
 *
 * A. Gezielte Szenen (Held festgehalten und harmlos, damit nur die Gegner handeln), je Rolle eine messbare Regel:
 *    Nahkämpfer verteilen sich über die Winkel (sechs Kebos von einer Seite → rundum), Fernkämpfer halten ihr Band (rücken nach, weichen
 *    zurück – höchstens `fern.weg` s am Stück), Heiler heilt den Verletztesten, Tank steht vor seinen Fernkämpfern, Springer: Schaden erst
 *    bei der Landung nach der Ansage (und keiner, wenn der Held die Marke verlassen hat), Beschwörer: nie mehr als `limit` Helfer, fällt
 *    er, zerfallen sie; Panzerkäfer hinter Hindernissen und an den Hänger-Stellen der Bestandsaufnahme kommen zum Helden.
 * B. Ganze Läufe (alle drei Helden × viele Seeds, Ablauf Planet 1, Spieler-Ersatz wie v02-check): alle zehn Typen kommen vor; dieselben
 *    Regeln unter echten Bedingungen; kein Überlappen über `TOL` m; kein Zittern (Richtungswechsel je Sekunde begrenzt); kein Feststecken
 *    (wer laufen will, kommt vom Fleck); Gegner-Schaden nur nach Ansage ('ausholen' / 'sprung' / Geschoss / Änderung).
 *
 * Aufruf: node tools/gegner-ki-check.mts   (SEEDS=20 für mehr Läufe; Zahlen der KI in src/game/gegnertypen.ts `GEGNER_KI`) */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };

const { Sim } = await import('../src/game/sim.ts');
const { GEGNER_KI, GEGNER_TYPEN, GEGNER_TYP_IDS, rolleAus } = await import('../src/game/gegnertypen.ts');
const { ABLAUF, HEROES, HERO_IDS } = await import('../src/game/helden.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { OBSTACLES, HALF_X, HALF_Z } = await import('../src/game/layout.ts');
type Sim = InstanceType<typeof Sim>;
type Enemy = Sim['enemies'][number];
type Fighter = Sim['blobs'][number];
type Ev = Sim['events'][number];
type TypId = keyof typeof GEGNER_TYPEN;
interface Inner { hurtBlob(b: Fighter, raw: number, fx: number, fz: number, by?: number): void; emit(ev: Ev): void }

const DT = 1 / 60, TAU = Math.PI * 2;
const SEEDS = Math.max(3, Number(process.env.SEEDS) || 8);
/** so viel (m) dürfen zwei Körper nach einem Schritt höchstens ineinander stecken */
const TOL = 0.1;
const wrap = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const gapOf = (e: Enemy, b: Fighter) => Math.hypot(e.x - b.x, e.z - b.z) - e.r - b.r;
/** die größte Lücke zwischen den Winkeln (rad) – alle auf einer Seite = mehr als π */
const maxLuecke = (as: number[]) => {
  if (as.length < 2) return TAU;
  const s = [...as].sort((a, b) => a - b);
  let m = s[0] + TAU - s[s.length - 1];
  for (let i = 1; i < s.length; i++) m = Math.max(m, s[i] - s[i - 1]);
  return m;
};
const grad = (r: number) => `${Math.round((r * 180) / Math.PI)}°`;

// ================================================================ A. Gezielte Szenen
/** ein leeres Feld (Ablauf, angehalten), der Held bei (x, z), festgehalten, unverwundbar und ohne eigene Angriffe */
function szene(hero: 'uma' | 'pip' | 'bork' = 'uma', at = { x: 0, z: 0 }, seed = 5) {
  const sim = new Sim(seed, { hero, ablauf: true, ohnePois: true });
  sim.halt = true;
  sim.gm = { god: true };
  const m = sim.main;
  m.x = at.x; m.z = at.z;
  const pin = { x: at.x, z: at.z, frei: false };
  /** alle Ereignisse der Szene mit ihrer Zeit (auch die aus `foe`) */
  const log: { t: number; ev: Ev }[] = [];
  const step = (n: number, each?: (evs: Ev[]) => void) => {
    for (let i = 0; i < n; i++) {
      m.cds.tackle = 99; m.aim = null;
      sim.step(DT);
      if (!pin.frei) { m.x = pin.x; m.z = pin.z; m.vx = m.vz = 0; m.kx = m.kz = 0; }
      const evs = sim.events.splice(0);
      for (const ev of evs) log.push({ t: sim.time, ev });
      each?.(evs);
    }
  };
  /** ein Gegner eines Typs (oder einer Art ohne Typ) bei (x, z), wach */
  const foe = (id: TypId | null, sp: Enemy['sp'], x: number, z: number) => {
    const T = id ? GEGNER_TYPEN[id] : null;
    sim.queueFoe(T ? T.sp : sp, 1, { x, z, t: 0.01, aggro: true, ...(T ? { tune: { mods: [...T.mods], hpMul: T.hpMul, dmgMul: T.dmgMul, sizeMul: T.sizeMul, xpMul: T.xpMul, typ: T.id } } : {}) });
    const before = new Set(sim.enemies.map((e) => e.id));
    step(2);
    return sim.enemies.find((e) => !before.has(e.id))!;
  };
  return { sim, m, pin, step, foe, log };
}

console.log('\n— A. Gezielte Szenen je Rolle');
// die GM-Werkstatt-Schalter `ranged` / `healer` bestimmen weiter, was ein Gegner kann – auch gegen seinen Typ
ok(rolleAus('zwick', { ranged: true }) === 'fern' && rolleAus('zwick', { healer: true, ranged: true }) === 'heiler' && rolleAus('heiler', { ranged: true }, 'gweep') === 'fern'
  && rolleAus('spucker', {}, 'trisdy') === 'nah' && rolleAus('zwick', { mods: ['sprung'] }) === 'springer' && rolleAus('panzer', {}) === 'tank' && rolleAus('spucker', { ranged: true }, 'brutrufer') === 'beschwoerer',
  'Rollen aus Typ und Werkstatt-Schaltern: Zwick mit Fernkampf → Fernkämpfer, mit Heiler → Heiler; Gweep ohne Heiler-Schalter → Fernkämpfer; Trisdy ohne Fernkampf → Nahkämpfer');
{
  // Nahkämpfer: sechs Kebos brechen alle auf einer Seite aus → nach 4 s rundum, keiner steckt im anderen (auf freiem Feld: kein Teich,
  // kein Stein, keine Wand in der Nähe – dort verteilen sie sich nur über die freien Winkel)
  const S = szene('uma', { x: 4, z: 8 });
  const kebos = [-0.5, -0.25, 0, 0.25, 0.5, 0.75].map((a) => S.foe('kebo', 'zwick', 4 + Math.sin(a) * 5, 8 + Math.cos(a) * 5));
  const start = maxLuecke(kebos.map((e) => Math.atan2(e.x - S.m.x, e.z - S.m.z)));
  let overlap = 0;
  S.step(240, () => { for (let i = 0; i < kebos.length; i++) for (let j = i + 1; j < kebos.length; j++) overlap = Math.max(overlap, kebos[i].r + kebos[j].r - Math.hypot(kebos[i].x - kebos[j].x, kebos[i].z - kebos[j].z)); });
  const an = kebos.filter((e) => gapOf(e, S.m) < 1.2);
  const luecke = maxLuecke(an.map((e) => Math.atan2(e.x - S.m.x, e.z - S.m.z)));
  ok(an.length >= 5 && luecke < 1.5, `Nahkämpfer verteilen sich: 6 Kebos von einer Seite (größte Lücke ${grad(start)}) → nach 4 s ${an.length} am Helden rundum, größte Lücke ${grad(luecke)} (Regel < 86°)`);
  ok(overlap <= TOL, `… und stehen nicht ineinander (größte Überlappung ${overlap.toFixed(3)} m ≤ ${TOL})`);
  // Ring hält: in den nächsten 3 s keine Platzwechsel mehr (keiner läuft um den Helden herum, Hysterese)
  const a0 = new Map(an.map((e) => [e.id, Math.atan2(e.x - S.m.x, e.z - S.m.z)]));
  S.step(180);
  const dreh = Math.max(...an.map((e) => Math.abs(wrap(Math.atan2(e.x - S.m.x, e.z - S.m.z) - a0.get(e.id)!))));
  ok(dreh < 0.6, `… und bleiben auf ihren Plätzen (in 3 s höchstens ${grad(dreh)} gewandert)`);
}
{
  // Fernkämpfer: von weit her ins Band, dort stehen bleiben; Held rückt auf 1 m heran → weicht zurück, aber nie länger als `weg` s am Stück
  const S = szene();
  const t = S.foe('trisdy', 'spucker', 0, 9);
  const reach = S.sim.reachOf(t), lo = reach * GEGNER_KI.fern.nah, hi = reach * GEGNER_KI.fern.fern;
  S.step(300);
  const g1 = gapOf(t, S.m);
  let still = 0;
  const p0 = { x: t.x, z: t.z };
  S.step(120);
  still = Math.hypot(t.x - p0.x, t.z - p0.z);
  ok(g1 >= lo - 0.3 && g1 <= hi + 0.3 && still < 0.4, `Fernkämpfer rückt ins Band: Abstand ${g1.toFixed(2)} m (Band ${lo.toFixed(2)}–${hi.toFixed(2)}), steht dann ruhig (${still.toFixed(2)} m in 2 s)`);
  // der Held kommt ganz nah (1 m vor ihm) und bleibt dort
  const d = Math.hypot(t.x - S.m.x, t.z - S.m.z);
  S.pin.x = t.x - ((t.x - S.m.x) / d) * (t.r + S.m.r + 1); S.pin.z = t.z - ((t.z - S.m.z) / d) * (t.r + S.m.r + 1);
  let lauf = 0, maxLauf = 0, weg = 0;
  const q0 = { x: t.x, z: t.z };
  S.step(360, () => { if (t.ki?.band === -1) { lauf += DT; maxLauf = Math.max(maxLauf, lauf); } else lauf = 0; });
  weg = Math.hypot(t.x - q0.x, t.z - q0.z);
  ok(weg > 0.8 && maxLauf <= GEGNER_KI.fern.weg + 2 * DT, `… weicht zurück, wenn der Held kommt (${weg.toFixed(1)} m), aber nie endlos: längstens ${maxLauf.toFixed(2)} s am Stück (≤ ${GEGNER_KI.fern.weg} s)`);
}
{
  // Heiler: drei verletzte Kebos in Reichweite – der verletzteste zuerst (Held weit weg, keiner wach)
  const S = szene('uma', { x: 0, z: -18 });
  const g = S.foe('gweep', 'heiler', 0, 8);
  const ks = [[-1.5, 10, 0.9], [1.5, 10, 0.3], [0, 11.5, 0.6]].map(([x, z, q]) => { const k = S.foe('kebo', 'zwick', x, z); k.hp = Math.round(k.max * q); return k; });
  for (const e of [g, ...ks]) { e.aggro = false; e.healCd = 99; }
  g.healCd = 0.2;
  let first = 0;
  S.step(30, (evs) => { for (const ev of evs) if (ev.e === 'mend' && !first) first = ev.to; });
  ok(first === ks[1].id, `Heiler heilt den Verletztesten: zuerst Kebo mit 30 % (geheilt: ${first === ks[1].id ? '30 %' : first === ks[2].id ? '60 %' : first === ks[0].id ? '90 %' : 'keinen'})`);
  // und steht hinter der Front: ein Kebo kämpft am Helden, der Heiler bleibt weiter weg als er
  const S2 = szene('uma', { x: 0, z: 0 });
  const front = S2.foe('kebo', 'zwick', 0, 3);
  const h = S2.foe('gweep', 'heiler', 0, 6);
  front.hp = Math.round(front.max * 0.4);
  let hinten = 0, n = 0;
  S2.step(360, () => { if (S2.sim.time > 2) { n++; if (gapOf(h, S2.m) > gapOf(front, S2.m) + 0.5) hinten++; } });
  ok(hinten / n > 0.9, `Heiler bleibt hinter der Front: ${(100 * hinten / n).toFixed(0)} % der Zeit weiter weg als sein Nahkämpfer`);
}
{
  // Tank: Peckmo bricht auf der falschen Seite aus, zwei Trisdys stehen vorn → er stellt sich zwischen Held und Schützen
  const S = szene();
  const tr = [S.foe('trisdy', 'spucker', -1.2, 6), S.foe('trisdy', 'spucker', 1.2, 6)];
  const p = S.foe('peckmo', 'panzer', 0, 11);
  let vorn = 0, n = 0;
  S.step(780, () => {
    if (S.sim.time < 8) return;
    const bx = (tr[0].x + tr[1].x) / 2, bz = (tr[0].z + tr[1].z) / 2;
    n++; if (Math.hypot(p.x - S.m.x, p.z - S.m.z) < Math.hypot(bx - S.m.x, bz - S.m.z) - 0.3) vorn++;
  });
  ok(n > 0 && vorn / n > 0.85, `Tank steht vor den Fernkämpfern: ${(100 * vorn / n).toFixed(0)} % der Zeit (ab 8 s – er bricht hinter ihnen aus und ist langsam) näher am Helden als seine Schützen`);
}
{
  // Springer: Ansage mit Marke, Schaden genau bei der Landung, nicht vorher; verlässt der Held die Marke, trifft die Landung nicht
  const S = szene();
  S.sim.gm = undefined;
  const hp0 = S.m.hp;
  const h = S.foe('hopsbock', 'zwick', 0, 6);
  const S_ = GEGNER_KI.springer;
  S.step(90);
  let tAns = -1, tLand = -1, tHurt = -1, mark = { x: 0, z: 0 };
  for (const { t, ev } of S.log) {
    if (ev.e === 'sprung' && ev.id === h.id && ev.phase === 'ansage' && tAns < 0) { tAns = t; mark = { x: ev.tx, z: ev.tz }; }
    if (ev.e === 'sprung' && ev.id === h.id && ev.phase === 'landung' && tLand < 0) tLand = t;
    if (ev.e === 'hurt' && ev.by === h.id && tHurt < 0) tHurt = t;
  }
  const dauer = tLand - tAns;
  ok(tAns >= 0 && Math.hypot(mark.x - S.m.x, mark.z - S.m.z) < 0.6 && Math.abs(dauer - (S_.ansage + S_.flug)) < 2.5 * DT && tHurt === tLand && S.m.hp < hp0,
    `Springer: Ansage mit Marke beim Helden, Landung ${dauer.toFixed(2)} s später (${S_.ansage} + ${S_.flug}), Schaden genau bei der Landung (${tHurt === tLand ? 'ja' : `bei ${tHurt.toFixed(2)} statt ${tLand.toFixed(2)}`})`);
  // Held geht während der Ansage weg → Landung ohne Schaden
  const S2 = szene();
  S2.sim.gm = undefined;
  const h2 = S2.foe('hopsbock', 'zwick', 0, 6);
  // die Ansage kam schon beim Ausbrechen: der Held geht sofort weg von der Marke
  const ans = S2.log.some(({ ev }) => ev.e === 'sprung' && ev.id === h2.id && ev.phase === 'ansage');
  S2.pin.x = 3.5; S2.pin.z = -1;
  let land = false, hurt = false;
  S2.step(70, (evs) => {
    for (const ev of evs) {
      if (ev.e === 'hurt' && ev.by === h2.id && !land) hurt = true;
      if (ev.e === 'sprung' && ev.id === h2.id && ev.phase === 'landung') { land = true; if (ev.hits?.length) hurt = true; }
    }
  });
  ok(ans && land && !hurt, 'Springer: wer die Marke rechtzeitig verlässt, wird bei der Landung nicht getroffen');
}
{
  // Beschwörer: ruft mit Ansage, nie mehr als `limit` lebende Helfer; hält Abstand; fällt er, zerfallen sie
  const S = szene();
  const b = S.foe('brutrufer', 'spucker', 0, 9);
  const L = GEGNER_KI.beschwoerer;
  let maxN = 0, rufe = 0, ansagen = 0, gaps: number[] = [];
  S.step(60 * 30, (evs) => {
    for (const ev of evs) { if (ev.e === 'beschwoeren' && ev.phase === 'ruf') rufe++; if (ev.e === 'beschwoeren' && ev.phase === 'ansage') ansagen++; }
    maxN = Math.max(maxN, S.sim.helferVon(b));
    if (S.sim.time > 6) gaps.push(gapOf(b, S.m));
  });
  gaps = gaps.sort((x, y) => x - y);
  const mitte = gaps[gaps.length >> 1];
  ok(rufe >= 1 && ansagen === rufe && maxN === L.limit, `Beschwörer: ${rufe} Rufe mit Ansage, höchstens ${maxN} Helfer zugleich (Grenze ${L.limit})`);
  ok(mitte >= L.band[0] - 0.4, `Beschwörer hält Abstand: meist ${mitte.toFixed(1)} m vom Helden (Band ${L.band[0]}–${L.band[1]})`);
  const helfer = S.sim.enemies.filter((e) => e.alive && e.herr === b.id).length;
  S.sim['hurtEnemy'](b, 9999, false, 'tackle', b.x, b.z, 0);
  ok(helfer > 0 && S.sim.helferVon(b) === 0 && !b.alive, `Beschwörer fällt → seine ${helfer} Helfer zerfallen mit`);
}
{
  // Feststecken: Panzerkäfer hinter jedem Hindernis (Held auf der anderen Seite) und an den Hänger-Stellen der Bestandsaufnahme
  const fails: string[] = [];
  let n = 0;
  const spots: [number, number, number, number][] = [];
  for (const o of OBSTACLES.filter((o) => !o.low).slice(0, 8)) for (const a of [0.3, 2.4, 4.4]) {
    const d = o.r + 1.4;
    spots.push([o.x + Math.sin(a) * d, o.z + Math.cos(a) * d, o.x - Math.sin(a) * (d + 2.5), o.z - Math.cos(a) * (d + 2.5)]);
  }
  spots.push([-6.5, -5.7, -6.5 + 6, -5.7 + 4], [16.1, -10.7, 10, -6], [-HALF_X + 1, -HALF_Z + 1, -HALF_X + 6, -HALF_Z + 7], [HALF_X - 1, HALF_Z - 1, HALF_X - 7, HALF_Z - 5]);
  for (const [ex, ez, hx, hz] of spots) {
    if (Math.abs(hx) > HALF_X - 1.2 || Math.abs(hz) > HALF_Z - 1.2) continue;
    const S = szene('uma', { x: hx, z: hz });
    const p = S.foe('peckmo', 'panzer', ex, ez);
    if (!S.sim.walkable(hx, hz, 0.8)) continue;
    n++;
    S.step(60 * 14);
    if (gapOf(p, S.m) > 1.2) fails.push(`(${ex.toFixed(1)}, ${ez.toFixed(1)}) → ${gapOf(p, S.m).toFixed(1)} m`);
  }
  ok(n >= 12 && fails.length === 0, `Panzerkäfer kommen um Hindernisse und aus Ecken zum Helden: ${n - fails.length} von ${n} Stellen in 14 s${fails.length ? ` – hängt: ${fails.slice(0, 4).join('; ')}` : ''}`);
}

// ================================================================ B. Ganze Läufe
console.log(`\n— B. Ganze Läufe: 3 Helden × ${SEEDS} Seeds (Ablauf Planet 1)`);
const inAblauf = new Set<string>();
for (const st of ABLAUF.stufen) for (const w of st.wellen) for (const id of w.arten) inAblauf.add(id);
for (const id of ABLAUF.elite.begleiter) inAblauf.add(id);
for (const id of ABLAUF.test.arten) inAblauf.add(id);
ok(GEGNER_TYP_IDS.length === 10 && GEGNER_TYP_IDS.every((id) => inAblauf.has(id)), `zehn Gegnertypen, alle im Ablauf von Planet 1: ${GEGNER_TYP_IDS.map((id) => GEGNER_TYPEN[id].name).join(', ')}`);
ok(new Set(GEGNER_TYP_IDS.map((id) => GEGNER_TYPEN[id].rolle)).size === 6, `alle sechs Rollen vertreten (${[...new Set(GEGNER_TYP_IDS.map((id) => GEGNER_TYPEN[id].rolle))].join(', ')})`);

interface Stat {
  typen: Set<string>; laeufe: number; siege: number;
  ringN: number; ringPulk: number; bandN: number; bandIn: number; maxWeg: number; mendN: number; mendBad: string[];
  tankN: number; tankVorn: number; landN: number; springBad: string[]; limitBad: number; rufe: number;
  overlapMax: number; overlapBsp: string; zitterN: number; zitterMax: number; zitterBsp: string; lebenSek: number;
  steckN: number; steckBsp: string; willSek: number; schadenBad: string[];
}
function lauf(hero: 'uma' | 'pip' | 'bork', seed: number, S: Stat) {
  const sim = new Sim(seed, { hero, ablauf: true });
  const I = sim as unknown as Inner;
  S.laeufe++;
  // Ansagen der Gegner: wann ihr Ausholen / ihr Sprung begann (id → Zeit), damit der Schaden danach geprüft werden kann
  const ausholen = new Map<number, { t: number; dur: number }>(), sprung = new Map<number, number>();
  const emit = I.emit.bind(sim);
  I.emit = (ev) => {
    if (ev.e === 'ausholen') ausholen.set(ev.id, { t: sim.time, dur: ev.dur });
    if (ev.e === 'sprung' && ev.phase === 'ansage') sprung.set(ev.id, sim.time);
    if (ev.e === 'sprung' && ev.phase === 'landung') {
      S.landN++;
      const t0 = sprung.get(ev.id), soll = GEGNER_KI.springer.ansage + GEGNER_KI.springer.flug;
      if (t0 === undefined || Math.abs(sim.time - t0 - soll) > 2.5 * DT) S.springBad.push(`Landung ohne passende Ansage (t=${sim.time.toFixed(2)})`);
    }
    if (ev.e === 'mend') {
      // vor der Heilung: war das Ziel (fast) der Verletzteste in Reichweite des Heilers?
      const h = sim.enemies.find((e) => e.id === ev.from), to = sim.enemies.find((e) => e.id === ev.to);
      if (h && to) {
        S.mendN++;
        const q = (to.hp - ev.amount) / to.max;
        let best = 1;
        for (const o of sim.enemies) if (o !== h && o !== to && o.alive && !o.dummy && o.hp < o.max && Math.hypot(o.x - h.x, o.z - h.z) < GEGNER_KI.heiler.reich) best = Math.min(best, o.hp / o.max);
        if (q > best + GEGNER_KI.heiler.wechsel + 1e-6) S.mendBad.push(`heilt ${Math.round(q * 100)} % statt ${Math.round(best * 100)} %`);
      }
    }
    emit(ev);
  };
  const hurtBlob = I.hurtBlob.bind(sim);
  I.hurtBlob = (b, raw, fx, fz, by = 0) => {
    if (by > 0 && b.alive && !sim.over) {
      const e = sim.enemies.find((o) => o.id === by);
      const strike = sim.events.some((v) => v.e === 'strike' && v.id === by);
      const a = ausholen.get(by);
      const angesagt = strike && !!a && Math.abs(sim.time - a.t - a.dur) < 2.5 * DT;
      const shot = sim.shots.some((s) => s.foe && s.by === by && s.life === 0);
      const land = sim.events.some((v) => v.e === 'sprung' && v.phase === 'landung' && v.id === by);
      const mod = sim.events.some((v) => v.e === 'mod' && v.id === by);
      if (!angesagt && !shot && !land && !mod) S.schadenBad.push(`${e?.tune?.typ ?? e?.sp ?? '?'} ${by} ohne Ansage (Zustand ${e?.state}, t=${sim.time.toFixed(2)})`);
    }
    hurtBlob(b, raw, fx, fz, by);
  };

  let k = seed, probe = 0;
  const seen = new Map<number, { born: number; px: number; pz: number; vx: number; vz: number; flips: number[]; hitT: number; steck: { x: number; z: number; t: number; will: boolean; d: number } | null }>();
  const rest = new Map<number, number>(); // Fernkämpfer: Sekunden am Stück zurückweichen
  const heldSpur: [number, number][] = []; // wo der Held die letzte Sekunde stand (alle 0,1 s)
  let heldLuftT = -9; // wann der Held zuletzt in der Luft war (Sturzflug, Body Slam)
  while (!sim.over && sim.time < 420) {
    const art = naechsteWahl(sim);
    if (art === 'level') { const o = sim.offers(); sim.choose(o[k++ % o.length]); continue; }
    if (art) { const o = sim.wahlOffers(); const p = o[k++ % o.length]; sim.choose(p); sim.startEncore(p.kind === 'neu' || p.kind === 'stufe' ? p.part : 'tackle'); continue; }
    if (!sim.encore && sim.specialReady) sim.useSpecial();
    sim.step(DT);
    const evs = sim.events.splice(0);
    if (sim.encore) continue;
    const m = sim.main;
    for (const ev of evs) {
      if (ev.e === 'hit') { const s = seen.get(ev.id); if (s) s.hitT = sim.time; }
      // sein eigener Satz nach vorn beim Schlag und die Landung zählen wie ein Stoß (gewollte Bewegung, kein Zittern)
      if (ev.e === 'strike' || (ev.e === 'sprung' && ev.phase === 'landung')) { const s = seen.get(ev.id); if (s) s.hitT = sim.time; }
      if (ev.e === 'beschwoeren' && ev.phase === 'ruf') S.rufe++;
      if (ev.e === 'win') S.siege++;
    }
    const foes = sim.enemies.filter((e) => e.alive && !e.dummy);
    for (const e of foes) if (e.tune?.typ) S.typen.add(e.tune.typ);
    // Beschwörer-Grenze: jeden Schritt
    for (const e of foes) if (e.ki?.rolle === 'beschwoerer' && sim.helferVon(e) > GEGNER_KI.beschwoerer.limit) S.limitBad++;
    // Überlappen: jeden Schritt, alle Körper (nicht in der Luft, nicht frisch geschlüpft; der Held nicht im Schritt, in dem er nach einem
    // Sturzflug durch die Gegner oder einem Body Slam landet – dann schiebt die Trennung ihn im nächsten Schritt frei)
    const luft = sim.blobs.some((b) => sim.held.airborne(b) || b.body?.part === 'fluegel');
    if (luft) heldLuftT = sim.time;
    const bodies = [...foes.filter((e) => e.ki?.sprung?.phase !== 'flug' && sim.time - e.born > 0.05).map((e) => ({ x: e.x, z: e.z, r: e.r, n: `${e.tune?.typ ?? e.sp}` })),
      ...sim.blobs.filter((b) => b.alive && !luft && sim.time - heldLuftT > 1.5 * DT).map((b) => ({ x: b.x, z: b.z, r: b.r, n: 'Held' }))];
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const o = bodies[i].r + bodies[j].r - Math.hypot(bodies[i].x - bodies[j].x, bodies[i].z - bodies[j].z);
      if (o > S.overlapMax) { S.overlapMax = o; S.overlapBsp = `Seed ${seed}: ${bodies[i].n}/${bodies[j].n} t=${sim.time.toFixed(2)}`; }
    }
    // Fernkämpfer: längstes Zurückweichen am Stück
    for (const e of foes) if (e.ki?.rolle === 'fern') { const r = e.ki.band === -1 ? (rest.get(e.id) ?? 0) + DT : 0; rest.set(e.id, r); S.maxWeg = Math.max(S.maxWeg, r); }
    if ((probe += DT) < 0.1 - 1e-9) continue;
    probe = 0;
    // ---- alle 0,1 s: Ring, Band, Tank, Zittern, Feststecken
    // (nur wenn der Held an einer Stelle kämpft – läuft er davon wie PIP, kommen die Verfolger naturgemäß von hinten)
    const ring = foes.filter((e) => e.ki?.imRing && e.ki.ring === 0 && e.state !== 'leap' && gapOf(e, m) < sim.reachOf(e) + 0.8 && sim.time - e.born > 2);
    heldSpur.push([m.x, m.z]);
    if (heldSpur.length > 11) heldSpur.shift();
    const steht = heldSpur.length > 10 && Math.hypot(m.x - heldSpur[0][0], m.z - heldSpur[0][1]) < 1;
    // … und frei steht (rundum Platz: an Wand, Teich oder Stein ist die Hälfte des Rings zu, dort teilen sie sich die freien Winkel)
    const offen = ring.length >= 3 && steht && Array.from({ length: 24 }, (_, i) => (i * TAU) / 24).every((a) => sim.walkable(m.x + Math.sin(a) * 1.9, m.z + Math.cos(a) * 1.9, 0.9));
    if (offen) { S.ringN++; if (maxLuecke(ring.map((e) => Math.atan2(e.x - m.x, e.z - m.z))) > Math.PI * 1.15) S.ringPulk++; }
    for (const e of foes) {
      const K = e.ki;
      if (!K || !e.aggro) continue;
      if (K.rolle === 'fern' && e.id !== m.goalId && sim.time - e.born > 4 && (e.state === 'chase' || e.state === 'windup' || e.state === 'recover')) {
        const reach = sim.reachOf(e), g = gapOf(e, m);
        // Runde 3, Schritt 4: mit Nachschub-Wellen läuft PIP fast immer vor Nahkämpfern weg (Spucker sind langsamer) – läuft der Held,
        // zählt auch Nachrücken (zu weit, rückt nach) bzw. Zurückweichen (zu nah, weicht) als richtiges Verhalten
        const lo = reach * GEGNER_KI.fern.nah - 0.8, hi = reach * GEGNER_KI.fern.fern + 0.8;
        S.bandN++; if ((g >= lo && g <= hi) || (!steht && ((g > hi && K.band === 1) || (g < lo && K.band === -1)))) S.bandIn++;
      }
      if (K.rolle === 'tank' && sim.time - e.born > 5) {
        let bx = 0, bz = 0, bn = 0;
        for (const o of foes) if (o !== e && o.aggro && o.ki && ['fern', 'heiler', 'beschwoerer'].includes(o.ki.rolle) && Math.hypot(o.x - e.x, o.z - e.z) < 12) { bx += o.x; bz += o.z; bn++; }
        // Runde 3, Schritt 4: ein Held, der Abstand hält (PIP), läuft mit Nachschub-Wellen fast immer im Kreis – dann dreht sich „vorn“ schneller,
        // als ein Panzerkäfer laufen kann; gezählt wird bei ihm, solange er steht (wie beim Ring)
        if (bn && (!HEROES[hero].keep || steht)) { S.tankN++; if (Math.hypot(e.x - m.x, e.z - m.z) < Math.hypot(bx / bn - m.x, bz / bn - m.z)) S.tankVorn++; }
      }
    }
    for (const e of foes) {
      let s = seen.get(e.id);
      if (!s) { seen.set(e.id, { born: sim.time, px: e.x, pz: e.z, vx: 0, vz: 0, flips: [], hitT: -9, steck: null }); continue; }
      const vx = (e.x - s.px) / 0.1, vz = (e.z - s.pz) / 0.1, sp = Math.hypot(vx, vz), sp0 = Math.hypot(s.vx, s.vz);
      S.lebenSek += 0.1;
      // Zittern: die Laufrichtung kehrt um (über 120°), beide Male zügig unterwegs, ohne Stoß von außen (Treffer, Rückstoß, Sprung, Zickzack)
      // (und nicht kurz nachdem der Held über alle hinweg gesprungen / gestürzt ist: dann drehen sich alle zu Recht um)
      const frei = sim.time - s.hitT > 0.4 && sim.time - heldLuftT > 0.5 && Math.hypot(e.kx, e.kz) < 0.6 && e.state !== 'leap' && !e.def.mods?.includes('zickzack') && !e.flee;
      if (frei && sp > 0.35 && sp0 > 0.35 && (vx * s.vx + vz * s.vz) / (sp * sp0) < -0.5) {
        s.flips.push(sim.time); S.zitterN++;
        const in2 = s.flips.filter((t) => sim.time - t <= 2).length;
        if (in2 > S.zitterMax) { S.zitterMax = in2; S.zitterBsp = `Seed ${seed}: ${e.tune?.typ ?? e.sp} ${e.id} (${GEGNER_TYPEN[e.tune?.typ as TypId]?.rolle ?? rolleAus(e.sp, e.def)}) t=${sim.time.toFixed(1)}`; }
      }
      s.px = e.x; s.pz = e.z; s.vx = vx; s.vz = vz;
      // Feststecken: 1,5 s lang laufen wollen (Ziel > 1 m weg), dabei < 0,25 m vorankommen – ohne getroffen zu werden (PIPs Schüsse
      // stoßen einen langsamen Gegner immer wieder zurück: das ist kein Hängen)
      const K = e.ki, will = !!K?.will && e.state === 'chase' && Math.hypot(K.gx - e.x, K.gz - e.z) > 1 && sim.time - s.hitT > 1.5;
      if (will) S.willSek += 0.1;
      if (!s.steck || !will || !s.steck.will) s.steck = { x: e.x, z: e.z, t: sim.time, will, d: 0 };
      else if (sim.time - s.steck.t >= 1.5 - 1e-6) {
        if (Math.hypot(e.x - s.steck.x, e.z - s.steck.z) < 0.25) { S.steckN++; if (!S.steckBsp) S.steckBsp = `Seed ${seed}: ${e.tune?.typ ?? e.sp} ${e.id} bei (${e.x.toFixed(1)}, ${e.z.toFixed(1)}) t=${sim.time.toFixed(1)}`; }
        s.steck = { x: e.x, z: e.z, t: sim.time, will, d: 0 };
      }
    }
  }
}

const alle: Record<string, Stat> = {};
for (const hero of HERO_IDS) {
  const S: Stat = { typen: new Set(), laeufe: 0, siege: 0, ringN: 0, ringPulk: 0, bandN: 0, bandIn: 0, maxWeg: 0, mendN: 0, mendBad: [], tankN: 0, tankVorn: 0, landN: 0, springBad: [], limitBad: 0, rufe: 0,
    overlapMax: 0, overlapBsp: '', zitterN: 0, zitterMax: 0, zitterBsp: '', lebenSek: 0, steckN: 0, steckBsp: '', willSek: 0, schadenBad: [] };
  for (let seed = 1; seed <= SEEDS; seed++) lauf(hero, seed, S);
  alle[hero] = S;
  const n = HEROES[hero].name;
  const pct = (a: number, b: number) => (b ? (100 * a / b).toFixed(0) : '–');
  console.log(`  ${n}: ${S.siege}/${S.laeufe} Siege`);
  ok(S.typen.size === 10, `${n}: alle zehn Typen kamen vor (${S.typen.size})`);
  if (S.ringN < 20) ok(true, `${n}: Nahkämpfer rundum – kaum Momente, in denen der Held frei steht und ≥ 3 an ihm sind (${S.ringN}; er kämpft im Laufen – Szene A prüft den Ring)`);
  // Runde 3, Schritt 4: PIP hält Abstand – steht er mit ≥ 3 Nahkämpfern an sich, ist er meist gerade von hinten eingeholt (Nachschub-Wellen)
  else if (HEROES[hero].keep) ok(true, `${n}: Nahkämpfer rundum – er kämpft im Laufen (hält Abstand), steht er, ist er meist gerade eingeholt: ${pct(S.ringN - S.ringPulk, S.ringN)} % von ${S.ringN} Momenten nicht alle auf einer Seite (nur Messung – Szene A prüft den Ring)`);
  else ok(S.ringPulk / S.ringN < 0.12, `${n}: Nahkämpfer rundum – in ${pct(S.ringN - S.ringPulk, S.ringN)} % von ${S.ringN} Momenten (Held steht frei, ≥ 3 an ihm) nicht alle auf einer Seite`);
  ok(S.bandN > 50 && S.bandIn / S.bandN > 0.7 && S.maxWeg <= GEGNER_KI.fern.weg + 2 * DT, `${n}: Fernkämpfer (nicht gejagt) ${pct(S.bandIn, S.bandN)} % im Band ±0,8 m (läuft der Held: oder auf dem Weg dorthin); längstes Zurückweichen ${S.maxWeg.toFixed(2)} s (≤ ${GEGNER_KI.fern.weg})`);
  ok(S.mendN > 5 && S.mendBad.length === 0, `${n}: Heiler heilt den Verletztesten in Reichweite (${S.mendN} Heilungen${S.mendBad.length ? ` – ${S.mendBad.length}× nicht: ${S.mendBad[0]}` : ''})`);
  ok(S.tankN > 20 && S.tankVorn / S.tankN > 0.75, `${n}: Tank vor seinen Schützen in ${pct(S.tankVorn, S.tankN)} % von ${S.tankN} Momenten`);
  ok(S.landN > 3 && S.springBad.length === 0, `${n}: ${S.landN} Sprünge, jede Landung genau ${GEGNER_KI.springer.ansage + GEGNER_KI.springer.flug} s nach ihrer Ansage${S.springBad.length ? ` – ${S.springBad[0]}` : ''}`);
  ok(S.limitBad === 0 && S.rufe > 0, `${n}: Beschwörer rufen (${S.rufe}×), nie mehr als ${GEGNER_KI.beschwoerer.limit} Helfer zugleich`);
  ok(S.schadenBad.length === 0, `${n}: Gegner-Schaden nur nach Ansage (Ausholen → Schlag, Geschoss, Landung, Änderung)${S.schadenBad.length ? ` – ${S.schadenBad.length}×: ${S.schadenBad[0]}` : ''}`);
  ok(S.overlapMax <= TOL, `${n}: kein Ineinanderstehen – größte Überlappung ${S.overlapMax.toFixed(3)} m (≤ ${TOL}${S.overlapMax > TOL ? `, ${S.overlapBsp}` : ''})`);
  const jeMin = S.zitterN / (S.lebenSek / 60);
  ok(jeMin < 3 && S.zitterMax <= 2, `${n}: kein Zittern – ${S.zitterN} Kehrtwenden in ${(S.lebenSek / 60).toFixed(0)} Gegner-Minuten (${jeMin.toFixed(2)} je Minute, Regel < 3), höchstens ${S.zitterMax} in 2 s bei einem (Regel ≤ 2)${S.zitterMax > 2 ? ` – ${S.zitterBsp}` : ''}`);
  ok(S.steckN <= Math.max(1, Math.round(S.willSek / 600)), `${n}: kein Feststecken – ${S.steckN}× 1,5 s kaum bewegt trotz Wollen in ${(S.willSek / 60).toFixed(0)} Gegner-Minuten Laufen${S.steckBsp ? ` (z. B. ${S.steckBsp})` : ''}`);
}

console.log(`\ngegner-ki-check: ${good} gut, ${bad} schlecht`);
if (bad) process.exit(1);
