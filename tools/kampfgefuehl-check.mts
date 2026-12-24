/** Gespräch 10, Runde 3, Schritt 2: das Kampfgefühl (src/gfx/kampfgefuehl.ts) – ohne Browser geprüft.
 *
 * Echte Kämpfe aller drei Helden (Spezial, sobald bereit; dazu je ein Gegner jeder Art per GM-Verstärkung) laufen durch dieselbe
 * Anbindung wie in src/game/game.ts: jedes Ereignis an `KampfGefuehl.event`, Gegner-Figuren (`Beetle`) und Helden (`BlobView`) werden
 * gezeichnet, danach `gegner` / `held`, Sterbende über `sterben`, jedes Bild `frame`. Geprüft wird:
 *  - nichts wirft; gleicher Seed → gleiche Ereignisse mit und ohne die Schicht (sie ändert keinen Schaden, keinen Zeitpunkt)
 *  - jede Gegnerart stirbt mit ihrer eigenen Todesbewegung, jede läuft ganz durch, keine Figur bleibt hängen
 *  - Federn: kein NaN, Größe/Neigung/Versatz in Grenzen, sie klingen ab (auch nach vielen Treffern, bei jeder Bildrate), zittern nicht
 *  - Ausholen sichtbar vor jedem Gegnertreffer im Nahkampf; der Schaden kommt im selben Schritt wie 'strike' (offene Quellen werden genannt)
 *  - Heilung (Heilmade → Verbündeter), Schild (BORK), Landungen, Losrennen kommen vor
 *  - Handy: wenige Teilchen – was die Schicht je Bild neu macht (Spitze < 40) und alle zusammen (Spitze < 900 wie kampffx-check)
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
const { Beetle } = await import('../src/creatures/beetles.ts');
const { Fx } = await import('../src/gfx/fx.ts');
const { KampfGefuehl, Koerper, ART, KRIT_K } = await import('../src/gfx/kampfgefuehl.ts');
type Ev = import('../src/game/sim.ts').Ev;
type SimT = InstanceType<typeof Sim>;

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const DT = 1 / 60, SECS = 110;
const ARTEN = Object.keys(ART) as (keyof typeof ART)[];

// ---------------------------------------------------------------- die Federn allein
{
  const rates = [1 / 30, 1 / 60, 1 / 144];
  let worst = '', allCalm = true, allBounded = true, allFinite = true, ratios: string[] = [];
  for (const sp of ARTEN) {
    const a = ART[sp], zeta = a.daempf / (2 * Math.sqrt(a.hart));
    ratios.push(`${sp} ${zeta.toFixed(2)}`);
    if (zeta < 0.45 || zeta > 0.7) { allCalm = false; worst += ` ${sp}: Dämpfungsgrad ${zeta.toFixed(2)}`; }
    for (const dt of [...rates, 0]) {
      const k = new Koerper(a);
      // ein Hagel: fünf Krit-Treffer in 0,1 s aus wechselnden Richtungen
      let peak = 0, crossings = 0, prev = 0;
      for (let i = 0; i < 5; i++) { const ang = i * 1.3; k.shove(Math.cos(ang), Math.sin(ang), a.stoss * KRIT_K, a.quetsch * 0.16 * KRIT_K, a.kipp * KRIT_K); k.wob = a.wackelK * KRIT_K; k.step(0.02); }
      // dann ausschwingen lassen, bei unregelmäßiger Bildrate (dt 0 = schwankend 1/144 … 1/10)
      for (let t = 0; t < 2.5;) {
        const h = dt || [1 / 144, 1 / 60, 1 / 10, 1 / 30, 1 / 90][Math.floor(t * 37) % 5];
        k.step(h); t += h;
        const vals = [k.px.x, k.pz.x, k.sq.x, k.lx.x, k.lz.x, k.wob];
        if (!vals.every(Number.isFinite)) allFinite = false;
        peak = Math.max(peak, Math.abs(k.sq.x - 1));
        const s = Math.sign(Math.round((k.sq.x - 1) * 1e4));
        if (t > 0.05 && s && prev && s !== prev) crossings++;
        if (s) prev = s;
      }
      if (k.swing > 0.002) { allCalm = false; worst += ` ${sp}@${dt ? Math.round(1 / dt) : 'wechselnd'}fps Rest ${k.swing.toFixed(4)}`; }
      if (crossings > 5) { allCalm = false; worst += ` ${sp}: ${crossings}× hin und her`; }
      if (peak > 3) allBounded = false;
    }
  }
  ok(allFinite, 'Federn: nie NaN/unendlich, auch bei wechselnder Bildrate');
  ok(allCalm, `Federn: nach einem Hagel aus 5 Krit-Treffern nach 2,5 s in Ruhe, höchstens 5 Nulldurchgänge (kein Zittern); Dämpfungsgrad ${ratios.join(', ')}${worst}`);
  ok(allBounded, 'Federn: Ausschlag begrenzt (die Darstellung klemmt zusätzlich)');
}

// ---------------------------------------------------------------- echte Kämpfe
/** the fight's own record: what happened when – must be the same with and without the layer */
const record = (evs: Ev[], t: number, out: string[]) => {
  for (const e of evs) if (e.e === 'hit' || e.e === 'kill' || e.e === 'hurt' || e.e === 'strike' || e.e === 'mend' || e.e === 'special') out.push(`${t.toFixed(3)} ${JSON.stringify(e)}`);
};
const setup = (sim: SimT) => { for (const sp of ARTEN) sim.gmReinforce(sp, 1, 1); };

function plain(hero: (typeof HERO_IDS)[number]) {
  const sim = new Sim(11, { hero, boss: false }), out: string[] = [];
  setup(sim);
  for (let t = 0; t < SECS && !sim.over; t += DT) {
    if (sim.held.ready) sim.useSpecial();
    sim.step(DT); record(sim.events.splice(0), sim.time, out);
    while (sim.pending > 0) sim.choose(sim.offers()[0]);
  }
  return out;
}

const totalTod: Record<string, number> = {}, totalFertig: Record<string, number> = {};
const offen: Record<string, number> = {};
let synced = 0, meleeHurts = 0, windSeen = 0;

for (const hero of HERO_IDS) {
  const name = HEROES[hero].name;
  const sim = new Sim(11, { hero, boss: false });
  setup(sim);
  const fx = new Fx() as InstanceType<typeof Fx> & { add: { list: unknown[]; add: (p: unknown) => void }; solid: { list: unknown[]; add: (p: unknown) => void } };
  const views = new Map<number, InstanceType<typeof BlobView>>();
  const beetles = new Map<number, InstanceType<typeof Beetle>>();
  let dying: InstanceType<typeof Beetle>[] = [];
  const kg = new KampfGefuehl({
    fx, audio: { play() {} }, sim: () => sim,
    gegner: (id) => beetles.get(id), held: (id) => views.get(id), pan: () => 0,
  });
  // what the layer itself spawns per picture
  let mine = false, mineNow = 0, minePeak = 0;
  for (const pool of [fx.add, fx.solid]) { const add = pool.add.bind(pool); pool.add = (p: unknown) => { if (mine) mineNow++; add(p); }; }
  const wrap = <T,>(f: () => T) => { mine = true; try { return f(); } finally { mine = false; } };
  const out: string[] = [];
  let err = '', peak = 0, frames = 0, badPose = '', winding = new Map<number, number>();
  const live = () => fx.add.list.length + fx.solid.list.length;
  try {
    for (let t = 0; t < SECS + 3; t += DT) {
      const fighting = t < SECS && !sim.over;
      mineNow = 0;
      let evs: Ev[] = [];
      if (fighting) {
        if (sim.held.ready) sim.useSpecial();
        const shotsBefore = new Map(sim.shots.filter((s) => s.foe).map((s) => [s.id, s.by ?? 0]));
        sim.step(DT);
        evs = sim.events.splice(0);
        record(evs, sim.time, out);
        // when an enemy's blow lands: in the same step as its 'strike' (melee), or its shot arrived, or a change of it acted
        const strikes = new Set(evs.filter((e) => e.e === 'strike').map((e) => (e as { id: number }).id));
        const mods = new Map(evs.filter((e) => e.e === 'mod').map((e) => [(e as { id: number }).id, (e as { mod: string }).mod]));
        const shotGone = new Set([...shotsBefore].filter(([id]) => !sim.shots.some((s) => s.id === id)).map(([, by]) => by));
        for (const e of evs) {
          if (e.e !== 'hurt' || !e.by || e.by < 0) continue;
          const foe = sim.enemies.find((q) => q.id === e.by);
          if (strikes.has(e.by)) {
            synced++; meleeHurts++;
            if ((winding.get(e.by) ?? 0) >= 0.45) windSeen++;
          } else if (shotGone.has(e.by)) { /* its shot arrived: the shot was seen flying */ }
          else { const why = mods.get(e.by) ?? (foe?.boss ? 'boss' : 'ohne Ereignis'); offen[why] = (offen[why] ?? 0) + 1; }
        }
        for (const e of sim.enemies) winding.set(e.id, e.alive && e.state === 'windup' ? (winding.get(e.id) ?? 0) + DT : 0);
        while (sim.pending > 0) sim.choose(sim.offers()[0]);
      }
      for (const ev of evs) {
        wrap(() => kg.event(ev));
        if (ev.e === 'kill') { const v = beetles.get(ev.id); if (v) { v.die(0, 0); dying.push(v); beetles.delete(ev.id); } }
      }
      for (const b of sim.blobs) {
        if (!b.alive) continue;
        let v = views.get(b.id);
        if (!v) { v = new BlobView(factoryBlob(), hero); views.set(b.id, v); }
        v.update(DT, b, sim.flying, null);
        wrap(() => kg.held(v!, b, DT));
      }
      wrap(() => kg.frame(DT));
      for (const e of sim.enemies) if (e.alive && !e.boss && !beetles.has(e.id)) beetles.set(e.id, new Beetle(e));
      for (const [id, v] of beetles) {
        const e = sim.enemies.find((q) => q.id === id && q.alive) ?? null;
        if (!v.update(DT, e, t)) { beetles.delete(id); continue; }
        if (e) {
          wrap(() => kg.gegner(v, e, DT));
          const g = v.group;
          const vals = [g.position.x, g.position.y, g.position.z, g.scale.x, g.scale.y, g.rotation.x, g.rotation.z];
          if (!vals.every(Number.isFinite) || g.scale.y < 0.5 || g.scale.y > 1.6 || Math.abs(g.rotation.x) > 1.2 || Math.abs(g.rotation.z) > 1.2 || Math.hypot(g.position.x - e.x, g.position.z - e.z) > 0.65)
            badPose ||= `${e.sp} #${id}: Größe ${g.scale.y.toFixed(2)}, Neigung ${g.rotation.x.toFixed(2)}/${g.rotation.z.toFixed(2)}, Versatz ${Math.hypot(g.position.x - e.x, g.position.z - e.z).toFixed(2)}`;
        }
      }
      dying = dying.filter((v) => {
        const keep = wrap(() => kg.sterben(v, DT, t));
        const g = v.group;
        if (![g.position.x, g.position.y, g.position.z, g.scale.x, g.scale.y].every(Number.isFinite)) badPose ||= `sterbend ${v.sp}: NaN`;
        return keep;
      });
      fx.update(DT);
      peak = Math.max(peak, live()); minePeak = Math.max(minePeak, mineNow); frames++;
    }
  } catch (e) { err = String((e as Error).stack ?? e); }
  ok(!err, `${name}: ${frames} Bilder ohne Fehler${err ? `\n${err}` : ''}`);
  const ref = plain(hero);
  ok(ref.length === out.length && ref.every((l, i) => l === out[i]), `${name}: Kampf mit Kampfgefühl genau wie ohne (${out.length} Treffer/Ereignisse gleich)`);
  const z = kg.zaehler;
  const arten = Object.entries(z.tod).map(([sp, n]) => `${sp} ${z.todFertig[sp] ?? 0}/${n}`).join(', ');
  ok(Object.keys(z.tod).length > 0 && Object.entries(z.tod).every(([sp, n]) => (z.todFertig[sp] ?? 0) === n) && kg.sterbende === 0 && dying.length === 0, `${name}: Todesbewegungen alle zu Ende (${arten}), keine Figur bleibt hängen`);
  ok(!badPose, `${name}: Federn in Grenzen bei jedem Gegner in jedem Bild${badPose ? ` – ${badPose}` : ''}`);
  ok(z.ausholen > 10 && z.zuschlag > 10 && z.landung > 3 && z.losrennen > 3, `${name}: ${z.ausholen}× Ausholen mit Warnring, ${z.zuschlag}× Vorschnellen/Rückstoß, ${z.landung} Landungen, ${z.losrennen}× Losrennen`);
  if (hero === 'bork') ok(z.schild > 0, `BORK: Schild baut sich ${z.schild}× mit Quetschen und Aufploppen auf`);
  ok(minePeak < 40 && peak < 900, `${name}: Teilchen – die Schicht macht je Bild höchstens ${minePeak} neue, alle zusammen höchstens ${peak} (Pools 1100 + 700)`);
  for (const [sp, n] of Object.entries(z.tod)) totalTod[sp] = (totalTod[sp] ?? 0) + n;
  for (const [sp, n] of Object.entries(z.todFertig)) totalFertig[sp] = (totalFertig[sp] ?? 0) + n;
  for (const v of views.values()) v.dispose();
}

ok(ARTEN.every((sp) => (totalFertig[sp] ?? 0) > 0), `Jede Gegnerart ist mit ihrer eigenen Todesbewegung gestorben: ${ARTEN.map((sp) => `${sp} → ${ART[sp].tod} ${totalFertig[sp] ?? 0}×`).join(', ')}`);
ok(meleeHurts > 0 && synced === meleeHurts && windSeen === meleeHurts, `Gegner-Nahkampf: ${meleeHurts} Treffer, alle im selben Schritt wie 'strike' und nach ≥ 0,45 s sichtbarem Ausholen`);
const offenText = Object.entries(offen).map(([k, n]) => `${k} ${n}×`).join(', ');
console.log(`· Gegnerschaden ohne Ausholen (für die Gegner-KI, Schritt 3): ${offenText || 'keiner'}`);

// ---------------------------------------------------------------- Heilung: die Heilmade heilt einen Verbündeten
{
  const sim = new Sim(3, { hero: 'bork', boss: false });
  const fx = new Fx();
  const beetles = new Map<number, InstanceType<typeof Beetle>>();
  const kg = new KampfGefuehl({ fx, audio: { play() {} }, sim: () => sim, gegner: (id) => beetles.get(id), held: () => undefined, pan: () => 0 });
  let mends = 0, glowSeen = 0, err = '';
  try {
    for (let t = 0; t < 40 && !mends; t += DT) {
      // a wounded friend next to a healer, close to the blob
      if (t < DT) { sim.gmReinforce('heiler', 1, 1); sim.gmReinforce('panzer', 2, 1); }
      sim.step(DT);
      for (const e of sim.enemies) if (e.alive && e.sp === 'panzer' && e.hp === e.max && sim.time > 3) e.hp = Math.round(e.max * 0.4);
      const evs = sim.events.splice(0);
      for (const ev of evs) { kg.event(ev); if (ev.e === 'mend') mends++; }
      kg.frame(DT);
      for (const e of sim.enemies) if (e.alive && !beetles.has(e.id)) beetles.set(e.id, new Beetle(e));
      for (const [id, v] of beetles) { const e = sim.enemies.find((q) => q.id === id && q.alive); if (!e || !v.update(DT, e, t)) { beetles.delete(id); continue; } kg.gegner(v, e, DT); }
    }
    for (let t = 0; t < 1; t += DT) {
      kg.frame(DT);
      for (const [id, v] of beetles) { const e = sim.enemies.find((q) => q.id === id && q.alive); if (!e) continue; v.update(DT, e, t); kg.gegner(v, e, DT); const u = v.mat.uniforms.uFlash.value; if (u.y > u.x && u.w > 0.2) glowSeen++; }
    }
  } catch (e) { err = String((e as Error).stack ?? e); }
  // the hero is healed (Heilen, a secret 'Heilung'): bubbles, squash and pop
  const before = kg.zaehler.heilung, fxN = () => (fx as any).solid.list.length;
  const n0 = fxN();
  kg.event({ e: 'heal', who: sim.main.id, amount: 20 } as Ev);
  kg.event({ e: 'secret', id: 's', who: sim.main.id, x: 0, z: 0, tapped: false, text: '', belohnung: 'heilung', menge: 12 } as Ev);
  for (let t = 0; t < 0.3; t += DT) kg.frame(DT);
  ok(kg.zaehler.heilung === before + 2 && fxN() > n0, `Heilung des Helden (Heilen, Geheimnis „Heilung“): Blasen steigen (${fxN() - n0} Teilchen), Quetschen und Aufploppen`);
  ok(!err && mends > 0 && kg.zaehler.heilung > 0 && glowSeen > 0, `Heilung: Heilmade heilt (${mends}×), Blasen zum Ziel, das Ziel leuchtet grün (${glowSeen} Bilder)${err ? `\n${err}` : ''}`);
}

console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : '\nKampfgefühl: alles in Ordnung');
process.exit(bad ? 1 : 0);
