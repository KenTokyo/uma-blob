/** Gespräch 5 (Lowkey): Alien-Sets and the rare set mutants of encounters.
 *  - the factory sets: 8–10, named after Lowkey's name list, known parts, one per place, a colour and a line each
 *  - laying a set puts all six places at once (a place the set leaves empty is emptied, also a factory slot of the Gribber), on one or on all
 *    species; saved in `ab.aliens.v1`; the species' "Zurücksetzen" still brings the factory
 *  - own sets: saved from the six places, kept in `ab.alienSets.v1`, read again, renamed, deleted; factory sets refuse; broken storage → factory
 *  - encounters: `setMutant` cleaned (limits, ids, old saves), the roll (0 % never, 100 % always, about the chance in between)
 *  - in the fight: chance 100 % → exactly one set mutant per encounter, 0 % → never; it wears only the parts of an allowed set (the whole set,
 *    nothing of its species underneath), uses the species name for five or six matching parts, is tougher and brings more experience and DNA; the same seed brings the same
 *    one, and the run's other enemies are exactly those of a run without set mutants
 *  - the workshop's set bar and the encounter page's "Set-Mutant" section, run in Node on tools/minidom.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { store } = dom;
console.warn = () => {};

const { rng } = await import('../src/core/math.ts');
const { SPECIES } = await import('../src/game/data.ts');
const A = await import('../src/game/aliens.ts');
const S = await import('../src/game/alienSets.ts');
const E = await import('../src/game/encounters.ts');
const { Sim } = await import('../src/game/sim.ts');
const { NAMEN, NAMEN_AUSSER } = await import('../src/game/namen.ts');
type Sp = keyof typeof SPECIES;
type EncDef = ReturnType<typeof E.factorySet>['encounters'][number];
type Foe = InstanceType<typeof Sim>['enemies'][number];

const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
const six = (sp: Sp) => A.SLOT_IDS.map((s) => A.slotOf(sp, s) ?? '–').join(',');
const setSix = (id: string) => { const s = S.setById(id)!; return A.SLOT_IDS.map((slot) => S.slotOfSet(s, slot) ?? '–').join(','); };

// ================================================================ the factory sets
console.log('—— Werks-Sets');
{
  const names = new Set([...NAMEN.map((n) => n.name), ...NAMEN_AUSSER.map((n) => n.name)]);
  const F = S.FACTORY_SETS;
  ok(F.length >= 8 && F.length <= 10 && S.FACTORY_SETS_OK, `${F.length} Werks-Sets, alle Teile bekannt, eins je Platz`);
  ok(F.every((s) => names.has(s.name)), `alle nach Lowkeys Namensliste benannt: ${F.map((s) => s.name).join(', ')}`);
  ok(F.every((s) => /^#[0-9a-f]{6}$/i.test(s.colour) && s.text.length > 10 && s.mods.length >= 4 && s.mods.length <= 6), 'jedes mit Farbe, Satz und 4–6 Teilen');
  ok(new Set(F.map((s) => s.id)).size === F.length && Object.isFrozen(F) && Object.isFrozen(F[0]), 'Kennungen eindeutig, Werk eingefroren');
  const vrok = S.setById('vroktok')!;
  ok(vrok.mods.join() === 'hoerner,riese,scheren,stacheln,sprung,wut', `Vroktok (aggressiv, kräftig): ${vrok.mods.map((m) => A.modDef(m)!.name).join(', ')}`);
  const used = new Set(F.flatMap((s) => s.mods));
  const neu = ['kreisch', 'schwabbel', 'elektro', 'fress', 'wuerg', 'kamm', 'schleier', 'trampel', 'zickzack', 'schreck', 'unbeugsam'];
  ok(neu.every((id) => used.has(id as never)), 'alle 11 neuen Teile aus Gespräch 5 stecken in mindestens einem Set');
  ok(S.mutantName(vrok, 'zwick') === 'Vroktok' && S.mutantName(vrok, 'nippel') === 'Vroktok', 'Kebo und Gribber mit sechs gleichen Teilen heißen beide Vroktok');
}

// ================================================================ species names
console.log('—— Speziesnamen');
{
  S.loadAlienSets(mem());
  const vrok = S.setById('vroktok')!;
  const save = (name: string, mods: string[]) => {
    const set = S.saveSet(name, mods);
    if (typeof set === 'string') throw new Error(set);
    return set;
  };
  const small = save('Mini', vrok.mods.slice(2));
  ok(S.sharedMods(small.mods, small.mods) === 4 && !S.sameSpecies(small.mods, small.mods), 'Vier gleiche Teile und zwei leere Plätze reichen nicht');
  ok(S.mutantName(small, 'zwick') === 'Mini-Kebo' && S.mutantName(small, 'nippel') === 'Mini-Gribber', 'Bei vier Teilen bleibt die Grundart im Namen');
  const five = save('Kopflos', vrok.mods.slice(1));
  ok(S.sharedMods(vrok.mods, five.mods) === 5 && S.sameSpecies(five.mods, vrok.mods), 'Auch ohne Kopfteil stimmen fünf Plätze mit Vroktok überein');
  ok(S.mutantName(five, 'panzer') === 'Vroktok', 'Bei fünf Treffern hat das Werks-Set Vorrang');
  const first = save('Zora', ['helm', 'glas', ...small.mods]);
  ok(S.sharedMods(first.mods, vrok.mods) === 4 && !S.sameSpecies(first.mods, vrok.mods) && S.mutantName(first, 'zwick') === 'Zora', 'Zwei volle Sets mit nur vier gemeinsamen Teilen behalten eigene Namen');
  const second = save('Ada', first.mods.slice(0, 5));
  ok(S.mutantName(second, 'nippel') === 'Zora', 'Bei fünf gemeinsamen Teilen zählt das zuerst gespeicherte eigene Set');
  S.deleteSet(first.id);
  ok(S.mutantName(second, 'nippel') === 'Ada' && S.mutantName(second, 'zwick') === 'Ada', 'Nach dem Löschen gilt der nächste Name für beide Grundarten');
  S.loadAlienSets(mem());
}

// ================================================================ laying a set
console.log('—— Set legen');
{
  const st = mem();
  A.loadAliens(st);
  S.loadAlienSets(mem());
  let calls = 0; const stopA = A.onAliens(() => calls++);
  ok(S.applySet('zwick', 'vroktok') && six('zwick') === setSix('vroktok') && calls === 1, `Vroktok auf Kebo: alle sechs Plätze auf einmal (${six('zwick')}), ein Speichern`);
  ok(SPECIES.zwick.mods?.join() === S.setById('vroktok')!.mods.join() && JSON.parse(st.m.get(A.STORAGE_KEY)!).aliens.zwick.slots.kopf === 'hoerner', 'gilt in der Live-Tabelle und steht im Speicher');
  ok(S.wearsSet('zwick', 'vroktok') && !S.wearsSet('zwick', 'ghade'), 'Kebo „trägt“ Vroktok, nicht Ghade');
  // a place the set leaves empty is emptied
  S.applySet('zwick', 'gwobbler');
  ok(A.slotOf('zwick', 'kopf') === null && six('zwick') === setSix('gwobbler'), `Gwobbler hat keinen Kopf-Teil → der Kopf wird geleert (${six('zwick')})`);
  // the Gribber has factory slots: a set replaces them, an empty place of the set empties its own trait (saved as null)
  S.applySet('nippel', 'gwobbler');
  const np = A.patchOf('nippel').slots ?? {};
  ok(A.slotOf('nippel', 'kopf') === null && np.kopf === null && A.slotOf('nippel', 'koerper') === 'schwabbel', 'Gribber: Werks-Kopf (Hypnoaugen) wird geleert und als „leer“ gespeichert, Körper Schwabbelleib');
  S.applySet('nippel', 'uizuzu');
  ok(six('nippel') === setSix('uizuzu'), `Uizuzu auf Gribber: ${six('nippel')}`);
  A.resetAlien('nippel');
  ok(A.modsOf('nippel').map((m) => m.id).join() === Object.values(A.FACTORY_SLOTS.nippel).join() && !A.isChanged('nippel'), 'Zurücksetzen der Art bringt die Werks-Plätze zurück');
  calls = 0;
  ok(S.applySetToAll('brutluk') === A.SPECIES_IDS.length && A.SPECIES_IDS.every((sp) => S.wearsSet(sp, 'brutluk')), `Brutluk auf alle ${A.SPECIES_IDS.length} Arten`);
  ok(!S.applySet('zwick', 'gibtsnicht') && S.applySetToAll('gibtsnicht') === 0 && S.wearsSet('zwick', 'brutluk'), 'unbekanntes Set: nichts passiert');
  ok(!A.setSlots('zwick', { kopf: 'flink' }) && S.wearsSet('zwick', 'brutluk'), 'setSlots mit einem Teil am falschen Platz: abgelehnt, nichts geändert');
  stopA();
  A.resetAll();
}

// ================================================================ own sets
console.log('—— Eigene Sets');
{
  const st = mem();
  S.loadAlienSets(st);
  A.loadAliens(mem());
  ok(S.allSets().length === S.FACTORY_SETS.length && S.ownSets().length === 0 && !st.m.has(S.SETS_KEY), 'ohne Speicher: nur die Werks-Sets');
  A.setSlot('panzer', 'kopf', 'kreisch'); A.setSlot('panzer', 'ruecken', 'kamm'); A.setSlot('panzer', 'fuesse', 'trampel');
  const r = S.saveSetFrom('panzer', '  Tzrak <b>  ');
  ok(typeof r === 'object' && r.name === 'Tzrak b' && r.own && r.mods.join() === 'kreisch,kamm,trampel' && r.id === 'eigen-1', `Plätze von Peckmo als eigenes Set: „${typeof r === 'object' ? r.name : r}“ (${typeof r === 'object' ? r.mods.join() : ''}), Name bereinigt`);
  ok(st.m.has(S.SETS_KEY) && JSON.parse(st.m.get(S.SETS_KEY)!).own[0].mods.length === 3, 'steht im Speicher');
  ok(typeof S.saveSetFrom('zwick', 'Leer') === 'string', 'Art mit sechs leeren Plätzen: kein Set, ein Satz warum');
  ok(typeof S.saveSetFrom('panzer', '   ') === 'string' && typeof S.saveSetFrom('panzer', 'vroktok') === 'string' && typeof S.saveSetFrom('panzer', 'tzrak B') === 'string', 'ohne Namen / Name eines Werks-Sets / doppelter Name: abgelehnt');
  // read again from the same storage
  const again = S.loadAlienSets(st);
  ok(again.length === S.FACTORY_SETS.length + 1 && S.setById('eigen-1')?.name === 'Tzrak b', 'neu geladen: das eigene Set ist wieder da');
  S.applySet('zwick', 'eigen-1');
  ok(six('zwick') === '–,–,–,–,–,–'.split(',').map((x, i) => [A.slotOf('panzer', A.SLOT_IDS[i]) ?? x][0]).join(','), 'eigenes Set auf Kebo gelegt: gleiche sechs Plätze wie Peckmo');
  ok(S.renameSet('eigen-1', 'Tzrak') === '' && S.setById('eigen-1')!.name === 'Tzrak' && JSON.parse(st.m.get(S.SETS_KEY)!).own[0].name === 'Tzrak', 'umbenannt und gespeichert');
  ok(S.renameSet('vroktok', 'X') !== '' && S.setById('vroktok')!.name === 'Vroktok' && S.renameSet('eigen-1', '') !== '' && S.renameSet('eigen-1', 'Ghade') !== '', 'Werks-Set umbenennen / leerer / vergebener Name: abgelehnt');
  ok(!S.deleteSet('vroktok') && !!S.setById('vroktok'), 'Werks-Set lässt sich nicht löschen');
  ok(S.deleteSet('eigen-1') && !S.setById('eigen-1') && !st.m.has(S.SETS_KEY) && six('zwick').includes('kreisch'), 'eigenes Set gelöscht (Speicher leer), Kebo behält, was er trägt');
  // limit
  for (let i = 0; i < S.SET_LIMITS.own; i++) S.saveSet(`Set ${i}`, ['helm']);
  ok(S.ownSets().length === S.SET_LIMITS.own && typeof S.saveSet('eins zu viel', ['helm']) === 'string', `höchstens ${S.SET_LIMITS.own} eigene Sets`);
  // broken storage falls back to the factory
  const broken = (text: string) => { const b = mem(); b.m.set(S.SETS_KEY, text); return S.loadAlienSets(b).length; };
  ok([ '{kaputt', 'null', '"x"', '[]', '{"v":2,"own":[{"name":"A","mods":["helm"]}]}', '{"v":1,"own":"x"}', '{"v":1,"own":[null,1,"a",{"name":"","mods":["helm"]},{"name":"B","mods":[]},{"name":"C","mods":["quatsch"]}]}' ]
    .every((t) => broken(t) === S.FACTORY_SETS.length), 'kaputter / fremder / alter Speicher: nur die Werks-Sets, kein Fehler');
  const mixed = mem();
  mixed.m.set(S.SETS_KEY, JSON.stringify({ v: 1, own: [{ id: 'vroktok', name: 'Gut', colour: 'rot', mods: ['helm', 'hoerner', 'flink', 'quatsch'] }, { id: 'eigen-1', name: 'Zwei', mods: ['gift'] }, { id: 'eigen-1', name: 'Drei', mods: ['wut'], colour: '#ABCDEF' }] }));
  S.loadAlienSets(mixed);
  const own = S.ownSets();
  ok(own.length === 3 && new Set(own.map((s) => s.id)).size === 3 && !own.some((s) => s.id === 'vroktok') && own[0].mods.join() === 'helm,flink' && /^#[0-9a-f]{6}$/.test(own[0].colour) && own[2].colour === '#abcdef',
    `halb kaputt: Gültiges bleibt, Kennungen neu und eindeutig, ein Teil je Platz, Farbe geprüft (${own.map((s) => `${s.id}:${s.mods.join('+')}`).join(' ')})`);
  S.loadAlienSets(mem());
  A.resetAll();
}

// ================================================================ encounters: the setting
console.log('—— Begegnungen: Einstellung');
{
  const F = E.FACTORY.encounters;
  const on = F.filter((e) => e.setMutant.on);
  ok(on.length >= 2 && on.length <= 3 && on.every((e) => e.setMutant.chance >= 8 && e.setMutant.chance <= 12 && e.setMutant.sets.length > 0 && e.setMutant.sets.every((id) => S.setById(id))),
    `Werk: Set-Mutanten in ${on.map((e) => `${e.name} (${e.setMutant.chance} %: ${e.setMutant.sets.map((id) => S.setById(id)!.name).join(', ')})`).join(', ')}`);
  ok(F.every((e) => JSON.stringify(E.sanitize(JSON.parse(JSON.stringify(E.FACTORY))).encounters.find((x) => x.id === e.id)!.setMutant) === JSON.stringify(e.setMutant)), 'Werk übersteht die Bereinigung');
  const old = JSON.parse(JSON.stringify(E.FACTORY)); for (const e of old.encounters) delete e.setMutant;
  ok(E.sameSet(E.sanitize(old), E.FACTORY), 'alter Speicher ohne Set-Mutanten: bekommt die Werks-Einstellung');
  const clean = (sm: unknown) => E.sanitize({ ...E.factorySet(), encounters: [{ ...E.blankEncounter(), id: 'x', setMutant: sm }] }).encounters[0].setMutant;
  ok(JSON.stringify(clean({ on: true, chance: 150, sets: ['Vroktok', 'vroktok', '<b>', 7, 'eigen-3'] })) === JSON.stringify({ on: true, chance: 100, sets: ['vroktok', 'b', 'eigen-3'] }), `Chance über 100 → 100, Kennungen bereinigt und einmal (${JSON.stringify(clean({ on: true, chance: 150, sets: ['Vroktok', 'vroktok', '<b>', 7, 'eigen-3'] }))})`);
  ok(clean({ on: 'ja', chance: -5 }).chance === 0 && clean({ on: 'ja' }).on === false && clean('quatsch').chance === 10 && clean({ chance: 12.6 }).chance === 13 && clean(undefined).sets.length === 0, 'Chance unter 0 → 0, Unsinn → aus / 10 %, ganze Prozent');
  ok(E.blankEncounter().setMutant.on === false && E.sanitize(E.sanitize({ ...E.factorySet() })) && E.sameSet(E.sanitize(E.sanitize(old)), E.sanitize(old)), 'neue Begegnung: aus; zweimal bereinigt = einmal');
  // the roll
  const r = rng(99);
  let calls = 0; const counted = () => { calls++; return r(); };
  const enc = (on: boolean, chance: number) => ({ setMutant: { on, chance, sets: [] } });
  const n = 4000;
  let zero = 0, full = 0, off = 0, ten = 0; const where = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (E.rollSetMutant(enc(true, 0), 5, counted) >= 0) zero++;
    if (E.rollSetMutant(enc(false, 100), 5, counted) >= 0) off++;
  }
  ok(zero === 0 && off === 0 && calls === 0, `0 % und „aus“: nie einer – und kein Würfel wird dafür geworfen (${calls} Würfe)`);
  for (let i = 0; i < n; i++) { const k = E.rollSetMutant(enc(true, 100), 5, r); if (k >= 0 && k < 5) { full++; where.add(k); } }
  for (let i = 0; i < n; i++) if (E.rollSetMutant(enc(true, 10), 5, r) >= 0) ten++;
  ok(full === n && where.size === 5, `100 %: immer genau einer, jeder der 5 Plätze kommt vor`);
  ok(Math.abs(ten / n - 0.1) < 0.02, `10 %: ${(ten / n * 100).toFixed(1)} % von ${n} Begegnungen`);
  ok(E.rollSetMutant(enc(true, 100), 0, r) === -1, 'Begegnung ohne Gegner: keiner');
}

// ================================================================ encounters: in the fight
console.log('—— Set-Mutanten im Kampf');
{
  A.loadAliens(mem());
  S.loadAlienSets(mem());
  /** stage 1 with one beetle, after it only this encounter, stage 2 with one beetle, no swarm */
  const tiny = (patch: Partial<EncDef>): ReturnType<typeof E.factorySet> => {
    const s = E.factorySet();
    s.encounters = [{ ...JSON.parse(JSON.stringify(E.FACTORY.encounters[0])), ...patch, id: 'probe', on: true, weight: 10 }];
    s.maps.moosmond.stages = [
      { id: 'a', name: 'A', groups: [{ x: 8, z: -2, list: ['zwick'], level: 1 }], guardians: [], after: { on: true, pool: [] } },
      { id: 'b', name: 'B', groups: [{ x: -8, z: -12, list: ['zwick'], level: 1 }], guardians: [], after: { on: false, pool: [] } },
    ];
    s.maps.moosmond.finale.swarm = [];
    return s;
  };
  const toEncounter = (sim: InstanceType<typeof Sim>) => {
    for (const e of sim.enemies) e.alive = false;
    const b = sim.main; b.hp = b.max = 1e6;
    let n = -1;
    for (let i = 0; i < 900; i++) {
      b.cds.tackle = 1e9;
      sim.step(1 / 60);
      for (const q of sim.events.splice(0)) if (q.e === 'encounter') n = q.n;
      if (n > 0 && sim.enemies.filter((e) => e.wave === sim.wave && !e.mini && !e.dummy).length >= n) break;
    }
    return sim.enemies.filter((e) => e.wave === sim.wave && !e.mini && !e.dummy).sort((a, b) => a.id - b.id);
  };
  const enemies = [{ sp: 'zwick' as const, n: 3, level: 2 as const }, { sp: 'panzer' as const, n: 2, level: 2 as const }];
  const allowed = ['vroktok', 'ghade'];
  let exactly = 0, wrong: string[] = [], zeroSeen = 0, names = new Set<string>(), setsSeen = new Set<string>(), streamSame = 0;
  const seeds = 24;
  for (let seed = 1; seed <= seeds; seed++) {
    const withSets = toEncounter(new Sim(seed, { set: tiny({ enemies, perEnemy: 1, setMutant: { on: true, chance: 100, sets: allowed } }) }));
    const without = toEncounter(new Sim(seed, { set: tiny({ enemies, perEnemy: 1, setMutant: { on: true, chance: 0, sets: allowed } }) }));
    const muts = withSets.filter((e) => e.unique?.set);
    if (muts.length === 1) exactly++;
    zeroSeen += without.filter((e) => e.unique?.set).length;
    for (const m of muts) {
      const set = S.setById(m.unique!.set!.id);
      names.add(m.unique!.name); setsSeen.add(m.unique!.set!.id);
      if (!set || !allowed.includes(set.id)) wrong.push(`Seed ${seed}: Set ${m.unique!.set!.id}`);
      else if ((m.def.mods ?? []).join() !== set.mods.join() || !(m.def.mods ?? []).every((id) => set.mods.includes(id))) wrong.push(`Seed ${seed}: trägt ${m.def.mods?.join()}`);
      if (m.unique!.name !== S.mutantName(set!, m.sp) || m.unique!.set!.colour !== set!.colour) wrong.push(`Seed ${seed}: Name/Farbe ${m.unique!.name}`);
    }
    // the run's own dice are untouched: every other enemy is the same as without set mutants (kind and rolled changes)
    const sig = (l: Foe[], skip: number) => l.filter((e) => e.id !== skip).map((e) => `${e.sp}:${e.tune?.mods.join('+') ?? ''}`).join(' ');
    const mi = muts[0] ? withSets.indexOf(muts[0]) : -1;
    if (mi >= 0 && sig(withSets, muts[0].id) === sig(without, without[mi]?.id ?? -1)) streamSame++;
  }
  ok(exactly === seeds, `Chance 100 %: in ${exactly}/${seeds} Begegnungen genau ein Set-Mutant`);
  ok(zeroSeen === 0, 'Chance 0 %: nie einer');
  ok(!wrong.length && setsSeen.size === 2, `trägt nur Teile eines erlaubten Sets (ganz, nichts von der Art darunter), Name und Farbe des Sets (${[...names].slice(0, 4).join(', ')} …)${wrong.length ? ' – ' + wrong.slice(0, 3).join(' | ') : ''}`);
  ok(streamSame === seeds, `alle anderen Gegner genau wie ohne Set-Mutanten (${streamSame}/${seeds}: eigener Würfelstrom)`);
  // the same seed brings the same one
  const a = toEncounter(new Sim(7, { set: tiny({ enemies, setMutant: { on: true, chance: 100, sets: [] } }) })).map((e) => `${e.sp}:${e.unique?.name ?? ''}:${e.def.mods?.join('+') ?? ''}`).join(' ');
  const b = toEncounter(new Sim(7, { set: tiny({ enemies, setMutant: { on: true, chance: 100, sets: [] } }) })).map((e) => `${e.sp}:${e.unique?.name ?? ''}:${e.def.mods?.join('+') ?? ''}`).join(' ');
  ok(a === b && S.FACTORY_SETS.some((set) => a.includes(':' + set.name + ':')), 'gleicher Seed → gleicher Set-Mutant an gleicher Stelle');
  // a Gribber set mutant: its own traits do not stay underneath
  {
    const g = toEncounter(new Sim(3, { set: tiny({ enemies: [{ sp: 'nippel', n: 2, level: 2 }], mutations: [], setMutant: { on: true, chance: 100, sets: ['vroktok'] } }) }));
    const m = g.find((e) => e.unique?.set);
    ok(!!m && m.def.mods?.join() === S.setById('vroktok')!.mods.join() && m.unique!.name === 'Vroktok', `Gribber als Set-Mutant: nur das Set (${m?.def.mods?.join()}), „${m?.unique?.name}“`);
  }
  // tougher, more reward
  {
    const seed = 5;
    const set = tiny({ enemies: [{ sp: 'zwick', n: 2, level: 2 }], mutations: [], perEnemy: 0, setMutant: { on: true, chance: 100, sets: ['brutluk'] } });
    const sim = new Sim(seed, { set });
    const foes = toEncounter(sim);
    const m = foes.find((e) => e.unique?.set)!, plain = foes.find((e) => !e.unique)!;
    const kill = (s: InstanceType<typeof Sim>, e: Foe) => { (s as unknown as { kill(e: Foe): void }).kill(e); return s.events.splice(0).find((q) => q.e === 'kill' && q.id === e.id) as { xp: number; dna: number; set?: string; unique?: string } | undefined; };
    const km = kill(sim, m), kp = kill(sim, plain);
    ok(!!m && m.max >= plain.max * S.SET_MUTANT.hpMul && m.r > plain.r * 1.1, `zäher: ${m.max} Leben statt ${plain.max} (×${S.SET_MUTANT.hpMul}, dazu Brutluks Platten), größer`);
    ok(!!km && !!kp && km.xp >= kp.xp * 2 && km.dna >= kp.dna + S.SET_MUTANT.dna && km.set === S.setById('brutluk')!.colour && km.unique === m.unique!.name, `mehr Belohnung: ${km?.xp} statt ${kp?.xp} Erfahrung, ${km?.dna} statt ${kp?.dna} DNA; das Sieg-Ereignis trägt Name und Farbe`);
    ok(m.aggro && m.tune?.whole === true && m.unique?.lead !== true, 'kommt wach wie die anderen, ist kein Anführer');
  }
  // the factory: in many runs about the chance, never more than one per encounter (encounters-check plays whole runs)
  {
    let encs = 0, withOne = 0, more = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = tiny(JSON.parse(JSON.stringify(E.FACTORY.encounters.find((e) => e.id === 'panzerkolonne')!)));
      const foes = toEncounter(new Sim(seed, { set: s }));
      const k = foes.filter((e) => e.unique?.set).length;
      encs++; if (k === 1) withOne++; if (k > 1) more++;
    }
    ok(more === 0 && withOne / encs > 0.05 && withOne / encs < 0.16, `Werk Panzerkolonne (10 %): ${withOne} von ${encs} Begegnungen mit Set-Mutant, nie zwei`);
  }
}

// ================================================================ the workshop's set bar
console.log('—— Werkstatt: Set-Leiste');
{
  A.loadAliens(globalThis.localStorage as Storage);
  A.resetAll();
  S.loadAlienSets(globalThis.localStorage as Storage);
  const { Hud } = await import('../src/ui/hud.ts');
  const { Lobby } = await import('../src/ui/lobby.ts');
  const audio = { sfxOn: true, musicOn: false, volume: 0.8, context: null, played: [] as unknown[], play(...a: unknown[]) { this.played.push(a); }, setSfx() {}, setMusic() {}, setVolume() {}, unlock() {} };
  const fx = new Proxy({}, { get: () => () => {} });
  const art = { hero: 'h.png', heroWith: () => 'h2.png', speciesWith: (sp: string, mods: unknown) => `sp-${sp}-${JSON.stringify(mods)}.png`, species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' }, part: {} };
  const app = new FakeEl('div'); dom.body.appendChild(app);
  const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
  const hud = Object.create(Hud.prototype) as Record<string, unknown>;
  Object.assign(hud, { root: hudRoot, fx, audio, art, h: { start() {}, heal() {}, split() {}, command() {}, pause() {}, speed() {}, restart() {}, quality() {}, lobby() {} }, overlay: null, unmount: null, sim: undefined, refs: {}, buildKey: '' });
  hud.lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm() {}, settings() {}, help() {}, page() {} } });
  const werk = () => app.children.filter((x) => x.classList.contains('overlay') && !x.classList.contains('leave')).find((x) => !!x.querySelector('.werk'))!;
  const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
  const err = console.error; console.error = () => {};
  try { (hud.workshop as () => void).call(hud); } finally { console.error = err; }
  let w = werk();
  q(w, '[data-more="zwick"]').click();
  w = werk();
  const cards = w.querySelectorAll('[data-ws-card]');
  ok(!!w.querySelector('[data-wsets]') && cards.length === S.allSets().length, `„Genauer“ von Kebo: Set-Leiste mit ${cards.length} Karten`);
  const vk = q(w, '[data-ws-card="vroktok"]');
  ok(vk.querySelectorAll('svg').length === 6 && vk.textContent.includes('Vroktok') && vk.textContent.includes('Hörner') && !!vk.querySelector('[data-ws="ask-all"]') && !vk.querySelector('[data-ws="ask-del"]'), 'Karte: Name, sechs Platz-Zeichen, Teile, „Auf alle Arten“, kein Löschen beim Werks-Set');
  q(w, '[data-ws="apply"][data-id="vroktok"]').click();
  ok(six('zwick') === setSix('vroktok') && q(w, '[data-ws-card="vroktok"]').classList.contains('on') && q(w, '[data-hint]').textContent.includes('Vroktok'), 'Antippen: Vroktok liegt auf Kebo, Karte markiert, Hinweis unten');
  ok(q(w, '[data-al-knopf="slot:kopf"]').textContent.includes('Hörner'), 'die Platz-Listen darunter zeigen die neuen Teile');
  ok(JSON.parse(store.get(A.STORAGE_KEY)!).aliens.zwick.slots.wut === undefined && JSON.parse(store.get(A.STORAGE_KEY)!).aliens.zwick.slots.spezial === 'wut', 'gespeichert');
  // on all, with a question
  q(w, '[data-ws="ask-all"][data-id="ghade"]').click();
  ok(!!w.querySelector('.ws-ask') && A.SPECIES_IDS.filter((sp) => S.wearsSet(sp, 'ghade')).length === 0, '„Auf alle Arten“ fragt erst');
  q(w, '[data-ws="no"]').click();
  ok(!w.querySelector('.ws-ask') && !S.wearsSet('falter', 'ghade'), '„Nein“: nichts geändert');
  q(w, '[data-ws="ask-all"][data-id="ghade"]').click();
  q(w, '[data-ws="all"][data-id="ghade"]').click();
  ok(A.SPECIES_IDS.every((sp) => S.wearsSet(sp, 'ghade')), 'nach „Ja“: Ghade auf allen Arten');
  // save the six places as an own set
  A.setSlot('zwick', 'kopf', 'kreisch');
  const name = q(w, '[data-ws-name]') as unknown as FakeEl & { value: string };
  name.value = 'Kreischghade';
  name.dispatchEvent(new FakeEvent('input', { bubbles: true }));
  q(w, '[data-ws="save"]').click();
  const mine = S.ownSets()[0];
  ok(!!mine && mine.name === 'Kreischghade' && mine.mods[0] === 'kreisch' && !!w.querySelector(`[data-ws-card="${mine?.id}"]`) && store.has(S.SETS_KEY), 'eigenes Set gespeichert und hinten in der Reihe');
  q(w, `[data-ws="ren"][data-id="${mine.id}"]`).click();
  const ren = q(w, '[data-ws-ren]') as unknown as FakeEl & { value: string };
  ren.value = 'Kreeghade';
  ren.dispatchEvent(new FakeEvent('input', { bubbles: true }));
  q(w, `[data-ws="ren-ok"][data-id="${mine.id}"]`).click();
  ok(S.setById(mine.id)?.name === 'Kreeghade' && q(w, `[data-ws-card="${mine.id}"]`).textContent.includes('Kreeghade'), 'umbenannt');
  q(w, `[data-ws="ask-del"][data-id="${mine.id}"]`).click();
  q(w, `[data-ws="del"][data-id="${mine.id}"]`).click();
  ok(!S.setById(mine.id) && !w.querySelector(`[data-ws-card="${mine.id}"]`) && !store.has(S.SETS_KEY), 'gelöscht (nach Rückfrage)');
  q(w, '[data-reset="zwick"]').click();
  ok(!A.isChanged('zwick') && !q(w, '[data-ws-card="ghade"]').classList.contains('on'), 'Zurücksetzen der Art wie bisher; die Karte ist nicht mehr markiert');
  (hud.close as () => void)?.call(hud);
  A.resetAll();
}

// ================================================================ the encounter page
console.log('—— GM-Begegnungen: Set-Mutant');
{
  E.loadEncounters(globalThis.localStorage as Storage);
  E.resetEncounters();
  const { mountGmBegegnungen } = await import('../src/ui/gmbegegnungen.ts');
  const audio = { play() {} };
  const fx = new Proxy({}, { get: () => () => {} });
  const root = new FakeEl('div'); root.className = 'overlay gm gm-beg'; dom.body.appendChild(root);
  const stop = mountGmBegegnungen(root as unknown as HTMLElement, { audio: audio as never, fx: fx as never, back: () => {} });
  const q = (sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
  const sm = () => E.currentSet().encounters.find((e) => e.id === 'mutierte-jaeger')!.setMutant;
  q('[data-act="tab"][data-v="pool"]').click();
  q('[data-act="toggle"][data-key="e:mutierte-jaeger"]').click();
  ok(q('[data-act="setm-on"][data-t="e:mutierte-jaeger"]').getAttribute('aria-checked') === 'true' && !!root.querySelector('[data-rg="setChance|e:mutierte-jaeger"]'), 'Mutierte Jäger: Schalter „Seltener Set-Mutant“ an, Regler für die Chance');
  q('[data-act="setm-test"][data-t="e:mutierte-jaeger"]').click();
  ok(sm().chance === 100 && sm().on, 'Zum Testen: 100 %');
  q('[data-act="setm-werk"][data-t="e:mutierte-jaeger"]').click();
  ok(sm().chance === 10, 'Werk: zurück auf 10 %');
  q('[data-act="toggle"][data-key="sm:mutierte-jaeger"]').click();
  ok(root.querySelectorAll('[data-act="setm-set"]').length === S.allSets().length, 'Liste „Mögliche Sets“ mit allen Sets');
  q('[data-act="setm-set"][data-v="ghade"]').click();
  ok(sm().sets.includes('ghade') && sm().sets.length === 4, 'Ghade dazu angehakt');
  q('[data-act="setm-set"][data-v="ghade"]').click();
  q('[data-act="setm-all"]').click();
  ok(sm().sets.length === 0 && root.textContent.includes('alle'), '„Alle Sets erlauben“: keine Haken = alle');
  q('[data-act="setm-on"][data-t="e:mutierte-jaeger"]').click();
  ok(!sm().on && !root.querySelector('[data-rg="setChance|e:mutierte-jaeger"]'), 'ausgeschaltet: Regler weg');
  ok(E.sameSet(E.sanitize(E.currentSet()), E.currentSet()), 'gespeicherter Stand ist gültig');
  stop();
  E.resetEncounters();
}

// ================================================================ files
{
  const css = read('src/ui/werksets.css'), ts = read('src/ui/werksets.ts');
  const used = [...new Set([...ts.matchAll(/class="([^"$]+)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('ws-')))];
  const missing = used.filter((c) => !css.includes(`.${c}`));
  ok(!missing.length && (css.match(/\{/g) ?? []).length === (css.match(/\}/g) ?? []).length, `werksets.css: ${used.length} Klassen gestaltet, Klammern stimmen${missing.length ? ' – fehlt: ' + missing.join(', ') : ''}`);
  ok(read('src/main.ts').includes('loadAlienSets()'), 'main.ts lädt die eigenen Sets beim Start');
}

console.log(`\n${good} ok, ${bad} falsch`);
process.exit(bad ? 1 : 0);
