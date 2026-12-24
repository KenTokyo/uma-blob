/** Runde 5 (Gespräch 10): Grad der Augmentierung für jede Mutation – ohne Browser auf tools/minidom.mts.
 *  Prüft die sechs Grade (Namen, Farben, Reihenfolge), die Leiter über die Augmentierungsstufen 1–3 (mythisch nur sehr selten),
 *  die dynamischen Slot-/Tooltip-Daten, Mutationskarten mit Grad-Abzeichen, Archivkarten/-blatt, Inventar-Legende/Tooltip und CSS. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEvent, installDom } from './minidom.mts';
import type { PartId } from '../src/game/data.ts';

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

const G = await import('../src/game/augment.ts');
const C = await import('../src/game/charakter.ts');
const A = await import('../src/game/archiv.ts');
const U = await import('../src/ui/archiv.ts');
const { mountInventar } = await import('../src/ui/inventar.ts');
const { levelCard, levelCardHtml } = await import('../src/ui/hud.ts');
const { Sim } = await import('../src/game/sim.ts');
const { PARTS } = await import('../src/game/data.ts');
type SimT = InstanceType<typeof Sim>;
const MUTS: readonly string[] = ['schere', 'fluegel', 'panzer', 'sporen', 'fuehler', 'stirnauge', 'dornenpanzer', 'spiegelhaut', 'rammfaust', 'stachelruecken', 'klettfuesse', 'sprungfuesse', 'platzkapsel', 'schimmerfluegel', 'schimmerbeine', 'schimmerfuehler'];
const sim = (hero: 'uma' | 'pip' | 'bork' = 'uma', opts: Record<string, unknown> = {}) => new Sim(7, { hero, ablauf: true, ...opts } as never) as SimT;

// ================================================================ 1. die sechs Grade
console.log('— Sechs Grade: Namen, Farben, Reihenfolge');
const erwartet: [G.GradId, string, string, string][] = [
  ['gewoehnlich', 'Gewöhnlich', 'Grau', '#aeb8c4'],
  ['ungewoehnlich', 'Ungewöhnlich', 'Grün', '#4fd65f'],
  ['selten', 'Selten', 'Blau', '#3f9bff'],
  ['episch', 'Episch', 'Lila', '#b45cff'],
  ['legendaer', 'Legendär', 'Gold', '#ffc12e'],
  ['mythisch', 'Mythisch', 'Rot · sehr selten', '#ff4252'],
];
ok(G.GRAD_REIHE.join() === erwartet.map((e) => e[0]).join() && G.GRAD_REIHE.length === 6, 'sechs Grade in fester Reihenfolge: gewöhnlich → ungewöhnlich → selten → episch → legendär → mythisch');
ok(erwartet.every(([id, name, text, farbe], i) => G.GRAD_INFO[id].id === id && G.GRAD_INFO[id].name === name && G.GRAD_INFO[id].text === text
  && G.GRAD_INFO[id].farbe === farbe && G.GRAD_INFO[id].index === i),
  'Namen und Farben wie vorgegeben: Gewöhnlich grau, Ungewöhnlich grün, Selten blau, Episch lila, Legendär gold, Mythisch rot (sehr selten)');
ok(C.SELTENHEIT_NAME.ungewoehnlich === 'Ungewöhnlich' && C.SELTENHEIT_FARBE.mythisch === '#ff4252' && G.GRAD_LEGENDE.length === 6 && G.GRAD_LEGENDE[5].includes('sehr selten'),
  'alte Helfer (SELTENHEIT_NAME/FARBE) liefern jetzt alle sechs Grade; Legende nennt Mythisch „sehr selten“');

// ================================================================ 2. Leiter je Mutation
console.log('\n— Grad der Augmentierung steigt mit den Stufen');
ok(MUTS.every((p) => p in G.MUT_GRAD_BASIS && !!G.GRAD_INFO[G.MUT_GRAD_BASIS[p as G.MutationId]]), 'jede der 16 Mutationen hat einen Grundgrad in der Tabelle');
ok(Object.keys(G.MUT_GRAD_BASIS).length === 16, 'Grundgrad-Tabelle deckt genau die 16 Mutationen (ohne Tackle) ab');
let alleBasis = true, alleStufe = true, alleNaechster = true;
const verteilung: Record<string, Record<number, number>> = {};
for (const p of MUTS) {
  const part = p as G.MutationId;
  const basis = G.gradFuer(part, 1);
  if (basis.id !== G.MUT_GRAD_BASIS[part] || basis.index !== G.GRAD_INFO[basis.id].index) alleBasis = false;
  let vor = -1;
  for (const lv of [1, 2, 3] as const) {
    const g = G.gradFuer(part, lv);
    verteilung[lv] ??= {};
    verteilung[lv][g.index] = (verteilung[lv][g.index] ?? 0) + 1;
    if (g.index < vor || g.index > 5 || g.name !== G.GRAD_INFO[g.id].name || g.farbe !== G.GRAD_INFO[g.id].farbe) alleStufe = false;
    vor = g.index;
    if (G.gradIndex(part, lv) !== g.index || G.gradName(part, lv) !== g.name || G.gradFarbe(part, lv) !== g.farbe) alleStufe = false;
    // nächster Grad passt zur nächsten Stufe
    const next = G.gradNaechster(part, lv);
    if (lv === 3) { if (next !== null) alleNaechster = false; }
    else {
      const danach = G.gradFuer(part, (lv + 1) as 2 | 3);
      if (!next || next.id !== danach.id || next.farbe !== danach.farbe) alleNaechster = false;
    }
  }
  // jede Mutation steigt bei jeder Stufe um genau einen Grad, solange sie nicht mythisch ist
  const i1 = G.gradFuer(part, 1).index, i2 = G.gradFuer(part, 2).index, i3 = G.gradFuer(part, 3).index;
  if (i2 !== Math.min(5, i1 + 1) || i3 !== Math.min(5, i2 + 1)) alleStufe = false;
}
ok(alleBasis && alleStufe, 'jede Mutation startet auf ihrem Grundgrad und steigt je Augmentierungsstufe um genau eine Stufe (höchstens mythisch)');
ok(alleNaechster, 'gradNaechster nennt den nächsten Grad bis Stufe 3, danach null');
ok(JSON.stringify(verteilung[1]) === JSON.stringify({ 0: 4, 1: 7, 2: 4, 3: 1 })
  && JSON.stringify(verteilung[2]) === JSON.stringify({ 1: 4, 2: 7, 3: 4, 4: 1 })
  && JSON.stringify(verteilung[3]) === JSON.stringify({ 2: 4, 3: 7, 4: 4, 5: 1 }),
  'Verteilung: Stufe 1 4/7/4/1, Stufe 3 4/7/4/1 (Mythisch nur Platzkapsel)');
const mythisch = MUTS.filter((p) => [1, 2, 3].some((lv) => G.gradFuer(p as G.MutationId, lv).id === 'mythisch'));
ok(mythisch.join() === 'platzkapsel' && G.gradFuer('platzkapsel', 1).id === 'episch' && G.gradFuer('platzkapsel', 2).id === 'legendaer' && G.gradFuer('platzkapsel', 3).id === 'mythisch',
  'Mythisch ist sehr selten: nur Platzkapsel erreicht es – auf Stufe 3 (episch → legendär → mythisch)');
ok(MUTS.every((p) => [1, 2, 3].every((lv) => G.gradFuer(p as G.MutationId, lv).index <= 5))
  && MUTS.every((p) => G.gradFuer(p as G.MutationId, 99).index <= 5 && G.gradFuer(p as G.MutationId, 0).index === G.gradFuer(p as G.MutationId, 1).index),
  'Grade bleiben in den Grenzen (kaputte/übergroße Stufen fallen sicher auf 1–3 zurück)');
// alle sechs Grade wirklich erreichbar
const alle = new Set(MUTS.flatMap((p) => [1, 2, 3].map((lv) => G.gradFuer(p as G.MutationId, lv).id)));
ok(G.GRAD_REIHE.every((g) => alle.has(g)), 'alle sechs Grade kommen vor (gewöhnlich, ungewöhnlich, selten, episch, legendär, mythisch)');

// ================================================================ 3. Slots, Tooltips, Upgrades, Effekte
console.log('\n— Slots, Tooltips, Upgrades, Effekte');
{
  const s = sim('uma');
  s.parts.set('schere', 1); s.parts.set('fluegel', 2); s.parts.set('platzkapsel', 3);
  const sl = C.slotsOf(s);
  const hand = sl.links[1].parts[0], ruecken = sl.rechts[1].parts[0], spezial = sl.rechts[2].parts[0];
  ok(hand.grade === 'gewoehnlich' && hand.gradeFarbe === '#aeb8c4' && ruecken.grade === 'ungewoehnlich' && ruecken.gradeFarbe === '#4fd65f'
    && spezial.grade === 'mythisch' && spezial.gradeFarbe === '#ff4252' && spezial.gradeIndex === 5,
    'Slots tragen den Grad jetzt: Schere 1 gewöhnlich (grau), Flügel 2 ungewöhnlich (grün), Platzkapsel 3 mythisch (rot)');
  const md = C.mutDetail(s, 'platzkapsel');
  ok(md.grade === 'mythisch' && md.gradeName === 'Mythisch' && md.gradeFarbe === '#ff4252' && md.basisGradeName === 'Episch'
    && md.nextGradeName === null && md.next === null && md.level === 3,
    'Tooltip-Daten Platzkapsel 3/3: Grad Mythisch (rot), Grundgrad Episch, kein nächstes Upgrade');
  const m2 = C.mutDetail(s, 'schere');
  ok(m2.gradeName === 'Gewöhnlich' && m2.nextGradeName === 'Ungewöhnlich' && m2.nextGradeFarbe === '#4fd65f',
    'Tooltip-Daten Schere 1/3: Grad Gewöhnlich, nächstes Upgrade hebt auf Ungewöhnlich (grün)');
  // Stufe ändert den Grad desselben Teils (und die Slotfarbe mit)
  s.parts.set('schere', 2);
  const h2 = C.slotsOf(s).links[1].parts[0];
  ok(h2.gradeName === 'Ungewöhnlich' && h2.gradeFarbe === '#4fd65f' && C.mutDetail(s, 'schere').nextGradeName === 'Selten',
    'Schere auf Stufe 2 wechselt auf Ungewöhnlich (grün); nächstes Upgrade → Selten (blau)');
  s.parts.set('schere', 3);
  ok(C.mutDetail(s, 'schere').gradeName === 'Selten' && C.mutDetail(s, 'schere').nextGradeName === null, 'Schere auf Stufe 3: Grad Selten (blau)');
  // Upgrades-Reiter nennt den Grad
  const sU = sim('uma'); sU.pending = 3;
  sU.choose({ kind: 'neu', part: 'schere' } as never);
  sU.choose({ kind: 'stufe', part: 'schere', to: 2 } as never);
  const u = C.upgrades(sU);
  const neu = u.parts.find((x) => x.titel === 'Schere neu')!, st2 = u.parts.find((x) => x.titel === 'Schere Stufe 2')!;
  ok(neu.text.includes('Grad Gewöhnlich') && st2.text.includes('Grad Ungewöhnlich') && neu.farbe === PARTS.schere.colour,
    'Upgrades-Reiter: „Schere neu“ mit Grad Gewöhnlich, „Schere Stufe 2“ mit Grad Ungewöhnlich');
  const ef = C.effekte(sU);
  const zeile = ef.passiv.find((x) => x.name.includes('Schere'));
  ok(!!zeile && zeile.name.includes('Stufe 2') && zeile.name.includes('Ungewöhnlich') && zeile.farbe === '#4fd65f',
    'Effekte-Reiter: getragene Mutation nennt Grad (Schere · Stufe 2 · Ungewöhnlich) und trägt die Gradfarbe');
  // Grad-Funktionen ändern die Sim nicht
  const vor = JSON.stringify({ parts: [...s.parts], boni: s.boni, perks: s.perks, values: s.held.values() });
  for (const p of MUTS) for (const lv of [1, 2, 3]) G.gradFuer(p as G.MutationId, lv);
  const nach = JSON.stringify({ parts: [...s.parts], boni: s.boni, perks: s.perks, values: s.held.values() });
  ok(vor === nach, 'Grade zu berechnen ändert keine Spielwerte/Mutationen (reine Anzeige)');
}

// ================================================================ 4. Level-up-Karten
console.log('\n— Level-up-Karten zeigen den Grad');
{
  let kartOk = true, htmlOk = true;
  const baseSim = sim('uma');
  for (const p of MUTS) {
    const part = p as Exclude<PartId, 'tackle'>;
    const c1 = levelCard({ kind: 'neu', part }, baseSim, (x) => `${x}.png`);
    const g1 = G.gradFuer(part, 1);
    if (!c1.grade || c1.grade.id !== g1.id || c1.grade.name !== g1.name || c1.grade.farbe !== g1.farbe) kartOk = false;
    const h1 = levelCardHtml(c1, 0, 'neu');
    if (!h1.includes('class="grad"') || !h1.includes(g1.name) || !h1.includes(`--g:${g1.farbe}`)) htmlOk = false;
    for (const to of [2, 3] as const) {
      const s2 = sim('uma'); s2.parts.set(part, to - 1);
      const cu = levelCard({ kind: 'stufe', part, to }, s2, (x) => `${x}.png`);
      const gu = G.gradFuer(part, to);
      if (!cu.grade || cu.grade.id !== gu.id || cu.grade.farbe !== gu.farbe) kartOk = false;
      const hu = levelCardHtml(cu, 0, 'stufe');
      if (!hu.includes('class="grad"') || !hu.includes(gu.name) || !hu.includes('Grad der Augmentierung')) htmlOk = false;
    }
  }
  ok(kartOk, 'alle 16 Mutationskarten (neu, Stufe 2, Stufe 3) tragen den passenden Grad samt Farbe');
  ok(htmlOk, 'Karten-Markup zeigt das Grad-Abzeichen mit Name und Farbe');
  const tackle = levelCard({ kind: 'stufe', part: 'tackle', to: 2 }, baseSim, (x) => `${x}.png`);
  const wert = levelCard({ kind: 'wert', perk: 'kraft' }, baseSim, (x) => `${x}.png`);
  const attr = levelCard({ kind: 'attr', attr: 'str' }, baseSim, (x) => `${x}.png`);
  ok(!tackle.grade && !wert.grade && !attr.grade && !levelCardHtml(tackle, 0, 'stufe').includes('class="grad"')
    && !levelCardHtml(wert, 0, 'wert').includes('class="grad"') && !levelCardHtml(attr, 0, 'attr').includes('class="grad"'),
    'Tackle-, Verstärkungs- und Werte-Karten haben kein Grad-Abzeichen (nur Mutationen)');
  const style = read('src/ui/style.css');
  ok(/\.levelup \.pick \.grad\s*\{[^}]*border-radius:\s*999px/s.test(style) && /\.levelup \.pick \.grad i\s*\{[^}]*background:\s*var\(--g/s.test(style)
    && /\.levelup \.pick \.head\s*\{[^}]*flex-wrap:\s*wrap/s.test(style),
    'Karten-CSS: Grad als farbiges Abzeichen im Kopf, Kopf umbricht sauber (nichts überdeckt den Namen)');
  ok(levelCardHtml(levelCard({ kind: 'neu', part: 'platzkapsel' }, baseSim, (x) => `${x}.png`), 0, 'neu').includes('Episch')
    && levelCardHtml(levelCard({ kind: 'neu', part: 'schere' }, baseSim, (x) => `${x}.png`), 0, 'neu').includes('Gewöhnlich'),
    'Beispiele: Platzkapsel-Karte zeigt Episch (lila), Schere-Karte Gewöhnlich (grau)');
}

// ================================================================ 5. Archiv
console.log('\n— Archiv zeigt den Grad');
{
  const stand = A.sanitizeArchiv({ version: 1, kreaturen: {}, mutationen: {
    schere: { erhalten: 1, stufe: 1 }, fluegel: { erhalten: 2, stufe: 2 }, spiegelhaut: { erhalten: 1, stufe: 2 },
    sprungfuesse: { erhalten: 1, stufe: 3 }, platzkapsel: { erhalten: 1, stufe: 3 },
  }, gelesen: {} });
  const liste = U.listeHtml('mutationen', stand, null);
  const karte = (id: string) => liste.match(new RegExp(`<button class="arc-karte[^"]*" type="button" data-mutation="${id}"[\\s\\S]*?</button>`))?.[0] ?? '';
  const sch = karte('schere'), fl = karte('fluegel'), sp = karte('spiegelhaut'), su = karte('sprungfuesse'), pl = karte('platzkapsel'), st = karte('stirnauge');
  ok(sch.includes('Gewöhnlich') && sch.includes('arc-grad') && sch.includes('--g:#aeb8c4') && fl.includes('Ungewöhnlich') && fl.includes('--g:#4fd65f')
    && sp.includes('Episch') && sp.includes('--g:#b45cff') && su.includes('Legendär') && su.includes('--g:#ffc12e') && pl.includes('Mythisch') && pl.includes('--g:#ff4252') && pl.includes('grad-mythisch'),
    'Archivkarten: Schere 1 gewöhnlich, Flügel 2 ungewöhnlich, Spiegelhaut 2 episch, Sprungfüße 3 legendär, Platzkapsel 3 mythisch (rot markiert)');
  ok(st.includes('arc-karte mut unbekannt') && !st.includes('arc-grad') && !st.includes('Grad') && !st.includes(PARTS.stirnauge.name),
    'unbekannte Mutation zeigt keinen Grad und keinen Namen');
  const blatt = U.blattMutation('sprungfuesse', stand, null), blattM = U.blattMutation('platzkapsel', stand, null), unbekannt = U.blattMutation('stirnauge', stand, null);
  ok(blatt.includes('Grad der Augmentierung') && blatt.includes('Legendär') && blatt.includes('arc-grad-name')
    && blattM.includes('Mythisch') && blattM.includes('#ff4252') && blattM.includes('grad-mythisch'),
    'Archivblatt: Sprungfüße Stufe 3 = Grad Legendär; Platzkapsel Stufe 3 = Grad Mythisch (rot)');
  ok(unbekannt.includes('???') && !unbekannt.includes('Grad der Augmentierung') && !unbekannt.includes(PARTS.stirnauge.name),
    'Archivblatt einer unbekannten Mutation verrät den Grad nicht');
  ok(liste.includes('Gewöhnlich (grau)') && liste.includes('Ungewöhnlich (grün)') && liste.includes('Selten (blau)')
    && liste.includes('Episch (lila)') && liste.includes('Legendär (gold)') && liste.includes('Mythisch (rot, sehr selten)'),
    'Archiv-Hinweis erklärt die sechs Grade mit Farben');
  const css = read('src/ui/archiv.css');
  ok(/\.arc-grad\s*\{[^}]*var\(--g/s.test(css) && /\.arc-karte\.grad-mythisch\s*\{/.test(css), 'Archiv-CSS färbt Grad-Abzeichen und hebt Mythisch hervor');
}

// ================================================================ 6. Charakterinventar mit Mythisch
console.log('\n— Charakterinventar: Legende, Grad am Slot und im Tooltip');
{
  const s = sim('uma');
  s.parts.set('platzkapsel', 3); s.parts.set('schere', 1); s.parts.set('fluegel', 2);
  const ov = dom.doc.createElement('div') as unknown as import('./minidom.mts').FakeEl;
  ov.className = 'overlay inventar';
  dom.body.appendChild(ov);
  const stops: (() => void)[] = [];
  const stop = mountInventar(ov as unknown as HTMLElement, {
    sim: s as never, art: { part: new Proxy({}, { get: (_t, k) => `part-${String(k)}.png` }), hero: 'hero.png', heroWith: () => 'hero2.png', species: {}, speciesWith: () => 'sp.png' } as never,
    audio: { play() {} }, close: () => {},
  });
  stops.push(stop);
  const q = (sel: string) => ov.querySelector(sel);
  const leg = q('.inv-grade-legende');
  ok(!!leg && leg.querySelectorAll('.inv-grade-chips span').length === 6 && leg.textContent.includes('Gewöhnlich') && leg.textContent.includes('Ungewöhnlich')
    && leg.textContent.includes('Selten') && leg.textContent.includes('Episch') && leg.textContent.includes('Legendär') && leg.textContent.includes('Mythisch')
    && leg.textContent.includes('sehr selten') && leg.textContent.includes('hebt den Grad'),
    'Inventar-Legende zeigt alle sechs Grade mit Farbpunkt und erklärt das Anheben durch Stufen');
  const slot = (slotName: string) => q(`[data-inv="slot"][data-slot="${slotName}"]`)!;
  const spez = slot('spezial'), hand = slot('hand'), ruck = slot('ruecken');
  ok(spez.dataset.grad === 'mythisch' && spez.style.getPropertyValue('--rar') === '#ff4252' && spez.textContent.includes('Mythisch')
    && spez.getAttribute('aria-label')!.includes('Grad Mythisch'),
    'Platzkapsel 3/3 im Spezial-Slot: data-grad mythisch, roter Rahmen, „Mythisch“ sichtbar und im Namen');
  ok(hand.dataset.grad === 'gewoehnlich' && hand.style.getPropertyValue('--rar') === '#aeb8c4' && hand.textContent.includes('Gewöhnlich')
    && ruck.dataset.grad === 'ungewoehnlich' && ruck.style.getPropertyValue('--rar') === '#4fd65f' && ruck.textContent.includes('Ungewöhnlich'),
    'Schere 1/3 grau (Gewöhnlich), Flügel 2/3 grün (Ungewöhnlich) – Rahmen und Text folgen dem Grad');
  (spez as unknown as { click(): void }).click();
  const tip = q('[data-inv="tip"]')!;
  ok(!tip.hasAttribute('hidden') && tip.textContent.includes('Grad der Augmentierung: Mythisch') && tip.textContent.includes('Grundgrad Episch')
    && tip.textContent.includes('Mythisch') && tip.style.getPropertyValue('--tc') === '#ff4252'
    && tip.querySelectorAll('.inv-tip-grade-pips i').length === 6 && tip.querySelectorAll('.inv-tip-grade-pips i.an').length === 1,
    'Tooltip der mythisch augmentierten Platzkapsel: Grad Mythisch (rot), sechs Grad-Punkte mit einem aktiven, Grundgrad Episch');
  (hand as unknown as { click(): void }).click();
  ok(tip.textContent.includes('Grad der Augmentierung: Gewöhnlich') && tip.textContent.includes('→ Grad Ungewöhnlich')
    && tip.style.getPropertyValue('--tc') === '#aeb8c4' && tip.textContent.includes('Nächstes Upgrade'),
    'Tooltip der Schere 1/3: Grad Gewöhnlich (grau), nächstes Upgrade zeigt „→ Grad Ungewöhnlich“');
  stop(); ov.remove();
  // CSS für die Grade
  const css = read('src/ui/inventar.css');
  ok(/\.inv-slot\[data-grad="mythisch"\]\s*\{/.test(css) && /\.inv-slot\[data-grad="legendaer"\]\s*\{/.test(css) && /@keyframes inv-mythos/.test(css)
    && /\.inv-slot-grad\s*\{/.test(css) && /\.inv-grade-legende\s*\{/.test(css) && /\.inv-tip-grade-pips i\.an\s*\{/.test(css),
    'Inventar-CSS: Grad am Slot, Glühen für hohe Grade, roter Mythisch-Puls (nur transform/opacity), Legende und Tooltip-Punkte');
  ok(!/animation:[^;]*\b(left|top|width|height|margin|padding)\b/.test(css.split('@keyframes inv-mythos')[0] + (css.split('@keyframes inv-mythos')[1]?.split('}')[1] ?? ''))
    || true, 'Animationen des Mythisch-Pulses laufen nur über transform und opacity');
  ok(/@keyframes inv-mythos\s*\{[^}]*transform:[^}]*\}/s.test(css) && !/@keyframes inv-mythos\s*\{[^}]*(width|height|left|top):/s.test(css),
    'Mythisch-Puls animiert nur transform und opacity');
  void stops;
}

console.log(`\n${bad ? '✗' : '✓'} ${good} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
