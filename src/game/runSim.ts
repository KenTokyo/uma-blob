/** Schmale Schnittstelle zum Kampfkern. Private Zähler von SkillLauf/HeroFight sind hier
 * ausdrücklich benannt und typgeprüft. Keine Ziele, Positionen, Angriffe oder Gegner-IDs. */
import type { Sim, Fighter } from './sim.ts';
import { claimReward, skillCounters, skillTimers, type RunProgress, type RunState } from './run.ts';

const fields = ['level', 'xp', 'xpGained', 'pending', 'neuRotation', 'command', 'splitLeft', 'healCd', 'splitCd',
  'usedSplit', 'healedLow', 'healCount', 'healLowCount', 'fuehlerHeilung', 'dna', 'dnaGained', 'secretCrystals', 'kills', 'poiKills',
  'boni', 'gewaehlt', 'zufaelle', 'perks', 'dnaQuellen', 'ov'] as const;
const heroFields = ['mana', 'specialCd', 'shield', 'shieldMax', 'shieldT'] as const;

function pick<T, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.map(k => [k, source[k]])) as Pick<T, K>;
}
export function progressOf(run: RunState): RunProgress {
  return structuredClone(pick(run, ['version', 'runId', 'planet', 'grad', 'route', 'stationId', 'erledigt', 'rewards']));
}

function readSkill(skill: Sim['skill']): RunState['skill'] {
  if (!skill) return null;
  const counters = Object.fromEntries([...skillCounters, ...skillTimers].map(k => [k, skill[k]])) as
    Record<typeof skillCounters[number] | typeof skillTimers[number], number>;
  return { profil: skill.p, ersteMutationsId: skill.ersteMutation, zweitTeile: [...skill['zweitTeile']],
    lazarusBenutzt: skill['lazarusBenutzt'], ...counters };
}
function readFighter(s: Sim, b: Fighter) {
  return { hp: b.hp, max: b.max, cds: b.cds, owe: s.held['owe'].get(b.id) ?? 0,
    ruhe: s.skill?.['ruhe'].get(b.id) ?? 0, schild: s.skill?.schildVon(b.id) ?? 0 };
}

export function captureRun(s: Sim, progress: RunProgress): RunState {
  // Bereits bestätigte oder übersprungene Startkarten auch beim Speichern mitten in der Station sperren.
  const plan = s.stationRun;
  if (plan && progress.stationId) {
    for (let i = 0; i <= plan.i; i++) {
      const step = plan.schritte[i];
      if (step.art === 'wahl' && (i < plan.i || !s.wahl)) {
        progress = claimReward(progress, progress.runId, progress.stationId!, step.wahl) ?? progress;
      }
    }
  }
  return structuredClone({
    ...progress, ...pick(s, fields), ...pick(s.held, heroFields), hero: s.hero.id, blob: s.blob, shop: s.shop, evo: s.evo,
    xpNeed: s.xpNeed, levelups: Array.from(s.levelups, n => n ?? 0), parts: [...s.parts], partWahl: s.partWahl,
    ovLeih: [...s.ovLeih], artefacts: [...s.artefacts], pendingArtefact: s['pendingArtefact'], schimmerT: s['schimmerT'],
    ...readFighter(s, s.main), companions: s.blobs.filter(b => b !== s.main && b.alive).map(b => readFighter(s, b)),
    manaMax: s.held.manaMax, tally: s.held.tally, skill: readSkill(s.skill), bilanz: s.bilanz,
    killedKinds: [...s.killedKinds], seenKinds: [...s.seenKinds], zielZaehler: s.zielDaten, kampfzeit: s.time,
  });
}

/** Nur beim Bau einer frischen Sim, mit dem vom Sanitizer abgelösten Stand. Keine choose/heal/split-Aufrufe. */
export function restoreCharacter(s: Sim, r: RunState) {
  Object.assign(s, pick(r, fields));
  Object.assign(s.held, pick(r, heroFields));
  Object.assign(s.held.tally, r.tally);
  Object.assign(s.bilanz, r.bilanz);
  s.parts = new Map(r.parts);
  s.partWahl.splice(0, s.partWahl.length, ...r.partWahl);
  s.artefacts = new Set(r.artefacts);
  s['pendingArtefact'] = r.pendingArtefact;
  s['schimmerT'] = r.schimmerT;
  s.ovLeih.clear();
  for (const [id, n] of r.ovLeih) s.ovLeih.set(id, n);
  s.levelups = r.levelups;
  s.killedKinds = new Set(r.killedKinds);
  s.seenKinds = new Set(r.seenKinds);
  s.zielDaten = r.zielZaehler;
  const skill = s.skill;
  if (skill && r.skill) {
    skill['ersteMutationsId'] = r.skill.ersteMutationsId;
    skill['zweitTeile'] = new Set(r.skill.zweitTeile);
    skill['lazarusBenutzt'] = r.skill.lazarusBenutzt;
    for (const k of [...skillCounters, ...skillTimers]) skill[k] = r.skill[k];
  }
  const main = s.main;
  function restoreBody(b: Fighter, data: RunState['companions'][number]) {
    b.hp = data.hp; b.max = data.max; b.cds = data.cds; b.alive = b.hp > 0;
    if (r.splitLeft > 0) b.r = 0.52;
    s.held['owe'].set(b.id, data.owe);
    skill?.['ruhe'].set(b.id, data.ruhe);
    skill?.['schilder'].set(b.id, data.schild);
    return b;
  }
  s.blobs = [restoreBody(main, r), ...r.companions.map(c => restoreBody(s['fighter'](main.x, main.z, false), c))];
  s.held['wasReady'] = s.held.ready;
  if (s.stationRun) s.stationRun.schritte = s.stationRun.schritte.filter(step =>
    step.art !== 'wahl' || !r.rewards.some(b => b.stationId === r.stationId && b.slot === step.wahl));
}
