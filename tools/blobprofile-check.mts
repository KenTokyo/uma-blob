/** The character editor (Gespräch 1, step 4): src/game/blobprofile.ts, its effect in sim.ts and src/creatures/blob.ts, and the GM page
 * src/ui/gmcharakter.ts – run in Node, on the small stand-in for the browser (tools/minidom.mts).
 *  - data: the factory is exactly the blob of before (170 life, Tackle 1, 15 s / 26 s / 12 s …), only Heilen / Teilen off since Gespräch 10
 *    (`helpBlob()` = with both on); the fight values of a run are the hero's (UMA in Node, src/game/helden.ts) with the profile on top; hundreds of broken inputs never throw and
 *    always give a clean profile (in its limits, sanitize twice = once); storage, reset, export / import, listeners
 *  - fight: a run with the factory profile is the same run as one without it (same seed → same fight); start values, parts, perks,
 *    mutations and abilities do what they say; extreme profiles (all at the lower / upper limit, every mutation, random ones) play
 *    headless for minutes without NaN, without an error
 *  - picture: the blob's look (colours, gloss, rim, 1–5 eyes, size, wobble) without NaN, the factory look as before, freed again
 *  - page: builds, every control changes the saved profile as it should – numbers are regler (src/ui/gmregler.ts: drag with mouse and
 *    finger, a page scroll does not move them, plus/minus and holding, typing with comma / point / unit, limits with a note, double tap =
 *    factory, locked while an ability is off), colours and part levels are lists (sheet, Esc) –, reset with a question, export / import,
 *    3D preview missing here (no WebGL in Node) → a short line instead; closed, nothing listens and nothing runs; the way in and out
 *    through the HUD (tile "Charakter" in the GM area); gmcharakter.css: braces, animations, every gc- class styled and used. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // the shared kit (spiel-kit, linked into node_modules) is TypeScript too; Node does not strip types there by itself
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;
// three may complain about the missing WebGL once; that is expected here
const warn = console.warn, error = console.error;
const quiet = <T>(fn: () => T): T => { console.warn = () => {}; console.error = () => {}; try { return fn(); } finally { console.warn = warn; console.error = error; } };

const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = (globalThis as Record<string, unknown>).window as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add(t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem(t, f, o); };
}
const letGo = () => { for (const f of [...(winOn.get('pointerup') ?? [])]) f(new FakeEvent('pointerup')); };

const B = await import('../src/game/blobprofile.ts');
const data = await import('../src/game/data.ts');
const { Sim } = await import('../src/game/sim.ts');
const { rng } = await import('../src/core/math.ts');
const { HEROES, COMBAT, PART_HERO, PERK_HERO, GM_HERO } = await import('../src/game/helden.ts');
/** Gespräch 10: ohne Angabe kämpft in Node UMA; die erwarteten Kampfwerte kommen aus ihren Werten (helden.ts), nicht aus festen Zahlen */
const UMA = HEROES.uma.stats;
/** Grundschaden der Mutationen bei gegebenem STR / AGI (wie `heroValues`) */
const partBase = (str: number, agi: number) => PART_HERO.share * (str + agi) / 2;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
type Profile = ReturnType<typeof B.factoryBlob>;

// ================================================================ data
const F = B.factoryBlob();
ok(F.stats.hp === 170 && F.stats.dmg === 0 && F.stats.atk === 1 && F.stats.move === 1 && F.stats.krit === 0 && F.stats.def === 0, 'Werk: Leben 170, Schaden +0, Angriffstempo ×1, Lauftempo ×1, Krit +0, Verteidigung +0');
// Gespräch 10: im Werk sind Heilen und Teilen aus (die Zahlen bleiben wie bisher); helpBlob() ist das Werk mit beiden an
ok(!F.abilities.split && F.abilities.healCd === data.HEAL_CD && F.abilities.healAmount === data.HEAL_AMOUNT && F.abilities.splitCd === data.SPLIT_CD && F.abilities.splitTime === data.SPLIT_TIME,
  `Werk: Heilen ${data.HEAL_AMOUNT} Leben alle ${data.HEAL_CD} s (immer da); Teilen aus (alle ${data.SPLIT_CD} s, ${data.SPLIT_TIME} s lang)`);
{
  const H = B.helpBlob();
  ok(H.abilities.split && B.sameBlob({ ...H, abilities: { ...H.abilities, split: false } }, F) && B.sameBlob(B.sanitizeBlob(H), H),
    'helpBlob: das Werk, nur Teilen an (bleibt beim Bereinigen so)');
}
ok(B.PART_IDS.every((p) => F.parts[p] === (p === 'tackle' ? 1 : 0)) && B.PERK_IDS.every((p) => F.perks[p] === 0) && F.mods.length === 0, 'Werk: nur Tackle Stufe 1, keine Startwerte, keine Mutationen');
ok(F.look.skin === '#ff6a5c' && F.look.deep === '#a8125e' && F.look.heart === '#ffb62e' && F.look.eyes === 2 && F.look.gloss === 1 && F.look.size === 1 && F.look.eyeSize === 1 && F.look.wobble === 1, 'Werk: Farben, zwei Augen, Glanz/Größe/Wackeln ×1 wie bisher');
ok(B.sameBlob(B.sanitizeBlob(F), F) && B.isFactoryBlob(B.sanitizeBlob(JSON.stringify(F))) && Object.isFrozen(B.FACTORY_BLOB.look), 'Werk bleibt beim Bereinigen gleich (auch als Text), FACTORY_BLOB eingefroren');

/** every value in its place and its limits */
function validProfile(p: Profile): string | null {
  const nums: [string, number, B.FieldDef][] = [
    ...Object.entries(B.LOOK_FIELDS).map(([k, f]) => [`look.${k}`, (p.look as unknown as Record<string, number>)[k], f] as [string, number, B.FieldDef]),
    ...Object.entries(B.STAT_FIELDS).map(([k, f]) => [`stats.${k}`, (p.stats as Record<string, number>)[k], f] as [string, number, B.FieldDef]),
    ...Object.entries(B.ABILITY_FIELDS).map(([k, f]) => [`ab.${k}`, (p.abilities as unknown as Record<string, number>)[k], f] as [string, number, B.FieldDef]),
  ];
  for (const [k, v, f] of nums) if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min - 1e-9 || v > f.max + 1e-9) return `${k}=${v}`;
  for (const c of [p.look.skin, p.look.deep, p.look.heart]) if (!/^#[0-9a-f]{6}$/.test(c)) return `Farbe ${c}`;
  for (const id of B.PART_IDS) { const l = p.parts[id]; if (!Number.isInteger(l) || l < (id === 'tackle' ? 1 : 0) || l > B.PART_MAX) return `Teil ${id}=${l}`; }
  for (const id of B.PERK_IDS) { const l = p.perks[id]; if (!Number.isInteger(l) || l < 0 || l > B.PERK_MAX) return `Perk ${id}=${l}`; }
  if (!Array.isArray(p.mods) || p.mods.some((m) => !B.BLOB_MOD_IDS.includes(m)) || new Set(p.mods).size !== p.mods.length) return `Mutationen ${p.mods}`;
  if (typeof p.abilities.split !== 'boolean') return 'Schalter';
  if (Object.keys(p).sort().join() !== 'abilities,look,mods,parts,perks,stats,version' || p.version !== 1) return `Schlüssel ${Object.keys(p)}`;
  return null;
}
{
  const r = rng(99);
  const junk = (depth = 0): unknown => {
    const k = Math.floor(r() * 14);
    if (depth > 3) return k % 2 ? null : 'x';
    switch (k) {
      case 0: return null; case 1: return undefined; case 2: return NaN; case 3: return Infinity; case 4: return -1e12; case 5: return r() * 1000 - 500;
      case 6: return String(r() * 10); case 7: return '#GGHHII'; case 8: return '#AbC'; case 9: return [junk(depth + 1), junk(depth + 1)];
      case 10: return { __proto__: { x: 1 }, a: junk(depth + 1) }; case 11: return true; case 12: return 'leucht';
      default: return { look: junk(depth + 1), parts: junk(depth + 1), perks: junk(depth + 1), mods: junk(depth + 1), stats: junk(depth + 1), abilities: junk(depth + 1) };
    }
  };
  /** the factory with single values broken */
  const broken = (): unknown => {
    const p = JSON.parse(JSON.stringify(F)) as Record<string, Record<string, unknown>>;
    for (let i = 0; i < 4; i++) {
      const group = ['look', 'parts', 'perks', 'stats', 'abilities'][Math.floor(r() * 5)];
      const keys = Object.keys(p[group]);
      p[group][keys[Math.floor(r() * keys.length)]] = junk(2);
    }
    if (r() < 0.3) (p as Record<string, unknown>).mods = ['riese', 'riese', 'hypnoblick', 7, null, 'leucht'];
    if (r() < 0.2) (p as Record<string, unknown>).fremd = { tief: [1, 2, 3] };
    return r() < 0.3 ? JSON.stringify(p) : r() < 0.1 ? JSON.stringify(p).slice(0, 40) : p;
  };
  let threw = 0, invalid = 0, unstable = 0;
  const firstBad: string[] = [];
  for (let i = 0; i < 700; i++) {
    const raw = i % 2 ? junk() : broken();
    try {
      const a = B.sanitizeBlob(raw);
      const why = validProfile(a);
      if (why) { invalid++; if (firstBad.length < 3) firstBad.push(why); }
      if (!B.sameBlob(B.sanitizeBlob(JSON.parse(JSON.stringify(a))), a)) unstable++;
    } catch (e) { threw++; if (firstBad.length < 3) firstBad.push(String(e)); }
  }
  ok(threw === 0 && invalid === 0 && unstable === 0, `700 kaputte Eingaben: kein Absturz, immer ein gültiges Profil, zweimal bereinigt = einmal` + (firstBad.length ? ` – ${firstBad.join('; ')}` : ''));
  const odd = B.sanitizeBlob({ look: { skin: '#ABC', eyes: 9, size: '1.1', gloss: 0.33 }, stats: { hp: 173, krit: 0.031, dmg: -99 }, parts: { tackle: 0, schere: 2.6 }, mods: ['wut', 'glas', 'wut', 'hypnoblick'] });
  ok(odd.look.skin === '#aabbcc' && odd.look.eyes === 5 && odd.look.size === 1.1 && odd.look.gloss === 0.3 && odd.stats.hp === 170 && odd.stats.krit === 0.04 && odd.stats.dmg === -4
    && odd.parts.tackle === 1 && odd.parts.schere === 3 && odd.mods.join() === 'glas,wut',
  'Grenzen und Raster: #ABC → #aabbcc, 9 Augen → 5, Leben 173 → 170, Tackle nie aus, Schere 2,6 → 3, unbekannte Mutation fällt weg, doppelte einmal');
}
{
  // storage: what is saved, what not; reset; listeners; export / import; a broken stored text
  const mem = new Map<string, string>();
  const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
  mem.set(B.BLOB_KEY, '{kaputt');
  ok(B.isFactoryBlob(B.loadBlob(st)), 'gespeicherter Unsinn → Werk');
  let calls = 0;
  const stopL = B.onBlob(() => { calls++; });
  B.updateBlob((d) => { d.stats.hp = 250; d.mods.push('leucht'); });
  ok(B.currentBlob().stats.hp === 250 && JSON.parse(mem.get(B.BLOB_KEY)!).stats.hp === 250 && calls === 1, 'Änderung gespeichert (ab.blob.v1), Zuhörer gerufen');
  B.updateBlob(() => { throw new Error('nein'); });
  ok(B.currentBlob().stats.hp === 250 && calls === 1, 'ein Fehler beim Ändern lässt alles, wie es war');
  const text = B.exportBlob();
  B.resetBlob();
  ok(!mem.has(B.BLOB_KEY) && B.isFactoryBlob() && calls === 2, 'Zurücksetzen: Werk, nichts mehr gespeichert');
  B.importBlob(text);
  ok(B.currentBlob().stats.hp === 250 && B.currentBlob().mods.join() === 'leucht', 'Export → Import gibt dasselbe Profil');
  ok(B.isFactoryBlob(B.loadBlob(st)) === false && B.loadBlob(st).stats.hp === 250, 'beim nächsten Laden kommt es wieder');
  stopL();
  const before = calls;
  B.resetBlob();
  ok(calls === before, 'abgemeldeter Zuhörer wird nicht mehr gerufen');
  B.loadBlob(null);
}

// ================================================================ fight
const finite = (n: number) => typeof n === 'number' && Number.isFinite(n);
{
  // Gespräch 10: das Werk-Profil ändert den Helden nicht – es gelten UMAs Werte aus helden.ts
  const s = new Sim(7);
  const st = s.stats();
  ok(st.leben === UMA.hp && near(st.schaden, partBase(UMA.str, UMA.agi)) && st.tempo === 1 && st.vert === 0 && st.krit === UMA.crit && near(st.bew, COMBAT.speedBase * UMA.speed / 100) && s.main.hp === UMA.hp,
    `Werk = UMA: Leben ${st.leben}, Schaden ${st.schaden}, Tempo ${st.tempo}, Verteidigung ${st.vert}, Krit ${st.krit}, Lauftempo ${st.bew}`);
  ok([...s.parts].join() === 'tackle,1' && Object.values(s.perks).every((v) => v === 0), 'Werk = heute: nur Tackle 1, keine Startwerte');
  ok(!s.split() && s.blobs.length === 1, 'Teilen ist im Werk aus');
  s.main.hp = 40; s.events.length = 0;
  ok(s.heal() && s.healCd === data.HEAL_CD && s.main.hp === Math.min(s.main.max, 40 + data.HEAL_AMOUNT) && s.events.some((e) => e.e === 'heal' && e.amount === data.HEAL_AMOUNT),
    `Werk: Heilung gibt ${data.HEAL_AMOUNT} Leben und wartet ${data.HEAL_CD} s`);
  ok(!s.heal(), 'Heilung in der Abklingzeit tut nichts');
  // Teilen mit den Werk-Zahlen: über helpBlob()
  const h = new Sim(7, { blob: B.helpBlob() });
  h.main.hp = 50;
  ok(h.split() && h.splitLeft === data.SPLIT_TIME && h.blobs.length === 3, `Werk mit Hilfe: Teilen macht drei Blobs für ${data.SPLIT_TIME} s`);
  let merged = false;
  for (let i = 0; i < 60 * (data.SPLIT_TIME + 2) && !merged; i++) { h.step(1 / 60); merged = h.events.splice(0).some((e) => e.e === 'merge'); }
  ok(merged && Math.abs(h.splitCd - data.SPLIT_CD) < 1e-9, `Werk mit Hilfe: nach dem Zusammenfinden wartet Teilen ${data.SPLIT_CD} s`);
}
/** a run with simple help: picks the first offer, uses the special when ready, heals below half, splits when three are after it */
function play(sim: InstanceType<typeof Sim>, seconds: number, dt = 1 / 30) {
  let nan = '';
  for (let t = 0; t < seconds && !sim.over; t += dt) {
    sim.step(dt);
    sim.events.length = 0;
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    if (sim.specialReady) sim.useSpecial();
    const b = sim.main;
    if (b.hp / b.max < 0.5) sim.heal();
    if (sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (!nan) {
      for (const f of sim.blobs) if (![f.x, f.z, f.hp, f.max, f.kx, f.kz].every(finite)) nan = `Blob ${f.id} bei ${sim.time.toFixed(1)} s`;
      for (const e of sim.enemies) if (![e.x, e.z, e.hp, e.max].every(finite)) nan = `Gegner ${e.sp} bei ${sim.time.toFixed(1)} s`;
      for (const sh of sim.shots) if (![sh.x, sh.z, sh.dmg].every(finite)) nan = `Schuss bei ${sim.time.toFixed(1)} s`;
      if (!Object.values(sim.stats()).every(finite) || !finite(sim.healCd) || !finite(sim.splitCd)) nan = `Werte bei ${sim.time.toFixed(1)} s`;
    }
  }
  return nan;
}
const snap = (s: InstanceType<typeof Sim>) => JSON.stringify([s.time.toFixed(3), s.kills, s.xp, s.level, s.main.hp, s.main.max, s.enemies.map((e) => `${e.sp}${e.hp.toFixed(2)}`), [...s.parts], s.over]);
{
  const a = new Sim(11), b = new Sim(11, { blob: B.factoryBlob() });
  play(a, 120); play(b, 120);
  ok(snap(a) === snap(b), `Werk-Profil = ohne Profil: gleicher Seed, gleicher Kampf (120 s, ${a.kills} besiegt, Level ${a.level})`);
}
{
  const p = B.factoryBlob();
  p.stats = { hp: 300, dmg: 4, atk: 1.5, move: 1.2, krit: 0.2, def: 5 };
  p.parts.schere = 2; p.parts.panzer = 1; p.perks.leben = 2; p.perks.kraft = 1;
  const s = new Sim(3, { blob: p }), st = s.stats();
  // Gespräch 10: das Profil ist ein Zuschlag auf UMA (heroValues): Leben × 300/170 + Dicke Haut; Schaden-Bonus und Urkraft auf STR und AGI;
  // Verteidigung Profil + Panzer (4); Krit Grund + Profil + Schere
  const life = Math.round(UMA.hp * 300 / GM_HERO.hpBase) + 2 * PERK_HERO.leben;
  const dmg = partBase(UMA.str + PERK_HERO.kraft + 4, UMA.agi + PERK_HERO.kraft + 4);
  const krit = UMA.crit + 0.2 + PART_HERO.schereKrit;
  ok(st.leben === life && near(st.schaden, dmg) && near(st.tempo, 1.5) && st.vert === 5 + 4 && near(st.krit, krit) && near(st.bew, COMBAT.speedBase * UMA.speed / 100 * 1.2),
    `Startwerte wirken: Leben ${UMA.hp}×300/${GM_HERO.hpBase} + 2×${PERK_HERO.leben} = ${st.leben}, Schaden (STR/AGI +4 +${PERK_HERO.kraft}) ${st.schaden.toFixed(2)}, Angriffstempo ${st.tempo}, Verteidigung 5+4 = ${st.vert}, Krit ${Math.round(UMA.crit * 100)}+20+${Math.round(PART_HERO.schereKrit * 100)} (Schere) = ${Math.round(st.krit * 100)} %, Lauftempo ${st.bew.toFixed(2)}`);
  ok([...s.parts].map(([k, l]) => `${k}${l}`).join() === 'tackle1,schere2,panzer1' && s.perks.leben === 2 && s.main.hp === life, 'Start mit Schere 2 und Panzer 1, Dicke Haut 2, volles Leben');
  const o = s.offers();
  ok(o.length === 3 && !o.some((x) => x.kind === 'neu' && (x.part === 'schere' || x.part === 'panzer')), 'Level-up bietet keine Teile an, die schon da sind');
}
{
  const p = B.factoryBlob();
  p.abilities = { healAmount: 80, healCd: 8, split: false, splitCd: 10, splitTime: 5 };
  const s = new Sim(3, { blob: p });
  ok(!s.split() && s.blobs.length === 1, 'Teilen aus: der Knopf tut nichts');
  p.abilities.split = true;
  const s2 = new Sim(3, { blob: p });
  s2.main.hp = 10;
  ok(s2.heal() && s2.healCd === 8 && s2.main.hp === Math.min(s2.main.max, 10 + 80), 'Heilen: eigene Abklingzeit 8 s und 80 Leben');
  ok(s2.split() && s2.splitLeft === 5, 'Teilen: eigene Dauer 5 s');
  let merged = false;
  for (let i = 0; i < 60 * 7 && !merged; i++) { s2.step(1 / 60); merged = s2.events.splice(0).some((e) => e.e === 'merge'); }
  ok(merged && Math.abs(s2.splitCd - 10) < 1e-9, 'Teilen: eigene Abklingzeit 10 s');
}
{
  // the mutations, each on its own
  const with_ = (...mods: B.BlobModId[]) => { const p = B.factoryBlob(); p.mods = mods; return p; };
  ok(B.startMax(with_('platten', 'nippelbauch', 'glas')) === Math.round(170 * 1.5 * 1.25 * 0.7), `Panzerplatten × Nippelbauch × Glaskörper: Leben ${B.startMax(with_('platten', 'nippelbauch', 'glas'))}`);
  ok(new Sim(1, { blob: with_('flink') }).stats().bew === 3.5 * 1.35 && Math.abs(new Sim(1, { blob: with_('platten', 'riese') }).stats().bew - 3.5 * 0.8 * 0.9) < 1e-9, 'Flinke Füße schneller, Panzerplatten und Riesenwuchs langsamer');
  ok(B.dmgFactor(with_('glas', 'riese'), 1) === 1.5 * 1.25 && B.dmgFactor(with_('wut'), 0.2) === 1.5 && B.dmgFactor(with_('wut'), 0.5) === 1 && B.rageMove(with_('wut'), 0.2) === 1.35,
    'Glaskörper und Riesenwuchs schlagen härter; Wut erst unter 30 % Leben');
  ok(B.takenAfter(with_('dickhaut'), 10) === 7 && B.takenAfter(with_('dickhaut'), 2) === 1 && B.takenAfter(B.factoryBlob(), 10) === 10, 'Dicke Haut: 3 weniger, nie unter 1');
  const s = new Sim(5, { blob: with_('leucht') });
  s.main.hp = 50;
  for (let i = 0; i < 30; i++) s.step(1 / 30);
  ok(s.main.hp > 50 + s.main.max * 0.03 * 0.9 && s.main.hp <= s.main.max, `Leuchtkörper heilt von selbst (1 s: 50 → ${s.main.hp.toFixed(1)})`);
  // the same seed with "Riesenwuchs": more damage dealt in the same time
  const a = new Sim(9), b = new Sim(9, { blob: with_('riese', 'glas') });
  play(a, 40); play(b, 40);
  const sum = (x: InstanceType<typeof Sim>) => Object.values(x.damage).reduce((n, v) => n + (v ?? 0), 0);
  ok(sum(b) > sum(a), `Glaskörper + Riesenwuchs: mehr Schaden in 40 s (${sum(a)} → ${sum(b)})`);
}
{
  // extreme profiles: the lower and upper limits of everything, every mutation, random ones – minutes without NaN
  const lo = B.factoryBlob(), hi = B.factoryBlob();
  for (const [k, f] of Object.entries(B.STAT_FIELDS)) { (lo.stats as Record<string, number>)[k] = f.min; (hi.stats as Record<string, number>)[k] = f.max; }
  for (const [k, f] of Object.entries(B.LOOK_FIELDS)) { (lo.look as unknown as Record<string, number>)[k] = f.min; (hi.look as unknown as Record<string, number>)[k] = f.max; }
  for (const [k, f] of Object.entries(B.ABILITY_FIELDS)) { (lo.abilities as unknown as Record<string, number>)[k] = f.min; (hi.abilities as unknown as Record<string, number>)[k] = f.max; }
  lo.abilities.split = false;
  for (const id of B.PART_IDS) hi.parts[id] = B.PART_MAX;
  for (const id of B.PERK_IDS) hi.perks[id] = B.PERK_MAX;
  hi.mods = [...B.BLOB_MOD_IDS];
  const allMods = B.factoryBlob(); allMods.mods = [...B.BLOB_MOD_IDS];
  const fast = B.helpBlob(); fast.abilities.healCd = 3; fast.abilities.splitCd = 5; fast.abilities.splitTime = 40;
  const r = rng(5);
  const random = Array.from({ length: 12 }, () => {
    const p = B.factoryBlob();
    for (const [k, f] of Object.entries(B.STAT_FIELDS)) (p.stats as Record<string, number>)[k] = f.min + r() * (f.max - f.min);
    for (const [k, f] of Object.entries(B.ABILITY_FIELDS)) (p.abilities as unknown as Record<string, number>)[k] = f.min + r() * (f.max - f.min);
    for (const id of B.PART_IDS) p.parts[id] = Math.floor(r() * 4);
    for (const id of B.PERK_IDS) p.perks[id] = Math.floor(r() * 6);
    p.mods = B.BLOB_MOD_IDS.filter(() => r() < 0.4);
    p.abilities.split = r() < 0.7;
    return B.sanitizeBlob(p);
  });
  const cases: [string, Profile][] = [['alles am Minimum', lo], ['alles am Maximum', hi], ['jede Mutation', allMods], ['kurze Abklingzeiten', fast], ...random.map((p, i) => [`Zufall ${i + 1}`, p] as [string, Profile])];
  const lines: string[] = [];
  let broken = 0;
  for (const [name, p] of cases) {
    try {
      const s = new Sim(17 + lines.length, { blob: p });
      const nan = play(s, 240);
      if (nan) broken++;
      lines.push(`${name}: ${s.over ?? 'läuft'} nach ${s.time.toFixed(0)} s, Level ${s.level}, ${s.kills} besiegt${nan ? ` ✗ NaN: ${nan}` : ''}`);
    } catch (e) { broken++; lines.push(`${name}: ✗ Fehler ${String(e)}`); }
  }
  ok(broken === 0, `${cases.length} extreme Profile, je bis zu 240 s kopflos: kein NaN, kein Fehler\n   ${lines.join('\n   ')}`);
}

// ================================================================ picture (no GPU here: the numbers the picture is made of)
{
  const { BlobView, DESIGN, inkOf } = await import('../src/creatures/blob.ts');
  const fighter = { id: 1, main: true, x: 0, z: 0, yaw: 0.4, r: 0.72, hp: 50, max: 100, alive: true, body: null, overlays: [] } as never;
  const fac = new BlobView(B.factoryBlob());
  const u = (fac as unknown as { mat: { uniforms: Record<string, { value: { r?: number; g?: number; b?: number; x?: number; y?: number; z?: number } | number }> } }).mat.uniforms;
  const col = (v: unknown) => { const c = v as { r: number; g: number; b: number }; return '#' + [c.r, c.g, c.b].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
  // Gespräch 11: the factory colours wear the design's red blob (docs/entwuerfe/gesamtlook-figuren.jpg), the outline is its warm ink
  ok(col(u.uSkin.value) === DESIGN.skin && col(u.uDeep.value) === DESIGN.deep && col(u.uHeart.value) === DESIGN.heart && u.uGloss.value === 1 && col(u.uRim.value) === col(inkOf(DESIGN.deep))
    && (fac as unknown as { eyes: unknown[] }).eyes.length === 2, 'Bild Werk: Farben des Leitbilds (roter Blob), warme Tinte als Rand, Glanz ×1, zwei Augen');
  let nan = '';
  const looks: Profile[] = [];
  for (const eyes of [1, 2, 3, 4, 5]) {
    const p = B.factoryBlob();
    p.look = { ...p.look, eyes, size: eyes % 2 ? 1.3 : 0.8, eyeSize: eyes % 2 ? 1.6 : 0.6, gloss: eyes % 2 ? 1.8 : 0.2, wobble: eyes % 2 ? 3 : 0.3, skin: '#123456', deep: B.deepFor('#123456'), heart: '#ffffff' };
    if (eyes === 5) { p.mods = ['riese']; for (const id of B.PART_IDS) p.parts[id] = 3; }
    looks.push(p);
  }
  for (const p of looks) {
    const v = new BlobView(p);
    v.setParts(new Map(B.startParts(p)));
    for (let i = 0; i < 90; i++) v.update(1 / 60, fighter, p.parts.fluegel > 0, null, 0);
    const n = (v as unknown as { eyes: { g: { position: { x: number; y: number; z: number }; scale: { x: number; y: number } } }[] }).eyes;
    if (n.length !== p.look.eyes) nan = `Augen ${n.length} statt ${p.look.eyes}`;
    for (const e of n) if (![e.g.position.x, e.g.position.y, e.g.position.z, e.g.scale.x, e.g.scale.y].every(finite)) nan = 'Auge NaN';
    if (![v.group.position.y, v.radius, v.height].every(finite)) nan = 'Körper NaN';
    v.group.traverse((o) => { if (![o.position.x, o.position.y, o.position.z, o.scale.x, o.scale.y, o.scale.z].every(finite)) nan = `Teil ${o.type} NaN`; });
    v.dispose();
  }
  ok(!nan, `Bild: 1–5 Augen, kleinste und größte Werte, alle Teile Stufe 3, Riesenwuchs – kein NaN, Augenzahl stimmt${nan ? ` – ${nan}` : ''}`);
  const big = looks[4], v = new BlobView(B.factoryBlob());
  for (let i = 0; i < 200; i++) v.update(1 / 60, fighter, false, null, 0);
  const r0 = v.radius;
  v.setLook(big);
  for (let i = 0; i < 200; i++) v.update(1 / 60, fighter, false, null, 0);
  ok(Math.abs(v.radius / r0 - 1.3 * 1.15) < 0.02 && (v as unknown as { eyes: unknown[] }).eyes.length === 5, `Bild: setLook zeigt sofort fünf Augen und wächst auf ×${(v.radius / r0).toFixed(2)} (1,3 × Riesenwuchs 1,15)`);
  ok(B.rimOf('#a8125e').join() === '0.3,0.03,0.24' && B.rimOf('#ffffff').every((x) => x > 0.4 && x < 0.43) && /^#[0-9a-f]{6}$/.test(B.deepFor('#ff00ff')), 'Rand: Werk wie bisher, sonst dunkler Schatten der Farbe; eigene Farbe bekommt einen Schatten');
}

// ================================================================ the page
const { mountGmCharakter } = await import('../src/ui/gmcharakter.ts');
B.loadBlob(globalThis.localStorage as Storage);
const SFX = [...read('src/audio/audio.ts').match(/const NAMES: Sfx\[\] = \[([^\]]*)\]/)![1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null as null | { state: string },
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx(v: boolean) { this.sfxOn = v; }, setMusic(v: boolean) { this.musicOn = v; }, setVolume(v: number) { this.volume = v; },
  unlock() { this.context = { state: 'running' }; },
};
const fx = new Proxy({}, { get: () => () => {} });
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
  part: { tackle: 't.png', schere: 'sc.png', fluegel: 'fl.png', panzer: 'pa.png', sporen: 'sp.png', fuehler: 'fu.png' },
};
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nothing for ${sel}`); return e; };
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;

const root = new FakeEl('div');
root.className = 'overlay gm gm-beg gm-char';
dom.body.appendChild(root);
let backs = 0, stop: () => void = () => {}, built = true;
try { stop = quiet(() => mountGmCharakter(root as unknown as HTMLElement, { audio: audio as never, fx: fx as never, art: art as never, back: () => { backs++; } })); }
catch (e) { built = false; console.error(e); }
ok(built, 'das Blatt „Charakter“ baut sich ohne Fehler');

const cur = () => B.currentBlob();
let actions = 0;
const invalid: string[] = [];
const valid = (what: string) => {
  actions++;
  const p = cur();
  const clean = B.sameBlob(B.sanitizeBlob(JSON.parse(JSON.stringify(p))), p) && !validProfile(p);
  const kept = store.get(B.BLOB_KEY);
  const stored = B.isFactoryBlob(p) ? kept === undefined : !!kept && B.sameBlob(JSON.parse(kept), p);
  if (!clean || !stored) invalid.push(`${what}${clean ? '' : ' (nicht sauber)'}${stored ? '' : ' (Speicher anders)'}`);
};
const tap = (sel: string, what = sel) => { const e = q(root, sel); e.click(); valid(what); return e; };
const press = (sel: string) => { q(root, sel).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 })); valid(`halten ${sel}`); };
const open = (s: string) => { if (!root.querySelector(`[data-card="${s}"].open`)) tap(`[data-act="toggle"][data-v="${s}"]`); };
const toast = () => q(root, '[data-toast]');
const winFire = (t: string, ev: FakeEvent) => { for (const f of [...(winOn.get(t) ?? [])]) f(ev); };
// ---- the shared controls (src/ui/gmregler.ts): a regler has the field as key (`look.size`), a list `body`, `heart`, `part|<id>`
const pm = (key: string, d: 1 | -1) => `[data-rg-pm="${key}"][data-rg-d="${d}"]`;
/** what the number field shows (after a new build it is in the attribute, under the finger in .value) */
const feld = (key: string) => { const f = q(root, `[data-rg-feld="${key}"]`); return f.value || f.getAttribute('value') || ''; };
/** type into a regler's number field and leave it (change) */
const typeNum = (key: string, v: string) => {
  const sel = `[data-rg-feld="${key}"]`;
  (q(root, sel) as unknown as { value: string }).value = v;
  q(root, sel).dispatchEvent(new FakeEvent('input'));
  q(root, sel).dispatchEvent(new FakeEvent('change'));
  valid(`Zahl ${key} = ${v}`);
};
/** two quick finger taps on the rail: back to the factory value */
let tapTime = 10_000;
const doubleTap = (key: string) => {
  tapTime += 5000;
  for (const t of [tapTime, tapTime + 200]) {
    q(root, `[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 8, button: 0, pointerType: 'touch', clientX: 90, clientY: 300, timeStamp: t }));
    winFire('pointerup', new FakeEvent('pointerup', { pointerId: 8, clientX: 90, clientY: 300, timeStamp: t + 60 }));
  }
  valid(`Doppeltipp ${key}`);
};
/** the rail of the stand-in is 100 px wide from x = 10: a share p of the rail is at x = 10 + 100 p */
const railX = (p: number) => 10 + 100 * p;
const down = (key: string, x: number, type: 'mouse' | 'touch', id = 4, y = 300) => q(root, `[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: id, button: 0, pointerType: type, clientX: x, clientY: y, timeStamp: (tapTime += 5000) }));
const move = (x: number, id = 4, y = 300) => winFire('pointermove', new FakeEvent('pointermove', { pointerId: id, clientX: x, clientY: y }));
const up = (x: number, id = 4, y = 300) => winFire('pointerup', new FakeEvent('pointerup', { pointerId: id, clientX: x, clientY: y }));
/** open a list (its button), give back the open sheet */
const openList = (key: string) => { tap(`[data-al-knopf="${key}"]`, `Liste ${key} auf`); return root.querySelector('.al-lage'); };
const choose = (key: string, v: string, what = `${key} = ${v}`) => { openList(key); tap(`.al-lage .al-ein[data-v="${v}"]`, what); };
const knopf = (key: string) => q(root, `[data-al-knopf="${key}"]`).textContent;
const NUM_KEYS = [...Object.keys(B.LOOK_FIELDS).map((k) => `look.${k}`), ...B.PERK_IDS.map((k) => `perk.${k}`), ...Object.keys(B.STAT_FIELDS).map((k) => `stat.${k}`), ...Object.keys(B.ABILITY_FIELDS).map((k) => `ab.${k}`)];

ok(q(root, 'h1').textContent === 'Charakter' && root.querySelectorAll('[data-back]').length === 2 && !!root.querySelector('.gm-console'), 'Kopf „Charakter“ mit Terminal-Zeile, zwei Wege zurück');
ok(root.querySelectorAll('.gc-card').length === 5 && !!root.querySelector('[data-card="look"].open'), 'fünf Bereiche (Aussehen, Körperteile, Mutationen, Werte, Fähigkeiten), Aussehen offen');
ok(!!root.querySelector('.gc-stage.gc-nogl') && q(root, '[data-cap]').textContent.includes('WebGL') && !root.querySelector('canvas'), 'ohne WebGL (Node): keine Vorschau, dafür eine Zeile – die Seite geht trotzdem');
ok(q(root, '[data-state]').textContent.includes('Werkseinstellung') && off(q(root, '[data-act="ask"][data-v="reset"]')), 'Anzeige „Werkseinstellung“, Zurücksetzen gesperrt');

// ---- look: colours are lists (with an own colour beside), numbers are regler
{
  const lookKeys = Object.keys(B.LOOK_FIELDS).map((k) => `look.${k}`);
  ok(lookKeys.every((k) => !!root.querySelector(`[data-rg="${k}"].gc-rg .rg-bahn[role="slider"]`) && !!root.querySelector(`[data-rg="${k}"] .rg-werk`))
    && !root.querySelector('[data-step]') && !root.querySelector('.gb-step') && !root.querySelector('.gb-seg') && !root.querySelector('.gc-sw'),
    `Aussehen: ${lookKeys.length} Zahlen als Regler (Schiene als Slider, Werk-Marke), keine alten Stepper, Segmente oder Farbfelder mehr`);
  ok(q(root, '[data-rg-bahn="look.size"]').getAttribute('title')!.includes('Werk: ×1') && feld('look.size') === '1' && q(root, '[data-rg="look.size"] .rg-vor').textContent === '×'
    && q(root, '[data-rg-bahn="look.eyes"]').getAttribute('aria-valuemin') === '1' && q(root, '[data-rg-bahn="look.eyes"]').getAttribute('aria-valuemax') === '5',
    'Regler: Werk und Grenzen aus LOOK_FIELDS (Größe ×1, Augen 1–5), Zahl mit „×“ davor');
}
{
  const sheet = openList('body');
  const opts = sheet?.querySelectorAll('.al-ein') ?? [];
  ok(opts.length === B.BODY_PALETTES.length && opts.every((o) => !!o.querySelector('.al-bild svg') && (o.querySelector('.al-bild')!.getAttribute('style') ?? '').includes('--f:') && (o.querySelector('small')?.textContent.length ?? 0) > 8)
    && q(sheet!, '.al-ein.sel').dataset.v === '0' && knopf('body').includes(B.BODY_PALETTES[0].name),
    `Körperfarbe: Liste mit ${B.BODY_PALETTES.length} Farben (Bild aus Haut und Schatten, Farbrand, Text), die Werksfarbe ist gewählt`);
  tap('.al-lage .al-ein[data-v="2"]', 'Körperfarbe Himmel');
}
ok(cur().look.skin === B.BODY_PALETTES[2].skin && cur().look.deep === B.BODY_PALETTES[2].deep && knopf('body').includes(B.BODY_PALETTES[2].name) && !root.querySelector('.al-lage') && q(root, '[data-state]').textContent.includes('Geändert'),
  'Körperfarbe gewählt (Haut und Schatten), die Liste schließt, der Knopf zeigt sie, „Geändert“');
choose('heart', '3', 'Herz Kirsche');
ok(cur().look.heart === B.HEART_COLOURS[3].c && knopf('heart').includes(B.HEART_COLOURS[3].name), 'Herzfarbe aus der Liste gewählt');
openList('heart');
q(root, '.al-lage .al-ein').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
ok(!root.querySelector('.al-lage') && cur().look.heart === B.HEART_COLOURS[3].c && backs === 0, 'Esc in einer offenen Liste schließt nur die Liste (nichts geändert, das Blatt bleibt)');
{
  const i = q(root, 'input[data-color="skin"]') as unknown as { value: string };
  i.value = '#33cc77';
  q(root, 'input[data-color="skin"]').dispatchEvent(new FakeEvent('input'));
  q(root, 'input[data-color="skin"]').dispatchEvent(new FakeEvent('change'));
  valid('eigene Farbe');
  const sheet = openList('body');
  ok(cur().look.skin === '#33cc77' && cur().look.deep === B.deepFor('#33cc77') && !!root.querySelector('.gc-own.sel') && knopf('body').includes('Eigene Farbe')
    && (sheet?.querySelectorAll('.al-ein') ?? []).length === B.BODY_PALETTES.length + 1 && q(sheet!, '.al-ein.sel').dataset.v === 'own',
    'eigene Körperfarbe mit passendem Schatten: „Eigene“ markiert, die Liste zeigt sie als gewählten Eintrag');
  tap('.al-lage .al-ein[data-v="own"]', 'Eigene noch mal');
  ok(cur().look.skin === '#33cc77' && !root.querySelector('.al-lage'), '… sie noch mal wählen ändert nichts');
}
press(pm('look.eyes', 1)); letGo();
ok(cur().look.eyes === 3 && feld('look.eyes') === '3', 'Augen: + → 3, das Feld zeigt es');
press(pm('look.eyes', 1)); clock.tick(1000); letGo();
ok(cur().look.eyes === 5 && off(q(root, pm('look.eyes', 1))), 'Augen gehalten: bis 5, dann ist + gesperrt');
press(pm('look.size', 1)); letGo();
ok(cur().look.size === 1.05 && q(root, '[data-rg="look.size"]').classList.contains('ab') && q(root, '[data-rg="look.size"]').textContent.includes('Werk: ×1') && feld('look.size') === '1,05',
  'Größe ×1,05: Regler vom Werk weg markiert, die Zeile nennt den Werkwert');
press(pm('look.gloss', -1)); letGo();
ok(cur().look.gloss === 0.9, 'Glanz ×0,9');
typeNum('look.wobble', '2,5');
ok(cur().look.wobble === 2.5 && feld('look.wobble') === '2,5', 'Wackeln eintippen „2,5“ (Komma): ×2,5, gespeichert');
typeNum('look.wobble', '9');
ok(cur().look.wobble === B.LOOK_FIELDS.wobble.max && toast().dataset.tone === 'warn' && toast().textContent.includes('Höchstens ×3'), `Wackeln „9“: auf die Grenze ×3 gesetzt, mit Hinweis („${toast().textContent}“)`);
typeNum('look.eyeSize', '1.23');
ok(cur().look.eyeSize === 1.25, `Augengröße mit Punkt „1.23“: aufs Raster 0,05 → ×${cur().look.eyeSize}`);
typeNum('look.eyeSize', 'riesig');
ok(cur().look.eyeSize === 1.25 && toast().textContent.includes('keine Zahl'), 'keine Zahl eingetippt: nichts geändert, Hinweis');
doubleTap('look.wobble');
ok(cur().look.wobble === B.LOOK_FIELDS.wobble.def && toast().dataset.tone === 'good' && toast().textContent.includes('Werk'), 'Doppeltipp auf die Schiene: Wackeln zurück auf Werk ×1, mit Meldung');
q(root, pm('look.gloss', 1)).dispatchEvent(new FakeEvent('click', { detail: 0 })); valid('Tastatur');
ok(cur().look.gloss === 1, 'Tastatur (Klick ohne Zeiger) auf Plus: ein Schritt (Glanz ×1)');
q(root, '[data-rg-bahn="look.gloss"]').dispatchEvent(new FakeEvent('keydown', { key: 'End' })); valid('Taste Ende');
ok(cur().look.gloss === B.LOOK_FIELDS.gloss.max, 'Taste „Ende“ auf der Schiene: Glanz an die obere Grenze');
q(root, '[data-rg-bahn="look.gloss"]').dispatchEvent(new FakeEvent('keydown', { key: 'Home' })); valid('Taste Pos1');
press(pm('look.gloss', 1)); letGo();
ok(cur().look.gloss === 0.3, 'Pos1 = untere Grenze ×0,2, dann + → ×0,3');
typeNum('look.gloss', '0,9');
tap('[data-stage]', 'Vorschau antippen');
ok(audio.played.at(-1)?.[0] === 'pop', 'Vorschau antippen: ein „pop“ (ohne Vorschau ohne Fehler)');

// ---- parts: each part's start level is a list
open('parts');
ok(B.PART_IDS.every((id) => !!root.querySelector(`[data-al-knopf="part|${id}"]`)) && !root.querySelector('[data-act="part"]'), `Körperteile: ${B.PART_IDS.length} Listen „Stufe“, keine Segment-Knöpfe mehr`);
{
  const sheet = openList('part|schere');
  const opts = sheet?.querySelectorAll('.al-ein') ?? [];
  ok(opts.length === 4 && opts.map((o) => o.dataset.v).join() === '0,1,2,3' && q(sheet!, '.al-ein.sel').dataset.v === '0' && opts.every((o) => (o.querySelector('small')?.textContent.length ?? 0) > 5)
    && opts.filter((o) => o.dataset.v !== '0').every((o) => !!o.querySelector('.al-bild svg')) && q(sheet!, '.al-ein[data-v="2"] small').textContent.includes(data.PARTS.schere.up[0]),
    'Schere: Liste Aus/1/2/3 mit Wirkung je Stufe (Stufe 2 sagt, was sie bringt), „Aus“ gewählt');
  tap('.al-lage .al-ein[data-v="2"]', 'Schere 2');
}
ok((root.querySelector('[data-al="part|tackle"] .al-vorrat')?.querySelectorAll('.al-ein') ?? []).map((o) => o.dataset.v).join() === '1,2,3', 'Tackle: nur Stufe 1–3 zur Wahl (kann nicht aus)');
choose('part|tackle', '3', 'Tackle 3');
ok(cur().parts.schere === 2 && cur().parts.tackle === 3 && knopf('part|schere').includes('Stufe 2') && q(root, '[data-card="parts"] .gb-htxt small').textContent.includes('Schere 2'), 'Schere Stufe 2, Tackle Stufe 3, Knopf und Kopfzeile zeigen es');
ok(root.textContent.includes(data.PARTS.schere.up[0]), 'die Teil-Zeile sagt, was Stufe 2 bringt');
choose('part|schere', '0', 'Schere aus');
ok(cur().parts.schere === 0 && knopf('part|schere').includes('Aus'), 'Schere wieder aus');

// ---- mutations
open('mods');
ok(B.PERK_IDS.every((k) => !!root.querySelector(`[data-rg="perk.${k}"] .rg-werk`)) && q(root, '[data-rg="perk.tempo"] [data-rg-wort]').textContent === 'keine', 'Startwerte: Regler mit Werk-Marke, 0 heißt „keine“');
press(pm('perk.leben', 1)); letGo();
press(pm('perk.krit', 1)); clock.tick(2000); letGo();
ok(cur().perks.leben === 1 && cur().perks.krit === B.PERK_MAX && off(q(root, pm('perk.krit', 1))), `Startwerte: Dicke Haut 1, Scharfe Sinne gehalten bis ${B.PERK_MAX} (+ gesperrt)`);
tap('[data-act="mod"][data-v="riese"]', 'Riesenwuchs an');
tap('[data-act="mod"][data-v="leucht"]', 'Leuchtkörper an');
ok(cur().mods.join() === 'leucht,riese' && root.querySelectorAll('[data-act="mod"].on').length === 2 && root.querySelectorAll('[data-act="mod"]').length === B.BLOB_MOD_IDS.length, `Mutationen an (${B.BLOB_MOD_IDS.length} zur Wahl, mit Wirkungstext)`);
tap('[data-act="mod"][data-v="riese"]', 'Riesenwuchs aus');
ok(cur().mods.join() === 'leucht', 'Mutation wieder aus');

// ---- values
open('stats');
// Leben mit der Maus ziehen: der Wert folgt (gespeichert), die Seite baut sich erst beim Loslassen neu
{
  const sumBefore = q(root, '.gc-sum').textContent, pane = q(root, '[data-pane]'), rg0 = q(root, '[data-rg="stat.hp"]');
  down('stat.hp', railX(0.5), 'mouse');
  const mid = cur().stats.hp;
  move(railX(1.4));
  const top = cur().stats.hp;
  move(railX(0.25));
  valid('Leben ziehen');
  ok(mid === 320 && top === B.STAT_FIELDS.hp.max && cur().stats.hp === 180 && store.get(B.BLOB_KEY)?.includes('"hp":180') && feld('stat.hp') === '180'
    && q(root, '[data-rg="stat.hp"]') === rg0 && q(root, '.gc-sum').textContent === sumBefore && q(root, '[data-pane]') === pane,
    `Leben ziehen (Maus): 320 → ${top} (Grenze) → 180, jeder Schritt gespeichert, das Feld zieht mit, die Seite baut sich NICHT neu`);
  up(railX(0.25));
  ok(q(root, '[data-rg="stat.hp"]') !== rg0 && q(root, '.gc-sum').textContent !== sumBefore && (winOn.get('pointermove') ?? []).length === 0, 'Loslassen: die Seite baut sich einmal neu („So startet dein Blob“ folgt), kein Fenster-Zuhörer übrig');
}
press(pm('stat.dmg', -1)); letGo();
ok(cur().stats.hp === 180 && cur().stats.dmg === -1 && q(root, '[data-rg="stat.dmg"] [data-rg-wort]').textContent === 'schwächer', 'Leben 180, Schaden −1 („schwächer“ am Regler)');
// Gespräch 10: Leben = UMA × 180/170 + eine Dicke Haut
const lifeNow = Math.round(UMA.hp * 180 / GM_HERO.hpBase) + PERK_HERO.leben;
ok(root.querySelectorAll('.gc-sum-i').length === 6 && !!root.querySelector('.gc-sum-i.up') && !!root.querySelector('.gc-sum-i.down') && q(root, '.gc-sum').textContent.includes(String(lifeNow)),
  `„So startet dein Blob“: sechs Werte aus einem echten Lauf, mehr/weniger markiert (Leben ${UMA.hp}×180/${GM_HERO.hpBase} + ${PERK_HERO.leben} = ${lifeNow})`);
press(pm('stat.krit', 1)); letGo();
ok(cur().stats.krit === 0.02 && feld('stat.krit') === '2' && q(root, '[data-rg="stat.krit"] .rg-einheit').textContent === '%' && q(root, '[data-rg-bahn="stat.krit"]').getAttribute('aria-valuetext') === '+2 %', 'Krit +2 %, in Prozent gezeigt (Feld „2“, Einheit %)');
typeNum('stat.krit', '14,4 %');
ok(cur().stats.krit === 0.14, `Krit eintippen „14,4 %“: aufs Raster 2 % → ${Math.round(cur().stats.krit * 100)} %`);
typeNum('stat.krit', '2');
// ein Finger, der die Seite senkrecht scrollt, verstellt nichts; seitwärts zieht er
{
  const k0 = cur().stats.krit;
  down('stat.krit', railX(0.2), 'touch', 5);
  move(railX(0.2) + 3, 5, 340);
  move(railX(0.9), 5, 380);
  winFire('pointercancel', new FakeEvent('pointercancel', { pointerId: 5 }));
  ok(cur().stats.krit === k0 && (winOn.get('pointermove') ?? []).length === 0, 'Finger senkrecht (die Seite scrollt): Krit bleibt, kein Zuhörer übrig');
  down('stat.krit', railX(0), 'touch', 6);
  move(railX(0.5), 6, 302);
  up(railX(0.5), 6, 302);
  valid('Krit ziehen (Finger)');
  ok(cur().stats.krit === 0.3, `Finger seitwärts: zieht, Krit auf ${Math.round(cur().stats.krit * 100)} % (Mitte der Schiene)`);
  typeNum('stat.krit', '2');
}

// ---- abilities
open('abil');
const ABK = ['ab.healAmount', 'ab.healCd', 'ab.splitCd', 'ab.splitTime'];
// Heilung ist immer da (Regler frei); Teilen ist im Werk aus – Regler gesperrt, der Satz sagt es; der GM schaltet es an
ok(!cur().abilities.split && ['ab.splitCd', 'ab.splitTime'].every((k) => q(root, `[data-rg="${k}"]`).classList.contains('aus') && off(q(root, pm(k, 1))) && off(q(root, `[data-rg-feld="${k}"]`)))
  && ['ab.healAmount', 'ab.healCd'].every((k) => !q(root, `[data-rg="${k}"]`).classList.contains('aus') && !off(q(root, pm(k, 1))))
  && root.textContent.includes('keinen Teil-Knopf') && q(root, '[data-card="abil"] .gb-htxt small').textContent.includes('Teilen aus'),
  'Werk: Heilung immer da (Regler frei), Teilen aus (zwei Regler gesperrt), Satz und Kopfzeile sagen es');
{
  const sc = cur().abilities.splitCd;
  press(pm('ab.splitCd', -1)); letGo();
  doubleTap('ab.splitCd');
  ok(cur().abilities.splitCd === sc, 'ein gesperrter Regler lässt sich nicht verstellen');
}
tap('[data-act="ab"][data-v="split"]', 'Teilen an');
ok(cur().abilities.split && ABK.every((k) => !q(root, `[data-rg="${k}"]`).classList.contains('aus') && !off(q(root, pm(k, 1)))), 'Teilen an: alle Regler frei');
press(pm('ab.healCd', -1)); letGo();
press(pm('ab.splitTime', 1)); letGo();
ok(cur().abilities.healCd === 29 && cur().abilities.splitTime === 13 && feld('ab.healCd') === '29' && q(root, '[data-rg="ab.healCd"] .rg-einheit').textContent === 's'
  && q(root, '[data-card="abil"] .gb-htxt small').textContent.includes('alle 29 s'), 'Heilen alle 29 s, Teilen 13 s lang (Einheit s), Kopfzeile zeigt es');
typeNum('ab.healAmount', '80');
ok(cur().abilities.healAmount === 80 && feld('ab.healAmount') === '80', 'Heilmenge in Leben eintippen „80“: 80 gespeichert');
typeNum('ab.splitCd', '2');
ok(cur().abilities.splitCd === B.ABILITY_FIELDS.splitCd.min && toast().textContent.includes('Mindestens 5 s'), 'Teilen-Abklingzeit „2“: auf die Grenze 5 s, mit Hinweis');
doubleTap('ab.splitCd');
doubleTap('ab.healAmount');
ok(cur().abilities.splitCd === B.ABILITY_FIELDS.splitCd.def && cur().abilities.healAmount === B.ABILITY_FIELDS.healAmount.def, 'Doppeltipp: Abklingzeit und Heilmenge zurück auf Werk');
ok(NUM_KEYS.every((k) => { const r = root.querySelector(`[data-rg-bahn="${k}"]`); const f = (k.startsWith('perk.') ? { min: 0, max: B.PERK_MAX } : (k.startsWith('look.') ? B.LOOK_FIELDS : k.startsWith('stat.') ? B.STAT_FIELDS : B.ABILITY_FIELDS)[k.split('.')[1] as never]) as { min: number; max: number }; return !!r && r.getAttribute('aria-valuemin') === String(f.min) && r.getAttribute('aria-valuemax') === String(f.max); }),
  `alle ${NUM_KEYS.length} Zahlen der Seite sind Regler mit den Grenzen aus blobprofile.ts`);
{
  const s = new Sim(2);
  ok(s.healCd === 0 && s.blob.abilities.healCd === 29 && s.blob.abilities.split && s.main.max === lifeNow && near(s.stats().schaden, partBase(UMA.str - 1, UMA.agi - 1)),
    'der nächste Lauf spielt mit dem Profil (Leben, Schaden-Bonus −1 auf STR/AGI, Abklingzeit)');
}

// ---- store
tap('[data-act="export"]', 'Text zeigen');
const io = () => q(root, '[data-io]') as unknown as { value: string; textContent: string };
const ioText = () => q(root, '[data-io]').textContent;
ok(ioText().includes('"leucht"') && ioText().includes('"healCd": 29'), 'Text zeigen: das Profil als Text');
const saved = B.exportBlob();
const typeIo = (v: string) => { io().value = v; q(root, '[data-io]').dispatchEvent(new FakeEvent('input')); };
typeIo('kein json');
tap('[data-act="import"]', 'Unsinn übernehmen');
ok(B.exportBlob() === saved && toast().dataset.tone === 'bad', 'Unsinn: nichts geändert, Hinweis');
typeIo('{"anders": 1}');
tap('[data-act="import"]', 'fremdes JSON');
ok(B.exportBlob() === saved && toast().textContent.includes('kein Blob'), 'JSON ohne Blob: nichts geändert');
typeIo(JSON.stringify({ stats: { hp: 9999, def: 3 }, mods: ['wut', 'quatsch'], fremd: 1 }));
tap('[data-act="import"]', 'fremden Blob übernehmen');
ok(cur().stats.hp === 600 && cur().stats.def === 3 && cur().mods.join() === 'wut' && toast().dataset.tone === 'warn', 'fremder Blob: übernommen und bereinigt (Leben 9999 → 600, Unbekanntes weg), mit Hinweis');
tap('[data-act="ask"][data-v="reset"]', 'Frage');
ok(!!root.querySelector('.gb-ask') && !B.isFactoryBlob(), 'Zurücksetzen fragt erst');
q(root, '.gb-ask').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
ok(!root.querySelector('.gb-ask') && backs === 0, 'Esc schließt erst die Frage, nicht die Seite');
tap('[data-act="ask"][data-v="reset"]');
tap('[data-act="no"]', 'Nein');
ok(!root.querySelector('.gb-ask') && !B.isFactoryBlob(), '„Nein, behalten“ lässt alles');
tap('[data-act="ask"][data-v="reset"]');
tap('[data-act="yes"][data-v="reset"]', 'Ja, zurück');
ok(B.isFactoryBlob() && !store.has(B.BLOB_KEY) && q(root, '[data-state]').textContent.includes('Werkseinstellung'), 'Ja: Werkseinstellung, nichts mehr gespeichert');

ok(invalid.length === 0, `jede der ${actions} Aktionen ließ ein gültiges, gespeichertes Profil zurück` + (invalid.length ? ` – nicht: ${invalid.join('; ')}` : ''));
ok(audio.played.every((p) => SFX.includes(String(p[0]))), `Klänge nur vorhandene: ${[...new Set(audio.played.map((p) => p[0]))].join(', ')}`);

// ---- closing
openList('part|schere');
press(pm('look.eyes', 1));
stop();
const eyes = cur().look.eyes;
clock.tick(5000);
ok(cur().look.eyes === eyes, 'ein beim Schließen gehaltener Knopf zählt nicht weiter');
ok(!root.querySelector('.al-lage'), 'eine beim Schließen offene Liste geht mit zu');
const html = q(root, '[data-pane]').innerHTML;
B.updateBlob((d) => { d.stats.hp = 300; });
ok(q(root, '[data-pane]').innerHTML === html, 'nach dem Schließen baut das Blatt nichts mehr (kein Zuhörer übrig)');
ok(['click', 'pointerdown', 'input', 'change', 'keydown', 'focusin'].every((t) => root.listenerCount(t) === 0) && ['keydown', 'pointerup', 'pointermove', 'pointercancel', 'blur', 'resize'].every((t) => dom.windowListeners(t) === 0) && clock.pending === 0,
  'am Ende lauscht nichts (Blatt und Fenster) und kein Zeitgeber läuft');
ok(backs === 0, 'kein ungewolltes Zurück');
B.resetBlob();
root.remove();

// ================================================================ the way in and out through the HUD
const gm = await import('../src/ui/gm.ts');
const { Lobby, GM_HOLD_MS } = await import('../src/ui/lobby.ts');
const { Hud } = await import('../src/ui/hud.ts');
store.clear();
const app = new FakeEl('div'); dom.body.appendChild(app);
const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
const handlers = { start() {}, heal() {}, split() {}, command() {}, pause() {}, speed() {}, restart() {}, quality() {}, lobby() {} };
const hud = Object.create(Hud.prototype) as Record<string, unknown> & InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;
Object.assign(priv, { root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: undefined, refs: {}, buildKey: '' });
priv.lobby = new Lobby({
  audio: audio as never, fx: fx as never, art: art as never,
  hooks: {
    start: () => (hud as unknown as { close(r: boolean): void }).close(false),
    gm: () => (priv.gm as () => void).call(hud),
    settings: () => (priv.settings as (b: boolean) => void).call(hud, true),
    help: () => (priv.help as () => void).call(hud),
    page: (id) => (priv.page as (id: string) => void).call(hud, id),
  },
});
const live = () => app.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
const area = () => live().find((c) => c.classList.contains('gm-area'));
const page = () => live().find((c) => c.classList.contains('gm-char'));
const lobbyOverlay = () => live().find((c) => c.classList.contains('lobby'));
const hold = () => { q(lobbyOverlay()!, '.lob-brand').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: 50, clientY: 20 })); clock.tick(GM_HOLD_MS + 10); };
hud.title(); clock.tick(4500);
ok(!lobbyOverlay()!.querySelector('[data-gm="charakter"]'), 'Lobby: für Spieler kein Weg zum Charaktereditor');
ok(await gm.gmTry('2580') === 'ok', 'Gerät entsperrt (Code 2580)');
hold();
const a = area();
const tile = a?.querySelector('button[data-gm="charakter"]');
ok(!!tile && tile.textContent.includes('Charakter') && !!a!.querySelector('[data-gm="werkstatt"]') && !!a!.querySelector('[data-gm="begegnungen"]'), 'GM-Bereich: Kachel „Charakter“ neben „Monster-Regler“ und „Begegnungen“');
quiet(() => tile!.click());
let p = page();
ok(!!p && !area() && p.dataset.fromLobby === 'gm' && p.querySelectorAll('.gc-card').length === 5 && dom.windowListeners('keydown') === 1, 'die Kachel öffnet „Charakter“ (nur ein Tasten-Zuhörer)');
q(p!, '.gm-back').click();
ok(!!area() && !page(), '„Zurück“ (oben) führt in den GM-Bereich');
quiet(() => q(area()!, '[data-gm="charakter"]').click());
dom.press('Escape');
ok(!!area() && !page(), 'Esc führt in den GM-Bereich');
quiet(() => q(area()!, '[data-gm="charakter"]').click());
p = page()!;
q(p, '[data-body]').dispatchEvent(new FakeEvent('pointerdown', {}));
q(p, '[data-body]').click();
ok(!!area() && !page(), 'ein Tipp neben das Blatt führt in den GM-Bereich');
quiet(() => q(area()!, '[data-gm="charakter"]').click());
q(page()!, '.gm-down').click();
ok(!!area() && !page(), '„Zurück“ (unten) führt in den GM-Bereich');
quiet(() => q(area()!, '[data-gm="charakter"]').click());
gm.gmLogout();
q(page()!, '.gm-back').click();
ok(!area() && !!lobbyOverlay() && !page(), 'Gerät inzwischen gesperrt: „Zurück“ führt in die Lobby, nicht in den Bereich');
clock.tick(4500);
(priv.close as (r: boolean) => void).call(hud, false);
clock.tick(1000);
ok(live().length === 0 && ['keydown', 'pointerup', 'pointercancel', 'blur', 'resize'].every((t) => dom.windowListeners(t) === 0) && clock.pending === 0, 'HUD: am Ende ist nichts offen, nichts lauscht, nichts läuft');

// ================================================================ gmcharakter.css
const css = read('src/ui/gmcharakter.css').replace(/\/\*[\s\S]*?\*\//g, '');
const src = read('src/ui/gmcharakter.ts');
const depth = [...css].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
ok(depth === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmcharakter.css: Klammern gehen auf');
const defined = new Set([...(css + read('src/ui/lobby.css') + read('src/ui/gmbegegnungen.css')).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
const usedAnim = [...css.matchAll(/animation\s*:\s*([^;}]+)/g)].map((m) => m[1].trim().split(/\s+/)[0]).filter((n) => n !== 'none');
ok(usedAnim.every((n) => defined.has(n)) && !/\binfinite\b/.test(css), `gmcharakter.css: alle ${new Set(usedAnim).size} Animationen definiert, keine Dauerschleife`);
const usedClasses = new Set([...src.matchAll(/\bgc-[a-z][\w-]*/g)].map((m) => m[0]).filter((c) => c !== 'gc-title'));
const styled = new Set([...css.matchAll(/\.(gc-[a-z][\w-]*)/g)].map((m) => m[1]));
const unstyled = [...usedClasses].filter((c) => !styled.has(c));
const dead = [...styled].filter((c) => !usedClasses.has(c));
ok(unstyled.length === 0 && dead.length === 0, `gmcharakter.css: ${usedClasses.size} Klassen im Code, alle gestaltet, keine tote Gestaltung` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));
const gbCss = read('src/ui/gmbegegnungen.css');
const gbUsed = [...new Set([...src.matchAll(/\bgb-[a-z][\w-]*/g)].map((m) => m[0]))].filter((c) => !gbCss.includes(`.${c}`));
ok(gbUsed.length === 0, `geteilte Bausteine aus gmbegegnungen.css sind dort gestaltet${gbUsed.length ? ` – fehlen: ${gbUsed.join(', ')}` : ''}`);

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nCharaktereditor: alles in Ordnung');
process.exit(bad ? 1 : 0);
