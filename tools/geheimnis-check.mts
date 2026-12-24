/** Gespräch 8, Schritt 3: Geheimnisse im Spiel finden – ohne Browser geprüft.
 * - Eine Karte mit je einem Geheimnis jeder Belohnung (keine, Erfahrung, Heilung, Artefakt, Kristalle) und einem unsichtbaren:
 *   Drüberlaufen (Blob oder Abspaltung auf ≤ 1,2 m) findet jedes genau einmal (ein Ereignis 'secret', `found`), danach nie wieder;
 *   EP (auch mit Level-up), LP (nie über Max, voll = 0), Artefakt (kommt wie aus einem Meteor als 'artefact'), Kristalle (`secretCrystals`).
 * - Unsichtbar: nur durch Drüberlaufen – `findSecret(…, tapped)` lehnt ab, `tippZiel` übersieht es.
 * - Tipp-Auswahl (`tippZiel`, die reine Funktion aus Bildschirmpunkt + Kamera): Geheimnis vor Gegner, Trefferfläche ≥ 28 px, gefundene und
 *   unsichtbare nicht, sonst der Gegner wie bisher (62 px), daneben nichts.
 * - Gleicher Seed + gleiche Karte = gleicher Lauf (die Geheimnisse ziehen keine Würfel); eine Belohnung „keine“ ändert am Lauf nichts.
 * - Werkskarte: keine Geheimnisse, `findSecret` wird in den fünf Läufen von tools/sim-check.mts nie gerufen, Fingerabdrücke gleich mit
 *   und ohne `karte: null`.
 * - Die Welt (src/world/world.ts, ohne WebGL): `showSecret` nimmt Form und Lichter weg, `showAllSecrets` bringt sie zurück.
 * Aufruf: node tools/geheimnis-check.mts */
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

const THREE = await import('three');
const L = await import('../src/game/layout.ts');
const { Sim } = await import('../src/game/sim.ts');
const { XP_STEPS } = await import('../src/game/data.ts');
const { helpBlob } = await import('../src/game/blobprofile.ts');
const { leereKarte, setzeObjekt, neuesObjekt } = await import('../src/game/karte.ts');
const { spieleKarte } = await import('../src/game/kartenspiel.ts');
const { SECRET_REACH, TIPP_PX, belohnungText, geheimnisZeile, tippZiel } = await import('../src/game/geheimnis.ts');
const { World } = await import('../src/world/world.ts');
const { Pond } = await import('../src/world/pond.ts');
const { Caterpillar } = await import('../src/world/caterpillar.ts');
type Karte = import('../src/game/karte.ts').Karte;
type KartenObjekt = import('../src/game/karte.ts').KartenObjekt;
type SimT = InstanceType<typeof Sim>;
type Ev = import('../src/game/sim.ts').Ev;
type SecretEv = Extract<Ev, { e: 'secret' }>;

let failed = 0, passed = 0;
const ok = (cond: unknown, msg: string) => { if (cond) passed++; else { failed++; console.log(`✗ ${msg}`); } };
const DT = 1 / 60;

// ---------------------------------------------------------------- the map: one secret of each reward, far from the landing
const put = (k: Karte, o: Partial<KartenObjekt> & { typ: KartenObjekt['typ']; cx: number; cz: number }) => {
  ok(setzeObjekt(k, { ...neuesObjekt(o.typ, o.cx, o.cz, k), ...o } as KartenObjekt), `Objekt ${o.typ} gesetzt (${o.cx},${o.cz})`);
};
function karte(): Karte {
  const k = leereKarte(20, 24); // landing at (10, 20)
  put(k, { typ: 'geheimnis', id: 'nichts', cx: 2, cz: 2, aussehen: 'stein', sichtbarkeit: 'sichtbar', text: 'Nur ein alter Stein.', belohnung: 'keine', menge: 0 });
  put(k, { typ: 'geheimnis', id: 'ep', cx: 6, cz: 2, aussehen: 'kristall', sichtbarkeit: 'sichtbar', text: 'Ein Wissenskristall!', belohnung: 'erfahrung', menge: 30 });
  put(k, { typ: 'geheimnis', id: 'lp', cx: 10, cz: 2, aussehen: 'pilz', sichtbarkeit: 'halb', text: 'Ein Heilpilz.', belohnung: 'heilung', menge: 40 });
  put(k, { typ: 'geheimnis', id: 'art', cx: 14, cz: 2, aussehen: 'truhe', sichtbarkeit: 'sichtbar', text: 'Eine Truhe!', belohnung: 'artefakt', menge: 0, artefakt: 'glut' });
  put(k, { typ: 'geheimnis', id: 'kri', cx: 18, cz: 2, aussehen: 'leuchtpunkt', sichtbarkeit: 'sichtbar', text: 'Funkelnde Splitter.', belohnung: 'kristalle', menge: 5 });
  put(k, { typ: 'geheimnis', id: 'weg', cx: 2, cz: 10, aussehen: 'leuchtpunkt', sichtbarkeit: 'unsichtbar', text: 'Psst.', belohnung: 'erfahrung', menge: 999 });
  put(k, { typ: 'geheimnis', id: 'lp2', cx: 18, cz: 10, aussehen: 'pilz', sichtbarkeit: 'sichtbar', text: 'Noch ein Pilz.', belohnung: 'heilung', menge: 40 });
  return k;
}

/** step the sim; returns the 'secret' events (and keeps the others in `all`) */
function steps(sim: SimT, n: number, all: Ev[] = []): SecretEv[] {
  const out: SecretEv[] = [];
  for (let i = 0; i < n && !sim.over; i++) {
    sim.step(DT);
    for (const ev of sim.events.splice(0)) { all.push(ev); if (ev.e === 'secret') out.push(ev); }
    // the level-up is chosen without its encore (an encore holds the run: nothing is found while it plays)
    while (sim.pending > 0) sim.choose(sim.offers()[0]);
  }
  return out;
}
/** all experience so far (what the level-ups used plus what is left) */
const totalXp = (sim: SimT) => XP_STEPS.slice(0, sim.level - 1).reduce((a, b) => a + b, 0) + sim.xp;
const sec = (sim: SimT, id: string) => sim.secrets.find((s) => s.id === id)!;
/** put a blob on the secret (the next step finds it) */
const onto = (sim: SimT, id: string, b = sim.main) => { const s = sec(sim, id); b.x = s.x + 0.3; b.z = s.z; };
const fresh = () => {
  // Gespräch 10: Teilen ist im Werk aus – helpBlob() schaltet es an (Abschnitt 2 lässt eine Abspaltung ein Geheimnis finden)
  const sim = new Sim(5, { karte: karte(), blob: helpBlob() });
  // nobody fights in these short checks: no enemies, and the run is held (GM live bar: no stage comes by itself, no life is lost)
  sim.enemies = [];
  sim.live = { god: true, rate: 0 };
  return sim;
};

// ================================================================ 1. walking over finds each one exactly once
{
  const sim = fresh();
  ok(sim.secrets.length === 7 && sim.secrets.every((s) => !s.found), `7 Geheimnisse im Lauf (${sim.secrets.map((s) => s.id).join(', ')})`);
  ok(!steps(sim, 30).length, 'am Landeplatz wird nichts gefunden');

  // keine: only the text
  const xp0 = totalXp(sim), lv0 = sim.level;
  onto(sim, 'nichts');
  let ev = steps(sim, 2);
  ok(ev.length === 1 && ev[0].id === 'nichts' && ev[0].belohnung === 'keine' && ev[0].menge === 0 && ev[0].text === 'Nur ein alter Stein.' && !ev[0].tapped && ev[0].who === sim.main.id, `keine: ein Ereignis mit Text (${JSON.stringify(ev)})`);
  ok(sec(sim, 'nichts').found && totalXp(sim) === xp0 && sim.level === lv0, 'keine: gefunden, sonst nichts');
  ok(!steps(sim, 60).length, 'keine: Stehenbleiben findet es nicht noch einmal');
  ok(!sim.findSecret('nichts') && !sim.findSecret('nichts', sim.main.id, true), 'keine: findSecret danach false');

  // erfahrung: +30 EP
  onto(sim, 'ep');
  ev = steps(sim, 1);
  ok(ev.length === 1 && ev[0].id === 'ep' && ev[0].menge === 30, `erfahrung: Ereignis mit 30 (${JSON.stringify(ev.map((e) => [e.id, e.menge]))})`);
  ok(totalXp(sim) === xp0 + 30, `erfahrung: +30 EP (${xp0} → ${totalXp(sim)}, Level ${lv0} → ${sim.level})`);
  ok(belohnungText(ev[0]) === '+30 EP', `Text „${belohnungText(ev[0])}“`);

  // heilung: +40 LP, never above max
  const m = sim.main;
  m.hp = m.max - 100;
  onto(sim, 'lp');
  ev = steps(sim, 1);
  ok(ev.length === 1 && ev[0].menge === 40 && Math.abs(m.hp - (m.max - 100 + 40)) < 0.2, `heilung: +40 LP (${m.max - 100} → ${m.hp.toFixed(1)}, Ereignis ${ev[0]?.menge})`);
  ok(belohnungText(ev[0]) === '+40 LP', `Text „${belohnungText(ev[0])}“`);
  m.hp = m.max - 10;
  onto(sim, 'lp2');
  ev = steps(sim, 1);
  ok(ev.length === 1 && ev[0].menge <= 10 && m.hp <= m.max + 1e-9, `heilung: nicht über Max (${m.hp.toFixed(1)} / ${m.max}, Ereignis ${ev[0]?.menge})`);

  // artefakt: like from a meteor – 'artefact' a moment later
  ok(!sim.artefacts.has('glut'), 'artefakt: Glutkern vorher nicht da');
  onto(sim, 'art');
  const all: Ev[] = [];
  ev = steps(sim, 90, all);
  ok(ev.length === 1 && ev[0].artefakt === 'glut' && ev[0].belohnung === 'artefakt', `artefakt: Ereignis mit glut (${JSON.stringify(ev.map((e) => [e.id, e.artefakt]))})`);
  ok(sim.artefacts.has('glut') && all.filter((e) => e.e === 'artefact' && e.artefact === 'glut').length === 1, 'artefakt: Glutkern kommt als „artefact“ (einmal)');
  ok(belohnungText(ev[0]) === 'Artefakt: Glutkern', `Text „${belohnungText(ev[0])}“`);

  // kristalle: counted in the run
  onto(sim, 'kri');
  ev = steps(sim, 1);
  ok(ev.length === 1 && ev[0].menge === 5 && sim.secretCrystals === 5, `kristalle: +5 (${sim.secretCrystals})`);
  ok(belohnungText(ev[0]) === '+5 Kristalle' && belohnungText({ belohnung: 'kristalle', menge: 1 }) === '+1 Kristall', `Text „${belohnungText(ev[0])}“`);

  // the invisible one: never by tapping, by walking yes (999 EP → level-ups)
  ok(!sim.findSecret('weg', sim.main.id, true) && !sec(sim, 'weg').found, 'unsichtbar: Antippen findet es nicht');
  const lvBefore = sim.level;
  onto(sim, 'weg');
  sim.step(DT);
  const ups = sim.events.filter((e) => e.e === 'levelup').length;
  ev = sim.events.splice(0).filter((e): e is SecretEv => e.e === 'secret');
  ok(ev.length === 1 && ev[0].id === 'weg' && sec(sim, 'weg').found, 'unsichtbar: Drüberlaufen findet es');
  ok(sim.level > lvBefore && ups === sim.level - lvBefore && sim.pending > 0, `erfahrung löst Level-up aus wie normale EP (Level ${lvBefore} → ${sim.level}, ${ups} Ereignisse, offen ${sim.pending})`);
  ok(geheimnisZeile(sim.secrets) === 'Geheimnisse: 7/7 gefunden' && geheimnisZeile([]) === '' && geheimnisZeile([{ found: true }, { found: false }, { found: true }]) === 'Geheimnisse: 2/3 gefunden', `Endauswertung „${geheimnisZeile(sim.secrets)}“`);
  ok(sim.secrets.every((s) => s.found), 'alle gefunden');
}

// ================================================================ 2. reach, split blobs, tapping in the sim
{
  const sim = fresh();
  const s = sec(sim, 'ep'), m = sim.main;
  m.x = s.x + SECRET_REACH + 0.25; m.z = s.z;
  sim.step(DT); sim.events.length = 0;
  ok(!s.found, `außerhalb von ${SECRET_REACH} m nicht gefunden (Abstand ${Math.hypot(m.x - s.x, m.z - s.z).toFixed(2)})`);
  // a split blob finds it too and gets the life
  ok(sim.split(), 'Teilen geht');
  const kid = sim.blobs.find((b) => !b.main && b.alive)!;
  kid.hp = kid.max - 60;
  onto(sim, 'lp', kid);
  sim.step(DT);
  const ev = sim.events.splice(0).filter((e): e is SecretEv => e.e === 'secret');
  ok(ev.length === 1 && ev[0].id === 'lp' && ev[0].who === kid.id && ev[0].menge === 40, `eine Abspaltung findet es (${JSON.stringify(ev.map((e) => [e.id, e.who, e.menge]))}, Abspaltung ${kid.id})`);
  // tapping (the sim's part): found at once, marked as tapped, only once
  ok(sim.findSecret('kri', sim.main.id, true) && sec(sim, 'kri').found, 'Antippen findet ein sichtbares sofort');
  ok(sim.events.filter((e) => e.e === 'secret' && e.id === 'kri' && e.tapped).length === 1, 'Ereignis mit tapped');
  ok(!sim.findSecret('kri', sim.main.id, true), 'zweimal Antippen: nur einmal');
  ok(!sim.findSecret('gibtsnicht'), 'unbekannte id: nichts');
  sim.events.length = 0;
  sim.over = 'win';
  ok(!sim.findSecret('nichts'), 'nach dem Ende: nichts mehr');
}

// ================================================================ 3. the tap choice: secret before enemy
{
  const W = 390, H = 780;
  const cam = new THREE.PerspectiveCamera(42, W / H, 0.1, 300);
  cam.position.set(0, 26, 20); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const v = new THREE.Vector3();
  const project = (x: number, y: number, z: number): [number, number] => { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
  const flat = () => 0;
  const S = (id: string, x: number, z: number, sichtbarkeit: 'sichtbar' | 'halb' | 'unsichtbar' = 'sichtbar', found = false) => ({ id, x, z, found, def: { sichtbarkeit } });
  const E = (id: number, x: number, z: number) => ({ id, x, z, alive: true });
  const [sx, sy] = project(2, 0.35, 1);
  // secret and enemy on the same spot → the secret
  let t = tippZiel(sx, sy, project, [S('a', 2, 1)], [E(7, 2, 1.1)], flat);
  ok(t?.kind === 'secret' && t.id === 'a', `Geheimnis vor Gegner (${JSON.stringify(t)})`);
  // the enemy is even closer to the finger: still the secret
  const [ex, ey] = project(2.3, 0.6, 1);
  t = tippZiel(ex, ey, project, [S('a', 2, 1)], [E(7, 2.3, 1)], flat);
  ok(t?.kind === 'secret', `Geheimnis vor Gegner auch wenn der Gegner näher am Finger ist (${JSON.stringify(t)})`);
  // the hit area is at least 28 px
  t = tippZiel(sx + TIPP_PX - 1, sy, project, [S('a', 2, 1)], [], flat);
  ok(t?.kind === 'secret', `Trefferfläche ≥ ${TIPP_PX} px (27 px daneben trifft)`);
  const far = Math.max(TIPP_PX, Math.hypot(project(2.7, 0.35, 1)[0] - sx, project(2.7, 0.35, 1)[1] - sy)) + 4;
  t = tippZiel(sx, sy + far, project, [S('a', 2, 1)], [], flat);
  ok(t === null, `weit daneben: nichts (${far.toFixed(0)} px)`);
  // half hidden can be tapped, found and invisible not
  ok(tippZiel(sx, sy, project, [S('h', 2, 1, 'halb')], [], flat)?.kind === 'secret', 'halb versteckt: antippbar');
  ok(tippZiel(sx, sy, project, [S('u', 2, 1, 'unsichtbar')], [E(7, 2, 1)], flat)?.kind === 'enemy', 'unsichtbar: nicht antippbar, der Gegner bleibt wählbar');
  ok(tippZiel(sx, sy, project, [S('f', 2, 1, 'sichtbar', true)], [E(7, 2, 1)], flat)?.kind === 'enemy', 'gefunden: nicht mehr antippbar, der Gegner bleibt wählbar');
  ok(tippZiel(sx, sy, project, [], [{ id: 7, x: 2, z: 1, alive: false }, { id: 8, x: 2, z: 1, alive: true, dummy: true }], flat) === null, 'tote Gegner und Attrappen: nichts');
  // the nearer of two secrets
  const [bx, by] = project(3, 0.35, 1);
  t = tippZiel(bx - 2, by, project, [S('a', 2, 1), S('b', 3, 1)], [], flat);
  ok(t?.kind === 'secret' && t.id === 'b', `das nähere von zwei Geheimnissen (${JSON.stringify(t)})`);
  // enemies only: the 62 px as before in game.ts
  const [qx, qy] = project(-4, 0.6, -3);
  ok(tippZiel(qx + 60, qy, project, [], [E(9, -4, -3)], flat)?.kind === 'enemy' && tippZiel(qx + 64, qy, project, [], [E(9, -4, -3)], flat) === null, 'Gegner allein: wie bisher 62 px');
  // with a real sim: what tippZiel picks, findSecret takes
  const sim = fresh();
  const s = sec(sim, 'ep');
  const [px, py] = project(s.x, L.groundHeight(s.x, s.z) + 0.35, s.z);
  const pick = tippZiel(px, py, project, sim.secrets, sim.enemies);
  ok(pick?.kind === 'secret' && pick.id === 'ep' && sim.findSecret(pick.id, sim.main.id, true), `im Lauf: Tipp aufs Geheimnis findet es (${JSON.stringify(pick)})`);
  ok(tippZiel(px, py, project, sim.secrets, sim.enemies)?.kind !== 'secret', 'danach nicht mehr antippbar');
}

// ================================================================ 4. the same run twice; „keine“ changes nothing
{
  const fp = (sim: SimT, secs = 240) => {
    const log: string[] = [];
    for (let t = 0; t < secs && !sim.over; t += DT) {
      sim.step(DT);
      for (const ev of sim.events.splice(0)) if (ev.e === 'secret' || ev.e === 'levelup' || ev.e === 'kill') log.push(`${ev.e}:${ev.e === 'secret' ? ev.id : ''}@${sim.time.toFixed(2)}`);
      if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
      if (sim.main.hp / sim.main.max < 0.5) sim.heal();
    }
    return `${sim.over}|${sim.time.toFixed(3)}|L${sim.level}|k${sim.kills}|${sim.secrets.map((s) => +s.found).join('')}|${JSON.stringify(sim.damage)}|${sim.blobs.map((b) => `${b.x.toFixed(4)},${b.z.toFixed(4)},${b.hp}`).join(';')}|${log.join(' ')}`;
  };
  // secrets around the landing, so the run walks over some
  const k = leereKarte(20, 24);
  for (const [cx, cz] of [[9, 18], [11, 17], [8, 14], [12, 12], [10, 9], [5, 6], [15, 6]] as const) put(k, { typ: 'geheimnis', cx, cz, sichtbarkeit: cx === 12 ? 'unsichtbar' : 'sichtbar', belohnung: 'erfahrung', menge: 12 });
  const a = fp(new Sim(9, { karte: k })), b = fp(new Sim(9, { karte: k }));
  ok(a === b, 'gleicher Seed + gleiche Karte = gleicher Lauf');
  const n = Number(a.split('|')[4].split('').filter((c) => c === '1').length);
  ok(n > 0, `ein echter Lauf läuft über Geheimnisse (${n} von 7 gefunden)`);
  console.log(`✓ echter Lauf: ${a.split('|').slice(0, 5).join(' ')}`);
  // the same map with „keine“ everywhere plays like the map without secrets
  const ohne = leereKarte(20, 24), keine = leereKarte(20, 24);
  for (const [cx, cz] of [[9, 18], [11, 17], [8, 14], [10, 9]] as const) put(keine, { typ: 'geheimnis', cx, cz, belohnung: 'keine', sichtbarkeit: 'sichtbar' });
  const fo = fp(new Sim(9, { karte: ohne })).split('|'), fk = fp(new Sim(9, { karte: keine })).split('|');
  const strip = (f: string[]) => [...f.slice(0, 4), ...f.slice(5, 7), f[7].split(' ').filter((x) => !x.startsWith('secret:')).join(' ')].join('|');
  ok(strip(fo) === strip(fk), 'Belohnung „keine“ ändert am Lauf nichts');
  ok(fk[4].includes('1'), `… und wird trotzdem gefunden (${fk[4]})`);
}

// ================================================================ 5. the factory level: unchanged
{
  spieleKarte(null);
  let calls = 0;
  const orig = Sim.prototype.findSecret;
  Sim.prototype.findSecret = function (this: SimT, ...a: Parameters<typeof orig>) { calls++; return orig.apply(this, a); };
  const SEEDS = [[7, false], [11, false], [3, true], [21, true], [42, true]] as const;
  const run = (sim: SimT, helps: boolean) => {
    let secrets = 0;
    for (let t = 0; t < 600 && !sim.over; t += DT) {
      sim.step(DT);
      for (const ev of sim.events.splice(0)) if (ev.e === 'secret') secrets++;
      if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
      if (helps && sim.main.hp / sim.main.max < 0.5) sim.heal();
      if (helps && sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
      if (helps && sim.specialReady) sim.useSpecial();
    }
    return { fp: `${sim.over}|${sim.time.toFixed(4)}|L${sim.level}|k${sim.kills}|${JSON.stringify(sim.damage)}|${sim.blobs.map((b) => `${b.x.toFixed(5)},${b.z.toFixed(5)},${b.hp}`).join(';')}`, secrets, n: sim.secrets.length, crystals: sim.secretCrystals };
  };
  // Läufe „mit Hilfe“ wie in tools/sim-check.mts: helpBlob() (Heilen und Teilen an), dazu die Spezialfähigkeit
  const help = (h: boolean) => (h ? { blob: helpBlob() } : {});
  const a = SEEDS.map(([s, h]) => run(new Sim(s, help(h)), h));
  const b = SEEDS.map(([s, h]) => run(new Sim(s, { karte: null, ...help(h) }), h));
  Sim.prototype.findSecret = orig;
  ok(a.every((r) => r.n === 0 && r.secrets === 0 && r.crystals === 0) && calls === 0, `Werkskarte: keine Geheimnisse, findSecret nie gerufen (${calls})`);
  ok(a.every((r, i) => r.fp === b[i].fp), 'Werkskarte: gleiche Fingerabdrücke mit und ohne karte: null');
  ok(L.SECRETS.length === 0 && L.LAYOUT_KEY === 'werk', 'Werkskarte: layout.ts ohne Geheimnisse');
  console.log(`✓ Werkskarte: ${SEEDS.length} Seeds wie tools/sim-check.mts (${a.map((r) => r.fp.split('|').slice(0, 3).join(' ')).join(' · ')})`);
}

// ================================================================ 6. the world puts a found one away and brings it back
{
  spieleKarte(karte());
  const tex = new THREE.Texture();
  const world = new World(null, tex, new THREE.Vector4(), tex, new THREE.Vector4(), new Pond(), new Caterpillar());
  const [sprites, pools] = world.parts!.glows.children as InstanceType<typeof THREE.Mesh>[];
  const sum = (m: InstanceType<typeof THREE.Mesh>) => { const a = m.geometry.getAttribute('iColor'); let n = 0; for (let i = 0; i < a.count * 3; i++) n += (a.array as Float32Array)[i]; return n; };
  const s0 = sum(sprites), p0 = sum(pools);
  const o = world.secrets.get('kri')!;
  ok(o && o.visible && o.userData.secretId === 'kri', 'die Welt kennt das Geheimnis');
  world.showSecret('kri', false);
  ok(!o.visible && sum(sprites) < s0 - 0.1 && sum(pools) < p0 - 0.01, `gefunden: Form weg, Lichter aus (${s0.toFixed(2)} → ${sum(sprites).toFixed(2)})`);
  world.showSecret('weg', false); // the invisible one has no lights: nothing breaks
  ok(!world.secrets.get('weg')!.visible, 'unsichtbares: auch weg');
  world.showAllSecrets();
  ok(o.visible && Math.abs(sum(sprites) - s0) < 1e-4 && Math.abs(sum(pools) - p0) < 1e-4 && [...world.secrets.values()].every((x) => x.visible), 'neuer Lauf: alles wieder da, Lichter wie vorher');
  world.showSecret('gibtsnicht', false);
  ok(true, 'unbekannte id wirft nicht');
  world.dispose();
  spieleKarte(null);
}

console.log(failed ? `\n✗ ${failed} von ${passed + failed} Prüfungen fehlgeschlagen` : `\n✓ Geheimnisse: alle ${passed} Prüfungen in Ordnung`);
process.exit(failed ? 1 : 0);
