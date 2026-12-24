/** Plays the whole level without a picture: does the blob finish by itself, how long, which level-ups, nothing stuck.
 * With the Nippelzwicker (gespraech-4): how often it dazed the blob, and that its stare never turns into a lock (never longer than one
 * daze at a time, at most a small share of the fight). */
import { FACTORY } from '../src/game/encounters.ts';
import { HYPNO, Sim, VARIANT_NUMBERS } from '../src/game/sim.ts';
import { helpBlob } from '../src/game/blobprofile.ts';

const results: string[] = [];
let failed = 0;
// every Nippelzwicker of the level: in the groups of all stages, the guardians and the finale (src/game/encounters.ts, factory)
const moos = FACTORY.maps.moosmond;
const nippels = moos.stages.reduce((n, s) => n + s.groups.reduce((k, g) => k + g.list.filter((sp) => sp === 'nippel').length, 0) + s.guardians.filter((g) => g.sp === 'nippel').length, 0) + moos.finale.swarm.filter((sp) => sp === 'nippel').length;
for (const [seed, helps] of [[7, false], [11, false], [3, true], [21, true], [42, true]] as const) {
  // Gespräch 10: „mit Hilfe“ = Heilen / Teilen über das GM-Blobprofil (im Werk aus) und die Spezialfähigkeit des Helden (UMA), sobald bereit
  const sim = new Sim(seed, helps ? { blob: helpBlob() } : {});
  const dt = 1 / 60;
  let t = 0, minHp = 1, dazed = 0, longest = 0, stares = 0, dazes = 0, nipKills = 0, nipMore = 0, hypVariant = false;
  /** how long each blob has been dazed without a break (a lock is about ONE blob: split ones are dazed apart) */
  const runs = new Map<number, number>();
  const picks: string[] = [];
  const log: string[] = [];
  while (!sim.over && t < 600) {
    sim.step(dt); t += dt;
    for (const ev of sim.events.splice(0)) {
      if (ev.e === 'levelup') log.push(`L${ev.level}@${sim.time.toFixed(0)}`);
      if (ev.e === 'meteor') log.push(`meteor@${sim.time.toFixed(0)}`);
      if (ev.e === 'swarm') log.push(`swarm@${sim.time.toFixed(0)}`);
      if (ev.e === 'stage') log.push(`stufe${ev.index + 1}@${sim.time.toFixed(0)}`);
      if (ev.e === 'encounter') log.push(`»${ev.name}@${sim.time.toFixed(0)}`);
      // an encounter between stages may bring more Nippelzwicker (and its leader may be one)
      if (ev.e === 'encounter') { const enc = sim.set.encounters.find((q) => q.id === ev.id); nipMore += (enc?.enemies ?? []).reduce((n, q) => n + (q.sp === 'nippel' ? q.n : 0), 0) + (enc?.guardian?.sp === 'nippel' ? 1 : 0); }
      if (ev.e === 'encounterEnd') log.push(`✓${ev.name}@${sim.time.toFixed(0)}`);
      if (ev.e === 'kill' && ev.unique) log.push(`†${ev.unique}@${sim.time.toFixed(0)}`);
      if (ev.e === 'stare') stares++;
      if (ev.e === 'hypno' && ev.dazed) dazes++;
      if (ev.e === 'kill' && ev.sp === 'nippel') nipKills++;
    }
    if (sim.blobs.some((b) => b.alive && b.daze > 0)) dazed += dt;
    for (const b of sim.blobs) { const r = b.alive && b.daze > 0 ? (runs.get(b.id) ?? 0) + dt : 0; runs.set(b.id, r); longest = Math.max(longest, r); }
    if (sim.enemies.some((e) => e.alive && e.variant === 'hypnose')) hypVariant = true;
    if (sim.pending > 0 && !sim.encore) {
      const o = sim.offers()[0];
      picks.push(o.kind === 'wert' ? o.perk : o.part);
      sim.choose(o);
      sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part);
    }
    const b = sim.main;
    minHp = Math.min(minHp, b.hp / b.max);
    if (helps && b.hp / b.max < 0.5) sim.heal();
    if (helps && sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (helps && sim.specialReady) sim.useSpecial();
  }
  const dmg = Object.entries(sim.damage).map(([k, v]) => `${k}:${v}`).join(' ');
  const share = dazed / Math.max(1, sim.time);
  // one daze at a time: 1 s, or the hypnotic variant's longer one when such a one was in the run (Hypno-Zirkel's leader)
  const lock = longest > (hypVariant ? VARIANT_NUMBERS.hypDaze : HYPNO.daze) + 0.05 || share > 0.3;
  results.push(`seed ${seed} ${helps ? 'mit Hilfe' : 'allein   '} → ${sim.over ?? 'HÄNGT'} nach ${sim.time.toFixed(0)} s · Level ${sim.level} · Rest ${sim.remaining} · min LP ${(minHp * 100).toFixed(0)} %\n   ${log.join(' ')}\n   Wahl: ${picks.join(', ')}\n   Schaden: ${dmg}\n   Nippelzwicker: ${nipKills}/${nippels + nipMore} besiegt, ${stares}× fixiert, ${dazes}× geblendet, zusammen ${dazed.toFixed(1)} s (${(share * 100).toFixed(0)} %), längstens ${longest.toFixed(2)} s je Blob${hypVariant ? ' (mit Hypnose-Variante)' : ''}${lock ? '  ✗ zu lange gelähmt' : ''}`);
  if (!sim.over || (helps && sim.over !== 'win') || lock || (sim.over === 'win' && nipKills !== nippels + nipMore)) failed++;
}
console.log(results.join('\n'));
process.exit(failed ? 1 : 0);
