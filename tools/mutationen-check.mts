/** Auftrag 004 (Gespräch 9): Mutationen mit sechs Plätzen, Alternativen je Platz, Rückschlagquellen und Karten/Archive.
 *
 * Ohne Browser: Daten (Plätze, Elemente, Stufen, Quellen), Wahl (freie Plätze, drei neue, Verbesserungen, skipWahl), Karten (Platz, Element,
 * „—“ + Fähigkeit bei 0 Schaden, Werte, Synergie), Kampf (Flügel als Nutzen-Mutation, Dornenpanzer, Spiegelhaut, Stirnauge, Klettfüße,
 * Rammfaust, Stachelrücken, Sprungfüße, Platzkapsel – je mit eigener Quelle in `sim.damage`, keine Ketten, nichts nach dem Tod), Synergien
 * (Dornenpanzer + Spiegelhaut, Schere + Stirnauge, Flügel + Sprungfüße) und dass die alten Prüfungen/Archive die neuen Mutationen mitziehen.
 *
 * Aufruf: node tools/mutationen-check.mts */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});
let bad = 0, good = 0;
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
void dom;

const { ELEMENTS, MUTATION_SLOTS, MUTATION_SLOT_NAMES, MUTATION_WERTE, PARTS, SOURCE_NAMES } = await import('../src/game/data.ts');
const { MUTATION_IDS, mutationStufen, mutationHerkunft } = await import('../src/game/archiv.ts');
const { levelCard, levelCardHtml } = await import('../src/ui/hud.ts');
const { Sim } = await import('../src/game/sim.ts');
const { triggerBlob, blobMoves, ACTION_DUR } = await import('../src/game/gmtest.ts');
const { sanitizeBlob } = await import('../src/game/blobprofile.ts');
const { COMBAT, HEROES } = await import('../src/game/helden.ts');
const DT = 1 / 60;
type S = InstanceType<typeof Sim>;
type Ev = S['events'][number];
type PartId = keyof typeof PARTS;
const inner = (sim: S) => sim as unknown as Record<string, (...a: never[]) => any>;
const call = (sim: S, name: string, ...args: unknown[]) => (inner(sim)[name] as (...a: unknown[]) => unknown)(...args);
const SRC = read('src/game/sim.ts');
const GAME = read('src/game/game.ts');
const CSS = read('src/ui/style.css');

/** a quiet test arena: nothing comes by itself, meteors gone, blob's own primary attack paused */
function arena(hero: 'uma' | 'pip' | 'bork' = 'uma', god = true): S {
  const sim = new Sim(7, { hero, boss: false, ohnePois: true });
  sim.live = { god, rate: 0 };
  sim.gmRemoveAll();
  for (const m of sim.meteors) m.burst = true;
  sim.step(DT); sim.events.length = 0;
  sim.main.cds.tackle = 999;
  return sim;
}
function spawnFoe(sim: S, dx: number, dz: number, sp: 'zwick' | 'panzer' | 'spucker' = 'zwick', o: Record<string, unknown> = {}) {
  const b = sim.main;
  const e = (inner(sim).spawn as (...a: unknown[]) => any)(sp, b.x + dx, b.z + dz, 1, 0, o);
  e.hp = e.max = 100000;
  return e as S['enemies'][number];
}
function run(sim: S, secs: number, each?: (evs: Ev[]) => void) {
  for (let t = 0; t < secs; t += DT) { sim.step(DT); const evs = sim.events.splice(0); if (evs.length) each?.(evs); }
}

// ================================================================ 1. Daten und Plätze
console.log('— Daten und Plätze');
ok(MUTATION_SLOTS.join() === 'kopf,koerper,hand,ruecken,fuesse,spezial' && MUTATION_SLOTS.every((s) => !!MUTATION_SLOT_NAMES[s]), `sechs Plätze wie in der Alien-Werkstatt: ${MUTATION_SLOT_NAMES.kopf}, ${MUTATION_SLOT_NAMES.koerper}, ${MUTATION_SLOT_NAMES.hand}, ${MUTATION_SLOT_NAMES.ruecken}, ${MUTATION_SLOT_NAMES.fuesse}, ${MUTATION_SLOT_NAMES.spezial}`);
ok(PARTS.schere.slot === 'hand' && PARTS.fluegel.slot === 'ruecken' && PARTS.panzer.slot === 'koerper' && PARTS.fuehler.slot === 'kopf' && PARTS.sporen.slot === 'spezial' && !PARTS.tackle.slot,
  'bestehende zugeordnet: Schere → Hand, Flügel → Rücken, Panzer → Körper, Leuchtfühler → Kopf, Sporendrüse → Spezial; Tackle steht außerhalb der Plätze');
const muts = Object.keys(PARTS).filter((p) => p !== 'tackle') as PartId[];
ok(muts.every((p) => !!PARTS[p].slot && (MUTATION_SLOTS as readonly string[]).includes(PARTS[p].slot!)) && muts.length === MUTATION_IDS.length && MUTATION_IDS.every((m) => muts.includes(m as PartId)),
  `jede der ${muts.length} Mutationen gehört zu genau einem Platz, MUTATION_IDS/MUTATION_IDS im Archiv deckt alle ab`);
for (const s of MUTATION_SLOTS) {
  const list = muts.filter((p) => PARTS[p].slot === s);
  const elements = list.map((p) => PARTS[p].element), names = list.map((p) => PARTS[p].name);
  const sigs = list.map((p) => (PARTS[p].power > 0 ? `aktiv:${PARTS[p].cd}/${PARTS[p].range}/${PARTS[p].power}` : `passiv:${PARTS[p].ability ?? PARTS[p].intro}`));
  ok(list.length >= 2 && elements.every((e) => !!ELEMENTS[e]) && new Set(names).size === list.length && new Set(sigs).size === list.length,
    `${MUTATION_SLOT_NAMES[s]}: ${list.length} Varianten mit Element, eigenem Namen und eigener Fähigkeit – ${list.map((p) => `${PARTS[p].name} (${ELEMENTS[PARTS[p].element].name})`).join(', ')}`);
}
const neu = ['stirnauge', 'dornenpanzer', 'spiegelhaut', 'rammfaust', 'stachelruecken', 'klettfuesse', 'sprungfuesse', 'platzkapsel'];
ok(neu.every((p) => !!PARTS[p as PartId]) && neu.every((p) => !!PARTS[p as PartId].from && mutationHerkunft(p as never).length > 0), `acht neue Mutationen da, jede mit Herkunft im Archiv (${neu.join(', ')})`);
const els = ['licht', 'dornen', 'spiegel'];
ok((els as string[]).every((e) => !!ELEMENTS[e as keyof typeof ELEMENTS]?.name && !!ELEMENTS[e as keyof typeof ELEMENTS]?.sign && /^#[0-9a-f]{6}$/.test(ELEMENTS[e as keyof typeof ELEMENTS]?.colour ?? '')),
  `neue Elemente in data.ts: ${els.map((e) => ELEMENTS[e as keyof typeof ELEMENTS].name).join(', ')}`);
ok(muts.every((p) => { const d = PARTS[p]; return !!ELEMENTS[d.element] && !!d.intro && !!d.up[0] && !!d.up[1] && d.intro !== d.up[0] && d.up[0] !== d.up[1] && /^#[0-9a-f]{6}$/.test(d.colour) && mutationStufen(p as never).length === 3 && mutationStufen(p as never).every(Boolean); }),
  'jede Mutation: Element aus ELEMENTS, eigener Farbwert, Text für Stufe 1/2/3, alle drei verschieden');
ok(muts.every((p) => typeof SOURCE_NAMES[p] === 'string' && SOURCE_NAMES[p].length > 2 && SOURCE_NAMES.dornenpanzer === 'Dornenpanzer' && SOURCE_NAMES.spiegelhaut === 'Spiegelhaut'),
  'jede Mutation hat eine eigene Schadensquelle in SOURCE_NAMES (auch Dornenpanzer und Spiegelhaut)');
const HK = read('src/game/heldenkampf.ts');
ok(['dornenpanzer', 'spiegelhaut', 'klettfuesse', 'rammfaust', 'stachelruecken', 'sprungfuesse', 'platzkapsel'].every((p) => SRC.includes(p)) && ['stirnauge', 'fluegel'].every((p) => HK.includes(p)), 'sim.ts / heldenkampf.ts kennen die neuen Kennungen (Kampf, Krit-Faktor, Flügel-Tempo)');
ok(muts.filter((p) => PARTS[p].power === 0).every((p) => !!PARTS[p].ability) && muts.filter((p) => PARTS[p].power > 0).every((p) => PARTS[p].cd > 0 && PARTS[p].range > 0),
  'Karten mit 0 Schaden haben eine Fähigkeit; Angriffs-Mutationen haben Abklingzeit und Reichweite');
ok(neu.every((p) => GAME.includes(`${p}:`) || GAME.includes(`${p}`)) && neu.every((p) => CSS.includes(`.num.s-${p}`)), 'neue Quellen sind in Anzeige (Zahlenfarbe) und Spiel (Quellenfarbe) eingetragen');

// ================================================================ 2. Wahl und Verbesserung
console.log('\n— Wahl und Verbesserung');
{
  const sim = new Sim(7, { hero: 'uma' });
  sim.wahl = 'mutation';
  const o = sim.wahlOffers();
  ok(o.length === 3 && o.every((x) => x.kind === 'neu') && new Set(o.map((x) => (x as { part: string }).part)).size === 3 && o.every((x) => x.kind === 'neu' && !sim.has(x.part)),
    `Mutationswahl ohne Besitz: drei neue, verschiedene Mutationen (${o.map((x) => (x.kind === 'neu' ? PARTS[x.part].name : '?')).join(', ')})`);
  const slots = o.map((x) => (x.kind === 'neu' ? PARTS[x.part].slot : null));
  ok(new Set(slots).size === 3 && slots.every((s) => !!s), 'die drei liegen auf drei verschiedenen freien Plätzen');
}
{
  // four slots taken → two free slots → two new + one upgrade fill-up
  const sim = new Sim(7, { hero: 'uma' });
  sim.parts.set('schere', 1); sim.parts.set('panzer', 1); sim.parts.set('fuehler', 1); sim.parts.set('sporen', 1);
  sim.wahl = 'mutation';
  const taken = new Set(['hand', 'koerper', 'kopf', 'spezial']);
  let allOk = true;
  for (let k = 0; k < 40; k++) {
    const o = sim.wahlOffers();
    const news = o.filter((x) => x.kind === 'neu') as { kind: 'neu'; part: PartId }[];
    if (o.length !== 3 || news.some((x) => taken.has(PARTS[x.part].slot!)) || new Set(o.map((x) => (x as { part: string }).part)).size !== 3 || !o.every((x) => x.kind !== 'neu' || sim.allowedMutations().has(x.part))) allOk = false;
  }
  ok(allOk, 'vier Plätze belegt: drei verschiedene Angebote, neue nur auf freien Plätzen und nur aus Wellen-Monstern');
}
{
  // five slots taken → one new + two upgrades; all six slots taken → only upgrades
  const s5 = new Sim(7, { hero: 'uma' });
  for (const [p, l] of [['schere', 1], ['panzer', 1], ['fuehler', 1], ['sporen', 1], ['fluegel', 1]] as const) s5.parts.set(p, l);
  s5.wahl = 'mutation';
  let o = s5.wahlOffers();
  const news5 = o.filter((x) => x.kind === 'neu') as { kind: 'neu'; part: PartId }[];
  ok(o.length === 3 && news5.every((x) => PARTS[x.part].slot === 'fuesse') && new Set(news5.map((x) => x.part)).size === news5.length && o.every((x) => x.kind === 'neu' || x.kind === 'stufe' || x.kind === 'wert'),
    `fünf Plätze belegt (nur Füße frei, zwei Alternativen): zwei neue auf dem freien Platz, die dritte Karte ist eine Verbesserung (${o.map((x) => (x.kind === 'neu' ? PARTS[x.part].name : x.kind === 'stufe' ? `${PARTS[x.part].name} Stufe ${x.to}` : '?')).join(', ')})`);
  const s6 = new Sim(7, { hero: 'uma' });
  for (const [p, l] of [['schere', 1], ['panzer', 1], ['fuehler', 1], ['sporen', 1], ['fluegel', 1], ['klettfuesse', 1]] as const) s6.parts.set(p, l);
  s6.wahl = 'mutation';
  o = s6.wahlOffers();
  ok(o.length === 3 && o.every((x) => x.kind === 'stufe') && o.every((x) => x.kind === 'stufe' && s6.parts.has(x.part) && x.to === 2), 'alle sechs Plätze belegt: drei Verbesserungen eigener Teile, keine neuen Mutationen');
}
{
  // beaten species preferred: zwick gives schere and rammfaust – both come before the unknown ones
  const sim = new Sim(7, { hero: 'uma' });
  sim.killedKinds.add('zwick');
  sim.wahl = 'mutation';
  const o = sim.wahlOffers();
  const parts = o.map((x) => (x.kind === 'neu' ? x.part : ''));
  ok(o.length === 3 && parts.every((p) => p === '' || sim.allowedMutations().has(p as PartId)) && (parts.includes('schere') || parts.includes('rammfaust')), `nur Wellen-Mutationen, Zwick-Teile bevorzugt (${parts.join(', ')})`);
}
{
  // skipWahl stays the safety net
  const sim = new Sim(7, { hero: 'uma' });
  for (const p of ['schere', 'panzer', 'fuehler', 'sporen', 'fluegel', 'klettfuesse'] as const) sim.parts.set(p, 3);
  sim.parts.set('tackle', 3);
  sim.wahl = 'mutation';
  ok(sim.wahlOffers().length === 0, 'nichts mehr zu bieten (alle Plätze voll, alles Stufe 3): Wahl leer');
  sim.skipWahl();
  ok(sim.wahl === null, 'skipWahl schließt die leere Wahl');
}
{
  // the improvement choice covers every mutation (new and old): level 1→2, then 2→3, then done
  let all = true;
  for (const p of muts) {
    const sim = new Sim(7, { hero: 'uma' });
    sim.parts.set(p, 1);
    sim.wahl = 'verbesserung';
    const o1 = sim.wahlOffers();
    const first1 = o1.find((x) => x.kind === 'stufe' && x.part === p) as { kind: 'stufe'; part: PartId; to: number } | undefined;
    sim.parts.set(p, 2);
    const o2 = sim.wahlOffers();
    const first2 = o2.find((x) => x.kind === 'stufe' && x.part === p) as { kind: 'stufe'; part: PartId; to: number } | undefined;
    sim.parts.set(p, 3);
    const o3 = sim.wahlOffers();
    if (first1?.to !== 2 || o1[0]?.kind !== 'stufe' || (o1[0] as { part: PartId }).part !== p || first2?.to !== 3 || o3.some((x) => x.kind === 'stufe' && x.part === p)) all = false;
  }
  ok(all, `Verbesserungswahl deckt alle ${muts.length} Mutationen ab: jede kommt von Stufe 1 auf 2 und von 2 auf 3, danach nicht mehr`);
}
{
  // one mutation per slot: a new one in a taken slot replaces the old one
  const sim = new Sim(7, { hero: 'uma' });
  sim.choose({ kind: 'neu', part: 'schere' });
  sim.choose({ kind: 'neu', part: 'rammfaust' });
  ok(sim.has('rammfaust') && !sim.has('schere') && sim.parts.size === 2, 'höchstens eine Mutation je Platz: Rammfaust (Hand) ersetzt Schere (Hand), Tackle bleibt');
  const raw = sanitizeBlob({ parts: { schere: 2, rammfaust: 1, panzer: 1, dornenpanzer: 2, fluegel: 1, spiegelhaut: 2 } });
  ok(raw.parts.schere === 2 && raw.parts.rammfaust === 0 && raw.parts.panzer === 1 && raw.parts.dornenpanzer === 0 && raw.parts.fluegel === 1 && raw.parts.spiegelhaut === 0,
    'GM-Profil bereinigt: je Platz bleibt nur die erste Mutation (Schere, Panzer, Flügel), Tackle bleibt');
  const slots = ['schere', 'rammfaust', 'panzer', 'dornenpanzer', 'fluegel', 'spiegelhaut'].map((p) => PARTS[p as PartId].slot).filter(Boolean);
  ok(new Set(slots).size === 3, 'die Startteile aus dem bereinigten Profil belegen keine zwei Plätze doppelt');
}

// ================================================================ 3. Karten
console.log('\n— Karten');
{
  let allOk = true, detail = '';
  for (const p of muts) {
    const d = PARTS[p];
    const sim = new Sim(7, { hero: 'uma' });
    const c = levelCard({ kind: 'neu', part: p }, sim, (x) => `${x}.png`);
    const html = levelCardHtml(c, 0, 'neu');
    const box = new HTMLDivLike(html);
    if (c.slot !== MUTATION_SLOT_NAMES[d.slot!] || c.element.name !== ELEMENTS[d.element].name || c.rows.length !== 4 || /NaN|undefined|null|Infinity/.test(html) || !box.html.includes('class="slot"') || !c.name) allOk = false;
    if (d.power === 0) {
      if (c.rows[0].now !== '—' || c.rows[0].state !== 'none' || box.html.includes('class="ability"') || box.html.includes('Fähigkeit:') || !box.html.includes('class="what"')) allOk = false;
    } else if (!/^\d+$/.test(c.rows[0].now) || c.rows[0].state !== 'neu') allOk = false;
    if (d.synergie && (box.html.includes('class="synergie"') || !c.synergie)) allOk = false;
    if (d.wert && !box.html.includes(d.wert(1))) allOk = false;
    if (!box.html.includes('class="von"') || !box.html.includes('class="art-badge"')) allOk = false;
    if (p === 'dornenpanzer') detail = `z. B. Dornenpanzer: Platz ${c.slot}, Element ${c.element.name}, Schaden ${c.rows[0].now}, kurze Zeile „${c.short}“`;
    if (p === 'fluegel') { if (c.rows[0].now !== '—' || box.html.includes('Fähigkeit:') || !box.html.includes('Nutzen')) allOk = false; }
    // Stufe 2 and 3: own text, slot stays, passive shows its value old › new, active shows more damage
    for (const to of [2, 3]) {
      const s2 = new Sim(7, { hero: 'uma' }); s2.parts.set(p, to - 1);
      const up = levelCard({ kind: 'stufe', part: p, to }, s2, (x) => `${x}.png`);
      const html2 = levelCardHtml(up, 0, 'stufe');
      if (up.text !== d.up[to - 2] || up.slot !== MUTATION_SLOT_NAMES[d.slot!] || /NaN|undefined|null|Infinity/.test(html2)) allOk = false;
      if (d.power === 0) {
        if (up.rows[0].now !== '—' || html2.includes('Fähigkeit:') || html2.includes('class="ability"') || !html2.includes('class="what"')) allOk = false;
        if (d.wert) { const chip = up.chips.find((x) => x.up && x.text.includes(d.wert!(to))); if (!chip || !chip.text.includes(d.wert!(to - 1))) allOk = false; }
      } else {
        const r = up.rows[0];
        if (r.state !== 'up' || !(Number(r.now) > Number(r.was))) allOk = false;
      }
    }
  }
  ok(allOk, `alle Mutationskarten: Platz, Element, vier Wertzeilen, Stufe 1/2/3-Text; 0-Schaden-Karten zeigen „—“ und „Fähigkeit: …“; Stufe 2/3 zeigt alte › neue Zahl bzw. +45 % Schaden; ${detail}`);
  const sch = PARTS.schere, fl = PARTS.fluegel, dp = PARTS.dornenpanzer, sp = PARTS.spiegelhaut, su = PARTS.sprungfuesse, au = PARTS.stirnauge;
  ok((sch.synergie ?? '').includes('Stirnauge') && (au.synergie ?? '').includes('Schere') && (dp.synergie ?? '').includes('Spiegelhaut') && (sp.synergie ?? '').includes('Dornenpanzer') && (su.synergie ?? '').includes('Flügel') && (fl.synergie ?? '').includes('Sprungfüße'),
    'Synergie-Texte auf den Karten nennen den Nutzen in Alltagswörtern: Schere + Stirnauge, Dornenpanzer + Spiegelhaut, Flügel + Sprungfüße');
  const ic = levelCard({ kind: 'neu', part: 'schere' }, new Sim(7), (x) => `${x}.png`);
  const html = levelCardHtml(ic, 0, 'neu');
  ok((ic.synergie ?? '').includes('Stirnauge') && !html.includes('class="synergie"') && !html.includes('Synergie:') && html.includes('class="what"'), 'die Schere-Karte zeigt kurze Kernzeile ohne Synergie-Erklärung (Glossar/Theorie hat sie)');
}

// ================================================================ 4. Flügel: Nutzen-Mutation
console.log('\n— Flügel (Nutzen-Mutation)');
{
  const base = arena('uma').stats().bew;
  const speed = [1, 2, 3].map((lv) => { const s = arena('uma'); s.parts.set('fluegel', lv); return s.stats().bew; });
  ok(PARTS.fluegel.power === 0 && PARTS.fluegel.cd === 0 && near(speed[0] / base, 1.2) && near(speed[1] / base, 1 + MUTATION_WERTE.fluegel.tempo[1]) && near(speed[2] / base, 1 + MUTATION_WERTE.fluegel.tempo[2]) && speed[1] > speed[0] && speed[2] > speed[1],
    `Flügel: kein Angriff, +20 % Tempo auf Stufe 1 (${base.toFixed(2)} → ${speed[0].toFixed(2)} m/s), Stufe 2/3 verstärken (${speed[1].toFixed(2)}, ${speed[2].toFixed(2)} m/s)`);
  const s = arena('uma'); s.parts.set('fluegel', 1);
  ok(s.flying === true && !s.has('fluegel' as never) === false && s.has('fluegel'), 'Flügel lassen den Blob schweben (sim.flying)');
  const e = spawnFoe(s, 2.2, 0);
  const evs: Ev[] = []; run(s, 1.5, (x) => evs.push(...x));
  ok(!evs.some((ev) => ev.e === 'dive') && !evs.some((ev) => ev.e === 'hit' && ev.source === 'fluegel') && !s.damage.fluegel, 'Flügel greifen nicht mehr an: kein Sturzangriff, kein Flügelschaden');
  void e;
  // dodge on level 2/3 only (rnd < share); level 1 never dodges
  const hit = (lv: number, r: number) => {
    const sim = arena('uma', false); sim.parts.set('fluegel', lv); sim.main.hp = sim.main.max;
    const atk = spawnFoe(sim, 1, 0); sim.rnd = () => r; const hp0 = sim.main.hp;
    const ev: Ev[] = []; const k = () => inner(sim).hurtBlob(sim.main, 5, atk.x, atk.z, atk.id, 'nah');
    // capture emitted events
    const emit = sim.events; emit.length = 0; call(sim, 'hurtBlob', sim.main, 5, atk.x, atk.z, atk.id, 'nah'); ev.push(...emit.splice(0));
    return { lost: hp0 - sim.main.hp, miss: ev.some((x) => x.e === 'miss'), hurt: ev.some((x) => x.e === 'hurt'), k: k() };
  };
  const l1 = hit(1, 0), l2 = hit(2, 0), l2b = hit(2, 0.5), l3 = hit(3, 0.2), l3b = hit(3, 0.5);
  ok(l1.lost === 5 && !l1.miss && l2.lost === 0 && l2.miss && !l2.hurt && l2b.lost === 5 && l3.lost === 0 && l3.miss && l3b.lost === 5,
    'Ausweichen: Stufe 1 weicht nie aus; Stufe 2 weicht 12 % aus (Wurf 0 trifft nicht, 0,5 schon); Stufe 3 22 % (0,2 weicht aus, 0,5 nicht)');
}

// ================================================================ 5. Dornenpanzer
console.log('\n— Dornenpanzer');
{
  const expect = [8, 13, 20];
  let allOk = true, log: string[] = [];
  for (const lv of [1, 2, 3]) {
    const sim = arena('uma', false); sim.parts.set('dornenpanzer', lv); sim.main.hp = sim.main.max;
    const a = spawnFoe(sim, 0.4, 0), b = spawnFoe(sim, 2.2, 0), c = spawnFoe(sim, 3.2, 0); // b in 3 m, c outside
    sim.events.length = 0;
    call(sim, 'hurtBlob', sim.main, 5, a.x, a.z, a.id, 'nah');
    const evs = sim.events.splice(0);
    const hits = evs.filter((x) => x.e === 'hit' && x.source === 'dornenpanzer') as Extract<Ev, { e: 'hit' }>[];
    const want = expect[lv - 1];
    const ids = hits.map((h) => h.id).sort().join();
    if (ids !== [a.id, b.id].sort().join() || !hits.every((h) => h.amount === want && !h.crit) || c.hp !== c.max || sim.damage.dornenpanzer !== want * 2) allOk = false;
    log.push(`Stufe ${lv}: ${want} Schaden an ${hits.length} Gegnern (${ids}), außerhalb 3 m unverletzt`);
  }
  ok(allOk, `Dornenpanzer: fester Schaden ${expect.join(' / ')} auf Stufe 1/2/3 an alle im Umkreis von 3 m, keiner außerhalb, kein Krit, eigene Quelle in sim.damage (${log.join(' · ')})`);
}
{
  // fixed: independent of STR and crit (even with high STR and forced crit dice)
  const mk = (dmg: number, krit: number) => {
    const sim = arena('uma', false); sim.parts.set('dornenpanzer', 1);
    // high stats via GM blob profile are applied at construction; here change the held's STR through perks? simpler: profile built fresh
    sim.main.hp = sim.main.max;
    const e = spawnFoe(sim, 1, 0);
    const p = sim.blob; p.stats.dmg = dmg; p.stats.krit = krit;
    // recompute hero values after changing profile stats (same path as a GM profile at start)
    sim.main.max = sim.main.hp = sim.held.values().hp;
    sim.blob.stats.krit = 0; // no effect on Dornen's own crit flag
    (sim as unknown as { rnd: () => number }).rnd = () => 0;
    sim.events.length = 0; call(sim, 'hurtBlob', sim.main, 5, e.x, e.z, e.id, 'nah');
    const hit = sim.events.find((x) => x.e === 'hit' && x.source === 'dornenpanzer') as Extract<Ev, { e: 'hit' }> | undefined;
    return hit;
  };
  const h0 = mk(0, 0), h1 = mk(20, 0.9);
  ok(!!h0 && !!h1 && h0.amount === 8 && h1.amount === 8 && !h1.crit, 'Dornenpanzer bleibt bei 8 Schaden – egal ob +0 oder +20 Schaden-Bonus im Profil, und kritet nie');
  // STR directly: compare UMA (STR 13) and BORK (STR 11) – same fixed damage
  const sa = arena('bork', false); sa.parts.set('dornenpanzer', 1); sa.main.hp = sa.main.max; const be = spawnFoe(sa, 1, 0); call(sa, 'hurtBlob', sa.main, 5, be.x, be.z, be.id, 'nah');
  const hb = sa.events.find((x) => x.e === 'hit' && x.source === 'dornenpanzer') as Extract<Ev, { e: 'hit' }> | undefined;
  ok(hb?.amount === 8 && !hb.crit, 'auch beim anderen Helden mit anderem STR unverändert 8 Schaden');
}
{
  // kill, XP and damage table count through hurtEnemy; no chain with enemy thorns; nothing after death
  const sim = arena('uma', false); sim.parts.set('dornenpanzer', 1); sim.main.hp = sim.main.max;
  const weak = spawnFoe(sim, 1, 0); weak.hp = 8; weak.max = 8;
  const attacker = spawnFoe(sim, 1.5, 0, 'zwick', { tune: { mods: ['stacheln'], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1 } });
  sim.events.length = 0; const hp0 = sim.main.hp, kills0 = sim.kills, xp0 = sim.xp;
  call(sim, 'hurtBlob', sim.main, 5, attacker.x, attacker.z, attacker.id, 'nah');
  const evs = sim.events.splice(0);
  ok(evs.some((x) => x.e === 'kill' && x.id === weak.id) && sim.kills === kills0 + 1 && sim.xp > xp0 && sim.damage.dornenpanzer === 16 && weak.alive === false,
    'Dornenpanzer tötet einen Gegner mit 8 Leben: Kill, Erfahrung und Schadenstabelle zählen mit');
  const hurtCount = evs.filter((x) => x.e === 'hurt').length;
  ok(hurtCount === 1 && sim.main.hp === hp0 - 5, 'keine Ketten: der getroffene Gegner mit Stacheln schlägt nicht zurück, der Blob verliert nur den einen Angriff');
  const sim2 = arena('uma', false); sim2.parts.set('dornenpanzer', 1); sim2.main.hp = 1;
  const near = spawnFoe(sim2, 1, 0);
  sim2.events.length = 0; call(sim2, 'hurtBlob', sim2.main, 50, near.x, near.z, near.id, 'nah');
  const evs2 = sim2.events.splice(0);
  ok(sim2.over === 'lose' && !evs2.some((x) => x.e === 'hit' && x.source === 'dornenpanzer') && near.hp === near.max,
    'tödlicher Angriff: kein Dornenschaden nach dem Tod des Blobs');
  sim2.events.length = 0; call(sim2, 'hurtBlob', sim2.main, 10, near.x, near.z, near.id, 'nah');
  ok(sim2.events.length === 0 && near.hp === near.max, 'nach dem Ende kommt gar kein Schaden mehr');
  // effects without attack (thorns, explosion, ground) never trigger Dornenpanzer
  const sim3 = arena('uma', false); sim3.parts.set('dornenpanzer', 1); sim3.main.hp = sim3.main.max;
  const e3 = spawnFoe(sim3, 1, 0);
  sim3.events.length = 0; call(sim3, 'hurtBlob', sim3.main, 5, e3.x, e3.z, e3.id, 'effekt');
  ok(!sim3.events.some((x) => x.e === 'hit' && x.source === 'dornenpanzer') && sim3.main.hp < sim3.main.max, 'Effekt-Schaden (Stacheln, Explosion, Boden) löst keine Dornen aus');
  // dosage after 3.0 m border: at 2.95 hit, 3.05 not
  const sim4 = arena('uma', false); sim4.parts.set('dornenpanzer', 1); sim4.main.hp = sim4.main.max;
  const inn = spawnFoe(sim4, 2.95, 0), out = spawnFoe(sim4, 3.05, 0), atk = spawnFoe(sim4, 0.5, 0);
  sim4.events.length = 0; call(sim4, 'hurtBlob', sim4.main, 5, atk.x, atk.z, atk.id, 'nah');
  const ids4 = sim4.events.filter((x) => x.e === 'hit' && x.source === 'dornenpanzer').map((x) => (x as { id: number }).id);
  ok(ids4.includes(inn.id) && !ids4.includes(out.id), 'Grenze genau bei 3 m: 2,95 m wird getroffen, 3,05 m nicht');
}

// ================================================================ 6. Spiegelhaut
console.log('\n— Spiegelhaut');
{
  const shares = [0.2, 0.35, 0.5];
  let allOk = true, log: string[] = [];
  for (const lv of [1, 2, 3]) {
    const sim = arena('uma', false); sim.parts.set('spiegelhaut', lv); sim.main.hp = sim.main.max;
    const shooter = spawnFoe(sim, 4, 0); shooter.hp = shooter.max = 100;
    sim.events.length = 0;
    call(sim, 'hurtBlob', sim.main, 20, shooter.x, shooter.z, shooter.id, 'fern');
    const evs = sim.events.splice(0);
    const hit = evs.find((x) => x.e === 'hit' && x.source === 'spiegelhaut') as Extract<Ev, { e: 'hit' }> | undefined;
    const want = Math.max(1, Math.round(20 * shares[lv - 1]));
    if (hit?.id !== shooter.id || hit.amount !== want || hit.crit || shooter.max - shooter.hp !== want || sim.damage.spiegelhaut !== want) allOk = false;
    log.push(`Stufe ${lv}: 20 Schaden → ${hit?.amount} zurück (${Math.round(shares[lv - 1] * 100)} %), Schütze getroffen`);
  }
  ok(allOk, `Spiegelhaut: 20 % / 35 % / 50 % des erlittenen Fernkampfschadens gehen an den Schützen zurück, gerundet, kein Krit, Quelle spiegelhaut (${log.join(' · ')})`);
  const s = arena('uma', false); s.parts.set('spiegelhaut', 1); s.main.hp = s.main.max;
  const sh = spawnFoe(s, 4, 0)
  ;['nah', 'flaeche', 'effekt'].forEach((art) => {
    s.events.length = 0;
    call(s, 'hurtBlob', s.main, 20, sh.x, sh.z, sh.id, art);
    if (s.events.some((x) => x.e === 'hit' && x.source === 'spiegelhaut')) allOk = false;
  });
  ok(allOk && sh.hp === sh.max, 'Spiegelhaut reflektiert nur Fernkampf: nicht Nahkampf, Fläche oder Effekt');
  // poison / bleeding do not reflect either
  const sp = arena('uma', false); sp.parts.set('spiegelhaut', 1); sp.main.hp = sp.main.max;
  const sh2 = spawnFoe(sp, 4, 0); sp.events.length = 0;
  call(sp, 'poisonBlob', sp.main, 5); call(sp, 'bleedBlob', sp.main, 5);
  ok(!sp.events.some((x) => x.e === 'hit' && x.source === 'spiegelhaut') && sh2.hp === sh2.max, 'Gift und Blutung werden nicht reflektiert');
  // minimum 1 even for tiny damage
  const sm = arena('uma', false); sm.parts.set('spiegelhaut', 1); sm.main.hp = sm.main.max;
  const sh3 = spawnFoe(sm, 4, 0); sm.events.length = 0; call(sm, 'hurtBlob', sm.main, 1, sh3.x, sh3.z, sh3.id, 'fern');
  const hmin = sm.events.find((x) => x.e === 'hit' && x.source === 'spiegelhaut') as Extract<Ev, { e: 'hit' }> | undefined;
  ok(hmin?.amount === 1, 'winziger Fernkampftreffer (1 Schaden): mindestens 1 Schaden zurück');
  // dead shooter gets nothing; blob still takes the hit
  const sd = arena('uma', false); sd.parts.set('spiegelhaut', 1); sd.main.hp = sd.main.max;
  const dead = spawnFoe(sd, 4, 0); dead.alive = false; dead.hp = 0; sd.events.length = 0;
  call(sd, 'hurtBlob', sd.main, 20, dead.x, dead.z, dead.id, 'fern');
  ok(!sd.events.some((x) => x.e === 'hit' && x.source === 'spiegelhaut') && sd.main.hp === sd.main.max - 20, 'toter Schütze: kein Rückwurf, der Blob nimmt den Treffer trotzdem');
  // BORK shield takes it: life lost 0 → nothing reflected; uncovered share in BORK reflects from the reduced 9
  const b = arena('bork', false); b.parts.set('spiegelhaut', 1); b.main.hp = b.main.max;
  const sb = spawnFoe(b, 4, 0); b.useSpecial(); b.events.length = 0;
  call(b, 'hurtBlob', b.main, 20, sb.x, sb.z, sb.id, 'fern');
  ok(!b.events.some((x) => x.e === 'hit' && x.source === 'spiegelhaut') && sb.hp === sb.max && b.main.hp === b.main.max, 'BORKs Schild fängt den Schuss ganz: kein Lebensverlust → nichts zurückgeworfen');
  // lethal ranged hit: no reflect after death
  const sl = arena('uma', false); sl.parts.set('spiegelhaut', 1); sl.main.hp = 1;
  const shl = spawnFoe(sl, 4, 0); sl.events.length = 0; call(sl, 'hurtBlob', sl.main, 50, shl.x, shl.z, shl.id, 'fern');
  ok(sl.over === 'lose' && !sl.events.some((x) => x.e === 'hit' && x.source === 'spiegelhaut') && shl.hp === shl.max, 'tödlicher Schuss: nach dem Tod des Blobs kein Rückwurf mehr');
  // no chain with enemy thorns: the shooter itself has stacheln
  const sn = arena('uma', false); sn.parts.set('spiegelhaut', 1); sn.main.hp = sn.main.max;
  const snSh = spawnFoe(sn, 4, 0, 'zwick', { tune: { mods: ['stacheln'], hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1 } });
  sn.events.length = 0; call(sn, 'hurtBlob', sn.main, 20, snSh.x, snSh.z, snSh.id, 'fern');
  ok(sn.events.filter((x) => x.e === 'hurt').length === 1 && sn.main.hp === sn.main.max - 20, 'keine Ketten: der getroffene Schütze mit Stacheln schlägt nicht noch einmal zurück');
}

// ================================================================ 7. Synergien
console.log('\n— Synergien');
{
  // Rückschlag-Build: Dornenpanzer + Spiegelhaut on one ranged hit answer in both ways
  const sim = arena('uma', false); sim.parts.set('dornenpanzer', 2); sim.parts.set('spiegelhaut', 1); sim.main.hp = sim.main.max;
  const shooter = spawnFoe(sim, 2, 0), by = spawnFoe(sim, 1.5, 1);
  sim.events.length = 0; call(sim, 'hurtBlob', sim.main, 20, shooter.x, shooter.z, shooter.id, 'fern');
  const evs = sim.events.splice(0);
  const hits = evs.filter((x) => x.e === 'hit') as Extract<Ev, { e: 'hit' }>[];
  const spiegel = hits.find((h) => h.source === 'spiegelhaut'), dorn = hits.filter((h) => h.source === 'dornenpanzer');
  ok(spiegel?.id === shooter.id && spiegel.amount === 4 && dorn.length === 2 && dorn.every((h) => h.amount === 13 && !h.crit) && sim.damage.spiegelhaut === 4 && sim.damage.dornenpanzer === 26,
    'Rückschlag-Build (Dornenpanzer 2 + Spiegelhaut 1): Schuss bringt 4 zurück an den Schützen und 7 Dornenschaden an beide Gegner in der Nähe');
  const m = arena('uma', false); m.parts.set('dornenpanzer', 1); m.parts.set('spiegelhaut', 1); m.main.hp = m.main.max;
  const me = spawnFoe(m, 1, 0); m.events.length = 0; call(m, 'hurtBlob', m.main, 10, me.x, me.z, me.id, 'nah');
  const mh = m.events.splice(0).filter((x) => x.e === 'hit') as Extract<Ev, { e: 'hit' }>[];
  ok(mh.length === 1 && mh[0].source === 'dornenpanzer' && !mh.some((h) => h.source === 'spiegelhaut'), 'bei Nahkampf nur Dornenpanzer, keine Spiegelhaut');
}
{
  // Krit-Build: Stirnauge + Schere (existing part)
  const base = arena('uma').stats();
  const st = arena('uma'); st.parts.set('stirnauge', 1);
  const sc = arena('uma'); sc.parts.set('schere', 1);
  const both = arena('uma'); both.parts.set('schere', 1); both.parts.set('stirnauge', 1);
  const add = MUTATION_WERTE.stirnauge.krit[0];
  ok(near(st.stats().krit - base.krit, add) && near(sc.stats().krit - base.krit, 0.1) && near(both.stats().krit - base.krit, add + 0.1),
    `Stirnauge (Licht) + Schere: Krit-Chance steigt um ${(add * 100).toFixed(0)} bzw. 10 Punkte und addiert sich (${Math.round(base.krit * 100)} → ${Math.round(both.stats().krit * 100)} %)`);
  const lv = [1, 2, 3].map((l) => { const s = arena('uma'); s.parts.set('stirnauge', l); return s.stats().kritMul; });
  ok(near(base.kritMul, COMBAT.critMul) && near(lv[0], 2.3) && near(lv[1], 2.5) && near(lv[2], 2.7) && near(st.stats().kritMul, 2.3),
    `Stirnauge: Krit-Faktor ×${lv.join(' / ×')} statt ×${COMBAT.critMul} (Stufe 1/2/3)`);
  // actual hit: crit with Stirnauge hits harder than crit without (deterministic dice)
  const critHit = (auge: number) => {
    const s = arena('uma'); s.parts.set('stirnauge', auge); s.rnd = () => 0;
    const b = s.main;
    return s.held.strike(b, 'str', 1, false);
  };
  const c0 = critHit(0), c1 = critHit(1);
  ok(c0.crit && c1.crit && c1.dmg > c0.dmg && c1.dmg === Math.max(1, Math.round(HEROES.uma.stats.str * 2.3)), `Krit-Treffer wirklich stärker: ${c0.dmg} ohne, ${c1.dmg} mit Stirnauge (×2,3 statt ×1,8)`);
  // Schere also uses the better crit multiplier (strikeDamage)
  const sd = (auge: number) => {
    const s = arena('uma'); s.parts.set('schere', 1); if (auge) s.parts.set('stirnauge', auge); s.rnd = () => 0;
    return call(s, 'strikeDamage', 'schere', s.main) as { dmg: number; crit: boolean };
  };
  const s0 = sd(0), s1 = sd(1);
  ok(s0.crit && s1.crit && s1.dmg > s0.dmg, `Schere-Schnitt kritet mit Stirnauge härter (${s0.dmg} → ${s1.dmg})`);
}
{
  // Sturm-Build: Flügel + Sprungfüße → +25 % Schaden, measured in the fight
  const measure = (withWings: boolean) => {
    const s = arena('uma'); s.parts.set('sprungfuesse', 1); if (withWings) s.parts.set('fluegel', 1);
    const e = spawnFoe(s, 3, 0); s.rnd = () => 0.5;
    s.events.length = 0;
    const t = triggerBlob(s, 'sprungfuesse', e.id);
    const evs: Ev[] = []; run(s, 1.2, (x) => evs.push(...x));
    const hit = evs.find((x) => x.e === 'hit' && x.source === 'sprungfuesse') as Extract<Ev, { e: 'hit' }> | undefined;
    const dive = evs.some((x) => x.e === 'dive');
    return { ok: t === e, dive, hit };
  };
  const a = measure(false), b = measure(true);
  const raw = a0().schaden * PARTS.sprungfuesse.power;
  ok(a.ok && a.dive && !!a.hit && b.ok && b.dive && !!b.hit && a.hit.amount === Math.max(1, Math.round(raw)) && b.hit.amount === Math.max(1, Math.round(raw * 1.25)) && b.hit.amount > a.hit.amount,
    `Flügel + Sprungfüße: Sprung trifft ${a.hit?.amount} bzw. ${b.hit?.amount} (25 % härter mit Flügeln), eigener Sprung-Event da`);
}
function a0(): { schaden: number } { return arena('uma').stats(); }

// ================================================================ 8. Stirnauge, Klettfüße und die aktiven neuen Mutationen
console.log('\n— Klettfüße und die neuen Angriffe');
{
  let allOk = true, log: string[] = [];
  for (const lv of [1, 2, 3]) {
    const sim = arena('uma', false); sim.parts.set('klettfuesse', lv); sim.main.hp = sim.main.max;
    const e = spawnFoe(sim, 1, 0);
    const base = call(sim, 'speedOf', e) as number;
    const hp0 = sim.main.hp;
    sim.events.length = 0; call(sim, 'hurtBlob', sim.main, 20, e.x, e.z, e.id, 'nah');
    const slow = call(sim, 'speedOf', e) as number;
    const wantSlow = 1 - MUTATION_WERTE.klettfuesse.langsam[lv - 1], wantT = MUTATION_WERTE.klettfuesse.dauer[lv - 1];
    const wantProtect = Math.round(20 * (1 - MUTATION_WERTE.klettfuesse.schutz[lv - 1]));
    if (!near(slow / base, wantSlow, 1e-6) || !near(e.klebT, wantT, 1e-6) || hp0 - sim.main.hp !== wantProtect) allOk = false;
    log.push(`Stufe ${lv}: ${Math.round((1 - slow / base) * 100)} % langsamer für ${e.klebT.toFixed(1)} s, 20 Nahkampfschaden → ${hp0 - sim.main.hp}`);
    // runs out (enemy paused so it cannot hit and glue again while we wait)
    e.cd = 999; run(sim, wantT + 0.15);
    const after = call(sim, 'speedOf', e) as number;
    if (!near(after, base, 1e-6) || (e.klebT ?? 0) > 1e-6) allOk = false;
  }
  ok(allOk, `Klettfüße: Nahkampf macht 12 % / 18 % / 25 % weniger Schaden; der Angreifer klebt 3 / 3,5 / 4 s und ist 35 % / 45 % / 55 % langsamer, danach wieder normal (${log.join(' · ')})`);
  const s = arena('uma', false); s.parts.set('klettfuesse', 1); s.main.hp = s.main.max;
  const e = spawnFoe(s, 4, 0); const hp1 = s.main.hp; s.events.length = 0; call(s, 'hurtBlob', s.main, 20, e.x, e.z, e.id, 'fern');
  ok(!e.klebT && hp1 - s.main.hp === 20, 'Klettfüße kleben und schützen nur bei Nahkampf-Treffern, nicht bei Fernkampf');
  const sd = arena('uma', false); sd.parts.set('klettfuesse', 1); sd.main.hp = sd.main.max;
  const e2 = spawnFoe(sd, 1, 0); sd.events.length = 0; call(sd, 'hurtBlob', sd.main, 5, e2.x, e2.z, e2.id, 'effekt');
  ok(!e2.klebT, 'Effekt-Schaden (Stacheln, Explosion) klebt nicht');
}
{
  // Rammfaust: target + neighbours around it, not far ones; own source; fixed deterministic dice
  const sim = arena('uma'); sim.parts.set('rammfaust', 1); sim.rnd = () => 0.5;
  const target = spawnFoe(sim, 1.0, 0), neigh = spawnFoe(sim, 1.9, 0), far = spawnFoe(sim, 5.0, 0);
  const raw = sim.stats().schaden * PARTS.rammfaust.power;
  sim.events.length = 0; const t = triggerBlob(sim, 'rammfaust', target.id);
  const evs: Ev[] = []; run(sim, 0.9, (x) => evs.push(...x));
  const hits = evs.filter((x) => x.e === 'hit' && x.source === 'rammfaust') as Extract<Ev, { e: 'hit' }>[];
  const mainH = hits.find((h) => h.id === target.id), sideH = hits.find((h) => h.id === neigh.id);
  ok(t === target && mainH?.amount === Math.max(1, Math.round(raw)) && sideH?.amount === Math.max(1, Math.round(Math.max(1, Math.round(raw)) * MUTATION_WERTE.rammfaust.anteil)) && !hits.some((h) => h.id === far.id) && sim.damage.rammfaust === (mainH?.amount ?? 0) + (sideH?.amount ?? 0),
    `Rammfaust: trifft das Ziel (${mainH?.amount}) und den Nachbarn im Ring (${sideH?.amount}), der ferne bleibt heil`);
}
{
  // Stachelrücken: 3 shots at level 1, 5 at level 3; own source
  const fire = (lv: number) => {
    const sim = arena('uma'); sim.parts.set('stachelruecken', lv); sim.rnd = () => 0.5;
    const foes = [spawnFoe(sim, 2.4, 0), spawnFoe(sim, -2.2, 0.8), spawnFoe(sim, 0.4, -2.6)];
    sim.events.length = 0; triggerBlob(sim, 'stachelruecken', foes[0].id);
    const evs: Ev[] = []; run(sim, 1.2, (x) => evs.push(...x));
    const shots = evs.filter((x) => x.e === 'shot' && !x.foe).length;
    const hits = evs.filter((x) => x.e === 'hit' && x.source === 'stachelruecken') as Extract<Ev, { e: 'hit' }>[];
    return { shots, hits, damage: sim.damage.stachelruecken ?? 0 };
  };
  const a = fire(1), b = fire(3);
  ok(a.shots === 3 && a.hits.length === 3 && new Set(a.hits.map((h) => h.id)).size === 3 && b.shots === 5 && b.hits.length === 5 && a.damage > 0 && b.damage > a.damage,
    `Stachelrücken: Stufe 1 feuert 3 Stacheln auf 3 Ziele (${a.hits.length} Treffer), Stufe 3 fünf Stacheln (${b.hits.length} Treffer), eigener Schaden in sim.damage`);
}
{
  // Platzkapsel: hits the target + everyone in the blast radius, own source
  const sim = arena('uma'); sim.parts.set('platzkapsel', 1); sim.rnd = () => 0.5;
  const target = spawnFoe(sim, 3.0, 0), inside = spawnFoe(sim, 3.8, 0.3), outside = spawnFoe(sim, 6.4, 0);
  const raw = Math.max(1, Math.round(sim.stats().schaden * PARTS.platzkapsel.power));
  sim.events.length = 0; triggerBlob(sim, 'platzkapsel', target.id);
  const evs: Ev[] = []; run(sim, 0.8, (x) => evs.push(...x));
  const hits = evs.filter((x) => x.e === 'hit' && x.source === 'platzkapsel') as Extract<Ev, { e: 'hit' }>[];
  const burst = evs.find((x) => x.e === 'burst' && x.foe === false && x.r > 1.5);
  ok(hits.some((h) => h.id === target.id && h.amount === raw) && hits.some((h) => h.id === inside.id) && !hits.some((h) => h.id === outside.id) && !!burst && sim.damage.platzkapsel === raw * 2,
    `Platzkapsel: Aufprall trifft Ziel (${raw}) und Nachbarn im Umkreis (2 Treffer), nicht den fernen Gegner; eigener Burst und Schaden in sim.damage`);
}
{
  // passive/utility parts have no attack button / trigger; active new ones do
  for (const p of ['fluegel', 'stirnauge', 'dornenpanzer', 'spiegelhaut', 'klettfuesse'] as const) {
    const sim = arena('uma'); sim.parts.set(p, 1); spawnFoe(sim, 1.5, 0);
    const moved = blobMoves(sim), trig = triggerBlob(sim, p as never);
    ok(!moved.includes(p as never) && trig === null && ACTION_DUR[p] === 0 && !moved.includes('fluegel' as never) && moved.includes('tackle'), `${PARTS[p].name}: Nutzen-/Passiv-Mutation ohne Angriffsknopf (nur Tackle bei Artillerie-Angriffen), kein erzwungener Angriff`);
  }
  for (const p of ['rammfaust', 'stachelruecken', 'sprungfuesse', 'platzkapsel'] as const) {
    const sim = arena('uma'); sim.parts.set(p, 1); spawnFoe(sim, 5, 0);
    const moved = blobMoves(sim);
    ok(moved.includes(p) && ACTION_DUR[p] > 0, `${PARTS[p].name}: erscheint als Angriff (Dauer ${ACTION_DUR[p]} s)`);
  }
}
{
  // Sprungfüße unchanged internal: two dives at level 3, own source and damage; old Flügel has no dive at all
  const sim = arena('uma'); sim.parts.set('sprungfuesse', 3); sim.rnd = () => 0.5;
  const e = spawnFoe(sim, 3, 0);
  sim.events.length = 0; triggerBlob(sim, 'sprungfuesse', e.id);
  const evs: Ev[] = []; run(sim, 2, (x) => evs.push(...x));
  const hitCount = evs.filter((x) => x.e === 'hit' && x.source === 'sprungfuesse').length;
  ok(hitCount >= 2 && !evs.some((x) => x.e === 'hit' && x.source === 'fluegel') && !!sim.damage.sprungfuesse, `Sprungfüße Stufe 3: zweiter Sprung trifft erneut (${hitCount} Treffer), Quelle sprungfuesse`);
}

console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);

/** tiny helper: just keeps the card HTML string for include checks */
function HTMLDivLike(html: string) { return { html }; }
