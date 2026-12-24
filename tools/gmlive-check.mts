/** Die GM-Live-Leiste (Gespräch 1, Schritt 6) ohne Browser: die Eingriffe an echten Sims (src/game/sim.ts, src/game/gmlive.ts) und die Leiste auf dem
 * kleinen Stellvertreter des Browsers (tools/minidom.mts) mit einem Stellvertreter-Spiel.
 *  - Tempo: 5× rechnet in denselben festen Teilschritten wie 1× – gleicher Seed = gleicher Lauf (Ereignis für Ereignis); bei 5× geht auch auf einem
 *    langsamen Gerät (20 / 30 Bilder je Sekunde) keine Spielzeit verloren; bis 2× bleibt die Obergrenze wie bisher
 *  - Gegner setzen (nur auf begehbaren Boden), einzeln / alle entfernen, Halt und „Welle jetzt“ – die Stufe hängt nie, der Lauf endet
 *  - Ereignisse (heilen, unverwundbar, Level-up, Verstärkung, Begegnung, Stufe überspringen, Bossphase) ohne NaN; die Andockstelle für den Boss ist da
 *  - Debug-Anzeige: Ringe/Linien endlich, Puffer werden nur neu belegt, Sicht-/Reichweiten wie in der Sim
 *  - ohne GM-Testlauf: keine Leiste, nichts an der Sim; mit: Leiste baut sich, Knöpfe wirken, nach der Lobby ist alles weg
 *  - der fremde Import `spiel-kit/storage.ts` wird hier nie geladen. */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { installDom, FakeEvent, type FakeEl } from './minidom.mts';

const loaded: string[] = [];
registerHooks({
  resolve(spec, ctx, next) { loaded.push(spec); return next(spec, ctx); },
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: false, storage: false });
const { clock } = dom;
// die Fenster-Zuhörer mitzählen (der Regler hängt sie nur an, solange ein Finger liegt)
const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = (globalThis as Record<string, unknown>).window as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add?.call(w, t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem?.call(w, t, f, o); };
}
const fire = (t: string, init: Record<string, unknown> = {}) => { for (const f of [...(winOn.get(t) ?? [])]) f(new FakeEvent(t, init)); };
const winCount = () => ['pointermove', 'pointerup', 'pointercancel', 'blur', 'resize'].reduce((n, t) => n + (winOn.get(t) ?? []).length, 0);

const THREE = await import('three');
const { Sim } = await import('../src/game/sim.ts');
const { XP_STEPS } = await import('../src/game/data.ts');
const { LANDING, POND } = await import('../src/game/layout.ts');
const L = await import('../src/game/gmlive.ts');
const { mountGmLive, stufe } = await import('../src/ui/gmlive.ts');
const MODS_SLOTS = L.MODS_IN_SLOTS.map((s) => s.slot);
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;
type SimT = InstanceType<typeof Sim>;
const STEP = L.SIM_STEP;

/** alle Zahlen eines Laufs endlich? */
function finite(sim: SimT): boolean {
  const nums = (o: object) => Object.values(o).every((v) => typeof v !== 'number' || Number.isFinite(v));
  return nums(sim) && sim.blobs.every(nums) && sim.enemies.every(nums) && sim.shots.every(nums) && Number.isFinite(sim.remaining) && Number.isFinite(sim.total);
}
/** ein Schritt wie im Spiel ohne Bild: die erste Karte beim Level-up (wie tools/sim-check.mts) */
function step(sim: SimT, log?: string[]) {
  sim.step(STEP);
  for (const ev of sim.events.splice(0)) log?.push(JSON.stringify(ev));
  if (sim.pending > 0 && !sim.over) sim.choose(sim.offers()[0]);
}
function seconds(sim: SimT, s: number, log?: string[], each?: () => void) { for (let i = 0; i < Math.round(s / STEP) && !sim.over; i++) { step(sim, log); each?.(); } }

// ================================================================ 1. Tempo
console.log('\n— Tempo');
ok(L.stepCap(1) === 8 && L.stepCap(2) === 8, 'bis 2× (was Spieler stellen können) holt ein Bild höchstens 8 Schritte nach – wie bisher');
ok(L.stepCap(3) === 16 && L.stepCap(5) === 24, 'darüber wächst die Obergrenze: 3× → 16, 5× → 24 Schritte');
/** ein ganzer Lauf in Bildern von `dt` s bei Tempo `speed`, genau wie Game.update rechnet (Konto + feste Schritte) */
function byFrames(seed: number, speed: number, dt: number) {
  const sim = new Sim(seed), log: string[] = [];
  let acc = 0, frames = 0;
  while (!sim.over && sim.time < 900) {
    const r = L.frameSteps(acc, dt, speed);
    acc = r.acc; frames++;
    for (let i = 0; i < r.steps && !sim.over; i++) step(sim, log);
  }
  return { sim, log, frames };
}
for (const seed of [42, 7]) {
  const a = byFrames(seed, 1, 1 / 60), b = byFrames(seed, 5, 1 / 60), c = byFrames(seed, 5, 1 / 30);
  ok(!!a.sim.over && a.sim.over === b.sim.over && b.sim.over === c.sim.over, `Seed ${seed}: der Lauf endet (${a.sim.over}) bei 1× und 5× (60 und 30 Bilder/s) gleich`);
  ok(a.log.length > 100 && a.log.join('\n') === b.log.join('\n') && b.log.join('\n') === c.log.join('\n'),
    `Seed ${seed}: 5× = 1× Ereignis für Ereignis (${a.log.length} Ereignisse, ${a.sim.time.toFixed(2)} s Kampfzeit, ${a.sim.kills} besiegt)`);
  ok(Math.abs(b.frames * 5 - a.frames) <= 5, `Seed ${seed}: 5× braucht ein Fünftel der Bilder (${a.frames} → ${b.frames})`);
}
{
  // ein langsames Gerät: 20 Bilder je Sekunde (dt 0,05 wie die Obergrenze in main.ts) bei 5×
  let acc = 0, steps = 0, old = 0, oldAcc = 0;
  for (let f = 0; f < 200; f++) {
    const r = L.frameSteps(acc, 0.05, 5); acc = r.acc; steps += r.steps;
    oldAcc = Math.min(oldAcc + 0.05 * 5, STEP * 8); while (oldAcc >= STEP) { oldAcc -= STEP; old++; }
  }
  ok(Math.abs(steps - 3000) <= 1, `20 Bilder/s bei 5×: 10 s echt = ${(steps * STEP).toFixed(2)} s Kampf (voll 5×; mit der alten Grenze 8 wären es nur ${(old * STEP).toFixed(2)} s)`);
}
{
  // ohne Leiste und mit Leiste im Grundzustand (unverwundbar aus, Spawnrate 1): derselbe Lauf
  const a = new Sim(11), b = new Sim(11), la: string[] = [], lb: string[] = [];
  L.applyLive(b, L.createLive());
  seconds(a, 400, la); seconds(b, 400, lb);
  ok(la.join('\n') === lb.join('\n') && a.over === b.over, `Leiste im Grundzustand ändert nichts am Lauf (${la.length} Ereignisse gleich)`);
}

// ================================================================ 2. Gegner setzen / entfernen
console.log('\n— Gegner setzen und entfernen');
{
  const sim = new Sim(3);
  seconds(sim, 1);
  const b = sim.main;
  let spot: [number, number] | null = null;
  for (let r = 3; r < 8 && !spot; r += 0.5) for (let a = 0; a < 12 && !spot; a++) { const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r; if (sim.walkable(x, z, 0.8)) spot = [x, z]; }
  ok(!!spot, `begehbarer Boden nahe dem Blob gefunden (${spot?.map((v) => v.toFixed(1)).join(', ')})`);
  ok(!sim.walkable(POND.x, POND.z) && !sim.walkable(99, 0) && !sim.walkable(NaN, 0), 'Teich, außerhalb des Felds und NaN sind kein begehbarer Boden');
  ok(!sim.gmPlace('zwick', 1, { x: POND.x, z: POND.z }) && !sim.gmPlace('zwick', 4, { x: spot![0], z: spot![1] }) && !sim.gmPlace('quark' as never, 1), 'im Teich, Level 4 oder unbekannte Art: nichts wird gesetzt');
  const extra = sim.extra, total = sim.total, rem = sim.remaining;
  ok(sim.gmPlace('panzer', 2, { x: spot![0], z: spot![1], mods: ['helm', 'stacheln'], aggro: false }), 'Panzerkäfer Lv 2 mit Helm + Stacheln gesetzt');
  ok(sim.extra === extra + 1 && sim.total === total + 1 && sim.remaining === rem + 1, '„Noch … Gegner“ und die Gesamtzahl zählen ihn mit');
  const log: string[] = [];
  seconds(sim, 0.3, log);
  const sp = log.map((s) => JSON.parse(s)).find((e) => e.e === 'spawn');
  const e = sim.enemies.find((v) => v.id === sp?.id);
  ok(!!e && e.sp === 'panzer' && e.level === 2 && Math.hypot(e.x - spot![0], e.z - spot![1]) < 1.2, `er bricht an der getippten Stelle aus dem Boden ('spawn', ${e ? Math.hypot(e.x - spot![0], e.z - spot![1]).toFixed(2) : '–'} vom Tipp)`);
  ok(!!e && !!e.def.mods?.includes('helm') && !!e.def.mods?.includes('stacheln') && e.wave === sim.wave, 'mit seinen Mutationen, in der laufenden Welle');
  const kills = sim.kills, xp = sim.xp;
  ok(sim.gmRemove(e!.id) && !sim.gmRemove(e!.id), 'einzeln entfernt (ein zweites Mal geht nicht)');
  const l2: string[] = [];
  seconds(sim, 0.1, l2);
  ok(l2.some((s) => s.includes('"e":"vanish"')) && !l2.some((s) => s.includes('"e":"kill"')) && sim.kills === kills && sim.xp === xp, "'vanish' statt 'kill': keine Erfahrung, nichts gezählt");
  ok(!sim.enemies.some((v) => v.id === e!.id), 'und vom Feld verschwunden');
}
{
  // alle entfernen, immer wieder: jede Stufe geht weiter, der Lauf endet mit Sieg
  const sim = new Sim(21), log: string[] = [];
  let removed = 0, rounds = 0;
  for (let t = 0; t < 400 && !sim.over; t += 1) { removed += sim.gmRemoveAll(); rounds++; seconds(sim, 1, log); }
  const stages = log.filter((s) => s.includes('"e":"stage"')).length;
  ok(sim.over === 'win', `„Alle entfernen“ immer wieder: keine Stufe hängt, der Lauf endet (${sim.over}) nach ${sim.time.toFixed(1)} s, ${stages} Stufenwechsel, ${removed} entfernt`);
  ok(finite(sim), 'dabei keine NaN');
}
{
  // Halt: nichts Neues kommt von selbst; „Welle jetzt“ holt die nächste Stufe
  const sim = new Sim(5);
  L.applyLive(sim, { ...L.createLive(), rate: 0 });
  sim.gmRemoveAll();
  const log: string[] = [];
  seconds(sim, 30, log);
  ok(!log.some((s) => s.includes('"e":"stage"') || s.includes('"e":"swarm"')) && sim.stage === 0, 'Halt: 30 s nach „Alle entfernen“ kommt keine Stufe von selbst');
  ok(sim.gmWaveNow() === 'stage' && sim.stage === 1, '„Welle jetzt“ holt Stufe 2 sofort');
  seconds(sim, 3, log);
  ok(sim.enemies.some((e) => e.alive && e.wave === sim.wave), 'was „Welle jetzt“ holt, bricht trotz Halt hervor (Halt hält nur, dass Neues von selbst kommt)');
  ok(sim.gmPlace('zwick', 1) && (seconds(sim, 0.5, log), sim.enemies.some((e) => e.alive && e.sp === 'zwick' && e.group >= 3000)), 'was der GM setzt, kommt auch bei Halt');
  L.applyLive(sim, { ...L.createLive(), rate: 3 });
  let guard = 0;
  while (!sim.over && guard++ < 200) { sim.gmRemoveAll(); seconds(sim, 1); }
  ok(sim.over === 'win', `Spawnrate 3× nach dem Halt: der Lauf läuft weiter und endet (${sim.over})`);
}

// ================================================================ 3. Ereignisse
console.log('\n— Ereignisse');
{
  const sim = new Sim(9), log: string[] = [];
  seconds(sim, 2, log);
  const b = sim.main;
  b.hp = Math.round(b.max * 0.3); b.poison = 2; b.poisonDps = 3; b.bleed = 2; b.bleedN = 2;
  const healed = sim.gmHealFull();
  ok(healed > 0 && b.hp === b.max && b.poison === 0 && b.bleed === 0 && sim.events.some((e) => e.e === 'heal'), `voll geheilt (+${healed}), Gift und Blutung weg, 'heal' fürs Bild`);
  // unverwundbar: viele Gegner um den Blob, 40 s
  L.applyLive(sim, { ...L.createLive(), god: true });
  ok(sim.gmReinforce('nippel', 3, 6, ['blutzwicker']) === 6 && sim.gmReinforce('spucker', 3, 4, ['gift']) === 4, 'Verstärkung: 6 Nippelzwicker (Blutzwicker) + 4 Spuckkäfer (Gift) um den Blob');
  let minHp = b.max, hurts = 0;
  seconds(sim, 40, log, () => { for (const f of sim.blobs) if (f.alive) minHp = Math.min(minHp, f.hp); });
  hurts = log.filter((s) => s.includes('"e":"hurt"')).length;
  ok(hurts > 5 && minHp >= b.max * 0.99 && !sim.over, `unverwundbar: ${hurts} Treffer, Leben nie gesunken, niemand fällt`);
  const lv = sim.level, pend = sim.pending;
  ok(sim.gmLevelUp() && sim.level === lv + 1 && sim.pending === pend + 1, `Level-up jetzt: Level ${lv} → ${sim.level}, die Wahl wartet`);
  while (sim.level <= XP_STEPS.length) sim.gmLevelUp();
  ok(!sim.gmLevelUp(), 'auf dem höchsten Level geht kein weiteres');
  sim.pending = 0;
  const enc = sim.gmEncounter();
  ok(enc && sim.phase === 'between' && !!sim.encounter && sim.events.some((e) => e.e === 'encounter'), `Zufalls-Begegnung jetzt: „${sim.encounter?.name}“`);
  ok(!sim.gmEncounter(), 'eine zweite gleichzeitig geht nicht');
  const st = sim.stage, r = sim.gmSkip();
  ok(r === 'stage' && sim.stage === st + 1 && sim.encounter === null, `Stufe überspringen: weiter zu Stufe ${sim.stage + 1}`);
  // der Boss (Gespräch 1, Schritt 9; tools/boss-check.mts prüft ihn genau): „Bossphase auslösen“ holt ihn sofort
  ok(sim.bossReady === true && sim.startBossPhase() === true && sim.boss?.state === 'auftritt' && sim.events.some((e) => e.e === 'bossIntro'), 'Bossphase auslösen: der Boss kommt sofort (Auftritt), der Knopf ist aktiv');
  ok(finite(sim), 'nach allen Ereignissen keine NaN');
  // zu Ende spielen (unverwundbar aus): der Lauf endet
  L.applyLive(sim, L.createLive());
  let guard = 0;
  while (!sim.over && guard++ < 900) { if (guard % 4 === 0) sim.gmSkip(); seconds(sim, 1, log); }
  ok(!!sim.over && finite(sim), `der Lauf endet (${sim.over}) nach ${sim.time.toFixed(1)} s, ohne NaN`);
  ok(sim.gmPlace('zwick', 1) === false && sim.gmWaveNow() === null && sim.gmHealFull() === 0, 'nach dem Ende tut die Leiste nichts mehr am Lauf');
}

// ================================================================ 4. Debug-Anzeige
console.log('\n— Debug-Anzeige');
{
  const sim = new Sim(4);
  seconds(sim, 3);
  sim.gmReinforce('zwick', 2, 5, ['augen']);
  seconds(sim, 3);
  const pos = new Float32Array(L.DEBUG_MAX_SEG * 6), cols = new Float32Array(L.DEBUG_MAX_SEG * 6);
  const allOn = { flaechen: true, aggro: true, ziele: true, reichweite: true, zahlen: true };
  const n = L.fillDebug(sim, allOn, pos, cols, () => 0);
  const fin = pos.subarray(0, n * 6).every(Number.isFinite) && cols.subarray(0, n * 6).every((c) => c >= 0 && c <= 1);
  ok(n > 50 && n <= L.DEBUG_MAX_SEG && fin, `alle vier an: ${n} Linienstücke, alle Zahlen endlich, Farben 0–1`);
  const none = L.fillDebug(sim, { flaechen: false, aggro: false, ziele: false, reichweite: false, zahlen: true }, pos, cols, () => 0);
  ok(none === 0, 'alle aus: nichts gezeichnet');
  const small = new Float32Array(60), sc = new Float32Array(60);
  ok(L.fillDebug(sim, allOn, small, sc, () => 0) === 10, 'kleiner Puffer: es wird nur gefüllt, was hineinpasst (nichts angelegt)');
  const z = sim.enemies.find((e) => e.alive && e.sp === 'zwick' && !e.def.mods?.length && !e.variant);
  const zm = sim.enemies.find((e) => e.alive && e.def.mods?.includes('augen'));
  ok(!!z && sim.reachOf(z) === z.def.range && sim.sightOf(z)[0] === 5.4 && sim.sightOf(z)[1] === 0, `ein schlichter Zwickkäfer: Reichweite ${z?.def.range}, Wachradius 5,4, allein 0 (Moosmond, Tag)`);
  ok(!!zm && sim.sightOf(zm)[0] > 5.4 && sim.reachOf(zm) > zm.def.range, 'mit Stielaugen sieht er weiter und reicht weiter');
  const z2 = sim.enemies.find((e) => e.alive && !e.dummy)!;
  ok(L.zustand({ ...z2, aggro: false }) === 'schlaeft' && L.zustand({ ...z2, aggro: true, stare: 0, state: 'chase' }) === 'jagt' && L.zustand({ ...z2, aggro: true, stare: 0, state: 'windup' }) === 'greift', 'Linienfarbe nach Zustand: schläft / jagt / greift an');
  ok(L.dpsNow([10, 20, 30, 40, 50, 60], 6.5) === 40 && L.dpsNow([], 3) === 0 && L.dpsNow([5], 0) === 0, 'aktueller DPS: Schnitt der letzten 5 vollen Sekunden');
  ok(/FPS · \d+ Gegner · Stufe \d\/\d · Seed 4 · \d\d:\d\d · \d+ DPS/.test(L.numbersLine(sim, 59.6, 12.4)), `Zahlenzeile: „${L.numbersLine(sim, 59.6, 12.4)}“`);
  const p = L.cleanPick({ sp: 'x', level: 9, n: 99, mods: ['helm', 'hoerner', 'quark', 'gift'] });
  ok(p.sp === 'zwick' && p.level === 3 && p.n === L.COUNT_MAX && p.mods.join() === 'helm,gift', 'Auswahl bereinigt: unbekannte Art → Zwickkäfer, Level ≤ 3, Anzahl ≤ 12, je Platz eine Mutation');
  ok(L.toggleMod(['helm'], 'hoerner').join() === 'hoerner' && L.toggleMod(['helm', 'gift'], 'helm').join() === 'gift', 'eine neue Mutation ersetzt die am selben Platz, ein zweiter Tipp nimmt sie weg');
}

// ================================================================ 5. Die Leiste
console.log('\n— Die Leiste');
{
  const host = dom.body.appendChild(new (dom.body.constructor as new (t: string) => FakeEl)('div'));
  const scene = new THREE.Scene();
  let plays = 0;
  const project = (x: number, _y: number, z: number): [number, number] => [200 + x * 10, 300 + z * 10];
  const game = {
    sim: new Sim(5, { planet: 'moosmond' }) as SimT, phase: 'play', paused: false, speed: 1,
    gmRun: null as { planet: string; seed: number | null } | null,
    gmHook: null as { tap(x: number, y: number): boolean; frame(dt: number): void } | null,
    hud: { blocked: false, close() {} },
    setPaused(on: boolean) { this.paused = on; },
    restart(seed?: number) { this.sim = new Sim(seed ?? 1, { planet: 'moosmond' }); },
    toLobby() { this.gmRun = null; this.phase = 'title'; this.sim = new Sim(99); },
    scene, rig: { camera: new THREE.PerspectiveCamera(), project },
    art: { species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' } },
    audio: { play: () => { plays++; } },
    render() {},
  };
  const down = mountGmLive(game as never, host as unknown as HTMLElement, { ground: (x, y) => [(x - 200) / 10, (y - 300) / 10] });
  const $ = (sel: string) => host.querySelector(sel) as FakeEl | null;
  const click = (sel: string) => { const b = $(sel); if (!b) throw new Error(`kein Knopf ${sel}`); b.click(); };
  const hid = (sel: string) => ($(sel) as unknown as { hidden: boolean } | null)?.hidden;
  const q = (sel: string) => { const e = $(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
  // Regler (src/ui/gmregler.ts) wie in tools/werkstatt-check.mts: die Schiene ist im Stellvertreter 100 px breit, links bei 10
  const feld = (key: string) => (q(`[data-rg-feld="${key}"]`) as unknown as { value: string }).value || q(`[data-rg-feld="${key}"]`).getAttribute('value') || '';
  const pm = (key: string, d: 1 | -1, ms = 0) => {
    q(`[data-rg-pm="${key}"][data-rg-d="${d}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'touch' }));
    clock.tick(ms);
    fire('pointerup', { pointerId: 1 });
  };
  const tippe = (key: string, text: string) => {
    const f = q(`[data-rg-feld="${key}"]`);
    (f as unknown as { value: string }).value = text;
    f.dispatchEvent(new FakeEvent('input'));
    f.dispatchEvent(new FakeEvent('change'));
  };
  let ts = 1000;
  const tipp = (key: string, x: number) => {
    ts += 60;
    q(`[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 2, button: 0, pointerType: 'touch', clientX: x, clientY: 300, timeStamp: ts }));
    fire('pointerup', { pointerId: 2, clientX: x, clientY: 300, timeStamp: ts + 40 });
  };
  const taste = (key: string, k: string) => q(`[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('keydown', { key: k }));
  /** eine Liste öffnen und einen Eintrag wählen */
  const lage = (key: string) => host.querySelector(`[data-al-lage="${key}"]`) as FakeEl | null;
  const waehle = (key: string, v: string) => {
    q(`[data-al-knopf="${key}"]`).click();
    const e = lage(key)?.querySelector(`.al-ein[data-v="${v}"]`);
    if (!e) throw new Error(`Liste ${key}: kein Eintrag ${v}`);
    e.click();
  };
  const knopf = (key: string) => q(`[data-al-knopf="${key}"]`).textContent;
  const msg = () => q('[data-msg]').textContent;

  clock.tick(1200);
  ok(!$('.gml') && game.sim.live === undefined, 'ohne GM-Testlauf (normaler Spieler): keine Leiste, nichts an der Sim');
  ok(!!game.gmHook && game.gmHook.tap(200, 300) === false, 'ein Tipp aufs Feld geht ganz normal ans Spiel');
  game.gmHook!.frame(1 / 60);
  ok(!scene.children.length, 'keine Debug-Figur in der Szene');

  game.gmRun = { planet: 'moosmond', seed: 5 };
  clock.tick(260);
  ok(!!$('.gml') && !!game.sim.live && ($('.gml-sheet') as unknown as { hidden: boolean }).hidden === true, 'GM-Testlauf: die Leiste ist da (zu: nur „LIVE“), die Sim trägt ihren Zustand');
  click('[data-gml="open"]');
  ok(($('.gml-sheet') as unknown as { hidden: boolean }).hidden === false, 'aufgeklappt');

  // ---- der Tempo-Regler
  console.log('\n— Tempo-Regler');
  const istStufe = (v: number) => (L.SPEEDS as readonly number[]).includes(v);
  {
    const bahn = q('[data-rg-bahn="tempo"]');
    ok(!$('[data-gml="speed"]') && !!$('.gml-tempo [data-rg="tempo"].rg-eng') && bahn.getAttribute('aria-valuemin') === '0.25' && bahn.getAttribute('aria-valuemax') === '5' && !!$('[data-rg="tempo"] .rg-werk'),
      'Tempo ist ein Regler (keine Knopfreihe mehr): eine Zeile unter dem Kopf, Grenzen ¼× und 5×, Werk-Marke');
    ok(feld('tempo') === '1' && q('[data-rg="tempo"] .rg-vor').textContent === '×', `Zahlenfeld zeigt „×${feld('tempo')}“`);
  }
  tippe('tempo', '5');
  ok(game.speed === 5 && feld('tempo') === '5' && q('[data-speedtxt]').textContent === '5×', '5 eingetippt: 5× gestellt, Kopf zeigt 5×');
  click('[data-gml="pause"]');
  ok(game.paused && q('[data-speedtxt]').textContent === 'Pause', 'Pause');
  tippe('tempo', '0,25');
  ok(!game.paused && game.speed === 0.25 && feld('tempo') === '0,25', 'Zeitlupe „0,25“ (Komma) eingetippt (und die Pause endet)');
  {
    const seen: number[] = [];
    pm('tempo', 1);
    seen.push(game.speed);
    ok(game.speed === 0.5, `Plus: eine Stufe weiter (¼× → ${L.speedText(game.speed)})`);
    q('[data-rg-pm="tempo"][data-rg-d="1"]').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, pointerType: 'touch' }));
    for (let i = 0; i < 20; i++) { clock.tick(90); seen.push(game.speed); }
    fire('pointerup', { pointerId: 1 });
    ok(game.speed === 5 && seen.every(istStufe) && new Set(seen).size === L.SPEEDS.length - 1, `Plus halten: läuft Stufe um Stufe bis 5× und bleibt dort (${[...new Set(seen)].map(L.speedText).join(' → ')})`);
    ok(off(q('[data-rg-pm="tempo"][data-rg-d="1"]')) && !off(q('[data-rg-pm="tempo"][data-rg-d="-1"]')), 'an der Grenze 5× ist Plus gesperrt');
    pm('tempo', -1);
    ok(game.speed === 4, 'Minus: 5× → 4×');
  }
  tippe('tempo', '1,4');
  ok(game.speed === 1 && feld('tempo') === '1', '„1,4“ → die nächste feste Stufe 1×');
  tippe('tempo', '2.6');
  ok(game.speed === 3 && feld('tempo') === '3', '„2.6“ (Punkt) → 3×');
  tippe('tempo', '9');
  ok(game.speed === 5 && /Höchstens ×5/.test(msg()), `„9“ → Grenze 5×, Hinweis „${msg()}“`);
  tippe('tempo', '0,1');
  ok(game.speed === 0.25 && /Mindestens ×0,25/.test(msg()), `„0,1“ → Grenze ¼×, Hinweis „${msg()}“`);
  tippe('tempo', 'schnell');
  ok(game.speed === 0.25 && feld('tempo') === '0,25', 'keine Zahl: das Tempo bleibt');
  tipp('tempo', 80); ts += 2000;
  ok(game.speed === 3, `ein Tipp bei 70 % der Schiene springt auf die feste Stufe 3× (${L.speedText(game.speed)}; unten ist die Schiene feiner)`);
  tipp('tempo', 60); tipp('tempo', 60); ts += 2000;
  ok(game.speed === 1 && /Werk/.test(msg()), 'Doppeltipp auf die Schiene: zurück auf Werk 1×');
  {
    const bahn = q('[data-rg-bahn="tempo"]'), seen: number[] = [], paused: boolean[] = [];
    bahn.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 3, button: 0, pointerType: 'mouse', clientX: 10, clientY: 20 }));
    for (let x = 10; x <= 110; x += 3) { fire('pointermove', { pointerId: 3, clientX: x, clientY: 20 }); seen.push(game.speed); paused.push(game.paused); }
    const mitten = winCount() > 0;
    fire('pointerup', { pointerId: 3, clientX: 110, clientY: 20 });
    ok(game.speed === 5 && seen.every(istStufe) && new Set(seen).size === L.SPEEDS.length, `Ziehen von links nach rechts: nur feste Stufen (${[...new Set(seen)].map(L.speedText).join(' ')}), am Ende 5×`);
    ok(mitten && winCount() === 0 && paused.every((p) => !p), 'während des Ziehens läuft das Spiel weiter (keine Pause); nach dem Loslassen kein Fenster-Zuhörer übrig');
  }
  taste('tempo', 'ArrowLeft');
  ok(game.speed === 4, 'Pfeil links auf der Schiene: eine Stufe zurück');
  taste('tempo', 'PageDown'); taste('tempo', 'PageDown');
  ok(game.speed === 2, 'Bild ab (zweimal): je eine Stufe');
  taste('tempo', 'Home');
  ok(game.speed === 0.25, 'Pos1: ¼×');
  for (let i = 0; i < 2; i++) taste('tempo', 'PageUp');
  ok(game.speed === 1 && L.cleanSpeed(game.speed) === game.speed, 'Bild auf (zweimal): 1× – jede Stufe ist eine der festen (gerechnet in 1/60-Schritten, siehe oben)');
  {
    const offen = !hid('.gml-sheet');
    (q('[data-rg-feld="tempo"]') as unknown as { value: string }).value = '3';
    q('[data-rg-feld="tempo"]').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
    ok(offen && !hid('.gml-sheet') && game.speed === 1 && feld('tempo') === '1', 'Esc im Zahlenfeld verwirft nur die Eingabe – die Leiste bleibt offen');
  }
  {
    ok(stufe(L.SPEEDS, 1, 1.001) === 2 && stufe(L.SPEEDS, 1, 1.2) === 1 && stufe(L.SPEEDS, 1, 1.6) === 2 && stufe(L.SPEEDS, 5, 5.001) === 5 && stufe(L.RATES, 0, 0.001) === 0.5 && stufe(L.SPEEDS, 1, 1.47, true) === 2,
      'Stufen-Regel: ein Schritt geht eine Stufe weiter, Ziehen/Tippen nimmt die nächste, an der Grenze bleibt es');
  }

  // ---- Auswahllisten
  console.log('\n— Auswahllisten');
  {
    ok(!$('[data-gml="sp"]') && !$('[data-gml="lv"]') && !$('[data-gml="mod"]') && !!$('[data-al="sp"]') && !!$('[data-al="lv"]'), 'Gegnerart und Level sind Auswahllisten (keine Knopfreihen mehr)');
    ok(knopf('sp').includes('Kebo') && knopf('lv').includes('Level 1'), `Knöpfe zeigen die Wahl: „${knopf('sp').trim().slice(0, 40)}…“`);
    q('[data-al-knopf="sp"]').click();
    const l = lage('sp');
    const eins = l?.querySelectorAll('.al-ein') ?? [];
    ok(!!l && l.classList.contains('blatt') && l.parent === $('.gml') && eins.length === L.SPECIES_IDS.length && eins.every((e) => !!e.querySelector('.al-bild img') && !!e.querySelector('small')),
      `Liste offen: am Handy ein Blatt von unten, an der Leiste, ${eins.length} Arten mit Bild und Wirkung`);
    ok(!!l && q('[data-al-lage="sp"] .al-ein[data-v="panzer"]').textContent.includes('68 Leben'), 'Wirkungstext: Leben, Schaden, Kampfart');
    q('[data-al-lage="sp"] .al-schleier').click();
    ok(!lage('sp') && state().sp === 'zwick' && !hid('.gml-sheet'), 'Tipp daneben (Schleier): die Liste geht zu, nichts gewählt, die Leiste bleibt');
    q('[data-al-knopf="lv"]').click();
    q('[data-al-lage="lv"] .al-ein[data-v="3"]').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
    ok(!lage('lv') && !hid('.gml-sheet') && state().level === 1, 'Esc schließt nur die Liste');
    q('[data-al-knopf="sp"]').click();
    click('[data-gml="place"]');
    ok(!lage('sp'), 'der Tipp-Modus schließt eine offene Liste (das Feld wird frei)');
    click('[data-gml="done"]');
  }
  function state() { return { sp: knopf('sp').includes('Peckmo') ? 'panzer' : knopf('sp').includes('Kebo') ? 'zwick' : '?', level: Number(/Level (\d)/.exec(knopf('lv'))?.[1] ?? 0) }; }

  // Gegner setzen per Tipp
  waehle('sp', 'panzer'); waehle('lv', '2');
  ok(state().sp === 'panzer' && state().level === 2, 'Liste: Peckmo, Level 2 gewählt');
  ok(feld('n') === '1' && q('[data-rg-bahn="n"]').getAttribute('aria-valuemax') === String(L.COUNT_MAX), `Anzahl ist ein Regler 1–${L.COUNT_MAX}`);
  pm('n', 1);
  ok(feld('n') === '2', 'Anzahl + → 2');
  tippe('n', '40');
  ok(feld('n') === String(L.COUNT_MAX) && /Höchstens 12/.test(msg()), `Anzahl „40“ → Grenze ${L.COUNT_MAX}`);
  tipp('n', 60); tipp('n', 60); ts += 2000;
  ok(feld('n') === '1', 'Anzahl Doppeltipp → Werk 1');
  pm('n', 1);
  ok(MODS_SLOTS.every((s) => !!$(`[data-al="mod:${s}"]`)), `Mutationen: je Platz eine Auswahlliste (${MODS_SLOTS.length})`);
  waehle('mod:kopf', 'helm');
  ok(knopf('mod:kopf').includes('Helm') && q('[data-modsum]').textContent === '1 gewählt', 'Mutation Kopf: Helm');
  waehle('mod:kopf', 'hoerner');
  ok(knopf('mod:kopf').includes('Hörner') && q('[data-modsum]').textContent === '1 gewählt', 'eine andere am selben Platz ersetzt sie');
  waehle('mod:kopf', '');
  ok(knopf('mod:kopf').includes('Keine') && q('[data-modsum]').textContent === 'keine', '„Keine“ nimmt sie weg');
  waehle('mod:kopf', 'helm');
  click('[data-gml="place"]');
  ok(($('[data-modebar]') as unknown as { hidden: boolean }).hidden === false && ($('[data-body]') as unknown as { hidden: boolean }).hidden === true, 'Tipp-Modus: das Blatt klappt auf seine Kopfzeile, das Feld ist frei');
  const sim = game.sim, b = sim.main;
  const spots: [number, number][] = [];
  for (let r = 3; r < 9 && spots.length < 2; r += 0.7) for (let a = 0; a < 16 && spots.length < 2; a++) {
    const x = b.x + Math.cos(a * 0.4) * r, z = b.z + Math.sin(a * 0.4) * r;
    if (sim.walkable(x, z, 0.9) && spots.every(([u, v]) => Math.hypot(u - x, v - z) > 2.5)) spots.push([x, z]);
  }
  const ex = sim.extra;
  ok(game.gmHook!.tap(...project(POND.x, 0, POND.z)) === true && sim.extra === ex, 'Tipp in den Teich: genommen, aber nichts gesetzt (kein begehbarer Boden)');
  for (const [x, z] of spots) game.gmHook!.tap(...project(x, 0, z));
  ok(sim.extra === ex + 2 && ($('[data-modebar]') as unknown as { hidden: boolean }).hidden === true, 'zwei Tipps = zwei Panzerkäfer, danach endet der Tipp-Modus von selbst');
  seconds(sim, 0.5);
  const placed = sim.enemies.filter((e) => e.alive && e.sp === 'panzer' && e.level === 2 && e.def.mods?.includes('helm'));
  ok(placed.length === 2 && placed.every((e) => spots.some(([x, z]) => Math.hypot(e.x - x, e.z - z) < 1.2)), 'beide an ihren Stellen, Lv 2, mit Helm');

  // entfernen per Tipp
  click('[data-gml="remove"]');
  ok(game.gmHook!.tap(...project(placed[0].x, 0, placed[0].z)) && !placed[0].alive, 'Entfernen-Modus: Tipp auf den Gegner nimmt ihn vom Feld');
  ok(game.gmHook!.tap(5, 5) === true && sim.enemies.filter((e) => e.alive && e.sp === 'panzer').length === 1, 'Tipp ins Leere: nichts passiert');
  click('[data-gml="done"]');
  ok(game.gmHook!.tap(200, 300) === false, 'nach „Fertig“ gehen Tipps wieder ans Spiel');
  click('[data-gml="reinforce"]');
  seconds(sim, 3);
  ok(sim.enemies.filter((e) => e.alive && e.sp === 'panzer' && e.aggro).length >= 3, 'Verstärkung: die Gruppe bricht um den Blob hervor, wach');
  ok(!$('[data-gml="rate"]') && q('[data-rg-bahn="rate"]').getAttribute('aria-valuemin') === '0' && q('[data-rg-bahn="rate"]').getAttribute('aria-valuemax') === '3' && feld('rate') === '1', 'Spawnrate ist ein Regler 0 (Halt) – 3×, steht auf 1');
  pm('rate', 1);
  ok(sim.live?.rate === 1.5 && feld('rate') === '1,5', 'Spawnrate +: eine Stufe weiter (1½×) – liegt an der Sim');
  tippe('rate', '2,4');
  ok(sim.live?.rate === 2 && /Spawnrate 2×/.test(msg()), `„2,4“ → die nächste Stufe 2× („${msg()}“)`);
  tipp('rate', 60); tipp('rate', 60); ts += 2000;
  ok(sim.live?.rate === 1, 'Doppeltipp: zurück auf Werk 1×');
  tippe('rate', '0');
  ok(sim.live?.rate === 0 && q('[data-rg="rate"] [data-rg-wort]').textContent === 'Halt' && /Halt/.test(msg()), 'Spawnrate „Halt“ liegt an der Sim (das Wort „Halt“ steht am Regler)');
  ok((L.RATES as readonly number[]).every((r) => L.cleanRate(r) === r), 'nur die festen Stufen');
  click('[data-gml="removeAll"]');
  seconds(sim, 0.1);
  ok(!sim.enemies.some(e => e.alive && !e.dummy && !e.poi) && sim.enemies.some(e => e.alive && e.poi), '„Alle entfernen“ lässt nur den Ortswächter stehen');
  const st = sim.stage;
  click('[data-gml="wave"]');
  ok(sim.stage === st + 1, '„Welle jetzt“: die nächste Stufe kommt');
  tippe('rate', '1');
  ok(sim.live?.rate === 1, 'Spawnrate wieder 1×');

  // Ereignisse
  click('[data-gml="tab"][data-tab="ereignisse"]');
  ok(($('[data-pane="ereignisse"]') as unknown as { hidden: boolean }).hidden === false && ($('[data-pane="gegner"]') as unknown as { hidden: boolean }).hidden === true, 'Reiter wechseln');
  game.hud.blocked = true; clock.tick(260);
  const under = ($('.gml') as unknown as { hidden: boolean }).hidden;
  game.hud.blocked = false; clock.tick(260);
  ok(under && ($('.gml') as unknown as { hidden: boolean }).hidden === false, 'ein Blatt des Spiels offen (Level-up, Pause): die Leiste tritt zurück, danach ist sie wieder da');
  click('[data-gml="god"]');
  ok(sim.live?.god === true && $('[data-gml="god"]')!.getAttribute('aria-checked') === 'true', 'unverwundbar an');
  ok(['heal', 'levelup', 'encounter', 'skip', 'boss'].every((k) => !$(`[data-gml="${k}"]`)) && !!$('[data-al="ev"]') && knopf('ev').includes('voll heilen'), 'Ereignisse: eine Auswahlliste (voreingestellt: voll heilen) + „Jetzt auslösen“');
  q('[data-al-knopf="ev"]').click();
  ok((lage('ev')?.querySelectorAll('.al-ein') ?? []).length === 5 && (lage('ev')?.querySelectorAll('.al-ein') ?? []).every((e) => !!e.querySelector('small') && !!e.querySelector('.al-bild')), 'Liste: fünf Ereignisse mit Farbe und Wirkung');
  q('[data-al-lage="ev"] .al-x').click();
  ok(!lage('ev'), '× schließt die Liste');
  const lv = sim.level;
  waehle('ev', 'levelup');
  ok(sim.level === lv && knopf('ev').includes('Level-up'), 'Wählen allein löst nichts aus');
  click('[data-gml="fire"]');
  ok(sim.level === lv + 1, 'Level-up jetzt');
  sim.pending = 0;
  sim.main.hp = 10;
  waehle('ev', 'heal');
  click('[data-gml="fire"]');
  ok(sim.main.hp === sim.main.max, 'voll geheilt');
  sim.main.hp = 20;
  click('[data-gml="fire"]');
  ok(sim.main.hp === sim.main.max, 'ein zweiter Tipp auf „Jetzt auslösen“ löst es noch einmal aus');
  waehle('ev', 'boss');
  ok(!off(q('[data-gml="fire"]')) && hid('[data-firenote]') === true && q('[data-gml="fire"]').classList.contains('boss'), 'Bossphase gewählt und aktiv: der Boss kann kommen');
  {
    const over = sim.over;
    (sim as { over: unknown }).over = 'lose'; clock.tick(260);
    const zu = off(q('[data-gml="fire"]')) && hid('[data-firenote]') === false && q('[data-firenote]').textContent.length > 0 && knopf('ev').includes('gerade nicht');
    (sim as { over: unknown }).over = over; clock.tick(260);
    ok(zu && !off(q('[data-gml="fire"]')), 'geht es gerade nicht, ist „Jetzt auslösen“ grau mit Grund, und die Liste sagt es; danach wieder frei');
  }
  waehle('ev', 'heal');

  // Debug
  click('[data-gml="tab"][data-tab="debug"]');
  click('[data-gml="dbg"][data-id="flaechen"]');
  game.gmHook!.frame(1 / 60);
  const lines = scene.children.find((c) => (c as { isLineSegments?: boolean }).isLineSegments) as InstanceType<typeof THREE.LineSegments> | undefined;
  ok(!!lines && lines.visible && lines.geometry.drawRange.count > 0, `Trefferflächen: eine Linien-Figur in der Szene (${lines?.geometry.drawRange.count ?? 0} Punkte)`);
  const buf = lines?.geometry.getAttribute('position').array;
  for (const id of ['aggro', 'ziele', 'reichweite']) click(`[data-gml="dbg"][data-id="${id}"]`);
  for (let i = 0; i < 30; i++) { step(sim); game.gmHook!.frame(1 / 60); }
  ok(scene.children.length === 1 && lines!.geometry.getAttribute('position').array === buf && lines!.geometry.drawRange.count > 0, 'alle vier an, 30 Bilder: dieselbe Figur, derselbe Puffer (nur neu belegt)');
  for (let i = 0; i < 20; i++) game.gmHook!.frame(1 / 60);
  ok(/FPS .* Seed 5 /.test($('[data-nums]')!.textContent), `Zahlenzeile: „${$('[data-nums]')!.textContent}“`);
  for (const id of ['flaechen', 'aggro', 'ziele', 'reichweite']) click(`[data-gml="dbg"][data-id="${id}"]`);
  game.gmHook!.frame(1 / 60);
  ok(!lines!.visible, 'alle aus: unsichtbar');
  click(`[data-gml="dbg"][data-id="flaechen"]`);

  // Neustart: gleicher Seed, Zustand bleibt
  click('[data-gml="tab"][data-tab="lauf"]');
  const old = game.sim;
  click('[data-gml="restart"]');
  ok(game.sim !== old && game.sim.seed === 5 && game.sim.live?.god === true, 'Neustart: neuer Lauf mit Seed 5, unverwundbar bleibt an');
  ok(finite(game.sim) && finite(old), 'keine NaN');

  // zurück zur Lobby: alles weg
  click('[data-gml="tab"][data-tab="gegner"]');
  tippe('tempo', '5');
  q('[data-al-knopf="sp"]').click();
  const offenVorLobby = !!lage('sp');
  const last = game.sim;
  click('[data-gml="tab"][data-tab="lauf"]');
  click('[data-gml="lobby"]');
  clock.tick(300);
  ok(!$('.gml') && game.gmRun === null && last.live === undefined && game.sim.live === undefined, 'Lobby: der Testlauf ist vorbei, keine Leiste, nichts an den Sims');
  ok(game.speed === 1 && !scene.children.length, 'Tempo wieder 1×, keine Debug-Figur mehr in der Szene');
  ok(offenVorLobby && !host.querySelector('.al-lage') && winCount() === 0, 'eine offene Liste ist mit der Leiste weg, kein Fenster-Zuhörer übrig');
  game.phase = 'play';
  clock.tick(1000);
  ok(!$('.gml'), 'ein normaler Lauf danach: keine Leiste');
  ok(plays > 10, `Klänge nur über das vorhandene Audio (${plays}× „tap“/„hit“)`);
  down();
  ok(clock.pending === 0 && game.gmHook === null, 'abgenommen: kein Zeitgeber, kein Haken mehr');
}

// ================================================================ 6. Haken im Code
console.log('\n— Haken');
{
  const g = read('src/game/game.ts'), m = read('src/main.ts'), s = read('src/game/sim.ts'), pkg = read('package.json'), css = read('src/ui/gmlive.css');
  ok(/this\.gmRun = test \?/.test(g) && /toLobby\(planet\?: string\) \{\n\s+this\.gmRun = null;/.test(g), 'game.ts: GM-Testlauf nur aus takeTestRun, die Lobby beendet ihn');
  ok(/if \(this\.gmHook\?\.tap\(x, y\)\) return;/.test(g) && /this\.gmHook\?\.frame\(dt\);/.test(g) && /STEP \* stepCap\(this\.speed\)/.test(g) && /case 'vanish':/.test(g), "game.ts: Tipp-Haken, Bild-Haken, Teilschritt-Grenze, 'vanish'");
  ok(/mountGmLive\(game, host, \{ canvas \}\)/.test(m), 'main.ts hängt die Leiste ein');
  ok(/startBossPhase\(\): boolean/.test(s) && /get bossReady\(\): boolean/.test(s), 'sim.ts: Andockstelle startBossPhase() / bossReady');
  { // every way that takes the blob's life is guarded (four before the boss, the boss added one more). Since Gespräch 10 all five ways go
    // through ONE guarded place (`loseLife`, after the hero's reduction and shield) – either form counts: every `b.hp -=` guarded, and at
    // least five ways that take life
    const guarded = (s.match(/if \(!this\.gm\?\.god\) b\.hp -= this\.live\?\.god \? 0 : |if \(!this\.gm\?\.god && !this\.live\?\.god\) b\.hp -= /g) ?? []).length;
    const all = (s.match(/\bb\.hp -=/g) ?? []).length, ways = guarded + (s.match(/this\.loseLife\(b, /g) ?? []).length - (/private loseLife\(/.test(s) ? 1 : 0);
    ok(ways >= 5 && guarded === all, `sim.ts: unverwundbar der Live-Leiste an allen Wegen, die Leben nehmen (${guarded} von ${all} geschützt, ${ways} Wege; die Test-Leiste unverändert)`);
  }
  ok(/gmlive-check\.mts/.test(pkg), 'package.json: check ruft dieses Skript');
  ok((css.match(/\{/g) ?? []).length === (css.match(/\}/g) ?? []).length, 'gmlive.css: Klammern stimmen');
  const loops = [...css.matchAll(/@keyframes [\w-]+ \{([^@]*?)\}\s*\}/g)].map((x) => x[1]);
  ok(loops.length > 0 && loops.every((k) => !/(box-shadow|width|height|left|top|filter)\s*:/.test(k)), 'gmlive.css: Schleifen nur über transform/opacity');
  ok(!loaded.some((u) => u.includes('spiel-kit')), `der fremde Import spiel-kit/storage.ts wurde nie geladen (${loaded.length} Module)`);
}

console.log(`\n${bad ? '✗' : '✓'} gmlive-check: ${good} gut, ${bad} schlecht`);
process.exit(bad ? 1 : 0);
