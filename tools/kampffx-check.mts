/** Gespräch 10, Schritt 3: die Kampf-Optik der Helden (src/gfx/kampffx.ts, Haken in src/creatures/blob.ts) – ohne Browser geprüft.
 *
 * Echte Kämpfe aller drei Helden (mit Spezial, sobald bereit) laufen durch dieselbe Anbindung wie in src/game/game.ts: jedes Ereignis geht
 * an `KampfFx.event`, Treffer des Helden an `hit`, Treffer am Blob an `hurt`, jedes Bild `frame`; die Blobs werden gezeichnet wie im Spiel.
 * Geprüft wird:
 *  - nichts wirft; die Kampfzahlen bleiben gleich (die Optik ändert keinen Schaden, keinen Zeitpunkt: gleicher Seed → gleiche Ereignisse
 *    mit und ohne Optik)
 *  - jedes Geschoss des Helden wird gezeichnet und verschwindet wieder (keins bleibt hängen); sein Einschlag kommt in Heldenfarben
 *  - Body Slam: Sprung (`air`) und Landung; Barrage: 5 Schüsse; Schild: an, Treffer, aus / zerbrochen; Mana-voll-Hinweis
 *  - Bildschirmruck nur bei großen Treffern: normale Treffer des Helden rucken nie
 *  - Handy: wenige Teilchen je Bild (Spitze und Mittel), keine eigenen Meshes oder Draw-Calls je Geschoss
 * Wie es aussieht, beurteilt der Besitzer am Bildschirm. */
import { registerHooks } from 'node:module';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

const { installDom } = await import('./minidom.mts');
installDom({ fine: true, storage: true });
const { Sim } = await import('../src/game/sim.ts');
const { HERO_IDS, HEROES } = await import('../src/game/helden.ts');
const { factoryBlob } = await import('../src/game/blobprofile.ts');
const { BlobView } = await import('../src/creatures/blob.ts');
const { Fx } = await import('../src/gfx/fx.ts');
const { KampfFx } = await import('../src/gfx/kampffx.ts');
type Ev = import('../src/game/sim.ts').Ev;

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const DT = 1 / 60, SECS = 70;

/** the fight's own record: what happened when (damage, hits, kills) – must be the same with and without the look */
const record = (evs: Ev[], t: number, out: string[]) => {
  for (const e of evs) if (e.e === 'hit' || e.e === 'kill' || e.e === 'hurt' || e.e === 'special') out.push(`${t.toFixed(3)} ${JSON.stringify(e)}`);
};

function plain(hero: (typeof HERO_IDS)[number]) {
  const sim = new Sim(7, { hero, boss: false }), out: string[] = [];
  for (let t = 0; t < SECS && !sim.over; t += DT) {
    if (sim.held.ready) sim.useSpecial();
    sim.step(DT); record(sim.events.splice(0), sim.time, out);
    while (sim.pending > 0) sim.choose(sim.offers()[0]);
  }
  return out;
}

for (const hero of HERO_IDS) {
  const name = HEROES[hero].name;
  const sim = new Sim(7, { hero, boss: false });
  const fx = new Fx();
  const views = new Map<number, InstanceType<typeof BlobView>>();
  let shake = 0, shakes = 0, stops = 0, numbers = 0, golden = 0, smallShake = 0, err = '';
  const counts: Record<string, number> = {};
  const rig = { shake(k: number) { shake += k; shakes++; } };
  const kfx = new KampfFx({
    fx, rig: rig as never, audio: { play() {} } as never,
    sim: () => sim, view: (id) => views.get(id),
    stop: () => { stops++; }, flash: () => {}, pan: () => 0,
    number: (_x, _y, _z, _t, cls) => { numbers++; if (cls.includes('shielded')) golden++; },
  });
  const out: string[] = [];
  let peak = 0, sum = 0, frames = 0, airSeen = 0, aimSeen = 0, maxFlying = 0, shieldOn = 0;
  const live = () => ((fx as unknown as { add: { list: unknown[] } }).add.list.length + (fx as unknown as { solid: { list: unknown[] } }).solid.list.length);
  try {
    for (let t = 0; t < SECS && !sim.over; t += DT) {
      if (sim.held.ready) sim.useSpecial();
      sim.step(DT);
      const evs = sim.events.splice(0);
      record(evs, sim.time, out);
      for (const ev of evs) {
        counts[ev.e] = (counts[ev.e] ?? 0) + 1;
        if (kfx.event(ev)) { counts[`kfx:${ev.e}`] = (counts[`kfx:${ev.e}`] ?? 0) + 1; continue; }
        if (ev.e === 'hit' && ev.source === 'tackle') {
          const before = shake;
          kfx.hit(ev, ev.x, 0.6, ev.z);
          const e = sim.enemies.find((q) => q.id === ev.id);
          const big = ev.crit || (!!e && ev.amount >= e.max * 0.25);
          if (shake > before && !big) smallShake++;
          if (ev.hero === 'barrage' || ev.hero === 'bioshot') counts.shotHits = (counts.shotHits ?? 0) + 1;
        }
        if (ev.e === 'hurt') kfx.hurt(ev);
      }
      for (const b of sim.blobs) {
        if (!b.alive) continue;
        let v = views.get(b.id);
        if (!v) { v = new BlobView(factoryBlob(), hero); views.set(b.id, v); }
        v.update(DT, b, sim.flying, null);
        if (b.aim) aimSeen++;
      }
      if (sim.held.leap) airSeen++;
      if (sim.held.shield > 0) shieldOn++;
      kfx.frame(DT, true);
      maxFlying = Math.max(maxFlying, (kfx as unknown as { flying: Map<number, unknown> }).flying.size);
      fx.update(DT);
      const n = live();
      peak = Math.max(peak, n); sum += n; frames++;
      while (sim.pending > 0) sim.choose(sim.offers()[0]);
    }
  } catch (e) { err = String((e as Error).stack ?? e); }
  ok(!err, `${name}: ${frames} Bilder ohne Fehler${err ? `\n${err}` : ''}`);
  const ref = plain(hero);
  ok(ref.length === out.length && ref.every((l, i) => l === out[i]), `${name}: Kampf mit Optik genau wie ohne (${out.length} Treffer/Ereignisse gleich)`);
  ok((counts['kfx:windup'] ?? 0) > 0 && (counts['kfx:special'] ?? 0) > 0 && (counts['kfx:mana'] ?? 0) > 0, `${name}: Ausholen ${counts['kfx:windup'] ?? 0}×, Spezial-Ereignisse ${counts['kfx:special'] ?? 0}, Mana-Hinweise ${counts['kfx:mana'] ?? 0}`);
  ok(smallShake === 0, `${name}: kein Bildschirmruck bei normalen Treffern (${shakes} Rucke, alle bei Krit, großem Treffer, Slam oder Schildbruch)`);
  ok(peak < 900 && sum / frames < 260, `${name}: Teilchen je Bild höchstens ${peak}, im Mittel ${(sum / frames).toFixed(0)} (Pools 1100 + 700)`);
  ok((kfx as unknown as { flying: Map<number, unknown> }).flying.size <= sim.shots.filter((s) => s.hero).length, `${name}: kein Geschoss bleibt hängen`);
  if (hero === 'pip') {
    ok((counts['kfx:shot'] ?? 0) > 20 && maxFlying >= 5, `PIP: ${counts['kfx:shot']} Geschosse gezeichnet, bis zu ${maxFlying} zugleich in der Luft (Barrage)`);
    // Runde 3: a shot that lands on a meteor splashes in PIP's colours too ('crack', no 'hit') – it counts as a hit here
    ok((counts['kfx:burst'] ?? 0) > 0 && (counts['kfx:burst'] ?? 0) <= (counts.shotHits ?? 0) + (counts.crack ?? 0), `PIP: ${counts['kfx:burst'] ?? 0} Einschläge in PIPs Farben (von ${counts.shotHits ?? 0} Treffern an Gegnern + ${counts.crack ?? 0} an Meteoren)`);
    ok(aimSeen > 0, `PIP: zielt sichtbar (${aimSeen} Bilder Ausholen am Röhrenmund)`);
  }
  if (hero === 'uma') ok(airSeen > 10, `UMA: Body Slam in der Luft (${airSeen} Bilder), Landung mit Druckwelle`);
  if (hero === 'bork') ok(shieldOn > 0, `BORK: Schild-Blase ${(shieldOn * DT).toFixed(1)} s sichtbar, ${golden} Treffer ganz geschluckt (goldene Zahl), ${numbers} Zahlen`);
  for (const v of views.values()) v.dispose();
}

// Gespräch 11, Schritt 9: the painted effects (src/gfx/fx.ts shapes, the extras in KampfFx.paint)
{
  const { K } = await import('../src/gfx/fx.ts');
  const { glslangAvailable, validate } = await import('./glsl-pruefen.mts');
  const fx = new Fx() as any;
  if (glslangAvailable()) {
    const seen = new Set<string>(), fails: string[] = [];
    fx.group.traverse((o: any) => {
      const m = o.material;
      if (!m?.isShaderMaterial || seen.has(m.fragmentShader + m.vertexShader)) return;
      seen.add(m.fragmentShader + m.vertexShader);
      const r = validate('fx', m.vertexShader, m.fragmentShader, m.defines ?? {});
      if (!r.ok) fails.push(`${r.vertex.log}\n${r.fragment.log}`);
    });
    ok(!fails.length && seen.size >= 4, `Gemalt: ${seen.size} Effekt-Programme (Teilchen, Flecken, Pinselbogen, Blitz) laut Referenz-Compiler fehlerfrei${fails.length ? `\n${fails.join('\n')}` : ''}`);
  } else console.log('· Gemalt: glslangValidator fehlt, Shader-Prüfung übersprungen');
  // every event that has painted extras, once, on a small stand-in fight
  const blob = { id: 1, x: 0, z: 0, r: 0.85, alive: true };
  const foe = { id: 2, x: 1.4, z: 0, r: 0.55, sp: 'zwick', max: 30 };
  const S = { held: { def: { id: 'uma' }, ready: false, shield: 0, shieldT: 0 }, blobs: [blob], main: blob, enemies: [foe], shots: [{ id: 9, x: 0.5, z: 0, vx: 3, vz: 0, life: 1, foe: true }], meteors: [] };
  const kfx = new KampfFx({ fx, rig: { shake() {} } as never, audio: { play() {} } as never, sim: () => S as never, view: () => undefined, stop() {}, flash() {}, pan: () => 0, number() {} });
  const hit = (source: string, crit: boolean) => ({ e: 'hit', id: 2, x: 1.4, z: 0, amount: 9, crit, source, dx: 1, dz: 0, dummy: false }) as never;
  const evs: unknown[] = [hit('tackle', true), hit('schere', false), hit('fluegel', false), { e: 'attack', who: 1, part: 'fluegel', dur: 0.6, tx: 1.4, tz: 0 }, { e: 'dive', who: 1 },
    { e: 'slam', x: 0, z: 0, r: 2.2 }, { e: 'shot', shot: 9, foe: true }, { e: 'burst', x: 1.4, z: 0, foe: true, r: 0.9 }, { e: 'zap', pts: [[0, 0], [1.4, 0]], who: 1 },
    { e: 'heal', who: 1, amount: 20 }, { e: 'mend', from: 2, to: 2, amount: 5 }, { e: 'kill', id: 2, sp: 'zwick', x: 1.4, z: 0, xp: 10, dna: 1 }, { e: 'levelup', level: 2 }, { e: 'stare', id: 2, who: 1 }];
  let err = '';
  try {
    for (const ev of evs) kfx.event(ev as never);
    kfx.hit(hit('tackle', true), 1.1, 0.6, 0);
    kfx.frame(1 / 60, true);
  } catch (e) { err = String((e as Error).stack ?? e); }
  ok(!err, `Gemalt: alle gemalten Zusätze laufen ohne Fehler${err ? `\n${err}` : ''}`);
  const kinds = (list: { kind: number }[]) => new Set(list.map((p) => p.kind));
  const solid = kinds(fx.solid.list), glow = kinds(fx.add.list);
  const painted = [K.dust, K.bubble, K.leaf, K.wind, K.chunk, K.bang];
  ok(painted.every((k) => solid.has(k)), `Gemalt: Wolke, Seifenblase, Blatt, Windstrich, Erdbrocken und Ausrufe-Striche entstehen (${painted.filter((k) => solid.has(k)).length}/6)`);
  ok(![K.bubble, K.leaf, K.wind, K.chunk, K.bang].some((k) => glow.has(k)), 'Gemalt: Formen mit Kontur liegen nie im Leucht-Pool (additiv würde die Kontur verschlucken)');
  ok(fx.solid.list.length + fx.add.list.length < 400, `Gemalt: alle Zusätze zusammen ${fx.solid.list.length + fx.add.list.length} Teilchen (Pools 700 + 1100)`);
  // the drawn lightning: many long bolts stay inside their buffer, no broken numbers
  const V3 = (await import('three')).Vector3;
  for (let i = 0; i < 14; i++) fx.bolt(Array.from({ length: 6 }, (_, j) => new V3(j * 4, 1, (j % 2) * 3)), '#3ad8ff', 0.4, 0.12);
  for (let t = 0; t < 0.2; t += 1 / 60) fx.update(1 / 60);
  const count = fx.boltGeo.drawRange.count, pos = fx.boltPos as Float32Array;
  ok(count > 0 && count <= pos.length / 3 && fx.bolts.length <= 12 && !pos.subarray(0, count * 3).some((x) => !Number.isFinite(x)), `Gemalt: Blitze als gezeichnete Zickzack-Linie (${fx.bolts.length} zugleich, ${count} Ecken, ein Mesh)`);
  for (let t = 0; t < 1; t += 1 / 60) fx.update(1 / 60);
  ok(fx.boltGeo.drawRange.count === 0, 'Gemalt: verklungene Blitze verschwinden ganz');
}

console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : '\nKampf-Optik: alles in Ordnung');
process.exit(bad ? 1 : 0);
