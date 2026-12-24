/** The level-up cards (src/ui/hud.ts `levelCard` / `levelCardHtml` / `Hud.levelUp`), without a browser (tools/minidom.mts stands in):
 *  - every part × new / Stufe 2 / Stufe 3 and every value perk: exactly the four value lines (Schaden, Tempo, Reichweite, Krit) in that order,
 *    an element badge (the part's element, "Grundwert" for perks), no NaN / undefined / null in the HTML, and the sim is left as it was;
 *  - what changes is marked (was › now), what does not is plain; Leben shows as a chip;
 *  - a test part without damage (power 0) shows "Fähigkeit" and "—" for damage; a short run with a part at power 0 stays sound;
 *  - Hud.levelUp builds three .pick[data-i] buttons side by side and a click still takes the offer. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, installDom } from './minidom.mts';

// the CSS files are the browser's business: here they load as empty modules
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
const dom = installDom({ fine: true, storage: true });

const { Hud, CARD_ROWS, levelCard, levelCardHtml } = await import('../src/ui/hud.ts');
const { Sim } = await import('../src/game/sim.ts');
const { ELEMENTS, MUTATION_SLOT_NAMES, PARTS, PERKS, PERK_ELEMENT } = await import('../src/game/data.ts');
const { HEROES, PART_HERO } = await import('../src/game/helden.ts');
type PartId = keyof typeof PARTS;
type Offer = Parameters<typeof levelCard>[0];

const ROW_IDS = CARD_ROWS.map(([id]) => id).join(',');
const partArt = (p: string) => `${p}.png`;
const parse = (html: string) => { const box = new FakeEl('div'); box.innerHTML = html; return box; };
const state = (sim: InstanceType<typeof Sim>) => JSON.stringify([[...sim.parts], sim.perks, sim.main.max]);

/** builds one card and checks what every card must have; gives the parsed card back for the special checks */
function card(sim: InstanceType<typeof Sim>, o: Offer, what: string, elementName: string) {
  const before = state(sim);
  const c = levelCard(o, sim, partArt);
  const html = levelCardHtml(c, 0, o.kind);
  const box = parse(html);
  const vals = box.querySelectorAll('.val');
  const ids = vals.map((v) => v.dataset.v).join(',');
  const elem = box.querySelector('.elem');
  ok(vals.length === 4 && ids === ROW_IDS && vals.map((v) => v.querySelector('.k')!.textContent).join(',') === 'Schaden,Tempo,Reichweite,Krit',
    `${what}: vier Wertzeilen Schaden, Tempo, Reichweite, Krit (${ids})`);
  ok(!!elem && elem.textContent.trim() === elementName, `${what}: Element „${elem?.textContent.trim()}“`);
  ok(!/NaN|undefined|null|Infinity/.test(html), `${what}: keine NaN/undefined/null im HTML`);
  ok(vals.every((v) => v.querySelector('.n')!.textContent.trim() !== ''), `${what}: jede Wertzeile hat einen Wert`);
  ok(state(sim) === before, `${what}: der Lauf bleibt, wie er war (nur nachgerechnet)`);
  const row = (id: string) => c.rows.find((r) => r.id === id)!;
  return { c, box, html, row };
}

// ================================================================ every part × new / Stufe 2 / Stufe 3
for (const p of Object.keys(PARTS) as PartId[]) {
  const d = PARTS[p], el = ELEMENTS[d.element].name;
  // new: the blob does not have it yet (Tackle has it from the start: taken away for the check)
  const sim = new Sim(7);
  sim.parts.delete(p);
  if (!sim.parts.size) sim.parts.set(p === 'tackle' ? 'schere' : 'tackle', 1);
  const neu = card(sim, { kind: 'neu', part: p }, `${d.name} neu`, el);
  if (d.power > 0) {
    ok(neu.row('dmg').state === 'neu' && neu.row('tempo').state === 'neu' && neu.row('reach').state === 'neu' && /^\d+$/.test(neu.row('dmg').now) && /\/s$/.test(neu.row('tempo').now) && /\u00a0m$/.test(neu.row('reach').now),
      `${d.name} neu: Schaden ${neu.row('dmg').now}, Tempo ${neu.row('tempo').now}, Reichweite ${neu.row('reach').now} als neue Werte`);
    ok(neu.c.rank === 'Neues Körperteil' && neu.box.querySelectorAll('.xtra').length >= (d.extras?.length ?? 0), `${d.name} neu: Rang „Neues Körperteil“, Chips ${neu.box.querySelectorAll('.xtra').map((x) => x.textContent).join(' · ')}`);
  } else {
    // Auftrag 004: passive / utility parts show "—" for damage and "Fähigkeit: …", plus their place and changing number
    ok(neu.row('dmg').now === '—' && neu.row('dmg').state === 'none' && neu.row('tempo').now === '—' && neu.row('reach').now === '—' && !/\d/.test(neu.box.querySelector('[data-v="dmg"] .n')!.textContent),
      `${d.name} neu (0 Schaden): Schaden/Tempo/Reichweite „—“`);
    ok(!neu.box.querySelector('.ability') && !neu.box.querySelector('.synergie') && !!d.slot && neu.c.slot === MUTATION_SLOT_NAMES[d.slot] && !!neu.box.querySelector('.von') && !!neu.box.querySelector('.what'),
      `${d.name} neu: Platz „${neu.c.slot}“, kurze Kernzeile und Herkunft, keine langen Erklärungen`);
    ok(neu.c.rank === 'Neues Körperteil' && (!d.wert || [...neu.box.querySelectorAll('.xtra')].some((x) => x.textContent.includes(d.wert!(1)))),
      `${d.name} neu: Rang „Neues Körperteil“, Wert-Chip ${neu.box.querySelectorAll('.xtra').map((x) => x.textContent).join(' · ')}`);
  }
  // Stufe 2 and 3: active parts hit harder; passive parts keep 0 damage, get their new text and show old › new value
  for (const to of [2, 3]) {
    const s2 = new Sim(7);
    s2.parts.set(p, to - 1);
    const up = card(s2, { kind: 'stufe', part: p, to }, `${d.name} Stufe ${to}`, el);
    if (d.power > 0) {
      const dmg = up.row('dmg');
      ok(dmg.state === 'up' && Number(dmg.now) > Number(dmg.was) && up.row('tempo').state === 'same' && up.row('reach').state === 'same' && up.row('krit').state === 'same',
        `${d.name} Stufe ${to}: Schaden ${dmg.was} › ${dmg.now}, Tempo/Reichweite/Krit unverändert`);
      ok(up.box.querySelectorAll('.val.up u').length === 1 && up.box.querySelectorAll('.val.same').length === 3, `${d.name} Stufe ${to}: eine Zeile grün (alt › neu), drei gedimmt`);
    } else {
      ok(up.row('dmg').now === '—' && up.row('dmg').state === 'none' && up.c.text === d.up[to - 2] && !up.box.querySelector('.ability') && !up.box.querySelector('.synergie') && !!d.slot && up.c.slot === MUTATION_SLOT_NAMES[d.slot] && !!up.box.querySelector('.what'),
        `${d.name} Stufe ${to}: weiter 0 Schaden („—“), kurzer Kerntext, Fähigkeit nur im Glossar`);
      if (p === 'stirnauge') ok(up.row('krit').state === 'up' && parseFloat(up.row('krit').now.replace(',', '.')) > parseFloat(String(up.row('krit').was).replace(',', '.')) && up.box.querySelectorAll('.val.up u').length === 1,
        `${d.name} Stufe ${to}: Krit ${up.row('krit').was} › ${up.row('krit').now}`);
      else ok(up.box.querySelectorAll('.val.up u').length === 0, `${d.name} Stufe ${to}: keine Wertzeile grün (passiv)`);
      if (d.wert) ok([...up.box.querySelectorAll('.xtra')].some((x) => x.textContent.includes(d.wert!(to)) && x.textContent.includes(d.wert!(to - 1)) && x.textContent.includes('›')),
        `${d.name} Stufe ${to}: Wert-Chip ${up.box.querySelectorAll('.xtra').map((x) => x.textContent).join(' · ')}`);
    }
  }
}
// the side values: the Schere lifts crit for all, the Panzer defence, the Flügel walking
{
  const sim = new Sim(7);
  // Gespräch 10: Krit und Verteidigung kommen vom Helden (UMA in Node) – erwartet wird, was der Lauf selbst vor / mit dem Teil rechnet
  const pc = (k: number) => `${Math.round(k * 100)} %`;
  const withPart = <T,>(p: PartId, read: () => T): T => { sim.parts.set(p, 1); try { return read(); } finally { sim.parts.delete(p); } };
  const kritWas = pc(sim.stats().krit), kritNow = pc(withPart('schere', () => sim.stats().krit));
  const sch = card(sim, { kind: 'neu', part: 'schere' }, 'Schere neu (Krit)', 'Stahl');
  ok(sch.row('krit').state === 'up' && sch.row('krit').was === kritWas && sch.row('krit').now === kritNow && kritNow === pc(HEROES.uma.stats.crit + PART_HERO.schereKrit),
    `Schere neu: Krit ${sch.row('krit').was} › ${sch.row('krit').now} (+${Math.round(PART_HERO.schereKrit * 100)} Prozentpunkte)`);
  const vertWas = sim.stats().vert, vertNow = withPart('panzer', () => sim.stats().vert);
  const pz = card(sim, { kind: 'neu', part: 'panzer' }, 'Panzer neu (Verteidigung)', 'Stein');
  ok(vertNow > vertWas && pz.c.chips.some((x) => x.up && x.text === `Verteidigung ${vertWas} › ${vertNow}`), `Panzer neu: Chip ${pz.c.chips.map((x) => x.text).join(' · ')}`);
  const fl = card(sim, { kind: 'neu', part: 'fluegel' }, 'Flügel neu (Laufen)', 'Wind');
  ok(fl.c.chips.some((x) => x.up && x.text.startsWith('Laufen ')) && fl.c.chips.some((x) => x.text === 'schwebt') && fl.c.slot === 'Rücken' && fl.c.rows[0].now === '—' && !fl.box.querySelector('.ability') && !!fl.box.querySelector('.what') && !!fl.box.querySelector('.von'),
    `Flügel neu: Platz ${fl.c.slot}, Chips ${fl.c.chips.map((x) => x.text).join(' · ')}, Schaden „—“ + Fähigkeit`);
  const tk = card(sim, { kind: 'neu', part: 'tackle' }, 'Tackle neu (Krit gleich)', 'Wucht');
  ok(tk.row('krit').state === 'same' && tk.c.slot === 'Primärangriff', 'Tackle neu: Krit bleibt gedimmt, Platz „Primärangriff“ (außerhalb der sechs Plätze)');
}

// ================================================================ the value perks
for (const perk of Object.keys(PERKS) as (keyof typeof PERKS)[]) {
  const sim = new Sim(7);
  sim.parts.set('schere', 2);
  const r = card(sim, { kind: 'wert', perk }, `${PERKS[perk].name}`, PERK_ELEMENT.name);
  ok(r.c.rank === 'Verstärkung' && !!r.c.ref && r.box.querySelector('.ref')!.textContent.includes(r.c.ref!), `${PERKS[perk].name}: Verstärkung, gerechnet für ${r.c.ref}`);
  const ups = r.c.rows.filter((x) => x.state === 'up').map((x) => x.id).join(',');
  const want = { leben: '', kraft: 'dmg', krit: 'krit', tempo: 'tempo' }[perk];
  ok(ups === want, `${PERKS[perk].name}: geändert ${ups || 'keine Wertzeile'} (${r.c.rows.map((x) => x.was ? `${x.label} ${x.was} › ${x.now}` : `${x.label} ${x.now}`).join(', ')})`);
  if (perk === 'leben') ok(r.c.chips.some((x) => x.up && x.text === `Leben ${sim.main.max} › ${sim.main.max + 35}`), `Dicke Haut: Chip „Leben ${sim.main.max} › ${sim.main.max + 35}“`);
}
// with strong parts the strongest part is not the Tackle any more: the perk card shows the strongest
// (Gespräch 10: der Tackle ist der Primärangriff und schlägt jede Sekunde – Flügel und Sporen 3 reichen nicht mehr, Schere 3 schon)
{
  const sim = new Sim(7);
  sim.parts.set('fluegel', 3); sim.parts.set('sporen', 3); sim.parts.set('schere', 3);
  const r = levelCard({ kind: 'wert', perk: 'kraft' }, sim, partArt);
  ok(r.ref !== 'Tackle', `Urkraft mit starken Teilen: gerechnet für das stärkste Teil (${r.ref})`);
}

// ================================================================ a part without damage, with an ability
{
  const parts = PARTS as Record<string, (typeof PARTS)[PartId]>;
  parts.saugnapf = { name: 'Saugnapf', cd: 2.4, range: 3.2, power: 0, colour: '#ffd0f0', element: 'wind', ability: 'zieht Gegner zu dir heran', intro: 'Ein Napf, der saugt.', up: ['größerer Zug', 'zieht zwei'], extras: ['hält fest'] };
  const sim = new Sim(7);
  for (const [o, what] of [[{ kind: 'neu', part: 'saugnapf' }, 'Testteil power 0 neu'], [{ kind: 'stufe', part: 'saugnapf', to: 2 }, 'Testteil power 0 Stufe 2']] as const) {
    if (o.kind === 'stufe') sim.parts.set('saugnapf' as PartId, 1);
    const r = card(sim, o as Offer, what, 'Wind');
    ok(!r.box.querySelector('.ability') && !!r.box.querySelector('.what') && r.box.querySelector('.what')!.textContent.length > 0, `${what}: kurze Kernzeile, keine Fähigkeit auf der Karte`);
    ok(r.row('dmg').now === '—' && r.row('dmg').state === 'none' && !/\d/.test(r.box.querySelector('[data-v="dmg"] .n')!.textContent), `${what}: Schaden „—“, keine Schadenszahl`);
    ok(r.row('tempo').now.endsWith('/s') && r.row('reach').now.endsWith('\u00a0m'), `${what}: Tempo ${r.row('tempo').now} und Reichweite ${r.row('reach').now} bleiben`);
  }
  delete parts.saugnapf;
  // Auftrag 004: every real part has an element; mutations are either attackers (damage > 0, tempo, reach) or passive parts with an ability
  ok((Object.keys(PARTS) as PartId[]).every((p) => !!ELEMENTS[PARTS[p].element] && (PARTS[p].power > 0 ? p === 'tackle' || PARTS[p].cd > 0 && PARTS[p].range > 0 : !!PARTS[p].ability && PARTS[p].cd === 0 && !!PARTS[p].slot)),
    'alle echten Teile: Element aus ELEMENTS; Angreifer mit Schaden, Takt und Reichweite, passive Mutations mit Fähigkeit und Platz');

  // sim.ts with a part at power 0: a minute of fighting, every blow a whole number of at least 1, nothing NaN
  const keep = PARTS.tackle.power;
  PARTS.tackle.power = 0;
  try {
    const run = new Sim(11);
    let hits = 0, sound = true;
    for (let t = 0; t < 60 && !run.over; t += 1 / 60) {
      run.step(1 / 60);
      for (const ev of run.events.splice(0)) if (ev.e === 'hit' && ev.source === 'tackle') { hits++; if (!(Number.isFinite(ev.amount) && ev.amount >= 1)) sound = false; }
      if (run.pending > 0 && !run.encore) run.choose(run.offers()[0]);
    }
    ok(sound && run.enemies.every((e) => Number.isFinite(e.hp)) && run.blobs.every((b) => Number.isFinite(b.hp)), `Lauf mit Tackle power 0: ${hits} Tackle-Treffer, alle ≥ 1, nichts NaN`);
  } finally { PARTS.tackle.power = keep; }
}

// ================================================================ Auftrag 008: kein Bild/Chip/Text über dem Namen
{
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const css = read('src/ui/style.css') + '\n' + read('src/ui/ablauf.css');
  const flat = css.replace(/\n/g, ' ');
  const art = css.match(/\.levelup \.pick \.art \{[^}]*\}/)?.[0] ?? '';
  const img = css.match(/\.levelup \.pick \.art img \{[^}]*\}/)?.[0] ?? '';
  const name = css.match(/\.levelup \.pick b \{[^}]*\}/)?.[0] ?? '';
  ok(art.length > 0 && !/overflow:\s*hidden|position:\s*absolute/.test(art), 'Kartenbild: eigener Platz im Fluss, nichts wird abgeschnitten (kein overflow hidden)');
  ok(img.length > 0 && /width:\s*100%/.test(img) && /height:\s*100%/.test(img) && /max-width:\s*100%/.test(img) && /max-height:\s*100%/.test(img) && /object-fit:\s*contain/.test(img) && !/118%/.test(img),
    'Kartenbild bleibt im eigenen Bildfeld (max 100 %, object-fit contain), überlappt den Namen nicht');
  ok(name.length > 0 && /position:\s*relative/.test(name) && /z-index:\s*2/.test(name) && /width:\s*100%/.test(name) && /overflow-wrap:\s*anywhere/.test(name),
    'Name hat eigenen Fluss und liegt über der Deko (position relative, z-index 2), lange Namen brechen um');
  const head = [...css.matchAll(/\.levelup \.pick \.head \{[^}]*\}/g)].map((m) => m[0]).join(' ');
  ok(/flex-wrap:\s*wrap/.test(head) && !/\.levelup \.pick \.(?:slot|plus|synergie|ability)[^{]*\{[^}]*position:\s*absolute/.test(flat), 'Rang/Platz/Element und Chips/Fähigkeit/Synergie stehen im Fluss und können den Namen nicht überdecken');
  ok(/@media \(min-width: 640px\)/.test(css) && /@media \(min-width: 900px\) and \(min-height: 600px\)/.test(css) && /@media \(min-width: 1500px\) and \(min-height: 1000px\)/.test(css),
    'Kartenlayout bleibt für Handy (375 × 667 hochkant/quer) und Rechner gestuft');
  const long = (Object.keys(PARTS) as PartId[]).filter((p) => PARTS[p].name.length >= 11).map((p) => PARTS[p].name);
  ok(['Dornenpanzer', 'Stachelrücken', 'Platzkapsel'].every((n) => long.includes(n)), `lange Namen vorhanden: ${long.join(', ')}`);
  const sim = new Sim(7); sim.parts.set('schere', 2);
  const offers: Offer[] = [
    ...(Object.keys(PARTS) as PartId[]).map((part): Offer => ({ kind: 'neu', part })),
    { kind: 'stufe', part: 'schere', to: 2 },
    { kind: 'wert', perk: 'kraft' }, { kind: 'wert', perk: 'leben' },
    ...['str', 'int', 'hp', 'agi', 'mana', 'speed', 'crit'].map((attr): Offer => ({ kind: 'attr', attr: attr as never })),
  ];
  let checked = 0;
  for (const o of offers) {
    const c = levelCard(o, sim, partArt);
    const box = parse(levelCardHtml(c, 0, o.kind));
    const kids = box.querySelector('.pick')!.children;
    const ai = kids.findIndex((k) => k.classList.contains('art'));
    const bi = kids.findIndex((k) => k.tag === 'b');
    ok(ai >= 0 && bi === ai + 1 && kids[bi].textContent === c.name && kids.every((k, i) => i <= ai || k.tag === 'b' || k.classList.contains('head') || !/position/.test(k.getAttribute('style') ?? '')), `${o.kind === 'wert' || o.kind === 'attr' ? c.name : PARTS[o.part].name}: Bild, dann Name im Fluss, nichts dazwischen`);
    checked++;
  }
  ok(checked === offers.length && offers.length >= 20, `alle Kartensorten geprüft (${checked}: neu, Stufe, Verstärkung, Werte) samt langen Namen`);
}

// ================================================================ the HUD itself: three buttons, a click takes the offer
{
  const fxCalls: string[] = [];
  const fx = new Proxy({}, { get: (_t, name: string) => () => { fxCalls.push(name); } });
  const played: string[] = [];
  const audio = { play: (n: string) => { played.push(n); } };
  const host = new FakeEl('div');
  dom.body.appendChild(host);
  const root = new FakeEl('div');
  host.appendChild(root);
  const hud = Object.create(Hud.prototype) as InstanceType<typeof Hud>;
  Object.assign(hud as unknown as Record<string, unknown>, {
    root, fx, audio, art: { part: Object.fromEntries(Object.keys(PARTS).map((p) => [p, partArt(p)])) },
    h: { pause() {} }, overlay: null, unmount: null,
  });
  const sim = new Sim(7);
  sim.parts.set('schere', 1);
  const offers: Offer[] = [{ kind: 'neu', part: 'panzer' }, { kind: 'stufe', part: 'schere', to: 2 }, { kind: 'wert', perk: 'leben' }];
  let took: Offer | null = null;
  hud.levelUp(offers, 3, sim, (o) => { took = o; });
  const o = host.querySelector('.overlay.levelup')!;
  const picks = o.querySelectorAll('.picks > .pick');
  ok(picks.length === 3 && picks.every((p, i) => p.dataset.i === String(i)) && picks.map((p) => p.dataset.kind).join(',') === 'neu,stufe,wert', 'Hud.levelUp: drei Karten .pick[data-i] in einer Reihe (neu, stufe, wert)');
  ok(picks.every((p) => p.querySelectorAll('.val').length === 4 && !!p.querySelector('.elem') && !!p.querySelector('.rays') && !!p.querySelector('.shine')), 'jede Karte: vier Wertzeilen, Element, Strahlen und Glanz');
  ok(!/NaN|undefined/.test(o.innerHTML), 'Level-up-Blatt: keine NaN/undefined');
  dom.clock.tick(800);
  ok(fxCalls.filter((n) => n === 'rim').length === 3 && played.filter((n) => n === 'reveal').length === 3, 'Aufdecken: drei Mal Klang und Leuchtrand wie bisher');
  picks[1].click();
  ok(picks[1].classList.contains('chosen') && picks[0].classList.contains('gone') && picks[2].classList.contains('gone') && played.includes('pick'), 'Wahl: gewählte Karte „chosen“, die anderen „gone“, Klang „pick“');
  dom.clock.tick(500);
  ok(took === offers[1], 'die gewählte Karte gibt ihr Angebot weiter');
}

console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : '\nLevel-up-Karten: alles in Ordnung');
process.exit(bad ? 1 : 0);
