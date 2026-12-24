/** The game master's page "Begegnungen" (src/ui/gmbegegnungen.ts) run for real in Node, on the small stand-in for the browser (tools/minidom.mts),
 * with a storage that keeps what is written.
 *  - the page builds without an error; both tabs, every card open
 *  - every control changes the saved set as it should: a guardian added, placed by a tap on the map (and pushed off the pond), a mutation per
 *    slot, species / variant, level, factors (one step, press and hold, keyboard, typed, double tap = factory), name and line (tidied, never empty); groups (species in and
 *    out, the last one stays, level, place, add / remove); stages (add, rename, order, remove with a question, the last one stays, never a map
 *    without enemies), "danach eine Zufalls-Begegnung" and its pool; encounters (new, weight and chance, on/off, enemies, mutations on and off,
 *    per enemy, leader, duplicate, delete with a question and out of every pool); back to the factory; export / import (rubbish changes nothing
 *    and says so, a foreign set is cleaned)
 *  - the controls are the shared ones of src/ui/gmregler.ts: every number a regler (plus/minus, typed number + change, limit with a note,
 *    factory mark, double tap on the rail = factory), every "one of a list" an Auswahlliste (opens, chooses, saves; picture or colour dot +
 *    effect text in each entry; Esc closes only the list)
 *  - after every action the saved set is valid (sanitize(x) equals x) and in the storage
 *  - the way in and out through the HUD: only from the game master's area; "Zurück", Esc and a tap beside go back there
 *  - when it is closed nothing listens and nothing runs; gmbegegnungen.css: braces, animations, loops, every class styled and used. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // the HUD pulls the shared spiel-kit (TypeScript in node_modules): Node does not strip the types there by itself
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (cond) good++; else bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;

// the window's pointer ends: kept here so a test can let go of a held button
const winOn = new Map<string, ((ev: unknown) => void)[]>();
{
  const w = (globalThis as Record<string, unknown>).window as { addEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void; removeEventListener: (t: string, f: (ev: unknown) => void, o?: unknown) => void };
  const add = w.addEventListener, rem = w.removeEventListener;
  w.addEventListener = (t, f, o) => { winOn.set(t, [...(winOn.get(t) ?? []), f]); add(t, f, o); };
  w.removeEventListener = (t, f, o) => { winOn.set(t, (winOn.get(t) ?? []).filter((x) => x !== f)); rem(t, f, o); };
}
const letGo = () => { for (const f of [...(winOn.get('pointerup') ?? [])]) f(new FakeEvent('pointerup')); };
const winFire = (t: string, ev: FakeEvent) => { for (const f of [...(winOn.get(t) ?? [])]) f(ev); };

const enc = await import('../src/game/encounters.ts');
const layout = await import('../src/game/layout.ts');
const { mountGmBegegnungen } = await import('../src/ui/gmbegegnungen.ts');
enc.loadEncounters(globalThis.localStorage as Storage);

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
};
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nothing for ${sel}`); return e; };
/** switched off: the attribute in the markup, or the property set by the page (the stand-in keeps them apart) */
const off = (el: FakeEl) => el.hasAttribute('disabled') || el.disabled;

// ---------------------------------------------------------------- the page on its own
const root = new FakeEl('div');
root.className = 'overlay gm gm-beg';
dom.body.appendChild(root);
let backs = 0;
let stop: () => void = () => {};
let built = true;
try { stop = mountGmBegegnungen(root as unknown as HTMLElement, { audio: audio as never, fx: fx as never, art: art as never, back: () => { backs++; } }); }
catch (e) { built = false; console.error(e); }
ok(built, 'das Blatt baut sich ohne Fehler');

const set = () => enc.currentSet();
const moos = () => enc.mapOf(set());
const stage = (id: string) => moos().stages.find((s) => s.id === id)!;
const guard = (id: string) => moos().stages.flatMap((s) => s.guardians).find((g) => g.id === id);
const encounter = (id: string) => set().encounters.find((e) => e.id === id);
const toast = () => q(root, '[data-toast]');
let actions = 0, invalid: string[] = [];
/** after every action: the saved set is clean and is what the storage holds */
const valid = (what: string) => {
  actions++;
  const s = set();
  const clean = enc.sameSet(enc.sanitize(JSON.parse(JSON.stringify(s))), s);
  const kept = store.get(enc.ENCOUNTER_KEY);
  const stored = enc.isFactorySet(s) ? kept === undefined : !!kept && enc.sameSet(JSON.parse(kept), s);
  if (!clean || !stored) invalid.push(`${what}${clean ? '' : ' (nicht sauber)'}${stored ? '' : ' (Speicher anders)'}`);
};
const tap = (sel: string, what = sel) => { const e = q(root, sel); e.click(); valid(what); return e; };
const press = (sel: string) => { q(root, sel).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0 })); valid(`halten ${sel}`); };
const type = (sel: string, v: string, commit = true) => { const i = q(root, sel) as unknown as { value: string }; i.value = v; q(root, sel).dispatchEvent(new FakeEvent('input')); if (commit) q(root, sel).dispatchEvent(new FakeEvent('change')); valid(`Text ${sel}`); };
/** the point on the (stand-in) screen where the map shows the level's (x, z): the same `meet` fit as the page */
const W = layout.HALF_X * 2, H = layout.HALF_Z * 2;
const tapMap = (t: string, x: number, z: number) => {
  const svg = q(root, `[data-map][data-t="${t}"]`);
  const r = svg.getBoundingClientRect(), s = Math.min(r.width / W, r.height / H);
  const cx = r.left + (r.width - W * s) / 2 + (x + layout.HALF_X) * s, cy = r.top + (r.height - H * s) / 2 + (z + layout.HALF_Z) * s;
  // the tap lands on something inside the map (a rock, the ground): the page finds the map from there
  const inner = svg.querySelector('circle') ?? svg;
  inner.dispatchEvent(new FakeEvent('click', { detail: 1, clientX: cx, clientY: cy }));
  valid(`Karte ${t}`);
};
// ---- the shared controls (src/ui/gmregler.ts): a regler has the key `<field>|<target>`, a list `<act>|<target>` (a slot: `slot|<target>|<slot>`)
const pm = (key: string, d: 1 | -1) => `[data-rg-pm="${key}"][data-rg-d="${d}"]`;
/** what the number field shows (after a new build it is in the attribute, under the finger in .value) */
const feld = (key: string) => { const f = q(root, `[data-rg-feld="${key}"]`); return f.value || f.getAttribute('value') || ''; };
/** type a number into a regler and leave the field (change) */
const typeNum = (key: string, v: string) => type(`[data-rg-feld="${key}"]`, v);
/** two quick taps with a finger on the rail: back to the factory value */
let tapTime = 10_000;
const doubleTap = (key: string) => {
  tapTime += 5000;
  for (const t of [tapTime, tapTime + 200]) {
    q(root, `[data-rg-bahn="${key}"]`).dispatchEvent(new FakeEvent('pointerdown', { pointerId: 8, button: 0, pointerType: 'touch', clientX: 90, clientY: 300, timeStamp: t }));
    winFire('pointerup', new FakeEvent('pointerup', { pointerId: 8, clientX: 90, clientY: 300, timeStamp: t + 60 }));
  }
  valid(`Doppeltipp ${key}`);
};
/** open a list (its button), give back the open sheet */
const openList = (key: string) => { tap(`[data-al-knopf="${key}"]`, `Liste ${key} auf`); return root.querySelector('.al-lage'); };
/** open a list and choose the entry `v` */
const choose = (key: string, v: string, what = `${key} = ${v}`) => { openList(key); tap(`.al-lage .al-ein[data-v="${v}"]`, what); };
/** the text on a list's button (what is chosen now) */
const knopf = (key: string) => q(root, `[data-al-knopf="${key}"]`).textContent;

ok(enc.isFactorySet() && !store.has(enc.ENCOUNTER_KEY), 'Start: Werkseinstellung, nichts gespeichert');
ok(root.querySelectorAll('[data-back]').length === 2 && q(root, 'h1').textContent === 'Begegnungen' && !!root.querySelector('.gm-console'), 'Kopf „Begegnungen“ mit Terminal-Zeile, zwei Wege zurück');
ok(root.querySelectorAll('.gb-tab').length === 2 && q(root, '.gb-tab[data-v="stufen"]').getAttribute('aria-selected') === 'true', 'zwei Reiter, „Stufen und Wächter“ gewählt');
ok(root.querySelectorAll('.gb-stage').length === 3 && root.querySelectorAll('.gb-stage.open').length === 1, 'drei Stufen ab Werk, die erste aufgeklappt');
ok(q(root, '[data-state]').textContent.includes('Werkseinstellung') && off(q(root, '[data-act="ask"][data-v="reset"]')), 'Anzeige „Werkseinstellung“, Zurücksetzen gesperrt');
ok(!!root.querySelector('.gb-overview svg.gb-map') && root.querySelectorAll('.gb-overview .gb-pt').length === 4, 'Stufe 1: Übersichtskarte mit 3 Gruppen und 1 Wächter');
ok(!!root.querySelector('.gb-overview .gb-m-pond') && root.querySelectorAll('.gb-overview .gb-m-met').length === 3 && root.querySelectorAll('.gb-overview .gb-m-cat').length === 4 && !!root.querySelector('.gb-overview .gb-m-land'), 'Karte: Teich, drei Meteore, Raupe, Landeplatz');

// ---- a guardian: add, place, mutations, factors, species, variant, level, name
tap('[data-act="add-guard"][data-t="st:landung"]', 'Wächter hinzufügen');
ok(stage('landung').guardians.length === 2 && !!guard('waechter') && root.querySelectorAll('.gb-guard.open').length === 1, 'Wächter hinzufügen: zweiter Wächter in Stufe 1, gleich aufgeklappt');
const g0 = guard('waechter')!;
ok(enc.isFree(g0.x, g0.z) && !enc.isFactorySet() && q(root, '[data-state]').textContent.includes('Geändert'), '… steht auf freiem Boden; Anzeige „Geändert“');
let target = { x: 8, z: -12 };
for (const [x, z] of [[8, -12], [-12, -6], [12, -3], [-6, 12]]) if (enc.isFree(x, z, 1.2)) { target = { x, z }; break; }
tapMap('g:waechter', target.x, target.z);
ok(Math.abs(guard('waechter')!.x - target.x) < 0.03 && Math.abs(guard('waechter')!.z - target.z) < 0.03, `Ort per Karten-Tipp: (${target.x}, ${target.z}) → (${guard('waechter')!.x}, ${guard('waechter')!.z})`);
tapMap('g:waechter', layout.POND.x, layout.POND.z);
const inPond = guard('waechter')!;
ok(enc.isFree(inPond.x, inPond.z) && Math.hypot(inPond.x - layout.POND.x, inPond.z - layout.POND.z) > layout.POND.r * 0.9 && toast().dataset.tone === 'warn' && toast().textContent.includes('nicht frei'), `Tipp in den Teich: auf freien Boden gerückt (${inPond.x}, ${inPond.z}), mit Hinweis`);
root.querySelector('[data-map][data-t="g:waechter"] circle')!.dispatchEvent(new FakeEvent('click', { detail: 0, clientX: 0, clientY: 0 }));
ok(guard('waechter')!.x === inPond.x && guard('waechter')!.z === inPond.z, 'ein Klick ohne Zeiger (Tastatur) auf die Karte setzt keinen Ort');
tap('[data-act="nudge"][data-t="g:waechter"][data-dx="0.5"]', 'Ort fein');
ok(Math.abs(guard('waechter')!.x - (inPond.x + 0.5)) < 0.6, 'Pfeil verschiebt den Ort fein');

ok(['kopf', 'koerper', 'hand', 'ruecken', 'fuesse', 'spezial'].every((s) => !!root.querySelector(`[data-al-knopf="slot|g:waechter|${s}"]`)) && knopf('slot|g:waechter|kopf').includes('Leer'),
  'sechs Plätze als Auswahllisten, jeder Knopf zeigt, was drin ist („Leer“)');
const slotSheet = openList('slot|g:waechter|kopf');
// Gespräch 5: the list grows with the workshop's changes (src/game/aliens.ts `MODS`)
const { MODS, MODS_BY_SLOT } = await import('../src/game/aliens.ts');
const slotOpts = slotSheet?.querySelectorAll('.al-ein') ?? [];
ok(slotOpts.length === 1 + MODS_BY_SLOT.kopf.length && slotOpts.filter((o) => o.dataset.v).every((o) => !!o.querySelector('.al-punkt') && (o.querySelector('.al-bild')!.getAttribute('style') ?? '').includes('--f:') && (o.querySelector('small')?.textContent.length ?? 0) > 8) && q(slotSheet!, '.al-ein.sel').dataset.v === '',
  `Platz „Kopf“ öffnet Leer + ${MODS_BY_SLOT.kopf.length} Mutationen (Farbpunkt und Wirkungstext), „Leer“ ist gewählt`);
tap('.al-lage .al-ein[data-v="helm"]', 'Helm');
ok(guard('waechter')!.mods.join() === 'helm' && !root.querySelector('.al-lage') && knopf('slot|g:waechter|kopf').includes('Helm'), 'Mutation setzen: Helm am Kopf, die Liste schließt, der Knopf zeigt „Helm“');
choose('slot|g:waechter|spezial', 'wut', 'Wut');
choose('slot|g:waechter|kopf', 'hoerner', 'Hörner');
ok(guard('waechter')!.mods.join() === 'hoerner,wut', 'Hörner ersetzen den Helm (eine je Platz), Reihenfolge der Plätze');
choose('slot|g:waechter|kopf', '', 'Kopf leer');
ok(guard('waechter')!.mods.join() === 'wut', '„Leer“ nimmt die Mutation wieder ab');
openList('slot|g:waechter|hand');
q(root, '.al-lage .al-ein').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
ok(!root.querySelector('.al-lage') && guard('waechter')!.mods.join() === 'wut' && backs === 0, 'Esc in einer offenen Liste schließt nur die Liste (nichts geändert, das Blatt bleibt)');

const hp0 = guard('waechter')!.hpMul;
const HP = 'hpMul|g:waechter', DMG = 'dmgMul|g:waechter', SIZE = 'sizeMul|g:waechter', XP = 'xpMul|g:waechter';
ok([HP, DMG, SIZE, XP].every((k) => !!root.querySelector(`[data-rg="${k}"] .rg-bahn[role="slider"]`) && !!root.querySelector(`[data-rg="${k}"] .rg-werk`)) && !root.querySelector('[data-step]') && !root.querySelector('.gb-seg'),
  'die vier Faktoren sind Regler (Schiene als Slider, Werk-Marke), keine alten Stepper oder Segmente mehr');
const blank = enc.blankGuardian();
ok(q(root, `[data-rg-bahn="${HP}"]`).getAttribute('title')!.includes(`Werk: ×${String(blank.hpMul).replace('.', ',')}`) && feld(HP) === String(hp0).replace('.', ',') && q(root, `[data-rg="${HP}"] .rg-vor`).textContent === '×',
  `neuer Wächter: Werk = Grundwert eines neuen Wächters (×${blank.hpMul}), Zahl mit „×“ davor`);
press(pm(HP, 1));
letGo(); valid('loslassen');
ok(guard('waechter')!.hpMul === Math.round((hp0 + 0.1) * 100) / 100, `Faktor ändern: Leben ×${hp0} → ×${guard('waechter')!.hpMul}`);
ok(feld(HP) === String(guard('waechter')!.hpMul).replace('.', ',') && q(root, `[data-rg="${HP}"]`).classList.contains('ab'), '… das Zahlenfeld zeigt es, die Werk-Marke leuchtet (vom Werk weg)');
press(pm(DMG, 1));
const heldBtn = q(root, pm(DMG, 1));
clock.tick(420 + 90 * 5 + 10);
const dmgHeld = guard('waechter')!.dmgMul;
ok(dmgHeld >= 1.5 && q(root, pm(DMG, 1)) === heldBtn && feld(DMG) === String(dmgHeld).replace('.', ','), `gedrückt halten zählt weiter (Schaden ×${dmgHeld}), der Knopf unter dem Finger bleibt derselbe, das Feld zählt mit`);
letGo(); valid('loslassen');
clock.tick(2000);
ok(guard('waechter')!.dmgMul === dmgHeld && q(root, pm(DMG, 1)) !== heldBtn, 'Loslassen hält an, danach baut sich das Blatt neu');
press(pm(SIZE, -1));
clock.tick(30_000); letGo(); valid('Größe ganz klein');
ok(guard('waechter')!.sizeMul === enc.LIMITS.mul[0] && off(q(root, pm(SIZE, -1))) && feld(SIZE) === '0,25', `lange halten endet an der Grenze (Größe ×${enc.LIMITS.mul[0]}, das Feld zeigt „0,25“), Minus ist dann aus`);
q(root, pm(XP, 1)).dispatchEvent(new FakeEvent('click', { detail: 0 })); valid('Tastatur');
ok(guard('waechter')!.xpMul === 2.25, 'Tastatur (Klick ohne Zeiger): ein Schritt');
// typing: comma or point, the raster of the steps, outside → the limit with a note in the toast
typeNum(XP, '3,12');
ok(guard('waechter')!.xpMul === 3.1 && feld(XP) === '3,1', `Faktor eintippen „3,12“: aufs feine Raster 0,05 → ×${guard('waechter')!.xpMul}, gespeichert`);
typeNum(HP, '0,25');
ok(guard('waechter')!.hpMul === enc.LIMITS.mul[0] && feld(HP) === '0,25', `die untere Grenze lässt sich eintippen (Leben ×${guard('waechter')!.hpMul}, Plus/Minus gehen weiter in 0,1-Schritten)`);
q(root, pm(XP, 1)).dispatchEvent(new FakeEvent('click', { detail: 0 })); valid('Tastatur');
ok(guard('waechter')!.xpMul === 3.25, `Plus nach dem Eintippen: auf das Schritt-Raster 0,25 (×${guard('waechter')!.xpMul})`);
typeNum(XP, '9');
ok(guard('waechter')!.xpMul === enc.LIMITS.mul[1] && toast().dataset.tone === 'warn' && toast().textContent.includes('Höchstens ×4'),
  `Faktor „9“ eingetippt: auf die Grenze ×4, Hinweis in der Meldungszeile („${toast().textContent}“)`);
typeNum(SIZE, '1.2');
ok(guard('waechter')!.sizeMul === 1.2, `Faktor mit Punkt eintippen „1.2“: Größe ×${guard('waechter')!.sizeMul}`);
typeNum(SIZE, 'groß');
ok(guard('waechter')!.sizeMul === 1.2 && toast().textContent.includes('keine Zahl'), 'keine Zahl eingetippt: nichts geändert, Hinweis');
doubleTap(XP);
ok(guard('waechter')!.xpMul === blank.xpMul && feld(XP) === String(blank.xpMul).replace('.', ',') && toast().dataset.tone === 'good' && toast().textContent.includes('Werk'), `Doppeltipp auf die Schiene: zurück auf Werk ×${blank.xpMul}, mit Meldung`);

choose('lvl|g:waechter', '3', 'Level 3');
ok(guard('waechter')!.level === 3 && knopf('lvl|g:waechter').includes('Level 3'), 'Level 3 (aus der Liste), der Knopf zeigt es');
const lvlSheet = openList('lvl|g:waechter');
ok((lvlSheet?.querySelectorAll('.al-ein') ?? []).length === enc.LIMITS.level[1] && lvlSheet!.querySelectorAll('.al-ein .al-punkt').length === enc.LIMITS.level[1] && lvlSheet!.querySelectorAll('.al-ein small').length === enc.LIMITS.level[1] && q(lvlSheet!, '.al-ein.sel').dataset.v === '3',
  'Level-Liste: alle Level mit Farbpunkt und Wirkungstext, Level 3 markiert');
tap('.al-lage .al-ein[data-v="3"]', 'Level 3 noch mal');
ok(!root.querySelector('.al-lage') && guard('waechter')!.level === 3, 'der schon gewählte Eintrag schließt nur die Liste');
ok(!root.querySelector('[data-al-knopf="variant|g:waechter"]'), 'Zwickkäfer: keine Variante zur Wahl');
const spSheet = openList('sp|g:waechter');
const spOpts = spSheet?.querySelectorAll('.al-ein') ?? [];
ok(spOpts.length === enc.SPECIES_LIST.length && spOpts.every((o) => !!o.querySelector('.al-bild img') && (o.querySelector('small')?.textContent ?? '').includes('Leben')) && q(spSheet!, '.al-ein.sel').dataset.v === 'zwick',
  `Art-Liste: alle ${enc.SPECIES_LIST.length} Arten mit Bild und Wirkung (Leben, Schaden, Kampfart), die jetzige markiert`);
tap('.al-lage .al-ein[data-v="nippel"]', 'Art Nippelzwicker');
ok(guard('waechter')!.sp === 'nippel' && knopf('sp|g:waechter').includes('Gribber') && !!root.querySelector('[data-al-knopf="variant|g:waechter"]'), 'Art wählen: Gribber, jetzt mit einer Varianten-Liste');
const varSheet = openList('variant|g:waechter');
ok((varSheet?.querySelectorAll('.al-ein') ?? []).length === 4 && varSheet!.querySelectorAll('.al-ein .al-punkt').length === 4 && varSheet!.querySelectorAll('.al-ein small').length === 4, 'Varianten-Liste: vier Einträge mit Farbpunkt und Wirkungstext');
tap('.al-lage .al-ein[data-v="elite"]', 'Elite');
ok(guard('waechter')!.variant === 'elite' && knopf('variant|g:waechter').includes('Elite'), 'Variante Elite');
choose('sp|g:waechter', 'panzer', 'Art Panzerkäfer');
ok(guard('waechter')!.sp === 'panzer' && guard('waechter')!.variant === null && enc.isFree(guard('waechter')!.x, guard('waechter')!.z), 'zurück auf eine Art ohne Varianten: Variante fällt weg, Ort bleibt frei');

type('input[data-text="name"][data-t="g:waechter"]', '  Knurr   Knut ');
ok(guard('waechter')!.name === 'Knurr Knut' && (q(root, 'input[data-text="name"][data-t="g:waechter"]') as unknown as { value: string }).value === 'Knurr Knut' && q(root, '[data-label="g:waechter"]').textContent === 'Knurr Knut', 'Name: bereinigt gespeichert, Feld und Kopf zeigen ihn');
type('input[data-text="name"][data-t="g:waechter"]', '   ');
ok(guard('waechter')!.name === 'Knurr Knut' && toast().dataset.tone === 'bad', 'leerer Name wird abgelehnt, der alte bleibt');
type('input[data-text="text"][data-t="g:waechter"]', 'Brummt <laut> & "knurrt"');
ok(!/[<>&"]/.test(guard('waechter')!.text) && guard('waechter')!.text.includes('Brummt') && toast().dataset.tone === 'warn', 'Spruch ohne Markup-Zeichen gespeichert, mit Hinweis');
type('input[data-text="name"][data-t="st:landung"]', 'Ankunft', false);
press(pm(HP, 1)); letGo(); valid('loslassen');
ok(stage('landung').name === 'Ankunft', 'getippter, noch nicht verlassener Text geht mit der nächsten Änderung nicht verloren');

tap('[data-act="del-guard"][data-t="g:waechter"]', 'Wächter entfernen');
ok(stage('landung').guardians.length === 1 && !guard('waechter'), 'Wächter entfernen');

// ---- groups
tap('[data-act="toggle"][data-key="gr:landung:0"]', 'Gruppe 1 auf');
const before = stage('landung').groups[0].list.length;
ok(knopf('grp-add-sp|gr:landung:0').includes('+ Art hinzufügen') && !!root.querySelector('[data-al="grp-add-sp|gr:landung:0"].gb-al-add .al-ohne'), 'Gruppe: „+ Art hinzufügen“ ist eine Liste (leerer Knopf)');
const addSheet = openList('grp-add-sp|gr:landung:0');
ok((addSheet?.querySelectorAll('.al-ein') ?? []).length === enc.SPECIES_LIST.length && !addSheet!.querySelector('.al-ein.sel'), '… sie bietet jede Art an, keine ist vorgewählt');
tap('.al-lage .al-ein[data-v="spucker"]', 'Art hinzu');
ok(stage('landung').groups[0].list.length === before + 1 && stage('landung').groups[0].list.at(-1) === 'spucker' && knopf('grp-add-sp|gr:landung:0').includes('+ Art hinzufügen'), 'Gruppe: Art hinzufügen (der Knopf bleibt „+ Art hinzufügen“)');
tap('[data-act="grp-del-sp"][data-t="gr:landung:0"][data-i="0"]', 'Art weg');
ok(stage('landung').groups[0].list.length === before, 'Gruppe: Art entfernen');
while (stage('landung').groups[0].list.length > 1) tap('[data-act="grp-del-sp"][data-t="gr:landung:0"][data-i="0"]');
ok(off(q(root, '[data-act="grp-del-sp"][data-t="gr:landung:0"]')) && stage('landung').groups[0].list.length === 1, 'die letzte Art einer Gruppe bleibt (Knopf aus)');
choose('lvl|gr:landung:0', '2', 'Gruppe Level 2');
ok(stage('landung').groups[0].level === 2 && knopf('lvl|gr:landung:0').includes('Level 2'), 'Gruppe: Level 2');
tapMap('gr:landung:0', target.x, target.z);
ok(Math.abs(stage('landung').groups[0].x - target.x) < 0.6 && Math.abs(stage('landung').groups[0].z - target.z) < 0.6, 'Gruppe: Ort per Karten-Tipp');
const nGroups = stage('landung').groups.length;
tap('[data-act="add-group"][data-t="st:landung"]', 'Gruppe hinzu');
ok(stage('landung').groups.length === nGroups + 1 && stage('landung').groups.every((g) => enc.isFree(g.x, g.z)), 'Gruppe hinzufügen, auf freiem Boden');
tap(`[data-act="del-group"][data-t="gr:landung:${nGroups}"]`, 'Gruppe weg');
ok(stage('landung').groups.length === nGroups, 'Gruppe entfernen');

// ---- stages
tap('[data-act="after-on"][data-t="st:landung"]', 'danach aus');
ok(stage('landung').after.on === false, 'Schalter „Danach eine Zufalls-Begegnung“ aus');
tap('[data-act="after-on"][data-t="st:landung"]', 'danach an');
ok(stage('landung').after.on === true && root.querySelectorAll('[data-act="pool"][data-t="st:landung"]').length === set().encounters.length, '… an: Häkchen für jede Begegnung');
tap('[data-act="pool"][data-t="st:landung"][data-v="giftnest"]', 'Pool');
ok(stage('landung').after.pool.join() === 'giftnest' && q(root, '[data-act="pool"][data-t="st:landung"][data-v="giftnest"] em').textContent === '100 %', 'Pool: nur „Giftnest“, Chance 100 %');
tap('[data-act="add-stage"]', 'Stufe hinzu');
ok(moos().stages.length === 4 && moos().stages[3].id === 'stufe-4' && root.querySelectorAll('.gb-stage.open').length === 2, 'Stufe hinzufügen (leer, aufgeklappt)');
ok(root.textContent.includes('leer – wird übersprungen'), '… leere Stufe sagt, dass sie übersprungen wird');
tap('[data-act="stage-up"][data-t="st:stufe-4"]', 'Stufe hoch');
ok(moos().stages.map((s) => s.id).join() === 'landung,pilzfeld,stufe-4,herz', 'Reihenfolge: nach vorn');
tap('[data-act="stage-down"][data-t="st:stufe-4"]', 'Stufe runter');
ok(moos().stages.map((s) => s.id).join() === 'landung,pilzfeld,herz,stufe-4', 'Reihenfolge: nach hinten');
tap('[data-act="ask"][data-v="del-stage:stufe-4"]', 'fragen');
ok(!!root.querySelector('.gb-ask') && moos().stages.length === 4, 'Stufe entfernen fragt erst im Blatt');
tap('[data-act="no"]', 'nein');
ok(!root.querySelector('.gb-ask') && moos().stages.length === 4, '„Nein“ behält sie');
for (const id of ['stufe-4', 'pilzfeld', 'herz']) {
  if (!root.querySelector(`[data-act="ask"][data-v="del-stage:${id}"]`)) tap(`[data-act="toggle"][data-key="s:${id}"]`);
  tap(`[data-act="ask"][data-v="del-stage:${id}"]`); tap(`[data-act="yes"][data-v="del-stage:${id}"]`, `Stufe ${id} weg`);
}
ok(moos().stages.length === 1 && off(q(root, '[data-act="ask"][data-v="del-stage:landung"]')), 'Stufen entfernen bis auf eine: die letzte bleibt (Knopf aus)');
tap('[data-act="add-stage"]');
tap('[data-act="ask"][data-v="del-stage:landung"]'); tap('[data-act="yes"][data-v="del-stage:landung"]', 'letzte mit Gegnern weg?');
ok(moos().stages.length === 2 && stage('landung').groups.length > 0 && toast().textContent.includes('Mindestens ein Gegner'), 'eine Karte ohne Gegner gibt es nicht: abgelehnt mit Hinweis');

// ---- reset
tap('[data-act="ask"][data-v="reset"]', 'zurücksetzen?');
ok(!enc.isFactorySet() && !!root.querySelector('.gb-ask'), 'Zurücksetzen fragt erst');
tap('[data-act="yes"][data-v="reset"]', 'zurücksetzen');
ok(enc.isFactorySet() && !store.has(enc.ENCOUNTER_KEY) && root.querySelectorAll('.gb-stage').length === 3 && q(root, '[data-state]').textContent.includes('Werkseinstellung'), 'Zurücksetzen = Werk (Speicher leer, drei Stufen, Anzeige „Werkseinstellung“)');

// ---- encounters
tap('.gb-tab[data-v="pool"]', 'Reiter Begegnungen');
ok(root.querySelectorAll('.gb-enc').length === 4 && !root.querySelector('.gb-stage') && q(root, '.gb-tab[data-v="pool"]').getAttribute('aria-selected') === 'true', 'Reiter „Begegnungen“: vier ab Werk');
tap('[data-act="add-enc"]', 'neue Begegnung');
const e = () => encounter('begegnung')!;
ok(set().encounters.length === 5 && !!e() && root.querySelectorAll('.gb-enc.open').length === 1, 'Begegnung anlegen (aufgeklappt)');
const w0 = e().weight;
const WT = 'weight|e:begegnung';
ok(!!root.querySelector(`[data-rg="${WT}"] .rg-werk`) && q(root, `[data-rg-bahn="${WT}"]`).getAttribute('title')!.includes(`Werk: ${enc.blankEncounter().weight}`) && feld(WT) === String(w0),
  `Gewicht ist ein Regler mit Werk-Marke (neue Begegnung: Werk ${enc.blankEncounter().weight})`);
press(pm(WT, 1)); letGo(); valid('loslassen');
ok(e().weight === w0 + 5, `Gewicht ${w0} → ${e().weight}`);
const sum = enc.mapOf(set()) && set().encounters.filter((x) => x.on && x.weight > 0 && x.enemies.length).reduce((n, x) => n + x.weight, 0);
ok(q(root, '.gb-enc.open .gb-chance').textContent.includes(`${Math.round((e().weight / sum) * 100)} %`), `Chance im Pool: ${q(root, '.gb-enc.open .gb-chance').textContent}`);
typeNum(WT, '33');
ok(e().weight === 35 && feld(WT) === '35' && JSON.parse(store.get(enc.ENCOUNTER_KEY)!).encounters.find((x: { id: string }) => x.id === 'begegnung').weight === 35, 'Gewicht „33“ eingetippt: aufs Raster 5 → 35, gespeichert');
typeNum(WT, '250');
ok(e().weight === 100 && toast().dataset.tone === 'warn' && toast().textContent.includes('Höchstens 100'), `Gewicht „250“: auf die Grenze 100, Hinweis („${toast().textContent}“)`);
doubleTap(WT);
ok(e().weight === enc.blankEncounter().weight && toast().textContent.includes('Werk'), `Doppeltipp: Gewicht zurück auf Werk ${enc.blankEncounter().weight}`);
for (let i = 0; i < 30; i++) q(root, pm(WT, -1)).dispatchEvent(new FakeEvent('click', { detail: 0 }));
valid('Gewicht 0');
ok(e().weight === 0 && q(root, '.gb-enc.open .gb-chance').textContent.includes('0 %') && q(root, `[data-rg="${WT}"] [data-rg-wort]`).textContent === 'nie' && off(q(root, pm(WT, -1))), 'Gewicht 0: Chance 0 %, „nie“ am Regler, Minus aus');
tap('[data-act="add-enemy"][data-t="e:begegnung"]', 'Gegner hinzu');
ok(e().enemies.length === 2, 'Gegner hinzufügen');
const enSheet = openList('sp|en:begegnung:1');
ok((enSheet?.querySelectorAll('.al-ein img') ?? []).length === enc.SPECIES_LIST.length && q(enSheet!, '.al-ein.sel').dataset.v === 'zwick', 'Gegner-Art: Liste mit Bildern, die jetzige (Zwickkäfer) markiert');
tap('.al-lage .al-ein[data-v="heiler"]', 'Gegner-Art');
const N = 'n|en:begegnung:1';
q(root, pm(N, 1)).dispatchEvent(new FakeEvent('click', { detail: 0 })); valid('Anzahl');
choose('lvl|en:begegnung:1', '3', 'Gegner-Level');
ok(e().enemies[1].sp === 'heiler' && e().enemies[1].n === 3 && e().enemies[1].level === 3 && q(root, '[data-al-knopf="sp|en:begegnung:1"] img')?.getAttribute('src') === 'h.png', 'Gegner: Art (Knopf mit ihrem Bild), Anzahl, Level');
ok(q(root, `[data-rg-bahn="${N}"]`).getAttribute('title')!.includes('Werk: 2'), 'Anzahl: Regler mit Werk-Marke (ein neuer Gegner kommt zu zweit)');
typeNum(N, '0');
ok(e().enemies[1].n === enc.LIMITS.n[0] && toast().textContent.includes('Mindestens 1'), `Anzahl „0“ eingetippt: auf die Grenze 1, Hinweis („${toast().textContent}“)`);
typeNum(N, '12');
ok(e().enemies[1].n === enc.LIMITS.n[1] && toast().textContent.includes('Höchstens 8') && off(q(root, pm(N, 1))), 'Anzahl „12“: auf die Grenze 8, Plus aus');
typeNum(N, '3');
ok(e().enemies[1].n === 3, 'Anzahl wieder 3 (eingetippt)');
tap('[data-act="del-enemy"][data-t="en:begegnung:0"]', 'Gegner weg');
ok(e().enemies.length === 1 && e().enemies[0].sp === 'heiler' && off(q(root, '[data-act="del-enemy"][data-t="en:begegnung:0"]')), 'Gegner entfernen; der letzte bleibt');
tap('[data-act="toggle"][data-key="m:begegnung"]', 'Mutationen auf');
ok(root.querySelectorAll('[data-act="mut"][data-t="e:begegnung"]').length === MODS.length && root.querySelectorAll('.gb-mgroup').length === 6, `erlaubte Mutationen: alle ${MODS.length}, nach den sechs Plätzen gruppiert`);
tap('[data-act="mut"][data-t="e:begegnung"][data-v="gift"]', 'Gift an');
tap('[data-act="mut"][data-t="e:begegnung"][data-v="hoerner"]', 'Hörner an');
ok(e().mutations.join() === 'hoerner,gift', 'Mutation an (Liste in fester Ordnung)');
tap('[data-act="mut"][data-t="e:begegnung"][data-v="gift"]', 'Gift aus');
ok(e().mutations.join() === 'hoerner', 'Mutation aus');
const PE = 'perEnemy|e:begegnung';
q(root, pm(PE, 1)).dispatchEvent(new FakeEvent('click', { detail: 0 })); valid('pro Gegner');
ok(e().perEnemy === 2 && !!root.querySelector('.gb-enc.open .gb-warn'), 'Mutationen pro Gegner 2 – Hinweis: die Liste deckt nur einen Platz ab');
typeNum(PE, '7');
ok(e().perEnemy === enc.LIMITS.perEnemy[1] && toast().textContent.includes('Höchstens 3'), `pro Gegner „7“: auf die Grenze 3, Hinweis („${toast().textContent}“)`);
typeNum(PE, '0');
ok(e().perEnemy === 0 && q(root, `[data-rg="${PE}"] [data-rg-wort]`).textContent === 'keine' && !!root.querySelector(`[data-rg="${PE}"] .rg-werk`), 'pro Gegner 0: „keine“ am Regler; Werk-Marke da');
doubleTap(PE);
ok(e().perEnemy === enc.blankEncounter().perEnemy, `Doppeltipp: pro Gegner zurück auf Werk ${enc.blankEncounter().perEnemy}`);
typeNum(PE, '2');
ok(e().perEnemy === 2 && !!root.querySelector('.gb-enc.open .gb-warn'), 'pro Gegner wieder 2 (eingetippt), Hinweis wieder da');
tap('[data-act="leader"][data-t="e:begegnung"]', 'Anführer an');
ok(!!e().guardian && e().guardian!.id === 'anfuehrer' && !!root.querySelector('[data-act="toggle"][data-key="l:begegnung"]') && !root.querySelector('[data-map][data-t="l:begegnung"]'), 'Anführer an: eine Wächter-Karte ohne Ort');
choose('slot|l:begegnung|ruecken', 'stacheln', 'Anführer Stacheln');
ok(e().guardian!.mods.join() === 'stacheln' && knopf('slot|l:begegnung|ruecken').includes('Stacheln'), 'Anführer: Mutation im Platz');
ok(['hpMul', 'dmgMul', 'sizeMul', 'xpMul'].every((f) => !!root.querySelector(`[data-rg="${f}|l:begegnung"] .rg-werk`)) && q(root, '[data-rg-bahn="sizeMul|l:begegnung"]').getAttribute('title')!.includes(`Werk: ×${String(enc.blankGuardian().sizeMul).replace('.', ',')}`), 'Anführer: vier Faktor-Regler mit Werk eines neuen Anführers');
press(pm('sizeMul|l:begegnung', 1)); letGo(); valid('Anführer Größe');
ok(e().guardian!.sizeMul === Math.round((enc.blankGuardian().sizeMul + 0.05) * 100) / 100, `Anführer: Größe ×${e().guardian!.sizeMul}`);
choose('sp|l:begegnung', 'nippel', 'Anführer Nippelzwicker');
choose('variant|l:begegnung', 'hypnose', 'Anführer Hypnose');
ok(e().guardian!.sp === 'nippel' && e().guardian!.variant === 'hypnose', 'Anführer: Art und Variante aus den Listen');
tap('[data-act="enc-on"][data-t="e:begegnung"]', 'aus');
ok(e().on === false, 'Begegnung ausschalten');
tap('[data-act="dup-enc"][data-t="e:begegnung"]', 'duplizieren');
const dup = encounter('begegnung-2');
ok(set().encounters.length === 6 && !!dup && dup.name === 'Neue Begegnung (Kopie)' && dup.guardian?.id === 'anfuehrer-2' && set().encounters[set().encounters.indexOf(e()) + 1] === dup, 'Duplizieren: gleich dahinter, eigener Name und eigene ids');
type('input[data-text="name"][data-t="e:begegnung-2"]', 'Mückenwolke');
ok(dup && encounter('begegnung-2')!.name === 'Mückenwolke' && q(root, '[data-label="e:begegnung-2"]').textContent === 'Mückenwolke', 'Name der Begegnung ändern');
tap('.gb-tab[data-v="stufen"]');
tap('[data-act="pool"][data-t="st:landung"][data-v="begegnung-2"]', 'in den Pool');
ok(stage('landung').after.pool.includes('begegnung-2'), '„Mückenwolke“ im Pool von Stufe 1');
tap('.gb-tab[data-v="pool"]');
tap('[data-act="ask"][data-v="del-enc:begegnung-2"]', 'löschen?');
ok(!!root.querySelector('.gb-ask') && !!encounter('begegnung-2'), 'Löschen fragt erst im Blatt');
tap('[data-act="yes"][data-v="del-enc:begegnung-2"]', 'löschen');
ok(!encounter('begegnung-2') && !stage('landung').after.pool.includes('begegnung-2') && set().encounters.length === 5, 'gelöscht – und aus jedem Pool genommen');
tap('[data-act="ask"][data-v="del-enc:begegnung"]'); tap('[data-act="yes"][data-v="del-enc:begegnung"]', 'löschen 2');
ok(set().encounters.length === 4, 'neue Begegnung wieder gelöscht');

// ---- Esc closes a chooser first (the page stays)
tap('[data-act="toggle"][data-key="e:giftnest"]');
tap('[data-act="ask"][data-v="del-enc:giftnest"]');
q(root, '.gb-ask').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
ok(!root.querySelector('.gb-ask') && backs === 0, 'Esc schließt zuerst eine offene Frage, das Blatt bleibt');
ok(q(root, '[data-rg-bahn="weight|e:giftnest"]').getAttribute('title')!.includes('Werk: 25') && feld('weight|e:giftnest') === '25' && !q(root, '[data-rg="weight|e:giftnest"]').classList.contains('ab')
  && q(root, '[data-rg-bahn="n|en:giftnest:0"]').getAttribute('title')!.includes('Werk: 2') && q(root, '[data-rg-bahn="perEnemy|e:giftnest"]').getAttribute('title')!.includes('Werk: 1'),
  'Werk-Begegnung „Giftnest“: Werkswerte aus encounters.ts (Gewicht 25, Anzahl 2, pro Gegner 1), steht auf Werk');

// ---- export / import
tap('[data-act="export"]', 'Export');
ok(q(root, '[data-io]').textContent === enc.exportEncounters() && toast().dataset.tone === 'good', 'Export: der Text steht im Feld');
const io = q(root, '[data-io]') as unknown as { value: string };
const putText = (v: string) => { io.value = v; q(root, '[data-io]').dispatchEvent(new FakeEvent('input')); };
putText('kaputt{');
tap('[data-act="import"]', 'Import Müll');
ok(enc.isFactorySet() && toast().dataset.tone === 'bad' && toast().textContent.includes('nichts geändert'), 'Import von Müll: Werk bleibt, freundliche Meldung');
putText('{"hallo": 1}');
tap('[data-act="import"]', 'Import leer');
ok(enc.isFactorySet() && toast().dataset.tone === 'bad', 'Import ohne Stufen und Begegnungen: nichts geändert, Meldung');
putText('');
tap('[data-act="import"]', 'Import nichts');
ok(enc.isFactorySet() && toast().dataset.tone === 'bad', 'leerer Text: nichts geändert, Meldung');
const foreign = JSON.parse(enc.exportEncounters());
foreign.maps.moosmond.stages[0].guardians[0].x = layout.POND.x; foreign.maps.moosmond.stages[0].guardians[0].z = layout.POND.z;
foreign.maps.moosmond.stages[0].name = 'Von woanders';
foreign.encounters[0].enemies.push({ sp: 'drache', n: 99, level: 9 });
foreign.encounters[0].weight = 9999;
putText(JSON.stringify(foreign));
tap('[data-act="import"]', 'Import fremd');
const imp = moos().stages[0];
ok(imp.name === 'Von woanders' && enc.isFree(imp.guardians[0].x, imp.guardians[0].z) && set().encounters[0].weight === 100 && set().encounters[0].enemies.every((x) => x.sp !== ('drache' as never)) && toast().dataset.tone === 'warn', 'Import eines fremden Stands: übernommen und bereinigt (Ort aus dem Teich, Gewicht 100, unbekannte Art weg), mit Hinweis');
tap('[data-act="ask"][data-v="reset"]'); tap('[data-act="yes"][data-v="reset"]', 'zurück');

ok(invalid.length === 0, `jede der ${actions} Aktionen ließ ein gültiges, gespeichertes Set zurück (sanitize(x) = x)` + (invalid.length ? ` – nicht: ${invalid.join('; ')}` : ''));
ok(!audio.played.some((p) => !['tap', 'pick', 'reveal', 'crack'].includes(String(p[0]))), `Klänge nur vorhandene: ${[...new Set(audio.played.map((p) => p[0]))].join(', ')}`);

// ---- closing: nothing listens, nothing runs, later changes do not touch the page
tap('.gb-tab[data-v="stufen"]');
if (!root.querySelector('input[data-text="name"][data-t="st:landung"]')) tap('[data-act="toggle"][data-key="s:landung"]');
if (!root.querySelector('[data-rg="hpMul|g:hoernchen-horst"]')) tap('[data-act="toggle"][data-key="g:hoernchen-horst"]');
ok(q(root, '[data-rg-bahn="hpMul|g:hoernchen-horst"]').getAttribute('title')!.includes('Werk: ×1,8') && q(root, '[data-rg-bahn="xpMul|g:hoernchen-horst"]').getAttribute('title')!.includes('Werk: ×2,5') && knopf('slot|g:hoernchen-horst|kopf').includes('Hörner') && !!root.querySelector('[data-al-knopf="sp|g:hoernchen-horst"] img'),
  'Werk-Wächter „Hörnchen-Horst“: Werk-Marken aus encounters.ts (Leben ×1,8, Erfahrung ×2,5), Listen zeigen Art und Hörner');
openList('lvl|g:hoernchen-horst');
const typed = q(root, 'input[data-text="name"][data-t="st:landung"]') as unknown as { value: string };
typed.value = 'Zuletzt getippt';
q(root, 'input[data-text="name"][data-t="st:landung"]').dispatchEvent(new FakeEvent('input'));
press(pm('hpMul|g:hoernchen-horst', 1));
ok(!!root.querySelector('.al-lage'), 'beim Schließen ist noch eine Liste offen und ein Regler gedrückt');
stop();
ok(stage('landung').name === 'Zuletzt getippt', 'Schließen behält Text, der noch im Feld stand');
const hp = guard('hoernchen-horst')!.hpMul;
clock.tick(5000);
ok(guard('hoernchen-horst')!.hpMul === hp, 'ein beim Schließen gehaltener Knopf zählt nicht weiter');
const html = q(root, '[data-pane]').innerHTML;
enc.updateEncounters((dr) => { enc.mapOf(dr).stages[0].name = 'Von außen'; });
ok(q(root, '[data-pane]').innerHTML === html, 'nach dem Schließen baut das Blatt bei Änderungen nichts mehr (kein Zuhörer übrig)');
ok(['click', 'pointerdown', 'input', 'change', 'keydown', 'focusin'].every((t) => root.listenerCount(t) === 0) && ['keydown', 'pointerup', 'pointermove', 'pointercancel', 'blur', 'resize'].every((t) => dom.windowListeners(t) === 0) && clock.pending === 0 && !root.querySelector('.al-lage'), 'am Ende lauscht nichts (Blatt und Fenster), kein Zeitgeber läuft, keine Liste ist offen');
enc.resetEncounters();
root.remove();

// ---------------------------------------------------------------- the way in and out through the HUD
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
const page = () => live().find((c) => c.classList.contains('gm-beg'));
const lobbyOverlay = () => live().find((c) => c.classList.contains('lobby'));
const hold = () => { q(lobbyOverlay()!, '.lob-brand').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: 50, clientY: 20 })); clock.tick(GM_HOLD_MS + 10); };
hud.title(); clock.tick(4500);
ok(!lobbyOverlay()!.querySelector('[data-gm="begegnungen"]') && !lobbyOverlay()!.textContent.includes('Begegnungen'), 'Lobby: für Spieler kein Weg zu „Begegnungen“');
ok(await gm.gmTry('2580') === 'ok', 'Gerät entsperrt (Code 2580)');
hold();
const a = area();
const tile = a?.querySelector('button[data-gm="begegnungen"]');
ok(!!tile && tile.textContent.includes('Begegnungen') && tile.textContent.includes('Mutationen') && !!a!.querySelector('[data-gm="werkstatt"]') && !!a!.querySelector('[data-gm="planeten"]') && a!.querySelectorAll('[data-back]').length === 2, 'GM-Bereich: Kachel „Begegnungen“ neben „Monster-Regler“ und „Planeten“');
tile!.click();
let p = page();
ok(!!p && !area() && p.dataset.fromLobby === 'gm' && !!p.querySelector('.gb-tabs') && dom.windowListeners('keydown') === 1, 'die Kachel öffnet das Blatt „Begegnungen“ (nur ein Tasten-Zuhörer)');
q(p!, '.gm-back').click();
ok(!!area() && !page(), '„Zurück“ (oben) führt in den GM-Bereich');
q(area()!, '[data-gm="begegnungen"]').click();
dom.press('Escape');
ok(!!area() && !page(), 'Esc führt in den GM-Bereich');
q(area()!, '[data-gm="begegnungen"]').click();
p = page()!;
q(p, '[data-body]').dispatchEvent(new FakeEvent('pointerdown', {}));
q(p, '[data-body]').click();
ok(!!area() && !page(), 'ein Tipp neben das Blatt führt in den GM-Bereich');
q(area()!, '[data-gm="begegnungen"]').click();
q(page()!, '.gm-down').click();
ok(!!area() && !page(), '„Zurück“ (unten) führt in den GM-Bereich');
q(area()!, '[data-gm="begegnungen"]').click();
gm.gmLogout();
q(page()!, '.gm-back').click();
ok(!area() && !!lobbyOverlay() && !page(), 'Gerät inzwischen gesperrt: „Zurück“ führt in die Lobby, nicht in den Bereich');
clock.tick(4500);
(priv.close as (r: boolean) => void).call(hud, false);
clock.tick(1000);
ok(live().length === 0 && ['keydown', 'pointerup', 'pointercancel', 'blur'].every((t) => dom.windowListeners(t) === 0) && clock.pending === 0, 'HUD: am Ende ist nichts offen, nichts lauscht, nichts läuft');

// ---------------------------------------------------------------- gmbegegnungen.css
const css = read('src/ui/gmbegegnungen.css').replace(/\/\*[\s\S]*?\*\//g, '');
const src = read('src/ui/gmbegegnungen.ts');
const depth = [...css].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
ok(depth === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gmbegegnungen.css: Klammern gehen auf');
const defined = new Set([...(css + read('src/ui/lobby.css')).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
const used = [...css.matchAll(/animation\s*:\s*([^;}]+)/g)].map((m) => m[1].trim().split(/\s+/)[0]).filter((n) => n !== 'none');
ok(used.length >= 4 && used.every((n) => defined.has(n)), `gmbegegnungen.css: alle ${new Set(used).size} Animationen sind definiert`);
const loops = [...css.matchAll(/animation\s*:([^;}]*\binfinite\b[^;}]*)/g)].map((m) => m[1].trim().split(/\s+/)[0]);
const ownFrames = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^}]*\})*)[^{}]*\}/g)];
ok(loops.every((n) => n === 'gb-ping') && ownFrames.every((m) => !/[{;\s](?!transform|opacity)[a-z-]+\s*:/.test(m[2].replace(/\b(from|to|\d+%)\s*\{/g, '{'))), `gmbegegnungen.css: ${loops.length} Dauerschleife(n), nur über transform/opacity`);
const usedClasses = new Set([...src.matchAll(/\bgb-[a-z][\w-]*/g)].map((m) => m[0]).filter((c) => c !== 'gb-title'));
const styled = new Set([...css.matchAll(/\.(gb-[a-z][\w-]*)/g)].map((m) => m[1]));
// the other game master pages build on this file too (they import gmbegegnungen.css): what they use is not dead
const sharers = readdirSync(new URL('../src/ui/', import.meta.url)).filter((f) => f.endsWith('.ts') && f !== 'gmbegegnungen.ts' && read(`src/ui/${f}`).includes('gmbegegnungen.css'));
const usedElsewhere = new Set(sharers.flatMap((f) => [...read(`src/ui/${f}`).matchAll(/\bgb-[a-z][\w-]*/g)].map((m) => m[0])));
const unstyled = [...usedClasses].filter((c) => !styled.has(c));
const dead = [...styled].filter((c) => !usedClasses.has(c) && !usedElsewhere.has(c));
const forOthers = [...styled].filter((c) => !usedClasses.has(c) && usedElsewhere.has(c));
ok(unstyled.length === 0 && dead.length === 0, `gmbegegnungen.css: ${usedClasses.size} Klassen im Code, alle gestaltet, keine tote Gestaltung (${forOthers.length} nur noch für die anderen GM-Seiten: ${forOthers.join(', ')})` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));
ok(!/data-step|gb-step|gb-val|gb-seg|gb-opt|type="number"|type="range"|<select/.test(src) && /from '\.\/gmregler\.ts'/.test(src) && /rg\.stop\(\)/.test(src) && /al\.stop\(\)/.test(src),
  'gmbegegnungen.ts: keine eigenen Stepper, Segmente, Zahlen- oder Schiebefelder mehr – nur die gemeinsamen Regler und Listen (beide beim Schließen gestoppt)');
const pickRules = /\.gb-factors \{[^}]*minmax\(min\(100%, (\d+)em\)/.exec(css), slotRules = /\.gb-slots \{[^}]*minmax\(min\(100%, (\d+)em\)/.exec(css);
ok(!!pickRules && !!slotRules && Number(pickRules[1]) <= 39 && Number(slotRules[1]) <= 39, 'gmbegegnungen.css: Faktor-Regler und Platz-Listen nehmen am Handy die ganze Breite (nie breiter als 100 %), am Rechner zwei nebeneinander');
ok(/font-size:\s*max\(16px/.test(css) && /min-height:\s*3\.4em/.test(css) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css), 'gmbegegnungen.css: Textfelder mindestens 16 px, Knöpfe 3,4 em ihrer 1,4-em-Schrift (≈ 45 px am Handy), eigene Anordnung am Rechner');

console.log(bad ? `\n${bad} von ${good + bad} Prüfungen nicht bestanden` : `\nGM-Begegnungen: alles in Ordnung (${good}/${good + bad})`);
process.exit(bad ? 1 : 0);
